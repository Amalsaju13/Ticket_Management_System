import builtins
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q
from django.utils import timezone


class UserRole(models.TextChoices):
    CLIENT_POC = "CLIENT_POC", "Client POC"
    FACILITY_MANAGER = "FACILITY_MANAGER", "Facility Manager"
    DEPT_POC = "DEPT_POC", "Department POC"
    WORKER = "WORKER", "Worker / Technician"


class TicketStatus(models.TextChoices):
    PENDING_ASSIGNMENT = "PENDING_ASSIGNMENT", "Pending Technician Assignment"
    PENDING_ASSESSMENT = "PENDING_ASSESSMENT", "Pending Technician Assessment"
    PENDING_POC_REVIEW = "PENDING_POC_REVIEW", "Pending Department POC Review"
    RESOLVED = "RESOLVED", "Resolved"


OPEN_TICKET_STATUSES = (
    TicketStatus.PENDING_ASSIGNMENT,
    TicketStatus.PENDING_ASSESSMENT,
    TicketStatus.PENDING_POC_REVIEW,
)


class AssessmentOutcome(models.TextChoices):
    FULLY_RESOLVED = "FULLY_RESOLVED", "Mark Fully Resolved"
    PARTIALLY_RESOLVED = "PARTIALLY_RESOLVED", "Mark Partially Resolved"
    SUGGEST_CHANGE = "SUGGEST_CHANGE", "Suggest Department/Worker Change"


class ActivityCategory(models.TextChoices):
    ACTION = "ACTION", "Action"
    COMMENT = "COMMENT", "Comment"


class ActivityActionType(models.TextChoices):
    CREATED = "CREATED", "Created"
    AUTO_ASSIGNED = "AUTO_ASSIGNED", "Auto Assigned"
    WORKER_ASSIGNED = "WORKER_ASSIGNED", "Worker Assigned"
    DEPARTMENT_CHANGED = "DEPARTMENT_CHANGED", "Department Changed"
    STATUS_CHANGED = "STATUS_CHANGED", "Status Changed"
    RESOLVED = "RESOLVED", "Resolved"
    COMMENTED = "COMMENTED", "Commented"


class NotificationStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    SENT = "SENT", "Sent"
    FAILED = "FAILED", "Failed"


class Department(models.Model):
    name = models.CharField(max_length=100, unique=True)
    code = models.CharField(max_length=32, unique=True)
    poc = models.ForeignKey(
        "User",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="poc_departments",
    )

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Client(models.Model):
    name = models.CharField(max_length=120, unique=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class User(AbstractUser):
    role = models.CharField(
        max_length=32,
        choices=UserRole.choices,
        default=UserRole.CLIENT_POC,
        db_index=True,
    )
    display_title = models.CharField(max_length=80, blank=True, default="")
    department = models.ForeignKey(
        Department,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="members",
    )
    client = models.ForeignKey(
        Client,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="pocs",
    )

    class Meta:
        ordering = ["first_name", "last_name", "username"]

    @property
    def full_name(self) -> str:
        name = f"{self.first_name} {self.last_name}".strip()
        return name or self.username

    @property
    def formatted_label(self) -> str:
        title = self.display_title or self.get_role_display()
        return f"{self.full_name} ({title})"

    @property
    def initials(self) -> str:
        parts = [p for p in self.full_name.split() if p]
        if len(parts) >= 2:
            return f"{parts[0][0]}{parts[1][0]}".upper()
        return self.username[:2].upper()

    def __str__(self) -> str:
        return self.formatted_label


class Property(models.Model):
    name = models.CharField(max_length=150, unique=True)
    city = models.CharField(max_length=80, default="Bengaluru")
    facility_manager = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="managed_properties",
    )

    class Meta:
        verbose_name_plural = "Properties"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class ClientOffice(models.Model):
    client = models.ForeignKey(
        Client,
        on_delete=models.PROTECT,
        related_name="offices",
    )
    property = models.ForeignKey(
        Property,
        on_delete=models.PROTECT,
        related_name="client_offices",
    )
    name = models.CharField(max_length=120)
    floors = models.JSONField(default=list)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["client", "name"], name="uniq_client_office_name"
            ),
        ]

    @builtins.property
    def has_multiple_floors(self) -> bool:
        return isinstance(self.floors, list) and len(self.floors) > 1

    def __str__(self) -> str:
        return f"{self.name} ({self.client.name})"


