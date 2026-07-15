from django.urls import path, include
from .views import (
    RegisterView, VerifyOTPView, FollowViewSet,
    FollowRequestViewSet, MessageViewSet, StoryViewSet,
    SearchUserView, CheckAvailabilityView,
    ProfileView, ProfilePictureDeleteView, DeleteAccountView
)
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from rest_framework.routers import DefaultRouter

router = DefaultRouter()
router.register(r'follows', FollowViewSet, basename='follow')
router.register(r'follow-requests', FollowRequestViewSet, basename='followrequest')
router.register(r'messages', MessageViewSet, basename='message')
router.register(r'stories', StoryViewSet, basename='story')

urlpatterns = [
    path('auth/register/', RegisterView.as_view(), name='register'),
    path('auth/verify-otp/', VerifyOTPView.as_view(), name='verify-otp'),
    path('auth/login/', TokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('auth/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('search-users/', SearchUserView.as_view(), name='search-users'),
    path('check-availability/', CheckAvailabilityView.as_view(), name='check-availability'),
    path('profile/', ProfileView.as_view(), name='profile'),
    path('profile/picture/', ProfilePictureDeleteView.as_view(), name='profile-picture-delete'),
    path('profile/delete/', DeleteAccountView.as_view(), name='delete-account'),
    path('', include(router.urls)),
]
