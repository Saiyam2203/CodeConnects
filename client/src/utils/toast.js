import toast from 'react-hot-toast';

/**
 * Centralized toast helpers — single place to tune appearance/duration.
 * Theme-aware: styling is applied via toastOptions in App.jsx using CSS
 * variables, so toasts follow dark/light mode automatically.
 *
 * Keep notifications purposeful: success for completed actions, error for
 * failures needing attention. Noisy "info" toasts are avoided.
 */

function messageOf(err, fallback) {
  return err?.response?.data?.message || err?.message || fallback;
}

export const notify = {
  success: (msg) => toast.success(msg),
  error: (msg) => toast.error(msg),
  loading: (msg) => toast.loading(msg),
  dismiss: (id) => toast.dismiss(id),

  loginSuccess: (name) => toast.success(name ? `Welcome back, ${name.split(' ')[0]}!` : 'Login successful.'),
  loginError: (err) => toast.error(messageOf(err, 'Login failed. Please try again.')),
  registerSuccess: (name) => toast.success(name ? `Welcome to CodeConnects, ${name.split(' ')[0]}!` : 'Registration successful.'),
  registerError: (err) => toast.error(messageOf(err, 'Registration failed. Please try again.')),

  profileUpdated: () => toast.success('Profile updated.'),
  profileError: (err) => toast.error(messageOf(err, 'Failed to update profile.')),

  postCreated: () => toast.success('Post published.'),
  postDeleted: () => toast.success('Post deleted.'),
  postError: (err) => toast.error(messageOf(err, 'Unable to save post.')),

  commentAdded: () => toast.success('Comment posted.'),
  commentDeleted: () => toast.success('Comment deleted.'),
  commentError: (err) => toast.error(messageOf(err, 'Unable to save comment.')),

  likeError: () => toast.error('Unable to update like. Please try again.'),
  followSuccess: (following, name) =>
    toast.success(following ? `Following ${name || 'developer'}.` : 'Unfollowed.'),
  followError: (err) => toast.error(messageOf(err, 'Unable to update follow. Please try again.')),

  projectSaved: (isEdit) => toast.success(isEdit ? 'Project updated.' : 'Project added.'),
  projectDeleted: () => toast.success('Project deleted.'),
  projectError: (err) => toast.error(messageOf(err, 'Unable to save project.')),

  uploadSuccess: () => toast.success('Image uploaded.'),
  uploadError: (err) => toast.error(messageOf(err, 'Upload failed. Please try again.')),

  messageSentError: (err) => toast.error(messageOf(err, 'Message failed to send.')),
  networkError: () => toast.error('Network error. Check your connection and try again.'),
  copied: () => toast.success('Link copied to clipboard.'),
};

export default notify;
