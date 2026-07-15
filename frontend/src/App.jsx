import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster, toast } from 'react-hot-toast';
import { MessageCircle } from 'lucide-react';
import { useAuthStore, useChatStore } from './store';

import Login from './pages/Login';
import Register from './pages/Register';
import OTPVerification from './pages/OTPVerification';
import ChatApp from './pages/ChatApp';
import Profile from './pages/Profile';

function SplashScreen({ onDone }) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const duration = 3000;
    const tick = () => {
      const elapsed = Date.now() - start;
      setProgress(Math.min((elapsed / duration) * 100, 100));
      if (elapsed < duration) {
        requestAnimationFrame(tick);
      } else {
        onDone();
      }
    };
    requestAnimationFrame(tick);
  }, [onDone]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center"
      style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #0f172a 100%)' }}
    >
      <div className="relative mb-8">
        <div className="w-24 h-24 rounded-3xl flex items-center justify-center"
          style={{
            background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
            boxShadow: '0 0 60px rgba(59,130,246,0.3), 0 0 120px rgba(139,92,246,0.15)',
            animation: 'splashPulse 2s ease-in-out infinite',
          }}
        >
          <MessageCircle size={44} className="text-white" />
        </div>
        <div className="absolute -inset-4 rounded-[28px] opacity-30"
          style={{ background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)', filter: 'blur(20px)' }}
        />
      </div>
      <h1 className="text-2xl font-bold text-white mb-2 tracking-tight">WhatsApp Pro</h1>
      <p className="text-sm text-slate-400 mb-10">Secure • Fast • Private</p>
      <div className="w-48 h-1 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.1)' }}>
        <div
          className="h-full rounded-full transition-none"
          style={{
            width: `${progress}%`,
            background: 'linear-gradient(90deg, #3b82f6, #8b5cf6)',
            boxShadow: '0 0 12px rgba(59,130,246,0.5)',
          }}
        />
      </div>
    </div>
  );
}

function App() {
  const { checkAuth, token, user } = useAuthStore();
  const { connectSocket, disconnectSocket } = useChatStore();
  const [incomingNotification, setIncomingNotification] = useState(null);
  const [showSplash, setShowSplash] = useState(true);
  const [appReady, setAppReady] = useState(false);

  useEffect(() => {
    checkAuth();
  }, []);

  useEffect(() => {
    if (token) {
      connectSocket(token);
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
      }
    } else {
      disconnectSocket();
      useChatStore.getState().clearAll();
    }
  }, [token]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && token) {
        const { socket } = useChatStore.getState();
        if (!socket || socket.readyState === WebSocket.CLOSED) {
          connectSocket(token);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [token, connectSocket]);

  useEffect(() => {
    const handleNewMessage = (e) => {
      const data = e.detail;
      // Show toast if the message is from someone else
      if (user && data.sender_id !== String(user.user_id)) {
        toast(`New message from ${data.sender_username}: ${data.message.substring(0, 20)}...`, {
          icon: <MessageCircle size={18} />,
          style: {
            borderRadius: '12px',
            background: '#0f172a',
            color: '#f8fafc',
            border: '1px solid rgba(255,255,255,0.12)',
          },
        });

        setIncomingNotification({
          sender: data.sender_username,
          message: data.message,
        });

        window.setTimeout(() => setIncomingNotification(null), 4500);
      }
    };
    window.addEventListener('new_chat_message', handleNewMessage);
    return () => window.removeEventListener('new_chat_message', handleNewMessage);
  }, [user]);

  return (
    <Router>
      {showSplash && <SplashScreen onDone={() => { setShowSplash(false); setTimeout(() => setAppReady(true), 50); }} />}
      {!showSplash && (
      <div className={`app-enter ${appReady ? 'app-enter-active' : ''}`}>
      <Toaster
        position="top-center"
        toastOptions={{
          duration: 4000,
          style: {
            background: '#ffffff',
            color: '#1e293b',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            fontSize: '14px',
            fontFamily: 'Inter, sans-serif',
            boxShadow: '0 4px 24px rgba(0,0,0,0.08)',
          },
          success: {
            iconTheme: {
              primary: '#10b981',
              secondary: '#ffffff',
            },
          },
          error: {
            iconTheme: {
              primary: '#ef4444',
              secondary: '#ffffff',
            },
          },
        }}
      />
      {incomingNotification && (
        <div className="popup-notification-wrapper">
          <div className="popup-notification-card">
            <div className="popup-notification-header">
              <MessageCircle size={18} />
              رسالة جديدة من {incomingNotification.sender}
            </div>
            <div className="popup-notification-body">
              {incomingNotification.message}
            </div>
          </div>
        </div>
      )}
      <Routes>
        <Route path="/login" element={!token ? <Login /> : <Navigate to="/" replace />} />
        <Route path="/register" element={!token ? <Register /> : <Navigate to="/" replace />} />
        <Route path="/verify-otp" element={!token ? <OTPVerification /> : <Navigate to="/" replace />} />
        <Route path="/profile" element={token ? <Profile /> : <Navigate to="/login" replace />} />
        <Route path="*" element={token ? <ChatApp /> : <Navigate to="/login" replace />} />
      </Routes>
      </div>
      )}
    </Router>
  );
}

export default App;
