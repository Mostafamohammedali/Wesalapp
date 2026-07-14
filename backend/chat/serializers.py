from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import Follow, FollowRequest, Message, Story

User = get_user_model()

class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'display_name', 'profile_picture']

class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ['username', 'email', 'password']

    def create(self, validated_data):
        user = User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            is_active=False # Inactive until OTP is verified
        )
        return user

class OTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp_code = serializers.CharField(max_length=6)

class FollowSerializer(serializers.ModelSerializer):
    follower = UserSerializer(read_only=True)
    following = UserSerializer(read_only=True)

    class Meta:
        model = Follow
        fields = ['id', 'follower', 'following', 'created_at']

class FollowRequestSerializer(serializers.ModelSerializer):
    requester = UserSerializer(read_only=True)
    target = UserSerializer(read_only=True)

    class Meta:
        model = FollowRequest
        fields = ['id', 'requester', 'target', 'status', 'created_at']

class ReplyMessageSerializer(serializers.ModelSerializer):
    sender = UserSerializer(read_only=True)
    content = serializers.CharField(read_only=True)

    class Meta:
        model = Message
        fields = ['id', 'sender', 'content']

class MessageSerializer(serializers.ModelSerializer):
    sender = UserSerializer(read_only=True)
    receiver = UserSerializer(read_only=True)
    sender_id = serializers.UUIDField(source='sender.id', read_only=True)
    receiver_id = serializers.UUIDField(source='receiver.id', read_only=True)
    reply_to = ReplyMessageSerializer(read_only=True)
    content = serializers.CharField(required=False, default='')

    class Meta:
        model = Message
        fields = ['id', 'sender', 'receiver', 'sender_id', 'receiver_id', 'reply_to', 'content', 'media_url', 'media_type', 'is_deleted', 'timestamp']
        read_only_fields = ['id', 'timestamp', 'is_deleted']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.is_deleted:
            data['content'] = ''
            data['media_url'] = None
            data['media_type'] = None
        return data

class StorySerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)

    class Meta:
        model = Story
        fields = ['id', 'user', 'content', 'image_url', 'created_at', 'expires_at']
        read_only_fields = ['id', 'created_at', 'expires_at']
