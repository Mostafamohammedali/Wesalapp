# User Profile Feature Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a user profile page with profile picture (base64) and display name, visible across the app.

**Architecture:** Backend adds two fields to User model (profile_picture as TextField for base64, display_name as CharField), new API endpoints for CRUD, and a frontend Profile page with upload/delete picture and name editing. Profile data propagates to contacts, chat header, and search results.

**Tech Stack:** Django, Django REST Framework, React 19, Tailwind CSS 4, Zustand, Lucide React, Axios

## Global Constraints

- Django User model uses UUID primary key and email as USERNAME_FIELD
- Frontend uses glass design system (see `frontend/src/index.css`)
- API base URL: `http://localhost:8000/api/`
- JWT auth via `Authorization: Bearer <token>` header
- All new frontend components follow existing patterns in `ChatApp.jsx`

---

### Task 1: Add Profile Fields to User Model

**Files:**
- Modify: `backend/chat/models.py:19-30`
- Create: `backend/chat/migrations/000X_add_profile_fields.py` (auto-generated)

**Interfaces:**
- Produces: `User.profile_picture` (TextField), `User.display_name` (CharField)

- [ ] **Step 1: Add fields to User model**

In `backend/chat/models.py`, add to the `User` class after `is_active`:

```python
profile_picture = models.TextField(blank=True, null=True)
display_name = models.CharField(max_length=100, blank=True)
```

- [ ] **Step 2: Generate migration**

Run: `python manage.py makemigrations chat`
Expected: Creates migration file for adding two fields

- [ ] **Step 3: Apply migration**

Run: `python manage.py migrate`
Expected: Migration applies successfully

- [ ] **Step 4: Commit**

```bash
git add backend/chat/models.py backend/chat/migrations/
git commit -m "feat: add profile_picture and display_name fields to User model"
```

---

### Task 2: Update UserSerializer

**Files:**
- Modify: `backend/chat/serializers.py:7-10`

**Interfaces:**
- Consumes: `User.profile_picture`, `User.display_name` (from Task 1)
- Produces: Updated `UserSerializer` with new fields

- [ ] **Step 1: Update UserSerializer fields**

In `backend/chat/serializers.py`, change the `UserSerializer` fields:

```python
class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'display_name', 'profile_picture']
```

- [ ] **Step 2: Commit**

```bash
git add backend/chat/serializers.py
git commit -m "feat: add profile fields to UserSerializer"
```

---

### Task 3: Add Profile API Views

**Files:**
- Modify: `backend/chat/views.py` (add at end)
- Modify: `backend/chat/urls.py`

**Interfaces:**
- Consumes: `UserSerializer` (from Task 2)
- Produces: `ProfileView`, `ProfilePictureDeleteView`

- [ ] **Step 1: Add ProfileView**

In `backend/chat/views.py`, add at the end of the file:

```python
class ProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = UserSerializer(request.user)
        return Response(serializer.data)

    def put(self, request):
        user = request.user
        display_name = request.data.get('display_name')
        profile_picture = request.data.get('profile_picture')

        if display_name is not None:
            if display_name == '':
                return Response(
                    {"error": "Display name cannot be empty."},
                    status=status.HTTP_400_BAD_REQUEST
                )
            user.display_name = display_name

        if profile_picture is not None:
            user.profile_picture = profile_picture

        user.save()
        serializer = UserSerializer(user)
        return Response(serializer.data)


class ProfilePictureDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request):
        request.user.profile_picture = None
        request.user.save()
        return Response({"message": "Profile picture deleted."})
```

- [ ] **Step 2: Add URL patterns**

In `backend/chat/urls.py`, add imports and URL patterns:

Update imports:
```python
from .views import (
    RegisterView, VerifyOTPView, FollowViewSet,
    FollowRequestViewSet, MessageViewSet, StoryViewSet,
    SearchUserView, CheckAvailabilityView,
    ProfileView, ProfilePictureDeleteView
)
```

Add to urlpatterns (before the router include):
```python
path('profile/', ProfileView.as_view(), name='profile'),
path('profile/picture/', ProfilePictureDeleteView.as_view(), name='profile-picture-delete'),
```

- [ ] **Step 3: Test the API manually**

