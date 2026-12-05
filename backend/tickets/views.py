import logging

from django.contrib.auth import authenticate
from django.db.models import Count, Prefetch, Q
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken

from .models import (
    Client,
    ClientOffice,
    Department,
    IssueType,
    OPEN_TICKET_STATUSES,
    Ticket,
    TicketActivity,
    TicketStatus,
    User,
    UserRole,
)
from .permissions import CanCreateTicketPermission, get_visible_tickets_queryset
from .serializers import (
    AssignWorkerSerializer,
    ChangeDepartmentSerializer,
    ClientOfficeSerializer,
    CreateCommentSerializer,
    CreateTicketSerializer,
    DemoAccountSerializer,
    DepartmentSerializer,
    IssueTypeSerializer,
    LoginSerializer,
    SubmitAssessmentSerializer,
    TicketDetailSerializer,
    TicketListSerializer,
    UserSummarySerializer,
)
from .services import (
    add_ticket_comment,
    assign_worker_to_ticket,
    change_ticket_department,
    create_ticket_with_audit,
    mark_ticket_resolved,
    submit_worker_assessment,
)

logger = logging.getLogger("tickets")


@api_view(["POST"])
@permission_classes([AllowAny])
def login_view(request):
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    user = authenticate(
        request=request,
        username=serializer.validated_data["username"],
        password=serializer.validated_data["password"],
    )
    if user is None or not user.is_active:
        logger.warning("Failed login attempt username=%s", serializer.validated_data["username"])
        return Response(
            {
                "error": {
                    "code": "invalid_credentials",
                    "message": "Invalid username or password.",
                    "details": {},
                }
            },
            status=status.HTTP_401_UNAUTHORIZED,
        )

    refresh = RefreshToken.for_user(user)
    logger.info("User logged in user_id=%s role=%s", user.id, user.role)
    return Response(
        {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": UserSummarySerializer(user).data,
        }
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def current_user_view(request):
    return Response(UserSummarySerializer(request.user).data)


@api_view(["GET"])
@permission_classes([AllowAny])
def demo_accounts_view(_request):
    users = User.objects.select_related("department", "client").filter(is_active=True, is_superuser=False)
    role_order = {
        UserRole.CLIENT_POC: 0,
        UserRole.FACILITY_MANAGER: 1,
        UserRole.DEPT_POC: 2,
        UserRole.WORKER: 3,
    }
    ordered = sorted(users, key=lambda u: (role_order.get(u.role, 99), u.id))
    return Response({"accounts": DemoAccountSerializer(ordered, many=True).data})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def ticket_meta_view(request):
    user: User = request.user

    if user.role == UserRole.CLIENT_POC and user.client_id:
        creatable_offices = ClientOffice.objects.select_related(
            "client", "property", "property__facility_manager"
        ).filter(client_id=user.client_id)
    elif user.role == UserRole.FACILITY_MANAGER:
        creatable_offices = ClientOffice.objects.select_related(
            "client", "property", "property__facility_manager"
        ).filter(property__facility_manager=user)
    elif user.role == UserRole.DEPT_POC:
        creatable_offices = ClientOffice.objects.select_related(
            "client", "property", "property__facility_manager"
        ).all()
    else:
        creatable_offices = ClientOffice.objects.none()

    issue_types = IssueType.objects.select_related("department").all()
    default_quick = list(
        issue_types.filter(is_default_quick_issue=True).values_list("name", flat=True)[:4]
    )

    quick_issues_by_client: dict[str, list[str]] = {}
    for client in Client.objects.all():
        top_titles = list(
            Ticket.objects.filter(client_office__client=client)
            .values("issue_title")
            .annotate(freq=Count("id"))
            .order_by("-freq", "issue_title")
            .values_list("issue_title", flat=True)[:4]
        )
        merged = list(dict.fromkeys(top_titles + default_quick))[:4]
        quick_issues_by_client[str(client.id)] = merged

    departments = Department.objects.select_related("poc").all()
    clients = Client.objects.all()
    facility_managers = User.objects.filter(role=UserRole.FACILITY_MANAGER, is_active=True)
    workers = User.objects.select_related("department").filter(
        role=UserRole.WORKER, is_active=True
    )

    return Response(
        {
            "creatable_offices": ClientOfficeSerializer(creatable_offices, many=True).data,
            "issue_types": IssueTypeSerializer(issue_types, many=True).data,
            "quick_issues_by_client": quick_issues_by_client,
            "default_quick_issues": default_quick,
            "departments": DepartmentSerializer(departments, many=True).data,
            "clients": [{"id": c.id, "name": c.name} for c in clients],
            "facility_managers": [
                {"id": fm.id, "label": fm.formatted_label} for fm in facility_managers
            ],
            "workers": [
                {
                    "id": w.id,
                    "label": w.formatted_label,
                    "department_id": w.department_id,
                    "department_name": w.department.name if w.department else None,
                }
                for w in workers
            ],
            "statuses": [
                {"value": choice.value, "label": choice.label}
                for choice in TicketStatus
            ],
        }
    )


class TicketViewSet(viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated, CanCreateTicketPermission]
    serializer_class = TicketListSerializer

    def get_queryset(self):
        qs = get_visible_tickets_queryset(self.request.user)
        if self.action == "retrieve" or self.detail:
            qs = qs.prefetch_related(
                Prefetch(
                    "activities",
                    queryset=TicketActivity.objects.select_related("actor").order_by(
                        "created_at", "id"
                    ),
                ),
                "notifications",
            )
        return qs

    def _apply_filters(self, queryset, exclude_tab: bool = False):
        params = self.request.query_params

        if not exclude_tab:
            tab = params.get("tab", "open").lower()
            if tab == "closed":
                queryset = queryset.filter(status=TicketStatus.RESOLVED)
            elif tab == "open":
                queryset = queryset.filter(status__in=OPEN_TICKET_STATUSES)

        search = (params.get("search") or "").strip()
        if search:
            queryset = queryset.filter(
                Q(issue_title__icontains=search) | Q(ticket_code__icontains=search)
            )

        client_id = params.get("client_id")
        if client_id:
            queryset = queryset.filter(client_office__client_id=client_id)

        department_id = params.get("department_id")
        if department_id:
            queryset = queryset.filter(concerned_department_id=department_id)

        facility_manager_id = params.get("facility_manager_id")
        if facility_manager_id:
            queryset = queryset.filter(concerned_facility_manager_id=facility_manager_id)

        ticket_status = params.get("status")
        if ticket_status:
            queryset = queryset.filter(status=ticket_status)

        sort = params.get("sort", "newest").lower()
        if sort == "oldest":
            queryset = queryset.order_by("created_at", "id")
        else:
            queryset = queryset.order_by("-created_at", "-id")

        return queryset

    def list(self, request):
        base_visible = self.get_queryset()
        filtered_no_tab = self._apply_filters(base_visible, exclude_tab=True)
        open_count = filtered_no_tab.filter(status__in=OPEN_TICKET_STATUSES).count()
        closed_count = filtered_no_tab.filter(status=TicketStatus.RESOLVED).count()

        queryset = self._apply_filters(base_visible, exclude_tab=False)
        page = self.paginate_queryset(queryset)
        serializer = TicketListSerializer(page, many=True)
        paginated = self.get_paginated_response(serializer.data)
        paginated.data["open_count"] = open_count
        paginated.data["closed_count"] = closed_count
        return paginated

    def create(self, request):
        serializer = CreateTicketSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)

        ticket = create_ticket_with_audit(
            actor=request.user,
            client_office=serializer.validated_data["client_office"],
            issue_type=serializer.validated_data.get("issue_type"),
            issue_title=serializer.validated_data["issue_title"],
            selected_floors=serializer.validated_data.get("selected_floors", []),
            description=serializer.validated_data.get("description", ""),
            department_override=serializer.validated_data.get("department_override"),
        )
        fresh = self.get_queryset().get(pk=ticket.pk)
        return Response(
            TicketDetailSerializer(fresh, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    def retrieve(self, request, pk=None):
        ticket = self.get_object()
        return Response(TicketDetailSerializer(ticket, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path="assign-worker")
    def assign_worker(self, request, pk=None):
        ticket = self.get_object()
        serializer = AssignWorkerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        assign_worker_to_ticket(
            actor=request.user,
            ticket=ticket,
            worker=serializer.validated_data["worker"],
        )
        fresh = self.get_queryset().get(pk=ticket.pk)
        return Response(TicketDetailSerializer(fresh, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path="change-department")
    def change_department(self, request, pk=None):
        ticket = self.get_object()
        serializer = ChangeDepartmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        change_ticket_department(
            actor=request.user,
            ticket=ticket,
            new_department=serializer.validated_data["department"],
            forwarding_note=serializer.validated_data["forwarding_note"],
        )
        # Fetch from unfiltered base queryset because the actor's department just handed off ownership.
        fresh = (
            Ticket.objects.select_related(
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
            .prefetch_related("activities", "notifications")
            .get(pk=ticket.pk)
        )
        return Response(TicketDetailSerializer(fresh, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path="submit-assessment")
    def submit_assessment(self, request, pk=None):
        ticket = self.get_object()
        serializer = SubmitAssessmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        submit_worker_assessment(
            actor=request.user,
            ticket=ticket,
            outcome=serializer.validated_data["outcome"],
            comment=serializer.validated_data.get("comment", ""),
        )
        fresh = self.get_queryset().get(pk=ticket.pk)
        return Response(TicketDetailSerializer(fresh, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path="resolve")
    def resolve(self, request, pk=None):
        ticket = self.get_object()
        mark_ticket_resolved(actor=request.user, ticket=ticket)
        fresh = self.get_queryset().get(pk=ticket.pk)
        return Response(TicketDetailSerializer(fresh, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path="comments")
    def comments(self, request, pk=None):
        ticket = self.get_object()
        serializer = CreateCommentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        add_ticket_comment(
            actor=request.user,
            ticket=ticket,
            body=serializer.validated_data["body"],
        )
        fresh = self.get_queryset().get(pk=ticket.pk)
        return Response(
            TicketDetailSerializer(fresh, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )
