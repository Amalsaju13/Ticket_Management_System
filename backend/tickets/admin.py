from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import (
    Client,
    ClientOffice,
    Department,
    IssueType,
    NotificationDelivery,
    Property,
    Ticket,
    TicketActivity,
    User,
)


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "full_name", "role", "display_title", "department", "client")
    list_filter = ("role", "department", "client")
    fieldsets = BaseUserAdmin.fieldsets + (
        ("Domain Role", {"fields": ("role", "display_title", "department", "client")}),
    )


admin.site.register(Department)
admin.site.register(Property)
admin.site.register(Client)
admin.site.register(ClientOffice)
admin.site.register(IssueType)
admin.site.register(Ticket)
admin.site.register(TicketActivity)
admin.site.register(NotificationDelivery)