Run: `python manage.py runserver`
Test with curl or browser:
```
GET http://localhost:8000/api/profile/ (with Bearer token)
PUT http://localhost:8000/api/profile/ with {"display_name": "Test"}
DELETE http://localhost:8000/api/profile/picture/
```

- [ ] **Step 4: Commit**

```bash
git add backend/chat/views.py backend/chat/urls.py
git commit -m "feat: add ProfileView and ProfilePictureDeleteView API endpoints"
```

---

### Task 4: Create Profile Frontend Page

**Files:**
- Create: `frontend/src/pages/Profile.jsx`

**Interfaces:**
- Consumes: `api` from `../api`, `useAuthStore` from `../store`
- Produces: Profile page component with picture upload/delete and display name editing

- [ ] **Step 1: Create Profile.jsx**

Create `frontend/src/pages/Profile.jsx`:

```jsx
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Trash2, Save, User } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuthStore } from '../store';

function Profile() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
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
        {/* Header */}
        <div className="px-5 py-4 flex items-center gap-3 glass-header">
          <button onClick={() => navigate('/')} className="btn-icon">
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-lg font-bold text-light-800">Profile</h1>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-8">
          {/* Profile Picture */}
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

            {/* Image Actions */}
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

          {/* Display Name */}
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

          {/* Username (read-only) */}
          <div className="space-y-3 mt-6">
            <label className="label-text">Username</label>
            <div className="glass-input w-full opacity-60 cursor-not-allowed flex items-center gap-2">
              <User size={16} className="text-light-400" />
              {user?.username}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Profile;
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/pages/Profile.jsx
git commit -m "feat: create Profile page component"
```

---

### Task 5: Add Profile Route to App.jsx

**Files:**
- Modify: `frontend/src/App.jsx:1-10` (imports), `frontend/src/App.jsx:98-103` (routes)

**Interfaces:**
- Consumes: `Profile` from `./pages/Profile`

- [ ] **Step 1: Add import**

In `frontend/src/App.jsx`, add import:

```jsx
import Profile from './pages/Profile';
```

- [ ] **Step 2: Add route**

In `frontend/src/App.jsx`, add route inside `<Routes>`:

```jsx
<Route path="/profile" element={token ? <Profile /> : <Navigate to="/login" replace />} />
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/App.jsx
git commit -m "feat: add /profile route"
```

---

### Task 6: Add Profile Icon to Sidebar Header

**Files:**
- Modify: `frontend/src/pages/ChatApp.jsx:4` (imports), `frontend/src/pages/ChatApp.jsx:396-410` (sidebar header)

**Interfaces:**
- Consumes: `useNavigate` from `react-router-dom`

- [ ] **Step 1: Add useNavigate import and hook**

In `frontend/src/pages/ChatApp.jsx`, add to imports:

```jsx
import { useNavigate } from 'react-router-dom';
```

Add inside `ChatApp` function, after the existing hooks:

```jsx
const navigate = useNavigate();
```

- [ ] **Step 2: Add UserCircle icon import**

Update the lucide-react import to include `UserCircle`:

```jsx
import { LogOut, Search, UserPlus, Send, MessageCircle, Check, X, Users, Bell, ArrowLeft, UserMinus, UserCircle } from 'lucide-react';
```

- [ ] **Step 3: Add profile icon to sidebar header**

In the sidebar header section, replace the existing header content with:

```jsx
<div className="px-5 py-4 flex items-center justify-between">
  <div className="flex items-center gap-3">
    <div className="w-10 h-10 rounded-2xl avatar avatar-gradient flex items-center justify-center">
      <MessageCircle className="text-white" size={20} />
    </div>
    <h1 className="text-lg font-bold text-light-800">WhatsApp Pro</h1>
  </div>
  <div className="flex items-center gap-2">
    <button
      onClick={() => navigate('/profile')}
      className="btn-icon"
      title="Profile"
    >
      <UserCircle size={18} />
    </button>
    <button
      onClick={handleLogout}
      className="btn-icon"
      title="Logout"
    >
      <LogOut size={18} />
    </button>
  </div>
</div>
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages/ChatApp.jsx
git commit -m "feat: add profile icon to sidebar header"
```

---

### Task 7: Show Profile Pictures in Contacts, Chat Header, and Search

**Files:**
- Modify: `frontend/src/pages/ChatApp.jsx` (multiple sections)

