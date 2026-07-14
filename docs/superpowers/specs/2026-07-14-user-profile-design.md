# User Profile Feature Design

**Date:** 2026-07-14  
**Status:** Approved  
**Approach:** Base64 image storage in database

## Overview

Add a user profile page that allows users to:
1. Upload, change, or delete a profile picture (visible to all users)
2. Add or change a display name (cannot delete, visible to all users)

## Backend Changes

### User Model (`chat/models.py`)

Add two fields to the `User` model:

```python
profile_picture = models.TextField(blank=True, null=True)  # base64 image string
display_name = models.CharField(max_length=100, blank=True)  # if empty, show username
```

- `profile_picture`: Stores the full base64 data URL (e.g., `data:image/png;base64,...`). Nullable means no picture set.
- `display_name`: If blank, the system falls back to `username` for display purposes.

### API Endpoints (`chat/views.py` + `chat/urls.py`)

#### `GET /api/profile/`
- **Permission:** IsAuthenticated
- **Response:**
```json
{
  "id": "uuid",
  "username": "john",
  "email": "john@example.com",
  "display_name": "John Doe",
  "profile_picture": "data:image/png;base64,..."
}
```

#### `PUT /api/profile/`
- **Permission:** IsAuthenticated
- **Request body (both fields optional):**
```json
{
  "display_name": "New Name",
  "profile_picture": "data:image/jpeg;base64,..."
}
```
- **Response:** Updated profile data (same as GET)
- **Validation:** display_name max 100 chars. Profile picture should be a valid base64 data URL.

#### `DELETE /api/profile/picture/`
- **Permission:** IsAuthenticated
- **Action:** Sets `profile_picture` to null
- **Response:**
```json
{
  "message": "Profile picture deleted."
}
```

### Serializer Update (`chat/serializers.py`)

Update `UserSerializer` to include new fields:

```python
class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'display_name', 'profile_picture']
```

### URL Configuration (`chat/urls.py`)

Add profile endpoints:
```python
path('profile/', ProfileView.as_view(), name='profile'),
path('profile/picture/', ProfilePictureDeleteView.as_view(), name='profile-picture-delete'),
```

## Frontend Changes

### New Page: `Profile.jsx` (`frontend/src/pages/Profile.jsx`)

**Layout:**
- Full-screen page with glass design (consistent with app theme)
- Back arrow button to return to chat
- Profile picture section (centered, large)
- Display name input section
- Save buttons for each section

**Profile Picture Section:**
- Large circular avatar (120x120px) showing current picture or initial letter
- "Change Picture" button → hidden file input (accepts image/*)
- On file select: show preview, then save button
- "Delete Picture" button (only visible if picture exists)
- Image is converted to base64 via FileReader API before sending to backend

**Display Name Section:**
- Text input showing current display name (or placeholder "Enter display name")
- Save button
- Cannot be empty when saved — must have a value

**State Management:**
- Local state for profile data, loading states, preview image
- Fetch profile on mount via `GET /api/profile/`
- Update via `PUT /api/profile/`
- Delete picture via `DELETE /api/profile/picture/`

### Updates to `ChatApp.jsx`

**Sidebar header:**
- Add profile icon button (UserCircle from lucide-react) next to WhatsApp Pro
- Clicking it navigates to `/profile`

**Sidebar contacts list:**
- Replace initial-letter avatars with profile pictures where available
- Fallback to initial letter if no profile_picture

**Chat header:**
- Show contact's profile picture in the chat header avatar
- Fallback to initial letter

**Search results:**
- Show profile picture in search result user items
- Fallback to initial letter

### Router Update (`App.jsx`)

Add route:
```jsx
<Route path="/profile" element={token ? <Profile /> : <Navigate to="/login" replace />} />
```

## Data Flow

1. **Upload picture:** User selects image → JS FileReader reads as base64 → preview shown → user clicks save → `PUT /api/profile/` with base64 string → backend saves to DB
2. **Change display name:** User types new name → clicks save → `PUT /api/profile/` → backend updates field
3. **Delete picture:** User clicks delete → `DELETE /api/profile/picture/` → backend sets field to null
4. **Viewing others' profiles:** When loading contacts/messages → API returns `profile_picture` and `display_name` → frontend renders images instead of initials

## File Changes Summary

| File | Change |
|------|--------|
| `backend/chat/models.py` | Add `profile_picture`, `display_name` fields to User |
| `backend/chat/serializers.py` | Add new fields to UserSerializer |
| `backend/chat/views.py` | Add ProfileView, ProfilePictureDeleteView |
| `backend/chat/urls.py` | Add profile URL patterns |
| `frontend/src/pages/Profile.jsx` | New profile page component |
| `frontend/src/pages/ChatApp.jsx` | Add profile icon, show pictures in contacts/header/search |
| `frontend/src/App.jsx` | Add `/profile` route |