class IssueType(models.Model):
    name = models.CharField(max_length=150, unique=True)
    department = models.ForeignKey(
        Department,
        on_delete=models.PROTECT,
        related_name="issue_types",
    )
    is_default_quick_issue = models.BooleanField(default=False)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return f"{self.name} -> {self.department.name}"


class Ticket(models.Model):
    ticket_code = models.CharField(max_length=24, unique=True, db_index=True)
    issue_type = models.ForeignKey(
        IssueType,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="tickets",
    )
    issue_title = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    client_office = models.ForeignKey(
        ClientOffice,
        on_delete=models.PROTECT,
        related_name="tickets",
    )
    selected_floors = models.JSONField(default=list)
    status = models.CharField(
        max_length=32,
        choices=TicketStatus.choices,
        default=TicketStatus.PENDING_ASSIGNMENT,
    )
    assessment_outcome = models.CharField(
        max_length=32,
        choices=AssessmentOutcome.choices,
        blank=True,
        default="",
    )
    concerned_department = models.ForeignKey(
        Department,
        on_delete=models.PROTECT,
        related_name="tickets",
    )
    concerned_facility_manager = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="facility_tickets",
    )
    assigned_dept_poc = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="poc_tickets",
    )
    assigned_worker = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="worker_tickets",
    )
    created_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        related_name="created_tickets",
    )
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(
                fields=["status", "-created_at"],
                name="idx_ticket_status_created",
            ),
            models.Index(
                fields=["concerned_department", "status"],
                name="idx_ticket_dept_status",
            ),
            models.Index(
                fields=["concerned_facility_manager", "status"],
                name="idx_ticket_fm_status",
            ),
            models.Index(
                fields=["assigned_worker", "status"],
                name="idx_ticket_worker_status",
            ),
            models.Index(
                fields=["client_office", "-created_at"],
                name="idx_ticket_office_created",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                check=Q(status__in=TicketStatus.values),
                name="chk_ticket_valid_status",
            ),
            models.CheckConstraint(
                check=(
                    Q(status=TicketStatus.RESOLVED, resolved_at__isnull=False)
                    | ~Q(status=TicketStatus.RESOLVED)
                ),
                name="chk_ticket_resolved_timestamp",
            ),
        ]

    @property
    def is_closed(self) -> bool:
        return self.status == TicketStatus.RESOLVED

    @property
    def office_floors_display(self) -> str:
        floors = ", ".join(self.selected_floors) if self.selected_floors else ""
        if floors:
            return f"{self.client_office.name}; {floors}"
        return self.client_office.name

    def __str__(self) -> str:
        return f"{self.ticket_code} - {self.issue_title}"


class TicketActivity(models.Model):
    ticket = models.ForeignKey(
        Ticket,
        on_delete=models.CASCADE,
        related_name="activities",
    )
    actor = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="ticket_activities",
    )
    actor_label = models.CharField(max_length=150)
    actor_initials = models.CharField(max_length=4, default="S")
    category = models.CharField(
        max_length=16,
        choices=ActivityCategory.choices,
        default=ActivityCategory.ACTION,
    )
    action_type = models.CharField(
        max_length=32,
        choices=ActivityActionType.choices,
    )
    summary = models.CharField(max_length=255)
    from_value = models.CharField(max_length=150, blank=True, default="")
    to_value = models.CharField(max_length=150, blank=True, default="")
    note = models.TextField(blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(
                fields=["ticket", "created_at"],
                name="idx_activity_ticket_created",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.ticket.ticket_code} [{self.action_type}] {self.actor_label}"


class NotificationDelivery(models.Model):
    idempotency_key = models.CharField(max_length=128, unique=True)
    ticket = models.ForeignKey(
        Ticket,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    activity = models.ForeignKey(
        TicketActivity,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="notifications",
    )
    event_type = models.CharField(max_length=64)
    recipient_user = models.ForeignKey(
        User,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="received_notifications",
    )
    status = models.CharField(
        max_length=16,
        choices=NotificationStatus.choices,
        default=NotificationStatus.PENDING,
    )
    attempts = models.PositiveIntegerField(default=0)
    last_error = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["ticket", "status"],
                name="idx_notif_ticket_status",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.idempotency_key} ({self.status})"