**Interfaces:**
- Consumes: `contact.profile_picture`, `contact.display_name`, `activeChat.profile_picture`, `activeChat.display_name`, `sUser.profile_picture`, `sUser.display_name`, `req.requester.profile_picture`, `req.requester.display_name`

- [ ] **Step 1: Create avatar helper component**

In `frontend/src/pages/ChatApp.jsx`, add a helper component before the `ChatApp` function:

```jsx
function UserAvatar({ user: userData, size = 'w-11 h-11', textSize = 'text-sm' }) {
  if (userData?.profile_picture) {
    return (
      <img
        src={userData.profile_picture}
        alt={userData.display_name || userData.username}
        className={`${size} rounded-full object-cover border border-white/30 shadow-sm flex-shrink-0`}
      />
    );
  }
  return (
    <div className={`${size} avatar avatar-gradient ${textSize} flex items-center justify-center`}>
      {(userData?.display_name || userData?.username || '?').charAt(0).toUpperCase()}
    </div>
  );
}
```

- [ ] **Step 2: Update sidebar contacts to use UserAvatar**

Replace the contact avatar in the contacts list (around line 539):

```jsx
<UserAvatar user={contact} size="w-11 h-11" textSize="text-sm" />
```

- [ ] **Step 3: Update chat header to use UserAvatar**

Replace the chat header avatar (around line 577):

```jsx
<UserAvatar user={activeChat} size="w-11 h-11" textSize="text-sm" />
```

Update the chat header name to show display_name:

```jsx
<h2 className="text-sm font-bold text-light-800">
  {activeChat.display_name || activeChat.username}
</h2>
```

- [ ] **Step 4: Update search results to use UserAvatar**

Replace search result avatars (around line 439):

```jsx
<UserAvatar user={sUser} size="w-9 h-9" textSize="text-xs" />
```

Update search result name:

```jsx
<span className="text-sm font-medium text-light-800">
  {sUser.display_name || sUser.username}
</span>
```

- [ ] **Step 5: Update follow request avatars**

Replace follow request avatars (around line 487):

```jsx
<UserAvatar user={req.requester} size="w-9 h-9" textSize="text-xs" />
```

Update follow request name:

```jsx
<div className="text-sm font-medium text-light-800">
  {req.requester.display_name || req.requester.username}
</div>
```

- [ ] **Step 6: Update message sender name display**

In the message reply quote, update the name:

```jsx
<span>الرد على {msg.reply_to.sender.display_name || msg.reply_to.sender.username}</span>
```

- [ ] **Step 7: Update incoming notification toast**

In `App.jsx`, update the toast to use display_name if available:

```jsx
toast(`New message from ${data.sender_display_name || data.sender_username}: ${data.message.substring(0, 20)}...`, {
```

- [ ] **Step 8: Update consumer to send display_name**

In `backend/chat/consumers.py`, update the `chat_message` handler to include display_name:

```python
"sender_display_name": self.user.display_name or self.user.username,
```

Add this line in both the `group_send` and the `send` back to sender in the `receive` method.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/pages/ChatApp.jsx frontend/src/App.jsx backend/chat/consumers.py
git commit -m "feat: display profile pictures and names across the app"
```

---

### Task 8: Update Store to Cache Profile Data

**Files:**
- Modify: `frontend/src/store.js`

**Interfaces:**
- Produces: `useProfileStore` with profile data caching

- [ ] **Step 1: Add profile store**

In `frontend/src/store.js`, add a new store for profile caching:

```javascript
export const useProfileStore = create((set) => ({
  profiles: {},
  setProfile: (userId, profileData) => set((state) => ({
    profiles: { ...state.profiles, [userId]: profileData }
  })),
  getProfile: (userId) => get().profiles[userId],
  clearProfiles: () => set({ profiles: {} }),
}));
```

Note: `get` needs to be passed to the create callback:

```javascript
export const useProfileStore = create((set, get) => ({
  profiles: {},
  setProfile: (userId, profileData) => set((state) => ({
    profiles: { ...state.profiles, [userId]: profileData }
  })),
  getProfile: (userId) => get().profiles[userId],
  clearProfiles: () => set({ profiles: {} }),
}));
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/store.js
git commit -m "feat: add profile store for caching profile data"
```
