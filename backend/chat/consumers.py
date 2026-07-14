import json
from channels.generic.websocket import AsyncWebsocketConsumer
from channels.db import database_sync_to_async
from django.contrib.auth import get_user_model
from .models import Message, Follow, FollowRequest

User = get_user_model()

online_users = set()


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

        online_users.add(self.user.id)

        mutual_ids = await self.get_mutual_follower_ids(self.user.id)
        for uid in mutual_ids:
            await self.channel_layer.group_send(
                f"user_{uid}",
                {
                    "type": "user_online",
                    "user_id": str(self.user.id),
                    "username": self.user.username,
                }
            )

        await self.send(text_data=json.dumps({
            "type": "online_users",
            "user_ids": [str(uid) for uid in mutual_ids if uid in online_users],
        }))

    async def disconnect(self, close_code):
        if hasattr(self, 'room_group_name'):
            await self.channel_layer.group_discard(
                self.room_group_name,
                self.channel_name
            )

        if hasattr(self, 'user') and self.user.is_authenticated:
            online_users.discard(self.user.id)

            mutual_ids = await self.get_mutual_follower_ids(self.user.id)
            for uid in mutual_ids:
                await self.channel_layer.group_send(
                    f"user_{uid}",
                    {
                        "type": "user_offline",
                        "user_id": str(self.user.id),
                        "username": self.user.username,
                    }
                )

    async def receive(self, text_data):
        data = json.loads(text_data)

        if data.get('type') == 'delete_message':
            message_id = data.get('message_id')
            if not message_id:
                return
            result = await self.delete_message_by_id(self.user.id, message_id)
            if result:
                message_id, sender_id, receiver_id = result
                await self.channel_layer.group_send(
                    f"user_{sender_id}",
                    {
                        "type": "message_deleted",
                        "message_id": message_id,
                        "sender_id": sender_id,
                        "receiver_id": receiver_id,
                    }
                )
                await self.channel_layer.group_send(
                    f"user_{receiver_id}",
                    {
                        "type": "message_deleted",
                        "message_id": message_id,
                        "sender_id": sender_id,
                        "receiver_id": receiver_id,
                    }
                )
            return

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

        await self.channel_layer.group_send(
            f"user_{receiver_id}",
            {
                "type": "chat_message",
                "id": str(message.id),
                "message": message_content,
                "sender_username": self.user.username,
                "sender_id": str(self.user.id),
                "receiver_id": str(receiver_id),
                "timestamp": str(message.timestamp),
                "reply_to": reply_data,
            }
        )

        await self.send(text_data=json.dumps({
            "type": "new_message",
            "id": str(message.id),
            "message": message_content,
            "sender_username": self.user.username,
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

    async def user_online(self, event):
        await self.send(text_data=json.dumps({
            "type": "user_online",
            "user_id": event["user_id"],
            "username": event["username"],
        }))

    async def user_offline(self, event):
        await self.send(text_data=json.dumps({
            "type": "user_offline",
            "user_id": event["user_id"],
            "username": event["username"],
        }))

    async def message_deleted(self, event):
        await self.send(text_data=json.dumps({
            "type": "message_deleted",
            "message_id": event["message_id"],
            "sender_id": event["sender_id"],
            "receiver_id": event["receiver_id"],
        }))

    @database_sync_to_async
    def get_mutual_follower_ids(self, user_id):
        following_ids = Follow.objects.filter(follower_id=user_id).values_list('following_id', flat=True)
        mutual_ids = Follow.objects.filter(
            follower_id__in=following_ids,
            following_id=user_id
        ).values_list('follower_id', flat=True)
        return list(mutual_ids)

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
        msg.content = content
        msg.save()
        return msg

    @database_sync_to_async
    def delete_message_by_id(self, user_id, message_id):
        try:
            msg = Message.objects.get(id=message_id)
        except Message.DoesNotExist:
            return None
        if str(msg.sender_id) != str(user_id):
            return None
        msg.is_deleted = True
        msg.save()
        return (str(msg.id), str(msg.sender_id), str(msg.receiver_id))
