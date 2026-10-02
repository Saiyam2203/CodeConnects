import api from './api';

export const authService = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  getMe: () => api.get('/auth/me'),
  refresh: () => api.post('/auth/refresh'),
  logout: () => api.post('/auth/logout')
};

export const userService = {
  getUsers: (params) => api.get('/users', { params }),
  getUserById: (id) => api.get(`/users/${id}`),
  updateUser: (id, data) => api.put(`/users/${id}`, data),
  searchUsers: (query, page = 1, limit = 10) => api.get('/users/search', { params: { q: query, page, limit } }),
  getConnections: (id) => api.get(`/users/${id}/connections`),
  followUser: (id) => api.post(`/users/${id}/connect`),
  unfollowUser: (id) => api.delete(`/users/${id}/connect`)
};

export const postService = {
  getPosts: (page = 1, limit = 10) => api.get('/posts', { params: { page, limit } }),
  getPostsByUser: (userId, page = 1, limit = 10) => api.get(`/posts/user/${userId}`, { params: { page, limit } }),
  createPost: (data) => api.post('/posts', data),
  updatePost: (id, data) => api.put(`/posts/${id}`, data),
  deletePost: (id) => api.delete(`/posts/${id}`),
  likePost: (id) => api.post(`/posts/${id}/like`),
  unlikePost: (id) => api.delete(`/posts/${id}/like`),
  getComments: (postId) => api.get(`/posts/${postId}/comments`),
  createComment: (postId, data) => api.post(`/posts/${postId}/comments`, data),
  deleteComment: (commentId) => api.delete(`/comments/${commentId}`)
};

export const projectService = {
  getProjects: (page = 1, limit = 10) => api.get('/projects', { params: { page, limit } }),
  getProjectsByUser: (userId, page = 1, limit = 10) => api.get(`/projects/user/${userId}`, { params: { page, limit } }),
  createProject: (data) => api.post('/projects', data),
  updateProject: (id, data) => api.put(`/projects/${id}`, data),
  deleteProject: (id) => api.delete(`/projects/${id}`)
};

export const uploadService = {
  uploadImage: (type, file, onProgress) => {
    const formData = new FormData();
    formData.append('image', file);
    return api.post(`/uploads/${type}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => {
        if (!e.total) return;
        onProgress?.(Math.round((e.loaded * 100) / e.total));
      }
    });
  }
};

export const notificationService = {
  getNotifications: (params) => api.get('/notifications', { params }),
  getUnreadCount: () => api.get('/notifications/unread-count'),
  markAsRead: (id) => api.put(`/notifications/${id}/read`),
  markAllAsRead: () => api.put('/notifications/read-all')
};

export const messageService = {
  getConversations: () => api.get('/messages/conversations'),
  getOrCreateConversation: (userId) => api.post('/messages/conversations', { userId }),
  getMessages: (conversationId, params) => api.get(`/messages/conversations/${conversationId}/messages`, { params }),
  sendMessage: (conversationId, content) => api.post(`/messages/conversations/${conversationId}/messages`, { content }),
  markConversationRead: (conversationId) => api.put(`/messages/conversations/${conversationId}/read`),
  getUnreadCount: () => api.get('/messages/unread-count')
};
