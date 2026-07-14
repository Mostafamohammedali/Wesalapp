import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuthStore, useChatStore } from '../store';
import api from '../api';
import { Search, UserPlus, Send, MessageCircle, Check, X, Users, Bell, ArrowLeft, UserMinus, UserCircle } from 'lucide-react';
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

function ChatApp() {
  const { user } = useAuthStore();
  const { messages, sendMessage, setMessages, onlineUserIds } = useChatStore();
  const navigate = useNavigate();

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
  const [chatExiting, setChatExiting] = useState(false);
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
    const interval = setInterval(() => {
      fetchFollows();
      fetchFollowRequests();
    }, 15000);
    return () => clearInterval(interval);
  }, [user]);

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
    const handleNewMessage = () => {
      fetchFollows();
    };
    window.addEventListener('new_chat_message', handleNewMessage);
    return () => window.removeEventListener('new_chat_message', handleNewMessage);
  }, []);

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
    } catch (error) {
      console.error(error);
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
          !(m.sender_id === String(contact.id) && m.receiver_id === String(user?.user_id)) &&
          !(m.receiver_id === String(contact.id) && m.sender_id === String(user?.user_id))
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
      const filtered = res.data.filter((userItem) => userItem.id !== user?.user_id && userItem.username !== user?.username);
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

  const chatMessages = [...messages]
    .filter(
      (m) => (m.sender_id === String(activeChat?.id) && m.receiver_id === String(user?.user_id)) ||
             (m.receiver_id === String(activeChat?.id) && m.sender_id === String(user?.user_id))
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
          <button
            onClick={() => navigate('/profile')}
            className="btn-icon"
            title="Profile"
          >
            <UserCircle size={18} />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 py-3">
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-light-400" />
              <input
                type="text"
                placeholder="Search users..."
                className="glass-input w-full pl-9 py-2.5 text-sm"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            {searchResults.length > 0 ? (
              <button
                type="button"
                onClick={() => { setSearchResults([]); setSearchQuery(''); }}
                className="btn-icon px-4 py-2.5"
                title="Close"
              >
                <X size={16} />
              </button>
            ) : (
              <button type="submit" className="btn-primary px-4 py-2.5 text-sm">
                Search
              </button>
            )}
          </form>

          {searchResults.length > 0 && (
            <div className="mt-3 glass-panel-solid p-2 max-h-64 overflow-y-auto animate-slide-up">
              {searchResults.map(sUser => {
                const isSentPending = sentRequests.some(r => r.target?.username === sUser.username);
                const isMutual = mutualFollowIds.has(sUser.id);
                return (
                  <div key={sUser.id} className="flex items-center justify-between p-2.5 rounded-xl hover:bg-white/30 transition-colors">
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
          )}
        </div>

        {/* Follow Requests */}
        {followRequests.length > 0 && (
          <div className="px-4 py-3">
            <div className="flex items-center gap-2 mb-3">
              <Bell size={14} className="text-primary" />
              <span className="label-text">Pending Requests</span>
              <span className="badge badge-accent ml-auto">{followRequests.length}</span>
            </div>
            <div className="space-y-2">
              {followRequests.map(req => (
                <div key={req.id} className="flex items-center justify-between p-3 rounded-2xl glass-panel-solid">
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
                      className="w-9 h-9 rounded-xl btn-accept flex items-center justify-center"
                    >
                      <Check size={16} />
                    </button>
                    <button
                      onClick={() => handleCancelRequest(req.id)}
                      className="w-9 h-9 rounded-xl btn-cancel flex items-center justify-center"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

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
                const isMe = msg.sender_id === String(user?.user_id);
                const msgKey = msg.id || `${msg.sender_id}-${msg.receiver_id}-${msg.timestamp}`;
                const isNew = newMsgIds.has(msgKey);
                const isHighlighted = highlightedMsgId === msgKey;
                return (
                  <div
                    key={idx}
                    className={`flex ${isMe ? 'justify-end' : 'justify-start'} chat-area-enter`}
                    style={{ animationDelay: `${Math.min(idx * 0.02, 0.3)}s` }}
                  >
                    <div className={`max-w-[75%] md:max-w-[65%] px-4 py-3 ${isMe ? 'msg-sent' : 'msg-received'} ${isNew ? (isMe ? 'msg-new-sent' : 'msg-new-received') : ''} ${isHighlighted ? 'msg-highlight' : ''}`}>
                      {msg.reply_to && (
                        <div className={`reply-quote mb-3 ${isMe ? 'reply-quote-sent' : 'reply-quote-received'}`}>
                          <div className="reply-quote-author">
                            <span className="reply-quote-icon">↩</span>
                            الرد على {msg.reply_to.sender.display_name || msg.reply_to.sender.username}
                          </div>
                          <div className="reply-quote-text">{msg.reply_to.content}</div>
                        </div>
                      )}
                      <p className="text-sm leading-relaxed">{msg.message || msg.content}</p>
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <span className={`text-[10px] ${isMe ? 'text-white/60' : 'text-muted'}`}>
                          {new Date(msg.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleReplyToMessage(msg)}
                          className={`text-[11px] font-semibold transition-all rounded-lg px-2 py-0.5 ${isMe ? 'text-white/70 hover:text-white hover:bg-white/15' : 'text-light-500 hover:text-primary hover:bg-primary/10'}`}
                        >
                          رد
                        </button>
                      </div>
                    </div>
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
              <form onSubmit={handleSendMessage} className="flex gap-3 items-end">
                <textarea
                  ref={textareaRef}
                  className="glass-input flex-1 text-sm resize-none"
                  placeholder={isChatBlocked ? "Cannot send messages..." : "Type a message..."}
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
                  disabled={isChatBlocked}
                  rows={1}
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={!messageInput.trim() || isChatBlocked}
                  className="btn-primary px-5 flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed"
                  onClick={(e) => {
                    if (!messageInput.trim()) return;
                    e.currentTarget.classList.add('btn-send-pulse');
                    setTimeout(() => e.currentTarget.classList.remove('btn-send-pulse'), 300);
                  }}
                >
                  <Send size={18} />
                </button>
              </form>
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
