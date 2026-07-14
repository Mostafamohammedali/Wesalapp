import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Trash2, Save, User, LogOut } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuthStore, useChatStore } from '../store';

function Profile() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { setMessages, disconnectSocket } = useChatStore();
  const [displayName, setDisplayName] = useState('');
  const [profilePicture, setProfilePicture] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await api.get('profile/');
      setDisplayName(res.data.display_name || '');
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
      toast.success('Display name updated!');
    } catch (error) {
      toast.error('Failed to update name');
    } finally {
      setSaving(false);
    }
  };

  const currentImage = previewImage || profilePicture;

  const handleLogout = () => {
    setMessages([]);
    disconnectSocket();
    logout();
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-sm text-muted">Loading profile...</div>
      </div>
    );
  }

  return (
    <div className="flex h-screen">
      <div className="w-full md:w-[420px] mx-auto glass-sidebar flex flex-col">
        <div className="px-5 py-4 flex items-center gap-3 glass-header">
          <button onClick={() => navigate('/')} className="btn-icon">
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-lg font-bold text-light-800">Profile</h1>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-8">
          <div className="flex flex-col items-center mb-10">
            <div className="relative mb-5">
              {currentImage ? (
                <img
                  src={currentImage}
                  alt="Profile"
                  className="w-28 h-28 rounded-full object-cover border-2 border-white/40 shadow-lg"
                />
              ) : (
                <div className="w-28 h-28 rounded-full avatar avatar-gradient flex items-center justify-center text-3xl">
                  {user?.username?.charAt(0).toUpperCase()}
                </div>
              )}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-0 right-0 w-10 h-10 rounded-full btn-primary flex items-center justify-center shadow-lg"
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

            {previewImage && (
              <div className="flex gap-3 mb-4">
                <button
                  onClick={handleSavePicture}
                  disabled={saving}
                  className="btn-primary px-5 py-2.5 text-sm flex items-center gap-2"
                >
                  <Save size={16} />
                  {saving ? 'Saving...' : 'Save Picture'}
                </button>
                <button
                  onClick={() => setPreviewImage(null)}
                  className="btn-ghost px-5 py-2.5 text-sm"
                >
                  Cancel
                </button>
              </div>
            )}

            {profilePicture && !previewImage && (
              <button
                onClick={handleDeletePicture}
                className="btn-cancel px-5 py-2.5 text-sm flex items-center gap-2 mt-2"
              >
                <Trash2 size={16} />
                Delete Picture
              </button>
            )}
          </div>

          <div className="space-y-3">
            <label className="label-text">Display Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Enter your display name"
              className="glass-input w-full"
              maxLength={100}
            />
            <button
              onClick={handleSaveName}
              disabled={saving || !displayName.trim()}
              className="btn-primary px-5 py-2.5 text-sm flex items-center gap-2 disabled:opacity-40"
            >
              <Save size={16} />
              Save Name
            </button>
          </div>

          <div className="space-y-3 mt-6">
            <label className="label-text">Username</label>
            <div className="glass-input w-full opacity-60 cursor-not-allowed flex items-center gap-2">
              <User size={16} className="text-light-400" />
              {user?.username}
            </div>
          </div>

          <div className="mt-8">
            <button
              onClick={handleLogout}
              className="btn-cancel w-full px-5 py-2.5 text-sm flex items-center justify-center gap-2"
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
