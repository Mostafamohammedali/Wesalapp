import os
import uuid
import secrets
import threading
import logging
from rest_framework import viewsets, status, generics, mixins
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from django.contrib.auth import authenticate, get_user_model
from django.core.mail import send_mail
from django.conf import settings
from django.db.models import Q
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from rest_framework_simplejwt.tokens import RefreshToken
from .models import ReservedUsername, OTPVerification, PendingRegistration, Follow, FollowRequest, Message, Story
from .serializers import (
    UserSerializer, RegisterSerializer, OTPSerializer,
    FollowSerializer, FollowRequestSerializer, MessageSerializer, StorySerializer
)

logger = logging.getLogger(__name__)

User = get_user_model()


class CustomLoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        login = request.data.get('email', '').strip()
        password = request.data.get('password', '')

        if not login or not password:
            return Response({"error": "Please provide email/username and password."}, status=status.HTTP_400_BAD_REQUEST)

        user = None
        if '@' in login:
            try:
                user = User.objects.get(email=login)
            except User.DoesNotExist:
                pass
        else:
            try:
                user = User.objects.get(username=login)
            except User.DoesNotExist:
                pass

        if user is None:
            return Response({"error": "Invalid credentials."}, status=status.HTTP_401_UNAUTHORIZED)

        if not user.is_active:
            return Response({"error": "Account not verified. Please verify your email first."}, status=status.HTTP_403_FORBIDDEN)

        authenticated = authenticate(username=user.email, password=password)
        if authenticated is None:
            return Response({"error": "Invalid credentials."}, status=status.HTTP_401_UNAUTHORIZED)

        refresh = RefreshToken.for_user(user)
        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
        })




