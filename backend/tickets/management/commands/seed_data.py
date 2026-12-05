import os
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from tickets.models import (
    ActivityActionType,
    ActivityCategory,
    AssessmentOutcome,
    Client,
    ClientOffice,
    Department,
    IssueType,
    NotificationDelivery,
    NotificationStatus,
    Property,
    Ticket,
    TicketActivity,
    TicketStatus,
    User,
    UserRole,
)


class Command(BaseCommand):
    help = "Seed realistic organizational hierarchy, demo accounts, and paginated sample tickets."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Clear existing tickets and re-seed sample tickets.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        demo_password = os.environ.get("DEMO_ACCOUNT_PASSWORD", "DemoPass@123")

        if options["reset"]:
            NotificationDelivery.objects.all().delete()
            TicketActivity.objects.all().delete()
            Ticket.objects.all().delete()
            self.stdout.write(self.style.WARNING("Cleared existing ticket records."))

        # 1. Departments
        tech_dept, _ = Department.objects.get_or_create(
            code="TECH", defaults={"name": "Technical"}
        )
        it_dept, _ = Department.objects.get_or_create(code="IT", defaults={"name": "IT"})
        hk_dept, _ = Department.objects.get_or_create(
            code="HK", defaults={"name": "Housekeeping"}
        )

        # 2. Clients
        harness_client, _ = Client.objects.get_or_create(name="Harness")
        acme_client, _ = Client.objects.get_or_create(name="Acme Tech")
        finstack_client, _ = Client.objects.get_or_create(name="FinStack")

        # 3. Users
        def upsert_user(username, first_name, last_name, role, display_title, department=None, client=None):
            user, created = User.objects.get_or_create(
                username=username,
                defaults={
                    "first_name": first_name,
                    "last_name": last_name,
                    "role": role,
                    "display_title": display_title,
                    "department": department,
                    "client": client,
                },
            )
            user.first_name = first_name
            user.last_name = last_name
            user.role = role
            user.display_title = display_title
            user.department = department
            user.client = client
            user.set_password(demo_password)
            user.save()
            return user

        chaitanya = upsert_user(
            "chaitanya", "Chaitanya", "M", UserRole.CLIENT_POC, "Client POC", client=harness_client
        )
        priya = upsert_user(
            "priya", "Priya", "Sharma", UserRole.CLIENT_POC, "Client POC", client=acme_client
        )
        rohan = upsert_user(
            "rohan", "Rohan", "Verma", UserRole.CLIENT_POC, "Client POC", client=finstack_client
        )

        chandan = upsert_user(
            "chandan", "Chandan", "S", UserRole.FACILITY_MANAGER, "Facility Manager"
        )
        sneha = upsert_user(
            "sneha", "Sneha", "Rao", UserRole.FACILITY_MANAGER, "Facility Manager"
        )

        dhananjaya = upsert_user(
            "dhananjaya",
            "Dhananjaya",
            "Murthy",
            UserRole.DEPT_POC,
            "Technical Manager",
            department=tech_dept,
        )
        abdul = upsert_user(
            "abdul", "Abdul", "Rahman", UserRole.DEPT_POC, "IT Manager", department=it_dept
        )
        meera = upsert_user(
            "meera", "Meera", "Nair", UserRole.DEPT_POC, "Housekeeping Manager", department=hk_dept
        )

        tech_dept.poc = dhananjaya
        tech_dept.save(update_fields=["poc"])
        it_dept.poc = abdul
        it_dept.save(update_fields=["poc"])
        hk_dept.poc = meera
        hk_dept.save(update_fields=["poc"])

        prakash = upsert_user(
            "prakash", "Prakash", "Kumar", UserRole.WORKER, "Technician", department=tech_dept
        )
        vikram = upsert_user(
            "vikram", "Vikram", "Singh", UserRole.WORKER, "Senior Technician", department=tech_dept
        )
        karthik = upsert_user(
            "karthik", "Karthik", "Raj", UserRole.WORKER, "IT Technician", department=it_dept
        )
        suresh = upsert_user(
            "suresh", "Suresh", "Babu", UserRole.WORKER, "Facility Attendant", department=hk_dept
        )

        # 4. Properties & Client Offices
        prop_indira, _ = Property.objects.get_or_create(
            name="UrbanVault Indiranagar",
            defaults={"city": "Bengaluru", "facility_manager": chandan},
        )
        prop_kora, _ = Property.objects.get_or_create(
            name="UrbanVault Koramangala",
            defaults={"city": "Bengaluru", "facility_manager": sneha},
        )

        harness_office, _ = ClientOffice.objects.get_or_create(
            client=harness_client,
            name="Harness-1317",
            defaults={"property": prop_indira, "floors": ["1F", "2F", "3F"]},
        )
        acme_office, _ = ClientOffice.objects.get_or_create(
            client=acme_client,
            name="Acme-204",
            defaults={"property": prop_indira, "floors": ["4F"]},
        )
        finstack_office, _ = ClientOffice.objects.get_or_create(
            client=finstack_client,
            name="FinStack-501",
            defaults={"property": prop_kora, "floors": ["5F", "6F"]},
        )

        # 5. Issue Types
        issue_specs = [
            ("AC not cooling", tech_dept, True),
            ("Internet not working", it_dept, True),
            ("Pantry not cleaned", hk_dept, True),
            ("Lights flickering", tech_dept, True),
            ("Water leakage in washroom", tech_dept, False),
            ("Electrical socket sparking", tech_dept, False),
            ("Wi-Fi intermittent on floor", it_dept, False),
            ("Conference room AV issue", it_dept, False),
            ("Restroom supplies empty", hk_dept, False),
        ]
        issue_map = {}
        for name, dept, quick in issue_specs:
            obj, _ = IssueType.objects.update_or_create(
                name=name,
                defaults={"department": dept, "is_default_quick_issue": quick},
            )
            issue_map[name] = obj

        if Ticket.objects.exists():
            self.stdout.write(
                self.style.SUCCESS("Tickets already seeded (use --reset to re-seed tickets).")
            )
            return

        now = timezone.now()
        sample_tickets = [
            {
                "code": "#TKT-1042",
                "issue": "AC not cooling",
                "office": harness_office,
                "floors": ["2F", "3F"],
                "desc": (
                    "The air conditioning units on floors 2 and 3 have stopped cooling effectively "
                    "since this morning. Multiple clients are complaining about uncomfortable "
                    "temperatures. Clients on Floor 3 (server room side cabin) are affected most severely."
                ),
                "status": TicketStatus.PENDING_ASSIGNMENT,
                "creator": chaitanya,
                "worker": None,
                "outcome": "",
                "hours_ago": 2,
                "comment": None,
            },
            {
                "code": "#TKT-1041",
                "issue": "Internet not working",
                "office": harness_office,
                "floors": ["2F"],
                "desc": "Primary fiber link dropped intermittently in bay B2.",
                "status": TicketStatus.PENDING_ASSESSMENT,
                "creator": chandan,
                "worker": karthik,
                "outcome": "",
                "hours_ago": 5,
                "comment": None,
            },
            {
                "code": "#TKT-1040",
                "issue": "Lights flickering",
                "office": harness_office,
                "floors": ["1F", "3F"],
                "desc": "LED panels near the reception and meeting pod 3A are flickering.",
                "status": TicketStatus.PENDING_POC_REVIEW,
                "creator": chaitanya,
                "worker": prakash,
                "outcome": AssessmentOutcome.FULLY_RESOLVED,
                "hours_ago": 9,
                "comment": "Replaced faulty LED driver in Pod 3A and tightened loose neutral connection.",
            },
            {
                "code": "#TKT-1039",
                "issue": "Pantry not cleaned",
                "office": harness_office,
                "floors": ["2F"],
                "desc": "Coffee machine spill and overflow bin near 2F pantry.",
                "status": TicketStatus.PENDING_ASSIGNMENT,
                "creator": chaitanya,
                "worker": None,
                "outcome": "",
                "hours_ago": 14,
                "comment": None,
            },
            {
                "code": "#TKT-1038",
                "issue": "AC not cooling",
                "office": acme_office,
                "floors": ["4F"],
                "desc": "Conference room 4B thermostat stuck at 26C.",
                "status": TicketStatus.PENDING_ASSESSMENT,
                "creator": priya,
                "worker": prakash,
                "outcome": "",
                "hours_ago": 20,
                "comment": None,
            },
            {
                "code": "#TKT-1037",
                "issue": "Wi-Fi intermittent on floor",
                "office": finstack_office,
                "floors": ["5F", "6F"],
                "desc": "Packet loss on guest and corporate SSID on 5F and 6F.",
                "status": TicketStatus.PENDING_ASSIGNMENT,
                "creator": sneha,
                "worker": None,
                "outcome": "",
                "hours_ago": 26,
                "comment": None,
            },
            {
                "code": "#TKT-1036",
                "issue": "Water leakage in washroom",
                "office": harness_office,
                "floors": ["1F"],
                "desc": "Slow leak under sink #2 in the 1F east washroom.",
                "status": TicketStatus.PENDING_ASSESSMENT,
                "creator": chaitanya,
                "worker": vikram,
                "outcome": "",
                "hours_ago": 32,
                "comment": None,
            },
            {
                "code": "#TKT-1035",
                "issue": "Conference room AV issue",
                "office": acme_office,
                "floors": ["4F"],
                "desc": "HDMI wall plate not detecting laptops in Boardroom 4A.",
                "status": TicketStatus.PENDING_POC_REVIEW,
                "creator": priya,
                "worker": karthik,
                "outcome": AssessmentOutcome.PARTIALLY_RESOLVED,
                "hours_ago": 40,
                "comment": "Replaced HDMI cable; wall plate port needs electrical inspection.",
            },
            {
                "code": "#TKT-1034",
                "issue": "Electrical socket sparking",
                "office": finstack_office,
                "floors": ["6F"],
                "desc": "Workstation bay 6C floor box outlet tripped twice.",
                "status": TicketStatus.PENDING_ASSESSMENT,
                "creator": rohan,
                "worker": prakash,
                "outcome": "",
                "hours_ago": 48,
                "comment": None,
            },
            {
                "code": "#TKT-1033",
                "issue": "Restroom supplies empty",
                "office": finstack_office,
                "floors": ["5F"],
                "desc": "Paper towels and sanitizer dispenser empty on 5F.",
                "status": TicketStatus.PENDING_POC_REVIEW,
                "creator": rohan,
                "worker": suresh,
                "outcome": AssessmentOutcome.FULLY_RESOLVED,
                "hours_ago": 56,
                "comment": "Restocked all dispensers on 5F and 6F.",
            },
            {
                "code": "#TKT-1032",
                "issue": "AC not cooling",
                "office": harness_office,
                "floors": ["3F"],
                "desc": "Server side cabin warm during afternoon peak.",
                "status": TicketStatus.PENDING_ASSIGNMENT,
                "creator": chaitanya,
                "worker": None,
                "outcome": "",
                "hours_ago": 64,
                "comment": None,
            },
            {
                "code": "#TKT-1031",
                "issue": "Lights flickering",
                "office": finstack_office,
                "floors": ["5F"],
                "desc": "Corridor light near elevator lobby blinking continuously.",
                "status": TicketStatus.PENDING_ASSIGNMENT,
                "creator": sneha,
                "worker": None,
                "outcome": "",
                "hours_ago": 72,
                "comment": None,
            },
            # Closed / Resolved tickets
            {
                "code": "#TKT-1030",
                "issue": "Internet not working",
                "office": harness_office,
                "floors": ["1F"],
                "desc": "LAN drops in 1F onboarding area.",
                "status": TicketStatus.RESOLVED,
                "creator": chaitanya,
                "worker": karthik,
                "outcome": AssessmentOutcome.FULLY_RESOLVED,
                "hours_ago": 96,
                "comment": "Swapped faulty patch panel port.",
            },
            {
                "code": "#TKT-1029",
                "issue": "Pantry not cleaned",
                "office": acme_office,
                "floors": ["4F"],
                "desc": "Deep cleaning requested after client townhall.",
                "status": TicketStatus.RESOLVED,
                "creator": priya,
                "worker": suresh,
                "outcome": AssessmentOutcome.FULLY_RESOLVED,
                "hours_ago": 120,
                "comment": "Completed deep cleaning and sanitization.",
            },
            {
                "code": "#TKT-1028",
                "issue": "AC not cooling",
                "office": finstack_office,
                "floors": ["6F"],
                "desc": "Chiller valve issue in 6F executive suite.",
                "status": TicketStatus.RESOLVED,
                "creator": rohan,
                "worker": prakash,
                "outcome": AssessmentOutcome.FULLY_RESOLVED,
                "hours_ago": 144,
                "comment": "Cleaned filter and reset VRF controller.",
            },
            {
                "code": "#TKT-1027",
                "issue": "Water leakage in washroom",
                "office": harness_office,
                "floors": ["2F"],
                "desc": "Flush valve running continuously in 2F washroom.",
                "status": TicketStatus.RESOLVED,
                "creator": chaitanya,
                "worker": vikram,
                "outcome": AssessmentOutcome.FULLY_RESOLVED,
                "hours_ago": 168,
                "comment": "Replaced flush diaphragm.",
            },
        ]

        for item in sample_tickets:
            issue_type = issue_map[item["issue"]]
            dept = issue_type.department
            office = item["office"]
            fm = office.property.facility_manager
            created_at = now - timedelta(hours=item["hours_ago"])
            resolved_at = created_at + timedelta(hours=4) if item["status"] == TicketStatus.RESOLVED else None

            ticket = Ticket.objects.create(
                ticket_code=item["code"],
                issue_type=issue_type,
                issue_title=item["issue"],
                description=item["desc"],
                client_office=office,
                selected_floors=item["floors"],
                status=item["status"],
                assessment_outcome=item["outcome"],
                concerned_department=dept,
                concerned_facility_manager=fm,
                assigned_dept_poc=dept.poc,
                assigned_worker=item["worker"],
                created_by=item["creator"],
                created_at=created_at,
                resolved_at=resolved_at,
            )

            TicketActivity.objects.create(
                ticket=ticket,
                actor=item["creator"],
                actor_label=item["creator"].formatted_label,
                actor_initials=item["creator"].initials,
                category=ActivityCategory.ACTION,
                action_type=ActivityActionType.CREATED,
                summary="created the ticket.",
                created_at=created_at,
            )
            a2 = TicketActivity.objects.create(
                ticket=ticket,
                actor=None,
                actor_label="System",
                actor_initials="S",
                category=ActivityCategory.ACTION,
                action_type=ActivityActionType.AUTO_ASSIGNED,
                summary="auto-assigned the ticket.",
                from_value="Unassigned",
                to_value=dept.poc.formatted_label,
                created_at=created_at + timedelta(seconds=1),
            )
            NotificationDelivery.objects.create(
                idempotency_key=f"ticket:{ticket.id}:activity:{a2.id}:TICKET_CREATED_AUTO_ASSIGNED",
                ticket=ticket,
                activity=a2,
                event_type="TICKET_CREATED_AUTO_ASSIGNED",
                recipient_user=dept.poc,
                status=NotificationStatus.SENT,
                attempts=1,
                processed_at=created_at + timedelta(seconds=2),
            )

            if item["worker"] is not None:
                assign_ts = created_at + timedelta(minutes=35)
                TicketActivity.objects.create(
                    ticket=ticket,
                    actor=dept.poc,
                    actor_label=dept.poc.formatted_label,
                    actor_initials=dept.poc.initials,
                    category=ActivityCategory.ACTION,
                    action_type=ActivityActionType.WORKER_ASSIGNED,
                    summary="assigned technician.",
                    from_value="Unassigned",
                    to_value=item["worker"].formatted_label,
                    created_at=assign_ts,
                )

            if item["status"] in (TicketStatus.PENDING_POC_REVIEW, TicketStatus.RESOLVED):
                assess_ts = created_at + timedelta(hours=2)
                TicketActivity.objects.create(
                    ticket=ticket,
                    actor=item["worker"],
                    actor_label=item["worker"].formatted_label,
                    actor_initials=item["worker"].initials,
                    category=ActivityCategory.ACTION,
                    action_type=ActivityActionType.STATUS_CHANGED,
                    summary="changed status of the ticket.",
                    from_value="Open",
                    to_value="Technician Closed",
                    note=item["comment"] or "",
                    metadata={"outcome": item["outcome"]},
                    created_at=assess_ts,
                )

            if item["status"] == TicketStatus.RESOLVED:
                TicketActivity.objects.create(
                    ticket=ticket,
                    actor=office.client.pocs.first(),
                    actor_label=office.client.pocs.first().formatted_label,
                    actor_initials=office.client.pocs.first().initials,
                    category=ActivityCategory.ACTION,
                    action_type=ActivityActionType.RESOLVED,
                    summary="marked the ticket as resolved.",
                    from_value="Pending Department POC Review",
                    to_value="Resolved",
                    created_at=resolved_at,
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {User.objects.count()} users, {ClientOffice.objects.count()} offices, "
                f"and {Ticket.objects.count()} tickets."
            )
        )
