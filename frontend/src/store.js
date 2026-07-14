import { create } from 'zustand';
// No need for jwt-decode, using simple parser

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

export const useChatStore = create((set, get) => ({
  socket: null,
  messages: [],
  connectSocket: (token) => {
    const ws = new WebSocket(`ws://localhost:8000/ws/chat/?token=${token}`);
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'new_message' || data.message) {
        set((state) => ({ messages: dedupeMessages([...state.messages, data]) }));
        window.dispatchEvent(new CustomEvent('new_chat_message', { detail: data }));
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
    };
    ws.onclose = () => console.log('WebSocket Disconnected');
    set({ socket: ws });
  },
  setMessages: (messages) => set((state) => ({
    messages: dedupeMessages(typeof messages === 'function' ? messages(state.messages) : messages),
  })),
  sendMessage: (receiverId, message, replyToId = null) => {
    const { socket } = get();
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ receiver_id: receiverId, message, reply_to: replyToId }));
    }
  },
  disconnectSocket: () => {
    const { socket } = get();
    if (socket) socket.close();
    set({ socket: null });
  }
}));

export const useProfileStore = create((set, get) => ({
  profiles: {},
  setProfile: (userId, profileData) => set((state) => ({
    profiles: { ...state.profiles, [userId]: profileData }
  })),
  getProfile: (userId) => get().profiles[userId],
  clearProfiles: () => set({ profiles: {} }),
}));
