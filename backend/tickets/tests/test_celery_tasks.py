from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase, override_settings

from tickets.models import NotificationDelivery, NotificationStatus, Ticket, User
from tickets.tasks import TransientNotificationError, process_ticket_event_task


@override_settings(CELERY_TASK_ALWAYS_EAGER=True, CELERY_TASK_EAGER_PROPAGATES=False)
class CeleryTaskTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_data")

    def setUp(self):
        self.ticket = Ticket.objects.get(ticket_code="#TKT-1042")
        self.recipient = User.objects.get(username="dhananjaya")

    def test_task_is_idempotent_on_duplicate_delivery(self):
        key = f"test-idempotency-{self.ticket.id}"
        res1 = process_ticket_event_task.delay(
            idempotency_key=key,
            ticket_id=self.ticket.id,
            activity_id=None,
            event_type="TICKET_CREATED_AUTO_ASSIGNED",
            recipient_user_id=self.recipient.id,
        ).get()
        self.assertEqual(res1["status"], "sent")
        self.assertEqual(res1["attempts"], 1)

        # Simulate duplicate redelivery with same idempotency_key
        res2 = process_ticket_event_task.delay(
            idempotency_key=key,
            ticket_id=self.ticket.id,
            activity_id=None,
            event_type="TICKET_CREATED_AUTO_ASSIGNED",
            recipient_user_id=self.recipient.id,
        ).get()
        self.assertEqual(res2["status"], "skipped_duplicate")

        delivery = NotificationDelivery.objects.get(idempotency_key=key)
        self.assertEqual(delivery.status, NotificationStatus.SENT)
        self.assertEqual(delivery.attempts, 1)

    @patch("tickets.tasks.simulate_notification_dispatch")
    def test_task_retries_on_transient_failure_then_succeeds(self, mock_dispatch):
        mock_dispatch.side_effect = [
            TransientNotificationError("Simulated Redis/SMTP timeout"),
            None,
        ]
        key = f"test-retry-success-{self.ticket.id}"

        result = process_ticket_event_task.delay(
            idempotency_key=key,
            ticket_id=self.ticket.id,
            activity_id=None,
            event_type="WORKER_ASSIGNED",
            recipient_user_id=self.recipient.id,
        ).get()

        self.assertEqual(result["status"], "sent")
        self.assertEqual(result["attempts"], 2)
        delivery = NotificationDelivery.objects.get(idempotency_key=key)
        self.assertEqual(delivery.status, NotificationStatus.SENT)
        self.assertEqual(delivery.last_error, "")

    @patch("tickets.tasks.simulate_notification_dispatch")
    def test_task_marks_failed_after_exhausting_retries(self, mock_dispatch):
        mock_dispatch.side_effect = TransientNotificationError("Downstream permanently down")
        key = f"test-retry-exhausted-{self.ticket.id}"

        async_result = process_ticket_event_task.delay(
            idempotency_key=key,
            ticket_id=self.ticket.id,
            activity_id=None,
            event_type="WORKER_ASSIGNED",
            recipient_user_id=self.recipient.id,
        )
        self.assertTrue(async_result.failed())

        delivery = NotificationDelivery.objects.get(idempotency_key=key)
        self.assertEqual(delivery.status, NotificationStatus.FAILED)
        self.assertEqual(delivery.attempts, 4)  # 1 initial + 3 retries
        self.assertIn("Downstream permanently down", delivery.last_error)
