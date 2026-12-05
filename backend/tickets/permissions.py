from django.db.models import Q, QuerySet
from rest_framework.permissions import BasePermission

from .models import Ticket, TicketStatus, User, UserRole


def get_visible_tickets_queryset(user: User) -> QuerySet[Ticket]:
    """Return tickets visible to the authenticated user based on their role."""
    base = Ticket.objects.select_related(
        "issue_type",
        "client_office",
        "client_office__client",
        "client_office__property",
        "concerned_department",
        "concerned_facility_manager",
        "assigned_dept_poc",
        "assigned_worker",
        "created_by",
    )

    if user.role == UserRole.CLIENT_POC:
        if user.client_id:
            return base.filter(client_office__client_id=user.client_id)
        return base.filter(created_by=user)

    if user.role == UserRole.FACILITY_MANAGER:
        return base.filter(
            Q(concerned_facility_manager=user)
            | Q(client_office__property__facility_manager=user)
            | Q(created_by=user)
        ).distinct()

    if user.role == UserRole.DEPT_POC:
        if user.department_id:
            return base.filter(concerned_department_id=user.department_id)
        return base.none()

    if user.role == UserRole.WORKER:
        return base.filter(assigned_worker=user)

    return base.none()


def can_user_create_ticket(user: User) -> bool:
    return user.role in (
        UserRole.CLIENT_POC,
        UserRole.FACILITY_MANAGER,
        UserRole.DEPT_POC,
    )


def get_available_actions(user: User, ticket: Ticket) -> list[str]:
    """Compute allowed workflow CTAs for the user on a ticket."""
    actions: list[str] = []
    if ticket.status == TicketStatus.RESOLVED:
        return actions

    if user.role == UserRole.CLIENT_POC and user.client_id == ticket.client_office.client_id:
        actions.append("MARK_RESOLVED")

    if (
        user.role == UserRole.DEPT_POC
        and user.department_id == ticket.concerned_department_id
        and ticket.status == TicketStatus.PENDING_ASSIGNMENT
    ):
        actions.extend(["ASSIGN_WORKER", "CHANGE_DEPARTMENT"])

    if (
        user.role == UserRole.WORKER
        and ticket.assigned_worker_id == user.id
        and ticket.status == TicketStatus.PENDING_ASSESSMENT
    ):
        actions.append("SUBMIT_ASSESSMENT")

    return actions


class CanCreateTicketPermission(BasePermission):
    message = "Workers / Technicians are not permitted to create new tickets."

    def has_permission(self, request, view):
        if getattr(view, "action", None) != "create":
            return True
        return bool(request.user and request.user.is_authenticated and can_user_create_ticket(request.user))