class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        if serializer.is_valid():
            username = serializer.validated_data['username']
            email = serializer.validated_data['email']
            password = serializer.validated_data['password']

            if ReservedUsername.objects.filter(username=username).exists():
                return Response({"error": "Username is already taken or reserved forever."}, status=status.HTTP_400_BAD_REQUEST)

            if User.objects.filter(username=username).exists():
                return Response({"error": "This username is already taken."}, status=status.HTTP_400_BAD_REQUEST)

            if User.objects.filter(email=email).exists():
                return Response({"error": "An account with this email already exists."}, status=status.HTTP_400_BAD_REQUEST)

            otp_code = ''.join(secrets.choice('0123456789') for _ in range(6))

            PendingRegistration.objects.update_or_create(
                email=email,
                defaults={
                    'username': username,
                    'password_hash': password,
                    'otp_code': otp_code,
                }
            )

            def send_otp_email():
                try:
                    send_mail(
                        'Your Verification Code',
                        f'Your OTP code is {otp_code}',
                        settings.DEFAULT_FROM_EMAIL,
                        [email],
                        fail_silently=True,
                    )
                except Exception as e:
                    logger.error(f"Email send failed for {email}")

            threading.Thread(target=send_otp_email, daemon=True).start()

            return Response({"message": "Please check your email for the verification code."}, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

class VerifyOTPView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = OTPSerializer(data=request.data)
        if serializer.is_valid():
            email = serializer.validated_data['email']
            otp_code = serializer.validated_data['otp_code']
            try:
                pending = PendingRegistration.objects.get(email=email, otp_code=otp_code)
                if not pending.is_valid():
                    pending.delete()
                    return Response({"error": "Verification code expired. Please register again."}, status=status.HTTP_400_BAD_REQUEST)

                user = User.objects.create_user(
                    username=pending.username,
                    email=pending.email,
                    password=pending.password_hash,
                    is_active=True,
                )
                pending.delete()
                return Response({"message": "Account verified successfully."}, status=status.HTTP_200_OK)
            except PendingRegistration.DoesNotExist:
                logger.warning(f"OTP verification failed for email")
                return Response({"error": "Invalid email or verification code."}, status=status.HTTP_400_BAD_REQUEST)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

class FollowViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = FollowSerializer

    def get_queryset(self):
        user = self.request.user
        return Follow.objects.filter(Q(follower=user) | Q(following=user))

    def create(self, request, *args, **kwargs):
        following_username = request.data.get('username')
        try:
            following_user = User.objects.get(username=following_username)
            if following_user == request.user:
                return Response({"error": "Cannot follow yourself."}, status=status.HTTP_400_BAD_REQUEST)

            # If a follow request already exists and is pending, do nothing.
            request_obj, created = FollowRequest.objects.get_or_create(
                requester=request.user,
                target=following_user,
                defaults={'status': FollowRequest.STATUS_PENDING}
            )

            if not created and request_obj.status == FollowRequest.STATUS_PENDING:
                return Response({"message": "Follow request already sent."}, status=status.HTTP_200_OK)

            if request_obj.status == FollowRequest.STATUS_ACCEPTED:
                # If accepted, create a follow relationship if not already exists.
                follow, follow_created = Follow.objects.get_or_create(
                    follower=request.user,
                    following=following_user
                )
                if follow_created:
                    return Response(FollowSerializer(follow).data, status=status.HTTP_201_CREATED)
                return Response({"message": "Already following."}, status=status.HTTP_200_OK)

            # Notify target user via WebSocket
            channel_layer = get_channel_layer()
            async_to_sync(channel_layer.group_send)(
                f"user_{following_user.id}",
                {
                    "type": "new_follow_request",
                    "requester_id": str(request.user.id),
                    "requester_username": request.user.username,
                }
            )

            return Response({"message": "Follow request sent."}, status=status.HTTP_201_CREATED)
        except User.DoesNotExist:
            return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)

    @action(detail=False, methods=['post'], url_path='cancel')
    def cancel_request(self, request):
        username = request.data.get('username')
        if not username:
            return Response({"error": "Username is required."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            target_user = User.objects.get(username=username)
        except User.DoesNotExist:
            return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        deleted_count, _ = FollowRequest.objects.filter(
            requester=request.user,
            target=target_user,
            status=FollowRequest.STATUS_PENDING
        ).delete()

        if deleted_count == 0:
            return Response({"error": "No pending request found."}, status=status.HTTP_404_NOT_FOUND)

        channel_layer = get_channel_layer()
        async_to_sync(channel_layer.group_send)(
            f"user_{target_user.id}",
            {
                "type": "follow_request_cancelled",
                "requester_username": request.user.username,
            }
        )
        return Response({"message": "Follow request cancelled."}, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='unfollow')
    def unfollow_user(self, request):
        username = request.data.get('username')
        if not username:
            return Response({"error": "Username is required."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            target_user = User.objects.get(username=username)
        except User.DoesNotExist:
            return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        Follow.objects.filter(follower=request.user, following=target_user).delete()
        Follow.objects.filter(follower=target_user, following=request.user).delete()
        FollowRequest.objects.filter(
            Q(requester=request.user, target=target_user) |
            Q(requester=target_user, target=request.user)
        ).delete()

        channel_layer = get_channel_layer()
        async_to_sync(channel_layer.group_send)(
            f"user_{target_user.id}",
            {
                "type": "unfollowed",
                "unfollower_username": request.user.username,
            }
        )
        return Response({"message": "Unfollowed."}, status=status.HTTP_200_OK)

class FollowRequestViewSet(mixins.ListModelMixin,
                           mixins.UpdateModelMixin,
                           viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = FollowRequestSerializer
    queryset = FollowRequest.objects.all()

    def get_queryset(self):
        request_type = self.request.query_params.get('type')
        if request_type == 'sent':
            return FollowRequest.objects.filter(requester=self.request.user, status=FollowRequest.STATUS_PENDING)
        return FollowRequest.objects.filter(target=self.request.user, status=FollowRequest.STATUS_PENDING)

    def update(self, request, *args, **kwargs):
        return self.partial_update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        action = request.data.get('action')
        follow_request = self.get_object()

        if action == 'accept':
            follow_request.status = FollowRequest.STATUS_ACCEPTED
            follow_request.save()
            Follow.objects.get_or_create(
                follower=follow_request.requester,
                following=follow_request.target
            )
            Follow.objects.get_or_create(
                follower=follow_request.target,
                following=follow_request.requester
            )

            # Notify requester if they are connected via websocket
            channel_layer = get_channel_layer()
            async_to_sync(channel_layer.group_send)(
                f"user_{follow_request.requester.id}",
                {
                    "type": "follow_request_accepted",
                    "friend_id": str(follow_request.target.id),
                    "friend_username": follow_request.target.username,
                }
            )
            return Response(FollowRequestSerializer(follow_request).data)

        if action == 'cancel':
            target_user = follow_request.target
            follow_request.delete()
            channel_layer = get_channel_layer()
            async_to_sync(channel_layer.group_send)(
                f"user_{target_user.id}",
                {
                    "type": "follow_request_cancelled",
                    "requester_username": self.request.user.username,
                }
            )
            return Response({"message": "Follow request canceled."}, status=status.HTTP_200_OK)

        return Response({"error": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)

class MessageViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = MessageSerializer

    def get_queryset(self):
        user = self.request.user
        contact_id = self.request.query_params.get('contact')
        queryset = Message.objects.filter(Q(sender=user) | Q(receiver=user)).order_by('timestamp')
        if contact_id:
            queryset = queryset.filter(
                (Q(sender=user) & Q(receiver_id=contact_id)) |
                (Q(sender_id=contact_id) & Q(receiver=user))
            )
        return queryset

    @action(detail=True, methods=['delete'], url_path='delete')
    def delete_message(self, request, pk=None):
        try:
            msg = Message.objects.get(id=pk)
        except Message.DoesNotExist:
            return Response({"error": "Message not found."}, status=status.HTTP_404_NOT_FOUND)

        if msg.sender != request.user:
            return Response({"error": "You can only delete your own messages."}, status=status.HTTP_403_FORBIDDEN)

        msg.is_deleted = True
        msg.save()

        receiver_id = str(msg.receiver.id)
        sender_id = str(msg.sender.id)
        message_id = str(msg.id)

        channel_layer = get_channel_layer()

        async_to_sync(channel_layer.group_send)(
            f"user_{msg.receiver.id}",
            {
                "type": "message_deleted",
                "message_id": message_id,
                "sender_id": sender_id,
                "receiver_id": receiver_id,
            }
        )

        async_to_sync(channel_layer.group_send)(
            f"user_{msg.sender.id}",
            {
                "type": "message_deleted",
                "message_id": message_id,
                "sender_id": sender_id,
                "receiver_id": receiver_id,
            }
        )

        return Response({"message": "Message deleted.", "id": message_id}, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='upload')
    def upload_media(self, request):
        file = request.FILES.get('file')
        receiver_id = request.data.get('receiver_id')
        content = request.data.get('content', '')

        if not file:
            return Response({"error": "No file provided."}, status=status.HTTP_400_BAD_REQUEST)
        if not receiver_id:
            return Response({"error": "receiver_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        max_size = 10 * 1024 * 1024
        if file.size > max_size:
            return Response({"error": "File too large. Maximum size is 10MB."}, status=status.HTTP_400_BAD_REQUEST)

        allowed_types = {
            'image': ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
            'video': ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm'],
            'audio': ['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/mp4'],
        }
        ext = os.path.splitext(file.name)[1].lower()
        mime_type = file.content_type

        media_type = None
        folder = None
        for mtype, mimes in allowed_types.items():
            if mime_type in mimes:
                media_type = mtype
                folder = mtype + 's'
                break

        if not media_type:
            ext_map = {
                '.jpg': 'image', '.jpeg': 'image', '.png': 'image', '.gif': 'image', '.webp': 'image',
                '.mp4': 'video', '.mov': 'video', '.avi': 'video', '.webm': 'video',
                '.ogg': 'audio', '.opus': 'audio', '.mp3': 'audio', '.wav': 'audio', '.m4a': 'audio',
            }
            media_type = ext_map.get(ext)
            if media_type:
                folder = media_type + 's'

        if not media_type:
            return Response({"error": "Unsupported file type."}, status=status.HTTP_400_BAD_REQUEST)

        media_dir = os.path.join(settings.MEDIA_ROOT, folder)
        os.makedirs(media_dir, exist_ok=True)

        filename = f"{uuid.uuid4().hex}{ext}"
        filepath = os.path.join(media_dir, filename)
        with open(filepath, 'wb+') as dest:
            for chunk in file.chunks():
                dest.write(chunk)

        media_url = f"{request.scheme}://{request.get_host()}/media/{folder}/{filename}"

        try:
            receiver = User.objects.get(id=receiver_id)
        except User.DoesNotExist:
            return Response({"error": "Receiver not found."}, status=status.HTTP_404_NOT_FOUND)

        msg = Message(sender=request.user, receiver=receiver, media_url=media_url, media_type=media_type)
        if content:
            msg.content = content
        msg.save()

        return Response(MessageSerializer(msg).data, status=status.HTTP_201_CREATED)

class StoryViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = StorySerializer

    def get_queryset(self):
        user = self.request.user
        # Get stories from users I follow who also follow me (mutuals)
        following = Follow.objects.filter(follower=user).values_list('following', flat=True)
        followers = Follow.objects.filter(following=user).values_list('follower', flat=True)
        mutuals = set(following).intersection(set(followers))
        mutuals.add(user.id) # Show own stories too
        
        from django.utils.timezone import now
        return Story.objects.filter(user_id__in=mutuals, expires_at__gt=now())

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

class SearchUserView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = UserSerializer

    def get_queryset(self):
        query = self.request.query_params.get('q', '')
        if not self.request.user or not self.request.user.is_authenticated:
            return User.objects.none()
        if query:
            return User.objects.filter(
                username__icontains=query,
                is_active=True
            ).exclude(
                id=self.request.user.id
            ).exclude(
                username=self.request.user.username
            )
        return User.objects.none()

class CheckAvailabilityView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        username = request.query_params.get('username', '').strip()
        email = request.query_params.get('email', '').strip()
        result = {}
        if username:
            is_reserved = ReservedUsername.objects.filter(username=username).exists()
            is_taken = User.objects.filter(username=username).exists()
            result['username'] = {
                'available': not is_reserved and not is_taken and len(username) >= 3,
                'reserved': is_reserved,
                'exists': is_taken,
            }
        if email:
            result['email'] = {
                'available': not User.objects.filter(email=email).exists(),
                'exists': User.objects.filter(email=email).exists(),
            }
        return Response(result)


class ProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = UserSerializer(request.user)
        return Response(serializer.data)

    def put(self, request):
        user = request.user
        display_name = request.data.get('display_name')
        profile_picture = request.data.get('profile_picture')
        new_username = request.data.get('username')

        if new_username is not None:
            new_username = new_username.strip()
            if new_username == '':
                return Response(
                    {"error": "Username cannot be empty."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if len(new_username) < 3:
                return Response(
                    {"error": "Username must be at least 3 characters."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if ReservedUsername.objects.filter(username=new_username).exists() and new_username != user.username:
                return Response(
                    {"error": "This username is reserved or already taken."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if User.objects.filter(username=new_username).exclude(id=user.id).exists():
                return Response(
                    {"error": "This username is already taken."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            user.username = new_username

        if display_name is not None:
            if display_name == '':
                return Response(
                    {"error": "Display name cannot be empty."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            user.display_name = display_name

        if profile_picture is not None:
            user.profile_picture = profile_picture

        user.save()
        serializer = UserSerializer(user)
        return Response(serializer.data)


class ProfilePictureDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request):
        request.user.profile_picture = None
        request.user.save()
        return Response({"message": "Profile picture deleted."})


class DeleteAccountView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request):
        user = request.user
        username = user.username
        ReservedUsername.objects.filter(username=username).delete()
        user.delete()
        return Response({"message": f"Account '{username}' has been deleted."})
