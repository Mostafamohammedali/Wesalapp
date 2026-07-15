import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuthStore, useChatStore } from '../store';
import api from '../api';
import { Search, UserPlus, Send, MessageCircle, Check, X, Users, Bell, ArrowLeft, UserMinus, UserCircle, Paperclip, Mic, Trash2, Download, Image, Video, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

function UserAvatar({ user: userData, size = 'w-11 h-11', textSize = 'text-sm', isOnline = false }) {
  return (
    <div className="relative flex-shrink-0">
      {userData?.profile_picture ? (
        <img
          src={userData.profile_picture}
          alt={userData.display_name || userData.username}
          className={`${size} rounded-full object-cover border border-white/30 shadow-sm`}
        />
      ) : (
        <div className={`${size} avatar avatar-gradient ${textSize} flex items-center justify-center`}>
          {(userData?.display_name || userData?.username || '?').charAt(0).toUpperCase()}
        </div>
      )}
      {isOnline && (
        <div className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-green-500 border-2 border-white" />
      )}
    </div>
  );
}

function AudioPlayer({ url, isMe }) {
  const audioRef = useRef(null);
  const canvasRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bars, setBars] = useState([]);
  const barsRef = useRef([]);

  const generateBars = async () => {
    try {
      const res = await fetch(url);
      const arrayBuf = await res.arrayBuffer();
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const audioBuf = await audioCtx.decodeAudioData(arrayBuf);
      const rawData = audioBuf.getChannelData(0);
      const barCount = 50;
      const blockSize = Math.floor(rawData.length / barCount);
      const newBars = [];
      for (let i = 0; i < barCount; i++) {
        let sum = 0;
        for (let j = 0; j < blockSize; j++) {
          sum += Math.abs(rawData[i * blockSize + j]);
        }
        newBars.push(sum / blockSize);
      }
      const max = Math.max(...newBars, 0.01);
      const normalized = newBars.map((v) => v / max);
      setBars(normalized);
      barsRef.current = normalized;
      audioCtx.close();
    } catch {
      const fallback = Array.from({ length: 50 }, () => 0.3 + Math.random() * 0.7);
      setBars(fallback);
      barsRef.current = fallback;
    }
  };

  useEffect(() => {
    if (url) generateBars();
  }, [url]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || barsRef.current.length === 0) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const barCount = barsRef.current.length;
    const totalWidth = rect.width;
    const barWidth = Math.max(2, (totalWidth / barCount) * 0.65);
    const gap = (totalWidth / barCount) * 0.35;
    const maxHeight = rect.height * 0.9;
    const progress = duration > 0 ? currentTime / duration : 0;

    for (let i = 0; i < barCount; i++) {
      const x = i * (barWidth + gap);
      const h = Math.max(3, barsRef.current[i] * maxHeight);
      const y = (rect.height - h) / 2;
      const barProgress = i / barCount;

      if (barProgress <= progress) {
        ctx.fillStyle = isMe ? 'rgba(255,255,255,0.9)' : '#8b5cf6';
      } else {
        ctx.fillStyle = isMe ? 'rgba(255,255,255,0.35)' : 'rgba(139,92,246,0.3)';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, h, 1.5);
      ctx.fill();
    }
  }, [bars, currentTime, duration, isMe]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (playing) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setPlaying(!playing);
  };

  const seekTo = (e) => {
    if (!audioRef.current || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pct = x / rect.width;
    audioRef.current.currentTime = pct * duration;
  };

  const formatTime = (t) => {
    if (isNaN(t)) return '0:00';
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="voice-message-card">
      <audio
        ref={audioRef}
        src={url}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime || 0)}
        onEnded={() => { setPlaying(false); setCurrentTime(0); }}
      />

      <button type="button" onClick={togglePlay} className={`voice-play-btn ${isMe ? 'voice-play-sent' : 'voice-play-received'}`}>
        <div className="voice-play-icon">
          {playing ? (
            <div className="voice-pause-bars">
              <span /><span />
            </div>
          ) : (
            <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16">
              <polygon points="6,3 20,12 6,21" />
            </svg>
          )}
        </div>
      </button>

      <div className="voice-waveform-area" onClick={seekTo}>
        <canvas ref={canvasRef} className="voice-waveform-canvas" />
      </div>

      <span className={`voice-duration ${isMe ? 'voice-duration-sent' : 'voice-duration-received'}`}>
        {playing ? formatTime(currentTime) : formatTime(duration)}
      </span>
    </div>
  );
}

