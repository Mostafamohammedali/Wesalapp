import { create } from 'zustand';
import {
  generateKeyPair,
  deriveSharedKey,
  exportPublicKey,
  importPublicKey,
  encryptMessage,
  decryptMessage,
  encryptFile,
  decryptFile,
} from './crypto';

const parseJwt = (token) => {
  try {
    return JSON.parse(atob(token.split('.')[1]));
  } catch (e) {
    return null;
  }
};

export const useAuthStore = create((set) => ({
  user: null,
  token: localStorage.getItem('access_token'),
  setToken: (token) => {
    localStorage.setItem('access_token', token);
    const decoded = parseJwt(token);
    set({ token, user: decoded });
  },
  logout: () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('e2e_keypair');
    set({ user: null, token: null });
  },
  checkAuth: () => {
    const token = localStorage.getItem('access_token');
    if (token) {
      const decoded = parseJwt(token);
      if (decoded && decoded.exp * 1000 > Date.now()) {
        set({ token, user: decoded });
      } else {
        localStorage.removeItem('access_token');
        set({ token: null, user: null });
      }
    }
  }
}));

const dedupeMessages = (messages) => {
  const seen = [];
  messages.forEach((msg) => {
    const isTemp = !msg.id || String(msg.id).startsWith('temp_');
    const content = msg.message || msg.content || '';
    const senderId = msg.sender_id;
    const receiverId = msg.receiver_id;
    const timestamp = msg.timestamp;

    const matchIdx = seen.findIndex((existing) => {
      if (existing.sender_id !== senderId || existing.receiver_id !== receiverId) return false;
      if ((existing.message || existing.content || '') !== content) return false;
      const existingIsTemp = !existing.id || String(existing.id).startsWith('temp_');
      const timeDiff = Math.abs(new Date(existing.timestamp) - new Date(timestamp));
      if (isTemp && !existingIsTemp && timeDiff < 10000) return true;
      if (!isTemp && existingIsTemp && timeDiff < 10000) return true;
      if (existing.id && msg.id && existing.id === msg.id) return true;
      return false;
    });

    if (matchIdx >= 0) {
      const existing = seen[matchIdx];
      const existingIsTemp = !existing.id || String(existing.id).startsWith('temp_');
      if (existingIsTemp && !isTemp) {
        seen[matchIdx] = msg;
      }
    } else {
      seen.push(msg);
    }
  });
  return seen.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
};

