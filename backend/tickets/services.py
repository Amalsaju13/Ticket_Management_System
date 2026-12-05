import logging
from typing import Iterable

from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from .exceptions import (
    DomainPermissionError,
    DomainValidationError,
    InvalidStateTransitionError,
)
from .models import (
    ActivityActionType,
    ActivityCategory,
    AssessmentOutcome,
    ClientOffice,
    Department,
    IssueType,
    Ticket,
    TicketActivity,
    TicketStatus,
    User,
    UserRole,
)
from .permissions import can_user_create_ticket
from .tasks import process_ticket_event_task

logger = logging.getLogger("tickets")


def _generate_next_ticket_code() -> str:
    last_id = Ticket.objects.aggregate(max_id=Max("id"))["max_id"] or 0
    return f"#TKT-{1001 + last_id}"


def _schedule_ticket_notification(
    *,
    ticket_id: int,
    activity_id: int,
    event_type: str,
    recipient_user_id: int | None,
) -> None:
    idempotency_key = f"ticket:{ticket_id}:activity:{activity_id}:{event_type}"

    def _enqueue():
        try:
            process_ticket_event_task.delay(
                idempotency_key=idempotency_key,
                ticket_id=ticket_id,
                activity_id=activity_id,
                event_type=event_type,
                recipient_user_id=recipient_user_id,
            )
        except Exception:
            # Never break the committed HTTP request if broker is temporarily unreachable;
            # production uses outbox polling/Sentry alerting for missed broker publishes.
            logger.exception(
                "Failed to enqueue Celery task idempotency_key=%s ticket_id=%s",
                idempotency_key,
                ticket_id,
            )

    transaction.on_commit(_enqueue)


def create_ticket_with_audit(
    *,
    actor: User,
    client_office: ClientOffice,
    issue_type: IssueType | None,
    issue_title: str,
    selected_floors: Iterable[str],
    description: str,
    department_override: Department | None = None,
) -> Ticket:
    if not can_user_create_ticket(actor):
        raise DomainPermissionError("Workers / Technicians cannot create new tickets.")

    if actor.role == UserRole.CLIENT_POC and actor.client_id != client_office.client_id:
        raise DomainPermissionError("You can only create tickets for your own client office.")

    if (
        actor.role == UserRole.FACILITY_MANAGER
        and client_office.property.facility_manager_id != actor.id
    ):
        raise DomainPermissionError(
            "Facility Managers can only create tickets for offices in their managed properties."
        )

    floors_list = list(dict.fromkeys([f.strip() for f in selected_floors if f and f.strip()]))
    if client_office.has_multiple_floors:
        if not floors_list:
            raise DomainValidationError(
                {"selected_floors": ["Please select at least one floor for this office."]}
            )
        invalid_floors = [f for f in floors_list if f not in client_office.floors]
        if invalid_floors:
            raise DomainValidationError(
                {"selected_floors": [f"Invalid floor(s) for {client_office.name}: {', '.join(invalid_floors)}."]}
            )
    else:
        floors_list = list(client_office.floors or [])

    if actor.role in (UserRole.FACILITY_MANAGER, UserRole.DEPT_POC) and not description.strip():
        raise DomainValidationError(
            {"description": ["Description is required when creating a ticket as an internal employee."]}
        )

    concerned_dept = (
        issue_type.department
        if issue_type is not None
        else (department_override or Department.objects.order_by("id").first())
    )
    if concerned_dept is None or concerned_dept.poc is None:
        raise DomainValidationError(
            {"issue_type": ["No concerned department or Department POC is configured for this issue."]}
        )

    concerned_fm = client_office.property.facility_manager

    with transaction.atomic():
        ticket = Ticket.objects.create(
            ticket_code=_generate_next_ticket_code(),
            issue_type=issue_type,
            issue_title=issue_title.strip(),
            description=description.strip(),
            client_office=client_office,
            selected_floors=floors_list,
            status=TicketStatus.PENDING_ASSIGNMENT,
            concerned_department=concerned_dept,
            concerned_facility_manager=concerned_fm,
            assigned_dept_poc=concerned_dept.poc,
            created_by=actor,
        )

        created_activity = TicketActivity.objects.create(
            ticket=ticket,
            actor=actor,
            actor_label=actor.formatted_label,
            actor_initials=actor.initials,
            category=ActivityCategory.ACTION,
            action_type=ActivityActionType.CREATED,
            summary="created the ticket.",
            created_at=ticket.created_at,
        )

        auto_assigned_activity = TicketActivity.objects.create(
            ticket=ticket,
            actor=None,
            actor_label="System",
            actor_initials="S",
            category=ActivityCategory.ACTION,
            action_type=ActivityActionType.AUTO_ASSIGNED,
            summary="auto-assigned the ticket.",
            from_value="Unassigned",
            to_value=concerned_dept.poc.formatted_label,
            created_at=ticket.created_at,
        )

        logger.info(
            "Ticket created ticket_code=%s actor_id=%s actor_role=%s dept=%s",
            ticket.ticket_code,
            actor.id,
            actor.role,
            concerned_dept.code,
        )

        _schedule_ticket_notification(
            ticket_id=ticket.id,
            activity_id=auto_assigned_activity.id,
            event_type="TICKET_CREATED_AUTO_ASSIGNED",
            recipient_user_id=concerned_dept.poc_id,
        )

    return ticket


