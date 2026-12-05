from rest_framework import serializers

from .models import (
    AssessmentOutcome,
    Client,
    ClientOffice,
    Department,
    IssueType,
    NotificationDelivery,
    Ticket,
    TicketActivity,
    User,
    UserRole,
)
from .permissions import can_user_create_ticket, get_available_actions


class UserSummarySerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    formatted_label = serializers.CharField(read_only=True)
    initials = serializers.CharField(read_only=True)
    role_label = serializers.CharField(source="get_role_display", read_only=True)
    department_id = serializers.IntegerField(read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True, default=None)
    client_id = serializers.IntegerField(read_only=True)
    client_name = serializers.CharField(source="client.name", read_only=True, default=None)
    can_create_ticket = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "full_name",
            "display_title",
            "formatted_label",
            "initials",
            "role",
            "role_label",
            "department_id",
            "department_name",
            "client_id",
            "client_name",
            "can_create_ticket",
        ]

    def get_can_create_ticket(self, obj: User) -> bool:
        return can_user_create_ticket(obj)


class DemoAccountSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    formatted_label = serializers.CharField(read_only=True)
    initials = serializers.CharField(read_only=True)
    role_label = serializers.CharField(source="get_role_display", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True, default=None)
    client_name = serializers.CharField(source="client.name", read_only=True, default=None)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "full_name",
            "formatted_label",
            "initials",
            "role",
            "role_label",
            "department_name",
            "client_name",
        ]


class DepartmentSerializer(serializers.ModelSerializer):
    poc_id = serializers.IntegerField(read_only=True)
    poc_label = serializers.CharField(source="poc.formatted_label", read_only=True, default=None)

    class Meta:
        model = Department
        fields = ["id", "name", "code", "poc_id", "poc_label"]


class ClientOfficeSerializer(serializers.ModelSerializer):
    client_id = serializers.IntegerField(read_only=True)
    client_name = serializers.CharField(source="client.name", read_only=True)
    property_id = serializers.IntegerField(read_only=True)
    property_name = serializers.CharField(source="property.name", read_only=True)
    facility_manager_id = serializers.IntegerField(
        source="property.facility_manager_id", read_only=True
    )
    facility_manager_label = serializers.CharField(
        source="property.facility_manager.formatted_label", read_only=True
    )
    has_multiple_floors = serializers.BooleanField(read_only=True)

    class Meta:
        model = ClientOffice
        fields = [
            "id",
            "name",
            "client_id",
            "client_name",
            "property_id",
            "property_name",
            "facility_manager_id",
            "facility_manager_label",
            "floors",
            "has_multiple_floors",
        ]


class IssueTypeSerializer(serializers.ModelSerializer):
    department_id = serializers.IntegerField(read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)

    class Meta:
        model = IssueType
        fields = ["id", "name", "department_id", "department_name", "is_default_quick_issue"]


class TicketActivitySerializer(serializers.ModelSerializer):
    class Meta:
        model = TicketActivity
        fields = [
            "id",
            "actor_id",
            "actor_label",
            "actor_initials",
            "category",
            "action_type",
            "summary",
            "from_value",
            "to_value",
            "note",
            "metadata",
            "created_at",
        ]


class NotificationDeliverySerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationDelivery
        fields = [
            "id",
            "event_type",
            "status",
            "attempts",
            "created_at",
            "processed_at",
        ]


class TicketListSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    is_closed = serializers.BooleanField(read_only=True)
    client_id = serializers.IntegerField(source="client_office.client_id", read_only=True)
    client_name = serializers.CharField(source="client_office.client.name", read_only=True)
    client_office_name = serializers.CharField(source="client_office.name", read_only=True)
    office_floors_display = serializers.CharField(read_only=True)
    concerned_department_id = serializers.IntegerField(read_only=True)
    concerned_department_name = serializers.CharField(
        source="concerned_department.name", read_only=True
    )
    concerned_facility_manager_id = serializers.IntegerField(read_only=True)
    concerned_facility_manager_label = serializers.CharField(
        source="concerned_facility_manager.formatted_label", read_only=True
    )
    created_by_label = serializers.CharField(source="created_by.formatted_label", read_only=True)
    assigned_dept_poc_label = serializers.CharField(
        source="assigned_dept_poc.formatted_label", read_only=True
    )
    assigned_worker_label = serializers.CharField(
        source="assigned_worker.formatted_label", read_only=True, default=None
    )
    current_assignees = serializers.SerializerMethodField()

    class Meta:
        model = Ticket
        fields = [
            "id",
            "ticket_code",
            "issue_title",
            "status",
            "status_label",
            "is_closed",
            "client_id",
            "client_name",
            "client_office_name",
            "selected_floors",
            "office_floors_display",
            "concerned_department_id",
            "concerned_department_name",
            "concerned_facility_manager_id",
            "concerned_facility_manager_label",
            "created_by_label",
            "assigned_dept_poc_label",
            "assigned_worker_label",
            "current_assignees",
            "created_at",
            "updated_at",
            "resolved_at",
        ]

    def get_current_assignees(self, obj: Ticket) -> list[str]:
        assignees = [obj.assigned_dept_poc.formatted_label]
        if obj.assigned_worker:
            assignees.append(obj.assigned_worker.formatted_label)
        return assignees


class TicketDetailSerializer(TicketListSerializer):
    activities = TicketActivitySerializer(many=True, read_only=True)
    notifications = NotificationDeliverySerializer(many=True, read_only=True)
    available_actions = serializers.SerializerMethodField()
    assessment_outcome_label = serializers.CharField(
        source="get_assessment_outcome_display", read_only=True
    )
    property_name = serializers.CharField(source="client_office.property.name", read_only=True)

    class Meta(TicketListSerializer.Meta):
        fields = TicketListSerializer.Meta.fields + [
            "description",
            "property_name",
            "assessment_outcome",
            "assessment_outcome_label",
            "available_actions",
            "activities",
            "notifications",
        ]

    def get_available_actions(self, obj: Ticket) -> list[str]:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return []
        return get_available_actions(request.user, obj)


class CreateTicketSerializer(serializers.Serializer):
    client_office_id = serializers.PrimaryKeyRelatedField(
        queryset=ClientOffice.objects.select_related("client", "property", "property__facility_manager"),
        source="client_office",
        required=False,
    )
    issue_type_id = serializers.PrimaryKeyRelatedField(
        queryset=IssueType.objects.select_related("department", "department__poc"),
        source="issue_type",
        required=False,
        allow_null=True,
    )
    issue_title = serializers.CharField(max_length=255, required=False, allow_blank=True)
    department_id = serializers.PrimaryKeyRelatedField(
        queryset=Department.objects.select_related("poc"),
        source="department_override",
        required=False,
        allow_null=True,
    )
    selected_floors = serializers.ListField(
        child=serializers.CharField(max_length=32),
        required=False,
        default=list,
    )
    description = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs):
        request = self.context["request"]
        user: User = request.user

        client_office = attrs.get("client_office")
        if client_office is None:
            if user.role == UserRole.CLIENT_POC and user.client_id:
                client_office = ClientOffice.objects.select_related(
                    "client", "property", "property__facility_manager"
                ).filter(client_id=user.client_id).first()
            if client_office is None:
                raise serializers.ValidationError(
                    {"client_office_id": ["Please select a Client Office."]}
                )
            attrs["client_office"] = client_office

        issue_type = attrs.get("issue_type")
        issue_title = (attrs.get("issue_title") or "").strip()

        if issue_type is None and not issue_title:
            raise serializers.ValidationError(
                {"issue_title": ["Please select or enter an issue."]}
            )

        if issue_type is None and issue_title:
            matched = IssueType.objects.select_related("department", "department__poc").filter(
                name__iexact=issue_title
            ).first()
            if matched:
                attrs["issue_type"] = matched
                attrs["issue_title"] = matched.name
            else:
                attrs["issue_title"] = issue_title
        elif issue_type is not None:
            attrs["issue_title"] = issue_title or issue_type.name

        return attrs


class AssignWorkerSerializer(serializers.Serializer):
    worker_id = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.select_related("department"),
        source="worker",
    )


class ChangeDepartmentSerializer(serializers.Serializer):
    department_id = serializers.PrimaryKeyRelatedField(
        queryset=Department.objects.select_related("poc"),
        source="department",
    )
    forwarding_note = serializers.CharField(max_length=1000)


class SubmitAssessmentSerializer(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=AssessmentOutcome.choices)
    comment = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")


class CreateCommentSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=1500)


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)
