import logging
from celery import shared_task
from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import NotificationDelivery, NotificationStatus

logger = logging.getLogger("tickets")


class TransientNotificationError(RuntimeError):
    """Raised when simulated downstream notification dispatch fails transiently."""


def simulate_notification_dispatch(delivery: NotificationDelivery) -> None:
    """
    Simulated external dispatch hook (email/push/webhook).
    Isolated as a function so unit tests can mock transient failures cleanly.
    """
    logger.info(
        "Dispatching notification delivery_id=%s ticket_id=%s event=%s recipient_id=%s attempt=%s",
        delivery.id,
        delivery.ticket_id,
        delivery.event_type,
        delivery.recipient_user_id,
        delivery.attempts,
    )


@shared_task(
    bind=True,
    max_retries=3,
    default_retry_delay=2,
    acks_late=True,
)
def process_ticket_event_task(
    self,
    *,
    idempotency_key: str,
    ticket_id: int,
    activity_id: int | None,
    event_type: str,
    recipient_user_id: int | None = None,
) -> dict:
    """
    Idempotent Celery task that records and dispatches async ticket event notifications.
    Duplicate redeliveries sharing `idempotency_key` are safely skipped once SENT.
    Transient failures are retried with exponential backoff up to `max_retries`.
    """
    try:
        with transaction.atomic():
            delivery, created = NotificationDelivery.objects.select_for_update().get_or_create(
                idempotency_key=idempotency_key,
                defaults={
                    "ticket_id": ticket_id,
                    "activity_id": activity_id,
                    "event_type": event_type,
                    "recipient_user_id": recipient_user_id,
                    "status": NotificationStatus.PENDING,
                },
            )
    except IntegrityError:
        with transaction.atomic():
            delivery = NotificationDelivery.objects.select_for_update().get(
                idempotency_key=idempotency_key
            )

    if delivery.status == NotificationStatus.SENT:
        logger.info(
            "Skipping duplicate notification idempotency_key=%s ticket_id=%s",
            idempotency_key,
            ticket_id,
        )
        return {"status": "skipped_duplicate", "idempotency_key": idempotency_key}

    try:
        delivery.attempts += 1
        simulate_notification_dispatch(delivery)
        delivery.status = NotificationStatus.SENT
        delivery.last_error = ""
        delivery.processed_at = timezone.now()
        delivery.save(update_fields=["attempts", "status", "last_error", "processed_at"])
        return {
            "status": "sent",
            "idempotency_key": idempotency_key,
            "attempts": delivery.attempts,
        }
    except Exception as exc:
        delivery.last_error = str(exc)[:500]
        if self.request.retries >= self.max_retries:
            delivery.status = NotificationStatus.FAILED
            delivery.processed_at = timezone.now()
            delivery.save(update_fields=["attempts", "status", "last_error", "processed_at"])
            logger.error(
                "Notification permanently failed idempotency_key=%s ticket_id=%s attempts=%s",
                idempotency_key,
                ticket_id,
                delivery.attempts,
            )
            raise

        delivery.status = NotificationStatus.PENDING
        delivery.save(update_fields=["attempts", "status", "last_error"])
        countdown = min(60, 2 ** (self.request.retries + 1))
        logger.warning(
            "Notification attempt failed, scheduling retry idempotency_key=%s retry=%s countdown=%ss",
            idempotency_key,
            self.request.retries + 1,
            countdown,
        )
        raise self.retry(exc=exc, countdown=countdown)