def assign_worker_to_ticket(
    *,
    actor: User,
    ticket: Ticket,
    worker: User,
) -> Ticket:
    if actor.role != UserRole.DEPT_POC or actor.department_id != ticket.concerned_department_id:
        raise DomainPermissionError(
            "Only the Concerned Department POC can assign a technician to this ticket."
        )

    if ticket.status != TicketStatus.PENDING_ASSIGNMENT:
        raise InvalidStateTransitionError(
            f"Cannot assign a worker when ticket status is '{ticket.get_status_display()}'."
        )

    if worker.role != UserRole.WORKER or worker.department_id != ticket.concerned_department_id:
        raise DomainValidationError(
            {"worker_id": ["Selected user must be a Worker in the concerned department."]}
        )

    with transaction.atomic():
        locked_ticket = Ticket.objects.select_for_update().get(pk=ticket.pk)
        if locked_ticket.status != TicketStatus.PENDING_ASSIGNMENT:
            raise InvalidStateTransitionError(
                f"Cannot assign a worker when ticket status is '{locked_ticket.get_status_display()}'."
            )

        previous_worker = (
            locked_ticket.assigned_worker.formatted_label
            if locked_ticket.assigned_worker
            else "Unassigned"
        )
        locked_ticket.assigned_worker = worker
        locked_ticket.status = TicketStatus.PENDING_ASSESSMENT
        locked_ticket.save(update_fields=["assigned_worker", "status", "updated_at"])

        activity = TicketActivity.objects.create(
            ticket=locked_ticket,
            actor=actor,
            actor_label=actor.formatted_label,
            actor_initials=actor.initials,
            category=ActivityCategory.ACTION,
            action_type=ActivityActionType.WORKER_ASSIGNED,
            summary="assigned technician.",
            from_value=previous_worker,
            to_value=worker.formatted_label,
        )

        logger.info(
            "Worker assigned ticket_code=%s actor_id=%s worker_id=%s new_status=%s",
            locked_ticket.ticket_code,
            actor.id,
            worker.id,
            locked_ticket.status,
        )

        _schedule_ticket_notification(
            ticket_id=locked_ticket.id,
            activity_id=activity.id,
            event_type="WORKER_ASSIGNED",
            recipient_user_id=worker.id,
        )

    return locked_ticket


def change_ticket_department(
    *,
    actor: User,
    ticket: Ticket,
    new_department: Department,
    forwarding_note: str,
) -> Ticket:
    if actor.role != UserRole.DEPT_POC or actor.department_id != ticket.concerned_department_id:
        raise DomainPermissionError(
            "Only the Concerned Department POC can change the department for this ticket."
        )

    if ticket.status != TicketStatus.PENDING_ASSIGNMENT:
        raise InvalidStateTransitionError(
            f"Cannot change department when ticket status is '{ticket.get_status_display()}'."
        )

    if new_department.id == ticket.concerned_department_id:
        raise DomainValidationError(
            {"department_id": ["Please select a different department to forward the ticket."]}
        )

    if new_department.poc is None:
        raise DomainValidationError(
            {"department_id": ["Selected department does not have a configured Department POC."]}
        )

    note = forwarding_note.strip()
    if not note:
        raise DomainValidationError(
            {"forwarding_note": ["A forwarding note is required when changing departments."]}
        )

    with transaction.atomic():
        locked_ticket = Ticket.objects.select_for_update().get(pk=ticket.pk)
        if locked_ticket.status != TicketStatus.PENDING_ASSIGNMENT:
            raise InvalidStateTransitionError(
                f"Cannot change department when ticket status is '{locked_ticket.get_status_display()}'."
            )

        old_dept_name = locked_ticket.concerned_department.name
        locked_ticket.concerned_department = new_department
        locked_ticket.assigned_dept_poc = new_department.poc
        locked_ticket.assigned_worker = None
        locked_ticket.save(
            update_fields=[
                "concerned_department",
                "assigned_dept_poc",
                "assigned_worker",
                "updated_at",
            ]
        )

        activity = TicketActivity.objects.create(
            ticket=locked_ticket,
            actor=actor,
            actor_label=actor.formatted_label,
            actor_initials=actor.initials,
            category=ActivityCategory.ACTION,
            action_type=ActivityActionType.DEPARTMENT_CHANGED,
            summary="changed department.",
            from_value=old_dept_name,
            to_value=new_department.name,
            note=note,
        )

        logger.info(
            "Department changed ticket_code=%s actor_id=%s from_dept=%s to_dept=%s",
            locked_ticket.ticket_code,
            actor.id,
            old_dept_name,
            new_department.name,
        )

        _schedule_ticket_notification(
            ticket_id=locked_ticket.id,
            activity_id=activity.id,
            event_type="DEPARTMENT_CHANGED",
            recipient_user_id=new_department.poc_id,
        )

    return locked_ticket