const e2eStore = {
  keyPairs: {},
  sharedKeys: {},

  async getKeyPair() {
    const stored = localStorage.getItem('e2e_keypair');
    if (stored) {
      const { privateKey, publicKey } = JSON.parse(stored);
      const privKey = await crypto.subtle.importKey('jwk', privateKey, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']);
      const pubKey = await crypto.subtle.importKey('jwk', publicKey, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
      return { privateKey: privKey, publicKey: pubKey };
    }
    const keyPair = await generateKeyPair();
    const privJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
    const pubJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
    localStorage.setItem('e2e_keypair', JSON.stringify({ privateKey: privJwk, publicKey: pubJwk }));
    return keyPair;
  },

  async getSharedKey(chatId, otherUserPublicKeyBase64) {
    const cacheKey = `${chatId}`;
    if (this.sharedKeys[cacheKey]) return this.sharedKeys[cacheKey];

    const keyPair = await this.getKeyPair();
    const otherPublicKey = await importPublicKey(otherUserPublicKeyBase64);
    const sharedKey = await deriveSharedKey(keyPair.privateKey, otherPublicKey);
    this.sharedKeys[cacheKey] = sharedKey;
    return sharedKey;
  },

  async encryptForChat(chatId, otherUserPublicKeyBase64, plainText) {
    const sharedKey = await this.getSharedKey(chatId, otherUserPublicKeyBase64);
    return await encryptMessage(plainText, sharedKey);
  },

  async decryptFromChat(chatId, otherUserPublicKeyBase64, encryptedData, iv) {
    const sharedKey = await this.getSharedKey(chatId, otherUserPublicKeyBase64);
    return await decryptMessage(encryptedData, iv, sharedKey);
  },

  async encryptFileForChat(chatId, otherUserPublicKeyBase64, file) {
    const sharedKey = await this.getSharedKey(chatId, otherUserPublicKeyBase64);
    return await encryptFile(file, sharedKey);
  },

  async decryptFileFromChat(chatId, otherUserPublicKeyBase64, encryptedBase64, iv, mimeType) {
    const sharedKey = await this.getSharedKey(chatId, otherUserPublicKeyBase64);
    return await decryptFile(encryptedBase64, iv, mimeType, sharedKey);
  },
};

export const useChatStore = create((set, get) => ({
  socket: null,
  messages: [],
  onlineUserIds: new Set(),
  e2eKeys: {},
  userPublicKeys: {},

  setE2EPublicKey: async (userId) => {
    const keyPair = await e2eStore.getKeyPair();
    const publicKey = await exportPublicKey(keyPair.publicKey);
    set((state) => ({
      userPublicKeys: { ...state.userPublicKeys, [userId]: publicKey }
    }));
    return publicKey;
  },

  connectSocket: (token) => {
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsHost = window.location.hostname === 'localhost' ? 'localhost:8000' : window.location.host;
    const ws = new WebSocket(`${wsProtocol}//${wsHost}/ws/chat/?token=${token}`);

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'new_message' || data.message) {
        const msg = data;
        if (msg.encrypted) {
          const myUserId = get().getMyUserId?.() || '';
          const otherUserId = msg.sender_id === myUserId ? msg.receiver_id : msg.sender_id;
          const otherPubKey = get().userPublicKeys[otherUserId];
          if (otherPubKey) {
            e2eStore.decryptFromChat(msg.sender_id, otherPubKey, msg.message, msg.iv)
              .then((decrypted) => {
                msg.message = decrypted;
                msg.content = decrypted;
                set((state) => ({ messages: dedupeMessages([...state.messages, msg]) }));
                window.dispatchEvent(new CustomEvent('new_chat_message', { detail: msg }));
              })
              .catch(() => {
                msg.message = '[Encrypted message]';
                msg.content = '[Encrypted message]';
                set((state) => ({ messages: dedupeMessages([...state.messages, msg]) }));
              });
            return;
          }
        }
        set((state) => ({ messages: dedupeMessages([...state.messages, msg]) }));
        window.dispatchEvent(new CustomEvent('new_chat_message', { detail: msg }));
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
          const senderName = data.sender_username || 'Unknown';
          const msgText = (data.message || '').substring(0, 100);
          try {
            new Notification(senderName, {
              body: msgText,
              icon: '/favicon.ico',
              tag: `chat-${data.sender_id}`,
              renotify: true,
            });
          } catch (e) {}
        }
      }
      if (data.type === 'message_deleted') {
        set((state) => ({
          messages: state.messages.map((msg) =>
            msg.id === data.message_id
              ? { ...msg, is_deleted: true, message: '', content: '', media_url: null, media_type: null }
              : msg
          ),
        }));
        window.dispatchEvent(new CustomEvent('message_deleted', { detail: data }));
      }
      if (data.type === 'follow_request_accepted') {
        window.dispatchEvent(new CustomEvent('follow_request_accepted', { detail: data }));
      }
      if (data.type === 'new_follow_request') {
        window.dispatchEvent(new CustomEvent('new_follow_request', { detail: data }));
      }
      if (data.type === 'follow_request_cancelled') {
        window.dispatchEvent(new CustomEvent('follow_request_cancelled', { detail: data }));
      }
      if (data.type === 'unfollowed') {
        window.dispatchEvent(new CustomEvent('unfollowed', { detail: data }));
      }
      if (data.type === 'online_users') {
        set({ onlineUserIds: new Set(data.user_ids) });
      }
      if (data.type === 'user_online') {
        set((state) => {
          const next = new Set(state.onlineUserIds);
          next.add(data.user_id);
          return { onlineUserIds: next };
        });
      }
      if (data.type === 'user_offline') {
        set((state) => {
          const next = new Set(state.onlineUserIds);
          next.delete(data.user_id);
          return { onlineUserIds: next };
        });
      }
    };
    ws.onclose = () => console.log('WebSocket Disconnected');
    set({ socket: ws });
  },
  setMessages: (messages) => set((state) => ({
    messages: dedupeMessages(typeof messages === 'function' ? messages(state.messages) : messages),
  })),
  sendMessage: async (receiverId, message, replyToId = null) => {
    const { socket } = get();
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ receiver_id: receiverId, message, reply_to: replyToId }));
    }
  },
  sendEncryptedMessage: async (receiverId, message, otherUserPublicKey, replyToId = null) => {
    const { socket } = get();
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        const encrypted = await e2eStore.encryptForChat(receiverId, otherUserPublicKey, message);
        socket.send(JSON.stringify({
          receiver_id: receiverId,
          message: encrypted.data,
          iv: encrypted.iv,
          encrypted: true,
          reply_to: replyToId,
        }));
      } catch (e) {
        socket.send(JSON.stringify({ receiver_id: receiverId, message, reply_to: replyToId }));
      }
    }
  },
  deleteMessage: (messageId) => {
    const { socket } = get();
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'delete_message', message_id: messageId }));
    }
  },
  disconnectSocket: () => {
    const { socket } = get();
    if (socket) socket.close();
    set({ socket: null });
  },
  clearAll: () => set({ messages: [], onlineUserIds: new Set(), socket: null }),
}));

export const useProfileStore = create((set, get) => ({
  profiles: {},
  setProfile: (userId, profileData) => set((state) => ({
    profiles: { ...state.profiles, [userId]: profileData }
  })),
  getProfile: (userId) => get().profiles[userId],
  clearProfiles: () => set({ profiles: {} }),
}));

export { e2eStore };