function SwipeableMessage({ children, onSwipeReply }) {
  const [offsetX, setOffsetX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const startXRef = useRef(0);
  const isDraggingRef = useRef(false);
  const containerRef = useRef(null);

  const SWIPE_THRESHOLD = 80;

  const handleStart = (clientX) => {
    startXRef.current = clientX;
    isDraggingRef.current = true;
    setSwiping(true);
  };

  const handleMove = (clientX) => {
    if (!isDraggingRef.current) return;
    const diff = clientX - startXRef.current;
    if (diff < 0) {
      setOffsetX(0);
      return;
    }
    const dampened = Math.min(diff * 0.6, 120);
    setOffsetX(dampened);
  };

  const handleEnd = () => {
    isDraggingRef.current = false;
    setSwiping(false);
    if (offsetX >= SWIPE_THRESHOLD) {
      setOffsetX(0);
      onSwipeReply();
    } else {
      setOffsetX(0);
    }
  };

  const onTouchStart = (e) => handleStart(e.touches[0].clientX);
  const onTouchMove = (e) => handleMove(e.touches[0].clientX);
  const onTouchEnd = () => handleEnd();

  const onMouseDown = (e) => {
    e.preventDefault();
    handleStart(e.clientX);
    const onMouseMove = (ev) => handleMove(ev.clientX);
    const onMouseUp = () => {
      handleEnd();
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const progress = Math.min(offsetX / SWIPE_THRESHOLD, 1);
  const showReplyIcon = offsetX > 20;

  return (
    <div
      ref={containerRef}
      className="swipeable-container"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onMouseDown={onMouseDown}
    >
      <div className="swipeable-reply-bg" style={{ opacity: progress }}>
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            transform: `scale(${showReplyIcon ? 0.5 + progress * 0.5 : 0})`,
            opacity: progress,
            transition: swiping ? 'none' : 'transform 0.2s ease, opacity 0.2s ease',
          }}
        >
          <polyline points="9 14 4 9 9 4" />
          <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
        </svg>
      </div>
      <div
        className="swipeable-content"
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: swiping ? 'none' : 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {children}
      </div>
    </div>
  );
}

function ChatApp() {
  const { user } = useAuthStore();
  const { messages, sendMessage, setMessages, onlineUserIds, deleteMessage } = useChatStore();
  const navigate = useNavigate();
  const userId = String(user?.user_id || user?.id || '').toLowerCase();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [follows, setFollows] = useState([]);
  const [followRequests, setFollowRequests] = useState([]);
  const [sentRequests, setSentRequests] = useState([]);
  const [newFriendIds, setNewFriendIds] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [messageInput, setMessageInput] = useState('');
  const [mobileView, setMobileView] = useState('sidebar');
  const [newMsgIds, setNewMsgIds] = useState(new Set());
  const [highlightedMsgId, setHighlightedMsgId] = useState(null);
  const [downloadedMedia, setDownloadedMedia] = useState(new Set());
  const [downloadingMedia, setDownloadingMedia] = useState(new Set());
  const [chatExiting, setChatExiting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [lastSeenRequestCount, setLastSeenRequestCount] = useState(() => {
    try {
      return parseInt(localStorage.getItem('lastSeenRequestCount') || '0', 10);
    } catch {
      return 0;
    }
  });
  const [lastReadTimestamps, setLastReadTimestamps] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('lastReadTimestamps') || '{}');
    } catch {
      return {};
    }
  });

  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const textareaRef = useRef(null);
  const searchRef = useRef(null);
  const notificationsRef = useRef(null);
  const fileInputRef = useRef(null);
  const waveformCanvasRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const streamRef = useRef(null);
  const analyserRef = useRef(null);
  const animationFrameRef = useRef(null);
  const recordingTimerRef = useRef(null);
  const recordingStartTimeRef = useRef(null);
  const isRecordingRef = useRef(false);
  const isCancellingRef = useRef(false);
  const prevMsgCountRef = useRef(0);
  const chatSwitchRef = useRef(false);

  const scrollToBottom = useCallback((smooth = true) => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({
        behavior: smooth ? 'smooth' : 'instant',
        block: 'end',
      });
    });
  }, []);

  useEffect(() => {
    const count = messages.length;
    if (chatSwitchRef.current) {
      chatSwitchRef.current = false;
      scrollToBottom(false);
    } else if (count > prevMsgCountRef.current) {
      const newMsg = messages[messages.length - 1];
      if (newMsg) {
        const msgKey = newMsg.id || `${newMsg.sender_id}-${newMsg.timestamp}`;
        setNewMsgIds((prev) => new Set([...prev, msgKey]));
        setTimeout(() => {
          setNewMsgIds((prev) => {
            const next = new Set(prev);
            next.delete(msgKey);
            return next;
          });
        }, 500);
        if (activeChat && newMsg.sender_id === String(activeChat.id)) {
          setLastReadTimestamps((prev) => ({ ...prev, [activeChat.id]: newMsg.timestamp }));
        }
      }
      scrollToBottom(count > 1);
    }
    prevMsgCountRef.current = count;
  }, [messages, scrollToBottom, activeChat]);

  useEffect(() => {
    if (!user) return;
    fetchFollows();
    fetchFollowRequests();
    fetchAllContactsMessages();
    const interval = setInterval(() => {
      fetchFollows();
      fetchFollowRequests();
    }, 15000);
    return () => clearInterval(interval);
  }, [user]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchResults([]);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (user) {
      const storedFriends = localStorage.getItem(`newFriendIds_${user.user_id}`);
      setNewFriendIds(storedFriends ? JSON.parse(storedFriends) : []);
    } else {
      setNewFriendIds([]);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      localStorage.setItem(`newFriendIds_${user.user_id}`, JSON.stringify(newFriendIds));
    }
  }, [newFriendIds, user]);

  useEffect(() => {
    localStorage.setItem('lastReadTimestamps', JSON.stringify(lastReadTimestamps));
  }, [lastReadTimestamps]);

  useEffect(() => {
    localStorage.setItem('lastSeenRequestCount', String(lastSeenRequestCount));
  }, [lastSeenRequestCount]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notificationsRef.current && !notificationsRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasNewRequests = !showNotifications && followRequests.length > lastSeenRequestCount;

  const openNotifications = () => {
    setShowNotifications(prev => !prev);
    if (!showNotifications) {
      setLastSeenRequestCount(followRequests.length);
    }
  };

  useEffect(() => {
    const handleNewMessage = () => {
      fetchFollows();
    };
    window.addEventListener('new_chat_message', handleNewMessage);
    return () => window.removeEventListener('new_chat_message', handleNewMessage);
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && user) {
        fetchFollows();
        fetchFollowRequests();
        fetchAllContactsMessages();
        if (activeChat) {
          fetchMessagesForChat(activeChat);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [user, activeChat]);

  useEffect(() => {
    const handleFollowAccepted = (e) => {
      const { friend_id, friend_username } = e.detail;
      toast.success(`Follow request accepted from ${friend_username}`);
      setNewFriendIds((prev) => (prev.includes(friend_id) ? prev : [...prev, friend_id]));
      setPendingRequestUsernames((prev) => prev.filter((username) => username !== friend_username));
      fetchFollows();
      fetchFollowRequests();
    };

    const handleNewFollowRequest = (e) => {
      const { requester_username } = e.detail;
      toast(`${requester_username} wants to follow you`, { icon: '🔔' });
      fetchFollowRequests();
    };

    const handleFollowCancelled = (e) => {
      const { requester_username } = e.detail;
      toast(`${requester_username} cancelled their follow request`);
      fetchFollowRequests();
      fetchFollows();
    };

    const handleUnfollowed = (e) => {
      const { unfollower_username } = e.detail;
      toast(`${unfollower_username} unfollowed you`);
      fetchFollowRequests();
      fetchFollows();
    };

    window.addEventListener('follow_request_accepted', handleFollowAccepted);
    window.addEventListener('new_follow_request', handleNewFollowRequest);
    window.addEventListener('follow_request_cancelled', handleFollowCancelled);
    window.addEventListener('unfollowed', handleUnfollowed);
    return () => {
      window.removeEventListener('follow_request_accepted', handleFollowAccepted);
      window.removeEventListener('new_follow_request', handleNewFollowRequest);
      window.removeEventListener('follow_request_cancelled', handleFollowCancelled);
      window.removeEventListener('unfollowed', handleUnfollowed);
    };
  }, []);

  useEffect(() => {
    if (activeChat && user) {
      fetchMessagesForChat(activeChat);
    }
  }, [activeChat, user]);

  const fetchFollows = async () => {
    try {
      const res = await api.get('follows/');
      setFollows(res.data);
      return res.data;
    } catch (error) {
      console.error(error);
      return [];
    }
  };

  const fetchAllContactsMessages = async () => {
    try {
      const followsRes = await api.get('follows/');
      const allFollows = followsRes.data;
      const contacts = allFollows.reduce((acc, f) => {
        const contact = f.follower.id === user?.user_id ? f.following : f.follower;
        if (!acc.some(c => c.id === contact.id)) acc.push(contact);
        return acc;
      }, []);

      const messagePromises = contacts.map(contact =>
        api.get(`messages/?contact=${contact.id}`).then(res => ({
          contactId: contact.id,
          messages: res.data.map(msg => ({
            ...msg,
            sender_id: String(msg.sender_id),
            receiver_id: String(msg.receiver_id),
            message: msg.message || msg.content
          }))
        })).catch(() => ({ contactId: contact.id, messages: [] }))
      );

      const results = await Promise.all(messagePromises);
      setMessages((prev) => {
        let allMessages = [...prev];
        results.forEach(({ contactId, messages: newMsgs }) => {
          allMessages = allMessages.filter(m =>
            !(String(m.sender_id).toLowerCase() === String(contactId).toLowerCase() ||
              String(m.receiver_id).toLowerCase() === String(contactId).toLowerCase())
          );
          allMessages = [...allMessages, ...newMsgs];
        });
        return allMessages;
      });
    } catch (error) {
      console.error('Failed to fetch all contacts messages:', error);
    }
  };

  const fetchFollowRequests = async () => {
    try {
      const [incoming, sent] = await Promise.all([
        api.get('follow-requests/'),
        api.get('follow-requests/?type=sent'),
      ]);
      setFollowRequests(incoming.data);
      setSentRequests(sent.data);
      setPendingRequestUsernames(sent.data.map(r => r.target?.username).filter(Boolean));
    } catch (error) {
      console.error(error);
    }
  };

  const fetchMessagesForChat = async (contact) => {
    try {
      const res = await api.get(`messages/?contact=${contact.id}`);
      const newMessages = res.data.map((msg) => ({
        ...msg,
        sender_id: String(msg.sender_id),
        receiver_id: String(msg.receiver_id),
        message: msg.message || msg.content
      }));
      setMessages((prev) => {
        const otherMessages = prev.filter(m =>
          !(String(m.sender_id).toLowerCase() === String(contact.id).toLowerCase() && String(m.receiver_id).toLowerCase() === userId) &&
          !(String(m.receiver_id).toLowerCase() === String(contact.id).toLowerCase() && String(m.sender_id).toLowerCase() === userId)
        );
        return [...otherMessages, ...newMessages];
      });
    } catch (error) {
      console.error(error);
    }
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery) return;
    try {
      const res = await api.get(`search-users/?q=${searchQuery}`);
      const filtered = res.data.filter((userItem) => String(userItem.id).toLowerCase() !== userId && userItem.username !== user?.username);
      setSearchResults(filtered);
    } catch (error) {
      console.error(error);
    }
  };

  const handleFollow = async (username) => {
    try {
      const res = await api.post('follows/', { username });
      toast.success(res.data.message || `Follow request sent to ${username}`);
      fetchFollowRequests();
      fetchFollows();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to follow');
    }
  };

  const handleCancelFollowRequest = async (username) => {
    try {
      await api.post('follows/cancel/', { username });
      toast.success('Follow request cancelled.');
      fetchFollowRequests();
      fetchFollows();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to cancel request');
    }
  };

  const handleUnfollow = async (username) => {
    try {
      await api.post('follows/unfollow/', { username });
      toast.success(`Unfollowed ${username}.`);
      fetchFollowRequests();
      fetchFollows();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to unfollow');
    }
  };

  const handleAcceptRequest = async (requestId) => {
    try {
      const res = await api.patch(`follow-requests/${requestId}/`, { action: 'accept' });
      toast.success('Follow request accepted. You can now chat!');
      const requesterId = res.data.requester?.id;
      if (requesterId) {
        setNewFriendIds((prev) => prev.includes(requesterId) ? prev : [...prev, requesterId]);
      }
      fetchFollows();
      fetchFollowRequests();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to accept request');
    }
  };

  const handleCancelRequest = async (requestId) => {
    try {
      await api.patch(`follow-requests/${requestId}/`, { action: 'cancel' });
      toast.success('Follow request cancelled.');
      fetchFollows();
      fetchFollowRequests();
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to cancel request');
    }
  };

  const handleChatSelect = (contact) => {
    chatSwitchRef.current = true;
    setActiveChat(contact);
    setReplyTo(null);
    setNewFriendIds((prev) => prev.filter((id) => id !== contact.id));
    setLastReadTimestamps((prev) => ({ ...prev, [contact.id]: new Date().toISOString() }));
    setMobileView('chat');
    fetchMessagesForChat(contact);
  };

  const handleReplyToMessage = (msg) => {
    setReplyTo(msg);
    setMobileView('chat');
    setHighlightedMsgId(msg.id || `${msg.sender_id}-${msg.receiver_id}-${msg.timestamp}`);
    setTimeout(() => setHighlightedMsgId(null), 2000);
  };

  const handleCancelReply = () => {
    setReplyTo(null);
  };

  const handleDeleteMessage = (msg) => {
    if (!msg.id || String(msg.id).startsWith('temp_')) return;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? { ...m, is_deleted: true, message: '', content: '', media_url: null, media_type: null }
          : m
      )
    );
    deleteMessage(msg.id);
  };

  const handleDownloadMedia = async (msg) => {
    if (!msg.media_url) return;
    setDownloadingMedia((prev) => new Set([...prev, msg.id]));
    try {
      const res = await fetch(msg.media_url);
      const blob = await res.blob();
      const ext = msg.media_type === 'video' ? '.mp4' : msg.media_type === 'audio' ? '.webm' : '.jpg';
      const filename = `${msg.media_type}_${Date.now()}${ext}`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
      setDownloadedMedia((prev) => new Set([...prev, msg.id]));
    } catch {
      toast.error('Failed to download media');
    } finally {
      setDownloadingMedia((prev) => {
        const next = new Set(prev);
        next.delete(msg.id);
        return next;
      });
    }
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!messageInput.trim() || !activeChat) return;

    const tempId = `temp_${Date.now()}_${Math.random()}`;
    const newMessage = {
      id: tempId,
      sender_id: String(user?.user_id),
      receiver_id: String(activeChat.id),
      sender_username: user?.username,
      receiver: { id: activeChat.id, username: activeChat.username },
      sender: { id: user?.user_id, username: user?.username },
      message: messageInput,
      content: messageInput,
      timestamp: new Date().toISOString(),
      reply_to: replyTo
        ? {
            id: replyTo.id,
            sender: { username: replyTo.sender.username },
            content: replyTo.message || replyTo.content,
          }
        : null,
    };

    sendMessage(activeChat.id, messageInput, replyTo?.id);
    setMessages((prev) => [...prev, newMessage]);
    setMessageInput('');
    setReplyTo(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeChat) return;

    const maxSize = 50 * 1024 * 1024;
    if (file.size > maxSize) {
      toast.error('File too large. Max 50MB.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('receiver_id', activeChat.id);
      formData.append('content', messageInput || '');

      const res = await api.post('messages/upload/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setMessages((prev) => [...prev, { ...res.data, sender_id: String(res.data.sender_id), receiver_id: String(res.data.receiver_id) }]);
      setMessageInput('');
      setReplyTo(null);
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      toast.success('File sent!');
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to upload file');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // ── Voice Recording Logic ──

  const drawWaveform = () => {
    const canvas = waveformCanvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext('2d');
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      if (!isRecordingRef.current) return;
      animationFrameRef.current = requestAnimationFrame(draw);

      analyser.getByteFrequencyData(dataArray);

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const barCount = 35;
      const barWidth = (canvas.width / barCount) * 0.7;
      const gap = (canvas.width / barCount) * 0.3;
      const step = Math.floor(bufferLength / barCount);

      for (let i = 0; i < barCount; i++) {
        const value = dataArray[i * step];
        const barHeight = Math.max(4, (value / 255) * canvas.height * 0.9);
        const x = i * (barWidth + gap);
        const y = (canvas.height - barHeight) / 2;

        const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
        gradient.addColorStop(0, 'rgba(139, 92, 246, 0.9)');
        gradient.addColorStop(1, 'rgba(59, 130, 246, 0.9)');

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }
    };

    draw();
  };

  const startRecording = async () => {
    if (!activeChat) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : 'audio/webm',
      });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: mediaRecorder.mimeType });

        if (blob.size < 100) {
          toast.error('Recording too short');
          cleanupRecording();
          return;
        }

        if (isCancellingRef.current) {
          isCancellingRef.current = false;
          cleanupRecording();
          return;
        }

        await sendAudioMessage(blob);
        cleanupRecording();
      };

      mediaRecorder.start(200);
      isRecordingRef.current = true;
      setIsRecording(true);
      setRecordingTime(0);
      recordingStartTimeRef.current = Date.now();

      recordingTimerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartTimeRef.current) / 1000);
        setRecordingTime(elapsed);
        if (elapsed >= 600) {
          stopRecording();
          toast.error('Max recording time reached (10 minutes)');
        }
      }, 200);

      setTimeout(() => drawWaveform(), 50);
    } catch {
      toast.error('Microphone access denied. Please allow mic access.');
    }
  };

  const stopRecording = () => {
    isRecordingRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    isCancellingRef.current = true;
    isRecordingRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const cleanupRecording = () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
    analyserRef.current = null;
    setIsRecording(false);
    setRecordingTime(0);
    isCancellingRef.current = false;
    audioChunksRef.current = [];
  };

  const sendAudioMessage = async (blob) => {
    if (!activeChat) return;
    setUploading(true);

    try {
      const ext = blob.type.includes('webm') ? 'webm' : 'ogg';
      const file = new File([blob], `voice.${ext}`, { type: blob.type });

      const formData = new FormData();
      formData.append('file', file);
      formData.append('receiver_id', activeChat.id);
      formData.append('content', '');

      const res = await api.post('messages/upload/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setMessages((prev) => [...prev, { ...res.data, sender_id: String(res.data.sender_id), receiver_id: String(res.data.receiver_id) }]);
      toast.success('Voice message sent!');
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to send voice message');
    } finally {
      setUploading(false);
    }
  };

  const formatRecordingTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    };
  }, []);

  const chatMessages = [...messages]
    .filter(
      (m) => (String(m.sender_id).toLowerCase() === userId && String(m.receiver_id).toLowerCase() === String(activeChat?.id).toLowerCase()) ||
             (String(m.receiver_id).toLowerCase() === userId && String(m.sender_id).toLowerCase() === String(activeChat?.id).toLowerCase())
    )
    .reduce((acc, msg) => {
      const key = msg.id || `${msg.sender_id}-${msg.receiver_id}-${msg.timestamp}-${msg.message || msg.content}`;
      if (!acc.seen.has(key)) {
        acc.seen.add(key);
        acc.list.push(msg);
      }
      return acc;
    }, { seen: new Set(), list: [] })
    .list;

  const uniqueContacts = follows.reduce((acc, f) => {
    const contact = f.follower.id === user?.user_id ? f.following : f.follower;
    if (!acc.byId.has(contact.id)) {
      acc.byId.add(contact.id);
      acc.list.push(contact);
    }
    return acc;
  }, { byId: new Set(), list: [] }).list
    .map(contact => {
      const lastMsg = messages
        .filter(m =>
          (m.sender_id === String(contact.id) && m.receiver_id === String(user?.user_id)) ||
          (m.receiver_id === String(contact.id) && m.sender_id === String(user?.user_id))
        )
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0];
      return { ...contact, lastMessageTime: lastMsg?.timestamp || null };
    })
    .sort((a, b) => {
      if (a.lastMessageTime && b.lastMessageTime) return new Date(b.lastMessageTime) - new Date(a.lastMessageTime);
      if (a.lastMessageTime) return -1;
      if (b.lastMessageTime) return 1;
      return 0;
    });

  const unreadCounts = {};
  uniqueContacts.forEach(contact => {
    if (activeChat && contact.id === activeChat.id) return;
    const lastRead = lastReadTimestamps[contact.id];
    const count = messages.filter(m =>
      m.sender_id === String(contact.id) &&
      m.receiver_id === String(user?.user_id) &&
      (!lastRead || new Date(m.timestamp) > new Date(lastRead))
    ).length;
    if (count > 0) unreadCounts[contact.id] = count;
  });

  const mutualFollowIds = new Set(
    follows
      .filter(f => f.follower.id === user?.user_id)
      .map(f => f.following.id)
      .filter(id => follows.some(f => f.follower.id === id && f.following.id === user?.user_id))
  );

  const isChatBlocked = activeChat && !mutualFollowIds.has(activeChat.id);

  return (
    <div className="flex h-screen">
      {/* Sidebar */}
      <div className={`
        w-full md:w-[380px] lg:w-[400px] flex flex-col glass-sidebar
        ${mobileView === 'chat' ? 'hidden md:flex' : 'flex'}
      `} style={{ animation: 'panelSlideLeft 0.5s cubic-bezier(0.22, 1, 0.36, 1) 0.1s both' }}>
        {/* Sidebar Header */}
        <div className="px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl avatar avatar-gradient flex items-center justify-center">
              <MessageCircle className="text-white" size={20} />
            </div>
            <h1 className="text-lg font-bold text-light-800">WhatsApp Pro</h1>
          </div>
          <div className="flex items-center gap-1 relative" ref={notificationsRef}>
            <button
              onClick={openNotifications}
              className="btn-icon relative"
              title="Follow Requests"
            >
              <Bell size={18} />
              {hasNewRequests && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-white animate-pulse" />
              )}
            </button>
            <button
              onClick={() => navigate('/profile')}
              className="btn-icon"
              title={user?.username || 'Profile'}
            >
              <UserCircle size={18} />
            </button>

            {/* Notifications Dropdown */}
            <div className={`absolute top-full right-0 mt-2 w-80 glass-panel-solid p-0 z-50 transition-all duration-300 ease-out ${
              showNotifications
                ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
                : 'opacity-0 -translate-y-2 scale-95 pointer-events-none'
            }`} style={{ boxShadow: '0 8px 32px rgba(31,38,135,0.15)' }}>
              <div className="px-4 py-3 border-b border-white/20">
                <div className="flex items-center gap-2">
                  <Bell size={14} className="text-primary" />
                  <span className="text-sm font-semibold text-light-800">Follow Requests</span>
                  {followRequests.length > 0 && (
                    <span className="badge badge-accent ml-auto">{followRequests.length}</span>
                  )}
                </div>
              </div>
              <div className="max-h-80 overflow-y-auto">
                {followRequests.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <Bell size={24} className="text-light-400 mx-auto mb-2" />
                    <p className="text-sm text-light-400">No pending requests</p>
                  </div>
                ) : (
                  <div className="p-2">
                    {followRequests.map(req => (
                      <div key={req.id} className="flex items-center justify-between p-2.5 rounded-xl hover:bg-white/30 transition-colors animate-fade-in">
                        <div className="flex items-center gap-3">
                          <UserAvatar user={req.requester} size="w-9 h-9" textSize="text-xs" isOnline={onlineUserIds.has(String(req.requester.id))} />
                          <div>
                            <div className="text-sm font-medium text-light-800">{req.requester.display_name || req.requester.username}</div>
                            <div className="text-xs text-muted">wants to follow you</div>
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => handleAcceptRequest(req.id)}
                            className="w-8 h-8 rounded-xl btn-accept flex items-center justify-center"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            onClick={() => handleCancelRequest(req.id)}
                            className="w-8 h-8 rounded-xl btn-cancel flex items-center justify-center"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="px-4 py-3 relative" ref={searchRef}>
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-light-400" />
              <input
                type="text"
                placeholder="Search users..."
                className="glass-input w-full pl-9 pr-9 py-2.5 text-sm"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); setSearchResults([]); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-light-400 hover:text-light-700 transition-colors"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button type="submit" className="btn-primary px-4 py-2.5 text-sm">
              Search
            </button>
          </form>

          <div
            className={`absolute left-4 right-4 mt-2 glass-panel-solid p-2 max-h-64 overflow-y-auto z-30 transition-all duration-300 ease-out ${
              searchResults.length > 0
                ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
                : 'opacity-0 -translate-y-2 scale-95 pointer-events-none'
            }`}
            style={{ boxShadow: '0 8px 32px rgba(31,38,135,0.15)' }}
          >
            {searchResults.map(sUser => {
              const isSentPending = sentRequests.some(r => r.target?.username === sUser.username);
              const isMutual = mutualFollowIds.has(sUser.id);
              return (
                <div key={sUser.id} className="flex items-center justify-between p-2.5 rounded-xl hover:bg-white/30 transition-colors animate-fade-in" style={{ animationDelay: `${searchResults.indexOf(sUser) * 0.05}s` }}>
                  <div className="flex items-center gap-3">
                    <UserAvatar user={sUser} size="w-9 h-9" textSize="text-xs" isOnline={onlineUserIds.has(String(sUser.id))} />
                    <span className="text-sm font-medium text-light-800">{sUser.display_name || sUser.username}</span>
                  </div>
                  {isMutual ? (
                    <button
                      onClick={() => handleUnfollow(sUser.username)}
                      className="btn-icon w-9 h-9 btn-cancel"
                      title="Unfollow"
                    >
                      <UserMinus size={16} />
                    </button>
                  ) : isSentPending ? (
                    <button
                      onClick={() => handleCancelFollowRequest(sUser.username)}
                      className="btn-icon w-9 h-9 btn-cancel"
                      title="Cancel request"
                    >
                      <X size={16} />
                    </button>
                  ) : (
                    <button
                      onClick={() => handleFollow(sUser.username)}
                      className="btn-icon w-9 h-9"
                    >
                      <UserPlus size={16} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Contacts */}
        <div className="flex-1 overflow-y-auto sidebar-scroll px-3 py-3">
          <div className="flex items-center gap-2 px-3 py-2 mb-1">
            <Users size={14} className="text-light-400" />
            <span className="label-text">Friends</span>
            <span className="text-xs text-light-400 ml-auto">{uniqueContacts.length}</span>
          </div>

          {uniqueContacts.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 glass-empty flex items-center justify-center mx-auto mb-4">
                <MessageCircle size={28} className="text-primary/50" />
              </div>
              <p className="text-sm font-medium text-light-700">No friends yet</p>
              <p className="text-xs text-light-400 mt-1">Search for users to connect</p>
            </div>
          ) : (
            <div className="space-y-1">
              {uniqueContacts.map(contact => (
                <div
                  key={contact.id}
                  onClick={() => handleChatSelect(contact)}
                  className={`sidebar-item flex items-center gap-3 ${activeChat?.id === contact.id ? 'active' : ''}`}
                >
                  <UserAvatar user={contact} size="w-11 h-11" textSize="text-sm" isOnline={onlineUserIds.has(String(contact.id))} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-light-800 truncate">{contact.display_name || contact.username}</span>
                      {newFriendIds.includes(contact.id) && (
                        <span className="badge badge-success text-[10px]">New</span>
                      )}
                    </div>
                  </div>
                  {unreadCounts[contact.id] && (
                    <span className="w-6 h-6 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0" style={{ background: '#22c55e' }}>
                      {unreadCounts[contact.id]}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Chat Area */}
      <div className={`
        flex-1 flex flex-col overflow-hidden
        ${mobileView === 'sidebar' ? 'hidden md:flex' : 'flex'}
      `} style={{ animation: 'panelSlideRight 0.5s cubic-bezier(0.22, 1, 0.36, 1) 0.2s both' }}>
        {activeChat ? (
          <div className={`flex flex-col h-full overflow-hidden ${chatExiting ? 'chat-exit' : 'chat-enter'}`}>
            {/* Chat Header */}
            <div className="px-4 md:px-6 py-3 flex items-center gap-3 glass-header">
              <button
                onClick={() => {
                  setChatExiting(true);
                  setTimeout(() => {
                    setActiveChat(null);
                    setChatExiting(false);
                    setMobileView('sidebar');
                  }, 300);
                }}
                className="btn-icon"
              >
                <ArrowLeft size={20} />
              </button>
              <UserAvatar user={activeChat} size="w-11 h-11" textSize="text-sm" isOnline={onlineUserIds.has(String(activeChat.id))} />
              <div>
                <h2 className="text-sm font-bold text-light-800">{activeChat.display_name || activeChat.username}</h2>
                <span className="text-xs text-muted">{onlineUserIds.has(String(activeChat.id)) ? 'Online' : 'Offline'}</span>
              </div>
            </div>

            {/* Messages */}
            <div className="messages-scroll flex-1 overflow-y-auto px-4 md:px-6 py-4 space-y-3" ref={messagesContainerRef}>
              {chatMessages.length === 0 && (
                <div className="flex flex-col items-center justify-center h-full text-center">
                  <div className="w-20 h-20 glass-empty flex items-center justify-center mb-4">
                    <MessageCircle size={32} className="text-primary/40" />
                  </div>
                  <p className="text-sm font-medium text-light-700 mb-1">No messages yet</p>
                  <p className="text-xs text-light-400">Send a message to start the conversation</p>
                </div>
              )}
              {chatMessages.map((msg, idx) => {
                const isMe = String(msg.sender_id).toLowerCase() === String(user?.user_id || user?.id).toLowerCase();
                const msgKey = msg.id || `${msg.sender_id}-${msg.receiver_id}-${msg.timestamp}`;
                const isNew = newMsgIds.has(msgKey);
                const isHighlighted = highlightedMsgId === msgKey;
                return (
                  <div
                    key={idx}
                    className={`flex w-full ${isMe ? 'justify-end' : 'justify-start'} chat-area-enter`}
                    style={{ animationDelay: `${Math.min(idx * 0.02, 0.3)}s` }}
                  >
                    <SwipeableMessage onSwipeReply={() => handleReplyToMessage(msg)}>
                    <div className={`w-full px-4 py-3 ${isMe ? 'msg-sent' : 'msg-received'} ${isNew ? (isMe ? 'msg-new-sent' : 'msg-new-received') : ''} ${isHighlighted ? 'msg-highlight' : ''}`}>
                      {msg.is_deleted ? (
                        <div className="flex items-center gap-2 py-1">
                          <Trash2 size={14} className={isMe ? 'text-white/50' : 'text-light-400'} />
                          <p className={`text-sm italic ${isMe ? 'text-white/60' : 'text-light-400'}`}>This message was deleted</p>
                        </div>
                      ) : (
                        <>
                          {msg.reply_to && (
                            <div className={`reply-quote mb-3 ${isMe ? 'reply-quote-sent' : 'reply-quote-received'}`}>
                              <div className="reply-quote-author">
                                <span className="reply-quote-icon">↩</span>
                                الرد على {msg.reply_to.sender.display_name || msg.reply_to.sender.username}
                              </div>
                              <div className="reply-quote-text">{msg.reply_to.content}</div>
                            </div>
                          )}
                          {msg.media_url && msg.media_type === 'image' && (
                            <div className="mb-2 -mx-1 -mt-1">
                              {isMe || downloadedMedia.has(msg.id) ? (
                                <img
                                  src={msg.media_url}
                                  alt="shared"
                                  className="rounded-xl max-w-full max-h-64 object-cover"
                                />
                              ) : (
                                <button
                                  onClick={() => handleDownloadMedia(msg)}
                                  disabled={downloadingMedia.has(msg.id)}
                                  className="w-full rounded-xl border border-dashed border-light-300 bg-light-100/50 hover:bg-light-100 flex flex-col items-center justify-center gap-2 py-6 transition-all duration-200"
                                >
                                  {downloadingMedia.has(msg.id) ? (
                                    <Loader2 size={24} className="animate-spin text-primary" />
                                  ) : (
                                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                                      <Image size={22} className="text-primary" />
                                    </div>
                                  )}
                                  <span className="text-xs font-medium text-light-500">
                                    {downloadingMedia.has(msg.id) ? 'Downloading...' : 'Tap to download image'}
                                  </span>
                                </button>
                              )}
                            </div>
                          )}
                          {msg.media_url && msg.media_type === 'video' && (
                            <div className="mb-2 -mx-1 -mt-1">
                              {isMe || downloadedMedia.has(msg.id) ? (
                                <video
                                  src={msg.media_url}
                                  controls
                                  className="rounded-xl max-w-full max-h-64 object-cover"
                                />
                              ) : (
                                <button
                                  onClick={() => handleDownloadMedia(msg)}
                                  disabled={downloadingMedia.has(msg.id)}
                                  className="w-full rounded-xl border border-dashed border-light-300 bg-light-100/50 hover:bg-light-100 flex flex-col items-center justify-center gap-2 py-6 transition-all duration-200"
                                >
                                  {downloadingMedia.has(msg.id) ? (
                                    <Loader2 size={24} className="animate-spin text-primary" />
                                  ) : (
                                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                                      <Video size={22} className="text-primary" />
                                    </div>
                                  )}
                                  <span className="text-xs font-medium text-light-500">
                                    {downloadingMedia.has(msg.id) ? 'Downloading...' : 'Tap to download video'}
                                  </span>
                                </button>
                              )}
                            </div>
                          )}
                          {msg.media_url && msg.media_type === 'audio' && (
                            <div className="mb-2 -mx-1 -mt-1">
                              <AudioPlayer url={msg.media_url} isMe={isMe} />
                            </div>
                          )}
                          {(msg.message || msg.content) && (
                            <p className="text-sm leading-relaxed">{msg.message || msg.content}</p>
                          )}
                        </>
                      )}
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <span className={`text-[10px] ${isMe ? 'text-white/60' : 'text-muted'}`}>
                          {new Date(msg.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {!msg.is_deleted && (
                          <div className="flex items-center gap-1">
                            {isMe && (
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(msg)}
                                className="text-[11px] font-semibold transition-all rounded-lg px-2 py-0.5 text-white/50 hover:text-red-300 hover:bg-white/15"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleReplyToMessage(msg)}
                              className={`text-[11px] font-semibold transition-all rounded-lg px-2 py-0.5 ${isMe ? 'text-white/70 hover:text-white hover:bg-white/15' : 'text-light-500 hover:text-primary hover:bg-primary/10'}`}
                            >
                              رد
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    </SwipeableMessage>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Message Input */}
            <div className="px-4 md:px-6 py-4 glass-header">
              {isChatBlocked && (
                <div className="mb-3 p-3 rounded-2xl glass-panel-solid text-center">
                  <p className="text-sm text-muted">You can only message mutual followers.</p>
                </div>
              )}
              {replyTo && (
                <div className="reply-preview mb-3">
                  <div className="flex items-center justify-between gap-3 text-xs font-semibold text-light-800 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="reply-quote-icon">↩</span>
                      <span>الرد على {replyTo.sender.username}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelReply}
                      className="w-6 h-6 rounded-full flex items-center justify-center text-light-500 hover:text-light-800 hover:bg-white/30 transition-all"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className="reply-preview-card text-[13px] text-light-700 leading-relaxed">
                    {replyTo.message || replyTo.content}
                  </div>
                </div>
              )}
              {isRecording ? (
                <div className="flex items-center gap-3 py-2">
                  <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse shrink-0" />
                  <span className="text-sm font-mono text-red-400 shrink-0">{formatRecordingTime(recordingTime)}</span>
                  <canvas
                    ref={waveformCanvasRef}
                    width={300}
                    height={48}
                    className="flex-1 h-12"
                  />
                  <button
                    type="button"
                    onClick={cancelRecording}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/10 hover:bg-red-500/20 text-red-400 hover:text-red-500 transition-all shrink-0 text-sm font-medium"
                    title="Cancel recording"
                  >
                    <X size={16} />
                    <span>إلغاء</span>
                  </button>
                  <button
                    type="button"
                    onMouseUp={stopRecording}
                    className="w-12 h-12 rounded-full flex items-center justify-center bg-primary hover:bg-primary/80 text-white transition-all shrink-0 shadow-lg shadow-primary/30"
                    title="Release to send"
                  >
                    <Send size={18} />
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSendMessage} className="flex gap-2 items-end">
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isChatBlocked || uploading}
                    className="btn-icon w-10 h-10 shrink-0 disabled:opacity-30"
                    title="Attach image or video"
                  >
                    <Paperclip size={18} />
                  </button>
                  <textarea
                    ref={textareaRef}
                    className="glass-input flex-1 text-sm resize-none"
                    placeholder={isChatBlocked ? "Cannot send messages..." : (uploading ? "Uploading..." : "Type a message...")}
                    value={messageInput}
                    onChange={(e) => {
                      setMessageInput(e.target.value);
                      e.target.style.height = 'auto';
                      e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage(e);
                      }
                    }}
                    disabled={isChatBlocked || uploading}
                    rows={1}
                    autoFocus
                  />
                  {messageInput.trim() ? (
                    <button
                      type="submit"
                      disabled={isChatBlocked || uploading}
                      className="btn-primary px-5 flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
                      onClick={(e) => {
                        e.currentTarget.classList.add('btn-send-pulse');
                        setTimeout(() => e.currentTarget.classList.remove('btn-send-pulse'), 300);
                      }}
                    >
                      <Send size={18} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onMouseDown={startRecording}
                      disabled={isChatBlocked || uploading}
                      className="btn-icon w-10 h-10 shrink-0 disabled:opacity-30 hover:text-primary hover:bg-primary/10"
                      title="Hold to record voice message"
                    >
                      <Mic size={18} />
                    </button>
                  )}
                </form>
              )}
            </div>
          </div>
        ) : (
          /* Empty State */
          <div className="flex-1 flex flex-col items-center justify-center">
            <div className="w-24 h-24 glass-empty flex items-center justify-center mb-5">
              <MessageCircle size={40} className="text-primary/30" />
            </div>
            <h2 className="text-xl font-semibold text-light-800 mb-2">Select a conversation</h2>
            <p className="text-sm text-muted">Choose a friend from the sidebar to start chatting</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default ChatApp;