def submit_worker_assessment(
    *,
    actor: User,
    ticket: Ticket,
    outcome: str,
    comment: str = "",
) -> Ticket:
    if actor.role != UserRole.WORKER or ticket.assigned_worker_id != actor.id:
        raise DomainPermissionError(
            "Only the assigned Worker / Technician can submit an assessment for this ticket."
        )

    if ticket.status != TicketStatus.PENDING_ASSESSMENT:
        raise InvalidStateTransitionError(
            f"Cannot submit assessment when ticket status is '{ticket.get_status_display()}'."
        )

    if outcome not in AssessmentOutcome.values:
        raise DomainValidationError({"outcome": ["Invalid assessment outcome selected."]})

    with transaction.atomic():
        locked_ticket = Ticket.objects.select_for_update().get(pk=ticket.pk)
        if locked_ticket.status != TicketStatus.PENDING_ASSESSMENT:
            raise InvalidStateTransitionError(
                f"Cannot submit assessment when ticket status is '{locked_ticket.get_status_display()}'."
            )

        locked_ticket.assessment_outcome = outcome
        locked_ticket.status = TicketStatus.PENDING_POC_REVIEW
        locked_ticket.save(update_fields=["assessment_outcome", "status", "updated_at"])

        activity = TicketActivity.objects.create(
            ticket=locked_ticket,
            actor=actor,
            actor_label=actor.formatted_label,
            actor_initials=actor.initials,
            category=ActivityCategory.ACTION,
            action_type=ActivityActionType.STATUS_CHANGED,
            summary="changed status of the ticket.",
            from_value="Open",
            to_value="Technician Closed",
            note=comment.strip(),
            metadata={
                "outcome": outcome,
                "outcome_label": AssessmentOutcome(outcome).label,
            },
        )

        logger.info(
            "Assessment submitted ticket_code=%s actor_id=%s outcome=%s new_status=%s",
            locked_ticket.ticket_code,
            actor.id,
            outcome,
            locked_ticket.status,
        )

        _schedule_ticket_notification(
            ticket_id=locked_ticket.id,
            activity_id=activity.id,
            event_type="ASSESSMENT_SUBMITTED",
            recipient_user_id=locked_ticket.assigned_dept_poc_id,
        )

    return locked_ticket


def mark_ticket_resolved(*, actor: User, ticket: Ticket) -> Ticket:
    if actor.role != UserRole.CLIENT_POC or actor.client_id != ticket.client_office.client_id:
        raise DomainPermissionError(
            "Only the Client POC for this office can mark the ticket as resolved."
        )

    if ticket.status == TicketStatus.RESOLVED:
        raise InvalidStateTransitionError("This ticket is already resolved.")

    with transaction.atomic():
        locked_ticket = Ticket.objects.select_for_update().get(pk=ticket.pk)
        if locked_ticket.status == TicketStatus.RESOLVED:
            raise InvalidStateTransitionError("This ticket is already resolved.")

        prev_status_label = locked_ticket.get_status_display()
        locked_ticket.status = TicketStatus.RESOLVED
        locked_ticket.resolved_at = timezone.now()
        locked_ticket.save(update_fields=["status", "resolved_at", "updated_at"])

        activity = TicketActivity.objects.create(
            ticket=locked_ticket,
            actor=actor,
            actor_label=actor.formatted_label,
            actor_initials=actor.initials,
            category=ActivityCategory.ACTION,
            action_type=ActivityActionType.RESOLVED,
            summary="marked the ticket as resolved.",
            from_value=prev_status_label,
            to_value="Resolved",
        )

        logger.info(
            "Ticket resolved ticket_code=%s actor_id=%s",
            locked_ticket.ticket_code,
            actor.id,
        )

        _schedule_ticket_notification(
            ticket_id=locked_ticket.id,
            activity_id=activity.id,
            event_type="TICKET_RESOLVED",
            recipient_user_id=locked_ticket.assigned_dept_poc_id,
        )

    return locked_ticket


def add_ticket_comment(*, actor: User, ticket: Ticket, body: str) -> TicketActivity:
    cleaned = body.strip()
    if not cleaned:
        raise DomainValidationError({"body": ["Comment cannot be empty."]})

    with transaction.atomic():
        activity = TicketActivity.objects.create(
            ticket=ticket,
            actor=actor,
            actor_label=actor.formatted_label,
            actor_initials=actor.initials,
            category=ActivityCategory.COMMENT,
            action_type=ActivityActionType.COMMENTED,
            summary="commented on the ticket.",
            note=cleaned,
        )

        logger.info(
            "Comment added ticket_code=%s actor_id=%s activity_id=%s",
            ticket.ticket_code,
            actor.id,
            activity.id,
        )

    return activity
