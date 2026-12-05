from django.core.management import call_command
from rest_framework import status
from rest_framework.test import APITestCase

from tickets.models import Ticket, TicketStatus, User


class AuthAndPermissionTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_data")

    def setUp(self):
        self.harness_client = User.objects.get(username="chaitanya")
        self.acme_client = User.objects.get(username="priya")
        self.indira_fm = User.objects.get(username="chandan")
        self.kora_fm = User.objects.get(username="sneha")
        self.tech_poc = User.objects.get(username="dhananjaya")
        self.it_poc = User.objects.get(username="abdul")
        self.prakash_worker = User.objects.get(username="prakash")
        self.karthik_it_worker = User.objects.get(username="karthik")

    def test_unauthenticated_access_is_rejected(self):
        res = self.client.get("/api/tickets/")
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_jwt_login_and_worker_cannot_create_ticket(self):
        login_res = self.client.post(
            "/api/auth/login/",
            {"username": "prakash", "password": "DemoPass@123"},
            format="json",
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        token = login_res.data["access"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        create_res = self.client.post(
            "/api/tickets/",
            {"issue_title": "AC not cooling", "selected_floors": ["2F"]},
            format="json",
        )
        self.assertEqual(create_res.status_code, status.HTTP_403_FORBIDDEN)

    def test_visibility_isolation_across_clients_departments_and_workers(self):
        harness_tech_ticket = Ticket.objects.get(ticket_code="#TKT-1042")

        # Acme Client POC cannot view Harness ticket
        self.client.force_authenticate(user=self.acme_client)
        self.assertEqual(
            self.client.get(f"/api/tickets/{harness_tech_ticket.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # IT Dept POC cannot view Technical ticket
        self.client.force_authenticate(user=self.it_poc)
        self.assertEqual(
            self.client.get(f"/api/tickets/{harness_tech_ticket.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Unassigned worker cannot view ticket
        self.client.force_authenticate(user=self.prakash_worker)
        self.assertEqual(
            self.client.get(f"/api/tickets/{harness_tech_ticket.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Koramangala FM cannot view Indiranagar ticket, Indiranagar FM can
        self.client.force_authenticate(user=self.kora_fm)
        self.assertEqual(
            self.client.get(f"/api/tickets/{harness_tech_ticket.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.client.force_authenticate(user=self.indira_fm)
        self.assertEqual(
            self.client.get(f"/api/tickets/{harness_tech_ticket.id}/").status_code,
            status.HTTP_200_OK,
        )

    def test_role_action_permissions_enforced_on_backend(self):
        pending_ticket = Ticket.objects.get(ticket_code="#TKT-1042")

        # Client POC and FM cannot assign worker
        for actor in (self.harness_client, self.indira_fm):
            self.client.force_authenticate(user=actor)
            res = self.client.post(
                f"/api/tickets/{pending_ticket.id}/assign-worker/",
                {"worker_id": self.prakash_worker.id},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        # Dept POC cannot assign a worker from another department
        self.client.force_authenticate(user=self.tech_poc)
        cross_dept_res = self.client.post(
            f"/api/tickets/{pending_ticket.id}/assign-worker/",
            {"worker_id": self.karthik_it_worker.id},
            format="json",
        )
        self.assertEqual(cross_dept_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Dept POC cannot mark ticket resolved
        resolve_res = self.client.post(f"/api/tickets/{pending_ticket.id}/resolve/", format="json")
        self.assertEqual(resolve_res.status_code, status.HTTP_403_FORBIDDEN)
