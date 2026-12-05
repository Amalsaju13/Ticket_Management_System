from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    TicketViewSet,
    current_user_view,
    demo_accounts_view,
    login_view,
    ticket_meta_view,
)

router = DefaultRouter()
router.register(r"tickets", TicketViewSet, basename="ticket")

urlpatterns = [
    path("auth/login/", login_view, name="auth-login"),
    path("auth/token/refresh/", TokenRefreshView.as_view(), name="auth-refresh"),
    path("auth/me/", current_user_view, name="auth-me"),
    path("auth/demo-accounts/", demo_accounts_view, name="auth-demo-accounts"),
    path("tickets/meta/", ticket_meta_view, name="ticket-meta"),
    path("", include(router.urls)),
]
