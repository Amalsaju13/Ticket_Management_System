from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from tickets.models import (
    ActivityActionType,
    Department,
    NotificationDelivery,
    Ticket,
    TicketStatus,
    User,
)


@override_settings(CELERY_TASK_ALWAYS_EAGER=True, CELERY_TASK_EAGER_PROPAGATES=True)
class TicketApiFlowTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_data")

    def setUp(self):
        self.client_user = User.objects.get(username="chaitanya")
        self.tech_poc = User.objects.get(username="dhananjaya")
        self.it_poc = User.objects.get(username="abdul")
        self.fm_user = User.objects.get(username="chandan")
        self.tech_worker = User.objects.get(username="prakash")
        self.it_dept = Department.objects.get(code="IT")

    def test_full_two_step_ticket_lifecycle(self):
        # 1. Client creates ticket (execute on_commit callbacks in TestCase)
        self.client.force_authenticate(user=self.client_user)
        with self.captureOnCommitCallbacks(execute=True):
            create_res = self.client.post(
                "/api/tickets/",
                {
                    "issue_title": "AC not cooling",
                    "selected_floors": ["2F", "3F"],
                    "description": "Warm air on floors 2 and 3.",
                },
                format="json",
            )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        ticket_id = create_res.data["id"]
        self.assertEqual(create_res.data["status"], TicketStatus.PENDING_ASSIGNMENT)
        self.assertEqual(create_res.data["concerned_department_name"], "Technical")
        self.assertEqual(len(create_res.data["activities"]), 2)
        self.assertEqual(
            create_res.data["activities"][1]["action_type"],
            ActivityActionType.AUTO_ASSIGNED,
        )
        self.assertTrue(
            NotificationDelivery.objects.filter(ticket_id=ticket_id).exists()
        )

        # 2. Concerned Department POC assigns technician
        self.client.force_authenticate(user=self.tech_poc)
        assign_res = self.client.post(
            f"/api/tickets/{ticket_id}/assign-worker/",
            {"worker_id": self.tech_worker.id},
            format="json",
        )
        self.assertEqual(assign_res.status_code, status.HTTP_200_OK)
        self.assertEqual(assign_res.data["status"], TicketStatus.PENDING_ASSESSMENT)
        self.assertIn(
            self.tech_worker.formatted_label, assign_res.data["current_assignees"]
        )

        # 3. Assigned Worker submits assessment -> Pending Department POC Review
        self.client.force_authenticate(user=self.tech_worker)
        assess_res = self.client.post(
            f"/api/tickets/{ticket_id}/submit-assessment/",
            {
                "outcome": "FULLY_RESOLVED",
                "comment": "Cleaned condenser coil and restored cooling.",
            },
            format="json",
        )
        self.assertEqual(assess_res.status_code, status.HTTP_200_OK)
        self.assertEqual(assess_res.data["status"], TicketStatus.PENDING_POC_REVIEW)
        self.assertEqual(assess_res.data["available_actions"], [])

        # 4. Client marks ticket as resolved -> moves to Closed tab
        self.client.force_authenticate(user=self.client_user)
        resolve_res = self.client.post(f"/api/tickets/{ticket_id}/resolve/", format="json")
        self.assertEqual(resolve_res.status_code, status.HTTP_200_OK)
        self.assertEqual(resolve_res.data["status"], TicketStatus.RESOLVED)
        self.assertTrue(resolve_res.data["is_closed"])

    def test_change_department_updates_visibility_and_requires_note(self):
        ticket = Ticket.objects.filter(
            status=TicketStatus.PENDING_ASSIGNMENT, concerned_department__code="TECH"
        ).first()
        self.client.force_authenticate(user=self.tech_poc)

        # Missing forwarding note rejected
        bad_res = self.client.post(
            f"/api/tickets/{ticket.id}/change-department/",
            {"department_id": self.it_dept.id, "forwarding_note": "   "},
            format="json",
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("error", bad_res.data)

        # Valid change department
        ok_res = self.client.post(
            f"/api/tickets/{ticket.id}/change-department/",
            {
                "department_id": self.it_dept.id,
                "forwarding_note": "Issue relates to IT server rack cooling controls.",
            },
            format="json",
        )
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_res.data["concerned_department_name"], "IT")

        # Old Dept POC can no longer view ticket; new Dept POC can
        old_view = self.client.get(f"/api/tickets/{ticket.id}/")
        self.assertEqual(old_view.status_code, status.HTTP_404_NOT_FOUND)

        self.client.force_authenticate(user=self.it_poc)
        new_view = self.client.get(f"/api/tickets/{ticket.id}/")
        self.assertEqual(new_view.status_code, status.HTTP_200_OK)

    def test_invalid_state_transitions_rejected(self):
        # Ticket already in PENDING_POC_REVIEW cannot have worker reassigned
        review_ticket = Ticket.objects.filter(
            status=TicketStatus.PENDING_POC_REVIEW, concerned_department__code="TECH"
        ).first()
        self.client.force_authenticate(user=self.tech_poc)
        res = self.client.post(
            f"/api/tickets/{review_ticket.id}/assign-worker/",
            {"worker_id": self.tech_worker.id},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(res.data["error"]["code"], "invalid_state_transition")

        # Resolved ticket cannot be resolved again
        resolved_ticket = Ticket.objects.filter(
            status=TicketStatus.RESOLVED, client_office__client=self.client_user.client
        ).first()
        self.client.force_authenticate(user=self.client_user)
        res2 = self.client.post(f"/api/tickets/{resolved_ticket.id}/resolve/", format="json")
        self.assertEqual(res2.status_code, status.HTTP_409_CONFLICT)

    def test_pagination_search_filter_sort_and_query_efficiency(self):
        self.client.force_authenticate(user=self.fm_user)

        with self.assertNumQueries(4):
            res = self.client.get("/api/tickets/?tab=open&page=1&sort=oldest")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertGreater(res.data["count"], 0)
        self.assertIn("results", res.data)

        # Verify oldest-first sorting
        dates = [item["created_at"] for item in res.data["results"]]
        self.assertEqual(dates, sorted(dates))

        # Search by issue text
        search_res = self.client.get("/api/tickets/?tab=open&search=AC%20not%20cooling")
        self.assertEqual(search_res.status_code, status.HTTP_200_OK)
        for item in search_res.data["results"]:
            self.assertIn("ac not cooling", item["issue_title"].lower())
