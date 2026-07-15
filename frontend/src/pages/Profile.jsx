import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Trash2, Save, User, LogOut, Check, X, Loader2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuthStore, useChatStore } from '../store';

function Profile() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { setMessages, disconnectSocket } = useChatStore();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [originalUsername, setOriginalUsername] = useState('');
  const [profilePicture, setProfilePicture] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [nameEdited, setNameEdited] = useState(false);
  const [usernameEdited, setUsernameEdited] = useState(false);
  const fileInputRef = useRef(null);

  const [usernameStatus, setUsernameStatus] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const usernameTimer = useRef(null);

  const checkUsername = useCallback(async (value) => {
    if (value.length < 3) {
      setUsernameStatus(null);
      return;
    }
    if (value === originalUsername) {
      setUsernameStatus('available');
      return;
    }
    setUsernameStatus('checking');
    try {
      const res = await api.get(`check-availability/?username=${value}`);
      setUsernameStatus(res.data.username?.available ? 'available' : 'taken');
    } catch {
      setUsernameStatus(null);
    }
  }, [originalUsername]);

  const handleUsernameChange = (e) => {
    const value = e.target.value.replace(/\s/g, '');
    setUsername(value);
    setUsernameEdited(true);
    clearTimeout(usernameTimer.current);
    usernameTimer.current = setTimeout(() => checkUsername(value), 400);
  };

  useEffect(() => {
    return () => clearTimeout(usernameTimer.current);
  }, []);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await api.get('profile/');
      setDisplayName(res.data.display_name || '');
      setUsername(res.data.username || '');
      setOriginalUsername(res.data.username || '');
      setProfilePicture(res.data.profile_picture);
    } catch (error) {
      toast.error('Failed to load profile');
    } finally {
      setLoading(false);
    }
  };

  const handleImageSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image must be less than 2MB');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setPreviewImage(reader.result);
    reader.readAsDataURL(file);
  };

  const handleSavePicture = async () => {
    if (!previewImage) return;
    setSaving(true);
    try {
      await api.put('profile/', { profile_picture: previewImage });
      setProfilePicture(previewImage);
      setPreviewImage(null);
      toast.success('Profile picture updated!');
    } catch {
      toast.error('Failed to update picture');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePicture = async () => {
    try {
      await api.delete('profile/picture/');
      setProfilePicture(null);
      setPreviewImage(null);
      toast.success('Profile picture deleted!');
    } catch {
      toast.error('Failed to delete picture');
    }
  };

  const handleSaveName = async () => {
    if (!displayName.trim()) {
      toast.error('Display name cannot be empty');
      return;
    }
    setSaving(true);
    try {
      await api.put('profile/', { display_name: displayName.trim() });
      setNameEdited(false);
      toast.success('Display name updated!');
    } catch {
      toast.error('Failed to update name');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveUsername = async () => {
    if (!username.trim()) {
      toast.error('Username cannot be empty');
      return;
    }
    if (username.trim().length < 3) {
      toast.error('Username must be at least 3 characters');
      return;
    }
    if (usernameStatus === 'taken') return;
    setSaving(true);
    try {
      const res = await api.put('profile/', { username: username.trim() });
      setUsername(res.data.username);
      setOriginalUsername(res.data.username);
      setUsernameEdited(false);
      setUsernameStatus(null);
      toast.success('Username updated!');
    } catch (error) {
      const msg = error.response?.data?.error || 'Failed to update username';
      toast.error(msg);
      setUsername(originalUsername);
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    setMessages([]);
    disconnectSocket();
    logout();
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await api.delete('profile/delete/');
      toast.success('Account deleted successfully.');
      logout();
      navigate('/login');
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to delete account');
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
    }
  };

  const handleBack = () => navigate('/');

  const currentImage = previewImage || profilePicture;
  const canSaveUsername = usernameEdited && username.trim() && username !== originalUsername && usernameStatus !== 'taken' && usernameStatus !== 'checking';
  const canSaveName = nameEdited && displayName.trim();

  const StatusIcon = ({ status }) => {
    if (status === 'checking') return <Loader2 size={14} className="animate-spin text-light-400" />;
    if (status === 'available') return <Check size={14} className="text-green-500" />;
    if (status === 'taken') return <X size={14} className="text-red-400" />;
    return null;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
          <div className="text-sm text-muted">Loading profile...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-primary/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-violet/10 rounded-full blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/5 rounded-full blur-[120px]" />
      </div>

      <div className="w-full max-w-md relative animate-fade-in">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <button onClick={handleBack} className="btn-icon">
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-2xl font-bold text-light-800">{user?.username || 'Profile'}</h1>
        </div>

        {/* Avatar Section */}
        <div className="flex flex-col items-center mb-6">
          <div className="relative mb-4 group">
            <div className="absolute -inset-1.5 rounded-full bg-gradient-to-br from-blue-500/25 to-purple-500/25 blur-xl profile-avatar-glow" />
            {currentImage ? (
              <img
                src={currentImage}
                alt="Profile"
                className="relative w-32 h-32 rounded-full object-cover border-[3px] border-white/60 shadow-2xl"
              />
            ) : (
              <div className="relative w-32 h-32 rounded-full avatar avatar-gradient flex items-center justify-center text-5xl shadow-2xl border-[3px] border-white/60">
                {user?.username?.charAt(0).toUpperCase()}
              </div>
            )}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="absolute inset-0 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-300 cursor-pointer"
            >
              <div className="absolute inset-0 rounded-full bg-black/30 backdrop-blur-sm" />
              <div className="relative z-10 flex flex-col items-center gap-1">
                <div className="w-11 h-11 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center shadow-lg border border-white/40">
                  <Camera size={20} className="text-blue-600" />
                </div>
                <span className="text-[11px] font-semibold text-white drop-shadow-md">Change Photo</span>
              </div>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageSelect}
              className="hidden"
            />
          </div>

          {previewImage && (
            <div className="flex gap-3">
              <button
                onClick={handleSavePicture}
                disabled={saving}
                className="btn-primary px-6 py-2.5 text-sm flex items-center gap-2 rounded-xl"
              >
                <Check size={15} />
                {saving ? 'Saving...' : 'Confirm'}
              </button>
              <button
                onClick={() => setPreviewImage(null)}
                className="btn-ghost px-6 py-2.5 text-sm flex items-center gap-2 rounded-xl"
              >
                <X size={15} />
                Cancel
              </button>
            </div>
          )}

          {profilePicture && !previewImage && (
            <button
              onClick={handleDeletePicture}
              className="mt-3 px-5 py-2 text-xs font-medium text-red-500 hover:text-white hover:bg-red-500 border border-red-200 hover:border-red-500 rounded-xl transition-all duration-300 flex items-center gap-1.5"
            >
              <Trash2 size={13} />
              Remove photo
            </button>
          )}
        </div>

        {/* Form Card */}
        <div className="glass-panel p-6 flex flex-col gap-5">
          {/* Display Name */}
          <div className="space-y-2">
            <label className="label-text">Display Name</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={displayName}
                onChange={(e) => { setDisplayName(e.target.value); setNameEdited(true); }}
                placeholder="Enter your display name"
                className="glass-input flex-1"
                maxLength={100}
              />
              {canSaveName && (
                <button
                  onClick={handleSaveName}
                  disabled={saving}
                  className="btn-primary px-4 py-2 text-sm flex items-center gap-1.5 rounded-xl shrink-0"
                >
                  <Save size={14} />
                  Save
                </button>
              )}
            </div>
          </div>

          {/* Username */}
          <div className="space-y-2">
            <label className="label-text">Username</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <User size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-light-400" />
                <input
                  type="text"
                  value={username}
                  onChange={handleUsernameChange}
                  placeholder="Choose a username"
                  className={`glass-input w-full pl-11 pr-10 ${
                    usernameStatus === 'taken' ? 'border-red-300/60' :
                    usernameStatus === 'available' ? 'border-green-300/60' : ''
                  }`}
                  maxLength={150}
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <StatusIcon status={usernameStatus} />
                </div>
              </div>
              {canSaveUsername && (
                <button
                  onClick={handleSaveUsername}
                  disabled={saving}
                  className="btn-primary px-4 py-2 text-sm flex items-center gap-1.5 rounded-xl shrink-0"
                >
                  <Save size={14} />
                  Save
                </button>
              )}
            </div>
            {usernameStatus === 'taken' && (
              <p className="text-xs text-red-400">This username is already taken or reserved</p>
            )}
            {usernameStatus === 'available' && username !== originalUsername && (
              <p className="text-xs text-green-500">Username is available</p>
            )}
          </div>
        </div>

        {/* Logout */}
        <div className="mt-6 flex flex-col gap-3">
          <button
            onClick={handleLogout}
            className="w-full py-3 text-sm font-semibold text-red-500 hover:text-white hover:bg-red-500 border border-red-200 hover:border-red-500 rounded-2xl transition-all duration-300 flex items-center justify-center gap-2"
          >
            <LogOut size={16} />
            Logout
          </button>
          <button
            onClick={() => setShowDeleteModal(true)}
            className="w-full py-3 text-sm font-semibold text-red-400 hover:text-white hover:bg-red-600 border border-red-100 hover:border-red-600 rounded-2xl transition-all duration-300 flex items-center justify-center gap-2"
          >
            <Trash2 size={16} />
            Delete Account
          </button>
        </div>
      </div>

      {/* Delete Account Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !deleting && setShowDeleteModal(false)} />
          <div className="relative glass-panel-solid p-6 w-full max-w-sm rounded-3xl animate-fade-in" style={{ boxShadow: '0 25px 60px rgba(0,0,0,0.3)' }}>
            <div className="flex flex-col items-center text-center">
              <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mb-4">
                <AlertTriangle size={32} className="text-red-500" />
              </div>
              <h3 className="text-xl font-bold text-light-800 mb-2">Delete Account</h3>
              <p className="text-sm text-muted mb-6 leading-relaxed">
                Are you sure you want to delete your account? This action is permanent and cannot be undone. All your data, messages, and connections will be permanently removed.
              </p>
              <div className="flex gap-3 w-full">
                <button
                  onClick={() => setShowDeleteModal(false)}
                  disabled={deleting}
                  className="flex-1 py-3 text-sm font-semibold text-light-700 hover:text-light-800 bg-white/30 hover:bg-white/50 border border-white/20 rounded-2xl transition-all duration-200"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteAccount}
                  disabled={deleting}
                  className="flex-1 py-3 text-sm font-semibold text-white bg-red-500 hover:bg-red-600 rounded-2xl transition-all duration-200 flex items-center justify-center gap-2"
                >
                  {deleting ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <Trash2 size={15} />
                      Delete
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Profile;
