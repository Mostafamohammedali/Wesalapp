import json
from channels.generic.websocket import AsyncWebsocketConsumer
from channels.db import database_sync_to_async
from django.contrib.auth import get_user_model
from .models import Message, Follow

User = get_user_model()

class ChatConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user = self.scope["user"]
        if not self.user.is_authenticated:
            await self.close()
            return
        
        self.room_group_name = f"user_{self.user.id}"
        await self.channel_layer.group_add(
            self.room_group_name,
            self.channel_name
        )
        await self.accept()

    async def disconnect(self, close_code):
        if hasattr(self, 'room_group_name'):
            await self.channel_layer.group_discard(
                self.room_group_name,
                self.channel_name
            )

    async def receive(self, text_data):
        data = json.loads(text_data)
        receiver_id = data.get('receiver_id')
        message_content = data.get('message')
        reply_to_id = data.get('reply_to')

        if not receiver_id or not message_content:
            return

        is_mutual = await self.check_mutual_follow(self.user.id, receiver_id)
        if not is_mutual:
            await self.send(text_data=json.dumps({
                "error": "You can only message mutual followers."
            }))
            return

        message = await self.save_message(self.user.id, receiver_id, message_content, reply_to_id)

        reply_data = None
        if message.reply_to:
            reply_data = {
                "id": str(message.reply_to.id),
                "sender": {
                    "username": message.reply_to.sender.username,
                },
                "content": message.reply_to.content,
            }

        # Send to receiver
        await self.channel_layer.group_send(
            f"user_{receiver_id}",
            {
                "type": "chat_message",
                "id": str(message.id),
                "message": message_content,
                "sender_username": self.user.username,
                "sender_display_name": self.user.display_name or self.user.username,
                "sender_id": str(self.user.id),
                "receiver_id": str(receiver_id),
                "timestamp": str(message.timestamp),
                "reply_to": reply_data,
            }
        )

        # Send back to sender
        await self.send(text_data=json.dumps({
            "type": "new_message",
            "id": str(message.id),
            "message": message_content,
            "sender_username": self.user.username,
            "sender_display_name": self.user.display_name or self.user.username,
            "sender_id": str(self.user.id),
            "receiver_id": str(receiver_id),
            "timestamp": str(message.timestamp),
            "reply_to": reply_data
        }))

    async def chat_message(self, event):
        await self.send(text_data=json.dumps({
            "type": "new_message",
            "id": event.get("id"),
            "message": event["message"],
            "sender_username": event["sender_username"],
            "sender_display_name": event.get("sender_display_name", event["sender_username"]),
            "sender_id": event["sender_id"],
            "receiver_id": event.get("receiver_id"),
            "timestamp": event["timestamp"],
            "reply_to": event.get("reply_to")
        }))

    async def follow_request_accepted(self, event):
        await self.send(text_data=json.dumps({
            "type": "follow_request_accepted",
            "friend_id": event["friend_id"],
            "friend_username": event["friend_username"],
        }))

    async def new_follow_request(self, event):
        await self.send(text_data=json.dumps({
            "type": "new_follow_request",
            "requester_id": event["requester_id"],
            "requester_username": event["requester_username"],
        }))

    async def follow_request_cancelled(self, event):
        await self.send(text_data=json.dumps({
            "type": "follow_request_cancelled",
            "requester_username": event["requester_username"],
        }))

    async def unfollowed(self, event):
        await self.send(text_data=json.dumps({
            "type": "unfollowed",
            "unfollower_username": event["unfollower_username"],
        }))

    @database_sync_to_async
    def check_mutual_follow(self, user1_id, user2_id):
        user1_follows_user2 = Follow.objects.filter(follower_id=user1_id, following_id=user2_id).exists()
        user2_follows_user1 = Follow.objects.filter(follower_id=user2_id, following_id=user1_id).exists()
        return user1_follows_user2 and user2_follows_user1

    @database_sync_to_async
    def save_message(self, sender_id, receiver_id, content, reply_to_id=None):
        sender = User.objects.get(id=sender_id)
        receiver = User.objects.get(id=receiver_id)
        msg = Message(sender=sender, receiver=receiver)
        if reply_to_id:
            try:
                msg.reply_to = Message.objects.get(id=reply_to_id)
            except Message.DoesNotExist:
                msg.reply_to = None
        msg.content = content # Uses setter to encrypt
        msg.save()
        return msg
