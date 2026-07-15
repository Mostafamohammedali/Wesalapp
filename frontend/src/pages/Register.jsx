import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import { Mail, Lock, User, MessageCircle, ArrowRight, Check, X, Loader2 } from 'lucide-react';

function Register() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const [usernameStatus, setUsernameStatus] = useState(null);
  const [emailStatus, setEmailStatus] = useState(null);
  const usernameTimer = useRef(null);
  const emailTimer = useRef(null);

  const checkUsername = useCallback(async (value) => {
    if (value.length < 3) {
      setUsernameStatus(null);
      return;
    }
    setUsernameStatus('checking');
    try {
      const res = await api.get(`check-availability/?username=${value}`);
      setUsernameStatus(res.data.username?.available ? 'available' : 'taken');
    } catch {
      setUsernameStatus(null);
    }
  }, []);

  const checkEmail = useCallback(async (value) => {
    if (!value.includes('@')) {
      setEmailStatus(null);
      return;
    }
    setEmailStatus('checking');
    try {
      const res = await api.get(`check-availability/?email=${value}`);
      setEmailStatus(res.data.email?.available ? 'available' : 'taken');
    } catch {
      setEmailStatus(null);
    }
  }, []);

  const handleUsernameChange = (e) => {
    const value = e.target.value;
    setUsername(value);
    clearTimeout(usernameTimer.current);
    usernameTimer.current = setTimeout(() => checkUsername(value), 400);
  };

  const handleEmailChange = (e) => {
    const value = e.target.value;
    setEmail(value);
    clearTimeout(emailTimer.current);
    emailTimer.current = setTimeout(() => checkEmail(value), 400);
  };

  useEffect(() => {
    return () => {
      clearTimeout(usernameTimer.current);
      clearTimeout(emailTimer.current);
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (usernameStatus === 'taken' || emailStatus === 'taken') return;
    setLoading(true);
    try {
      await api.post('auth/register/', { username, email, password });
      toast.success('Please check your email for the verification code.');
      navigate('/verify-otp', { state: { email } });
    } catch (error) {
      const data = error.response?.data;
      const msg = data?.error
        || (data?.email && `Email: ${data.email.join(', ')}`)
        || (data?.username && `Username: ${data.username.join(', ')}`)
        || (data?.password && `Password: ${data.password.join(', ')}`)
        || 'Registration failed';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const StatusIcon = ({ status }) => {
    if (status === 'checking') return <Loader2 size={14} className="animate-spin text-light-400" />;
    if (status === 'available') return <Check size={14} className="text-green-500" />;
    if (status === 'taken') return <X size={14} className="text-red-400" />;
    return null;
  };

  const inputClass = (status) => {
    if (status === 'taken') return 'glass-input w-full pl-11 pr-10 border-red-300/60';
    if (status === 'available') return 'glass-input w-full pl-11 pr-10 border-green-300/60';
    return 'glass-input w-full pl-11 pr-10';
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background decorations */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-primary/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-violet/10 rounded-full blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/5 rounded-full blur-[120px]" />
      </div>

      <div className="w-full max-w-md relative animate-fade-in">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-gradient-to-br from-primary to-violet mb-4 shadow-glow-lg">
            <MessageCircle className="text-white" size={32} />
          </div>
          <h1 className="text-3xl font-bold text-light-800">Create Account</h1>
          <p className="text-muted text-sm mt-2">Join WhatsApp Pro today</p>
        </div>

        {/* Form Card */}
        <div className="glass-panel p-8">
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <div className="space-y-2">
              <label className="label-text">Username</label>
              <div className="relative">
                <User size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-light-400" />
                <input
                  type="text"
                  placeholder="Choose a username"
                  className={inputClass(usernameStatus)}
                  value={username}
                  onChange={handleUsernameChange}
                  maxLength={150}
                  required
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <StatusIcon status={usernameStatus} />
                </div>
              </div>
              {usernameStatus === 'taken' && (
                <p className="text-xs text-red-400 mt-1">This username is already taken or reserved</p>
              )}
              {usernameStatus === 'available' && (
                <p className="text-xs text-green-500 mt-1">Username is available</p>
              )}
            </div>

            <div className="space-y-2">
              <label className="label-text">Email</label>
              <div className="relative">
                <Mail size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-light-400" />
                <input
                  type="email"
                  placeholder="you@example.com"
                  className={inputClass(emailStatus)}
                  value={email}
                  onChange={handleEmailChange}
                  required
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <StatusIcon status={emailStatus} />
                </div>
              </div>
              {emailStatus === 'taken' && (
                <p className="text-xs text-red-400 mt-1">An account with this email already exists</p>
              )}
              {emailStatus === 'available' && (
                <p className="text-xs text-green-500 mt-1">Email is available</p>
              )}
            </div>

            <div className="space-y-2">
              <label className="label-text">Password</label>
              <div className="relative">
                <Lock size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-light-400" />
                <input
                  type="password"
                  placeholder="Create a strong password"
                  className="glass-input w-full pl-11"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || usernameStatus === 'taken' || emailStatus === 'taken'}
              className="btn-primary w-full flex items-center justify-center gap-2 mt-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  Create Account
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Footer */}
        <p className="text-center text-muted text-sm mt-6">
          Already have an account?{' '}
          <Link to="/login" className="link-accent">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default Register;
