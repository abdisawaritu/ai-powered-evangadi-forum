// The profile edit form: checks and the PATCH /api/profile body.
//
// The avatar field starts as the saved picture, which for an uploaded file
// is a server path ("/uploads/avatars/…"), not an http(s) URL. That value is
// neither re-checked nor re-sent: only a changed field is, so saving a name or
// bio never rejects or replaces an uploaded picture.

const sameAvatar = (formValue, savedAvatarUrl) =>
  (formValue || "").trim() === (savedAvatarUrl || "").trim();

/** The first problem with the form, or "" when it can be saved. */
export function validateProfileForm(form, savedAvatarUrl) {
  if (form.firstName.trim().length < 2 || form.firstName.trim().length > 50)
    return "First name must be between 2 and 50 characters.";
  if (form.lastName.trim().length < 2 || form.lastName.trim().length > 50)
    return "Last name must be between 2 and 50 characters.";
  if (form.bio.length > 500) return "Bio must be 500 characters or fewer.";
  const avatar = form.avatarUrl.trim();
  if (avatar && !sameAvatar(avatar, savedAvatarUrl)) {
    try {
      const url = new URL(avatar);
      if (url.protocol !== "http:" && url.protocol !== "https:")
        return "Avatar must use an HTTP or HTTPS URL.";
      if (avatar.length > 2048) return "Avatar URL is too long.";
    } catch {
      return "Enter a valid avatar URL.";
    }
  }
  return "";
}

/** The PATCH body: avatarUrl only when it was changed (cleared = null). */
export function profileUpdatePayload(form, savedAvatarUrl) {
  const payload = {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    bio: form.bio.trim() || null,
  };
  if (!sameAvatar(form.avatarUrl, savedAvatarUrl))
    payload.avatarUrl = form.avatarUrl.trim() || null;
  return payload;
}
