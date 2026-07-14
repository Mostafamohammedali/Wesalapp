import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Trash2, Save, User, LogOut, Check, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuthStore, useChatStore } from '../store';

function Profile() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { setMessages, disconnectSocket } = useChatStore();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [profilePicture, setProfilePicture] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [nameEdited, setNameEdited] = useState(false);
  const [usernameEdited, setUsernameEdited] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await api.get('profile/');
      setDisplayName(res.data.display_name || '');
      setUsername(res.data.username || '');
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
    reader.onloadend = () => {
      setPreviewImage(reader.result);
    };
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
    } catch (error) {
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
    } catch (error) {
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
    } catch (error) {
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
    setSaving(true);
    try {
      const res = await api.put('profile/', { username: username.trim() });
      setUsername(res.data.username);
      setUsernameEdited(false);
      toast.success('Username updated!');
    } catch (error) {
      const msg = error.response?.data?.error || 'Failed to update username';
      toast.error(msg);
      setUsername(user?.username || '');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    setMessages([]);
    disconnectSocket();
    logout();
  };

  const handleBack = () => {
    setExiting(true);
    setTimeout(() => navigate('/'), 300);
  };

  const currentImage = previewImage || profilePicture;

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
          <div className="text-sm text-muted">Loading profile...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen">
      <div className={`w-full md:w-[420px] mx-auto glass-sidebar flex flex-col ${exiting ? 'profile-exit' : 'profile-enter'}`}>
        {/* Header */}
        <div className="px-5 py-4 flex items-center gap-3 glass-header profile-fade-up" style={{ animationDelay: '0s' }}>
          <button onClick={handleBack} className="btn-icon">
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-lg font-bold text-light-800">Profile</h1>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {/* Avatar Section */}
          <div className="flex flex-col items-center mb-8 profile-fade-up" style={{ animationDelay: '0.1s' }}>
            <div className="relative mb-5">
              <div className="absolute -inset-1 rounded-full bg-gradient-to-br from-blue-500/20 to-purple-500/20 blur-lg profile-avatar-glow" />
              {currentImage ? (
                <img
                  src={currentImage}
                  alt="Profile"
                  className="relative w-32 h-32 rounded-full object-cover border-[3px] border-white/50 shadow-xl"
                />
              ) : (
                <div className="relative w-32 h-32 rounded-full avatar avatar-gradient flex items-center justify-center text-4xl shadow-xl border-[3px] border-white/50">
                  {user?.username?.charAt(0).toUpperCase()}
                </div>
              )}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-1 right-1 w-10 h-10 rounded-full btn-primary flex items-center justify-center shadow-lg hover:scale-110 transition-transform duration-200"
              >
                <Camera size={18} />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageSelect}
                className="hidden"
              />
            </div>

            {/* Image Actions */}
            {previewImage && (
              <div className="flex gap-3 profile-fade-up">
                <button
                  onClick={handleSavePicture}
                  disabled={saving}
                  className="btn-primary px-6 py-2.5 text-sm flex items-center gap-2 rounded-xl"
                >
                  <Check size={16} />
                  {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  onClick={() => setPreviewImage(null)}
                  className="btn-ghost px-6 py-2.5 text-sm flex items-center gap-2 rounded-xl"
                >
                  <X size={16} />
                  Cancel
                </button>
              </div>
            )}

            {profilePicture && !previewImage && (
              <button
                onClick={handleDeletePicture}
                className="mt-3 px-5 py-2 text-xs font-medium text-red-500 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all duration-200 flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                Remove photo
              </button>
            )}
          </div>

          {/* Display Name Section */}
          <div className="mb-6 profile-fade-up" style={{ animationDelay: '0.2s' }}>
            <div className="glass-panel-solid p-4">
              <label className="label-text mb-2 block">Display Name</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => { setDisplayName(e.target.value); setNameEdited(true); }}
                  placeholder="Enter your display name"
                  className="glass-input flex-1 text-sm"
                  maxLength={100}
                />
                {nameEdited && displayName.trim() && (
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
          </div>

          {/* Username Section */}
          <div className="mb-8 profile-fade-up" style={{ animationDelay: '0.3s' }}>
            <div className="glass-panel-solid p-4">
              <label className="label-text mb-2 block">Username</label>
              <div className="flex gap-2">
                <div className="flex items-center gap-2 flex-1">
                  <div className="w-8 h-8 rounded-lg bg-light-100 flex items-center justify-center shrink-0">
                    <User size={16} className="text-light-500" />
                  </div>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => { setUsername(e.target.value.replace(/\s/g, '')); setUsernameEdited(true); }}
                    placeholder="Enter username"
                    className="glass-input flex-1 text-sm"
                    maxLength={150}
                  />
                </div>
                {usernameEdited && username.trim() && (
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
            </div>
          </div>

          {/* Logout */}
          <div className="profile-fade-up" style={{ animationDelay: '0.4s' }}>
            <button
              onClick={handleLogout}
              className="w-full py-3 text-sm font-semibold text-red-500 hover:text-white hover:bg-red-500 border border-red-200 hover:border-red-500 rounded-2xl transition-all duration-300 flex items-center justify-center gap-2"
            >
              <LogOut size={16} />
              Logout
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Profile;
