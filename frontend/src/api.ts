const API_URL = import.meta.env.VITE_API_URL || '/api/v1';

// Token helpers
export const getToken = () => localStorage.getItem('token');
export const setToken = (token: string) => localStorage.setItem('token', token);
export const clearToken = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
};
export const getUser = () => {
  const user = localStorage.getItem('user');
  return user ? JSON.parse(user) : null;
};
export const setUser = (user: any) => localStorage.setItem('user', JSON.stringify(user));

// Common request function
async function request(endpoint: string, options: RequestInit = {}) {
  const token = getToken();
  const headers: HeadersInit = {
    'Accept': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return null;
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Something went wrong');
  }

  return data;
}

export const api = {
  // Authentication
  auth: {
    register: (body: any) => request('/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    login: (body: any) => request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  },

  // Document Management
  documents: {
    upload: (file: File, description?: string) => {
      const formData = new FormData();
      formData.append('file', file);
      if (description) {
        formData.append('description', description);
      }
      return request('/documents/upload', {
        method: 'POST',
        body: formData,
      });
    },
    list: () => request('/documents/'),
    delete: (id: string) => request(`/documents/${id}`, {
      method: 'DELETE',
    }),
    getVersions: (id: string) => request(`/documents/${id}/versions`),
  },

  // Chat
  chat: {
    createSession: (title: string) => request('/chat/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    }),
    listSessions: () => request('/chat/sessions'),
    deleteSession: (id: string) => request(`/chat/sessions/${id}`, {
      method: 'DELETE',
    }),
    getMessages: (sessionId: string) => request(`/chat/sessions/${sessionId}/messages`),
    sendMessage: (sessionId: string, content: string, provider?: string) => request(`/chat/sessions/${sessionId}/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, llm_provider: provider }),
    }),
    submitFeedback: (messageId: string, rating: number, comment?: string) => request(`/chat/messages/${messageId}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating, comment }),
    }),
  },

  // Analytics & Evaluation
  analytics: {
    getDashboard: () => request('/analytics/dashboard'),
    evaluateMessage: (messageId: string) => request(`/analytics/messages/${messageId}/evaluate`, {
      method: 'POST',
    }),
  },

  // Admin Panel
  admin: {
    listUsers: () => request('/admin/users'),
    updateUserRole: (userId: string, role: string) => request(`/admin/users/${userId}/role?role=${role}`, {
      method: 'PUT',
    }),
    listDocuments: () => request('/admin/documents'),
    getAuditLogs: () => request('/admin/audit-logs'),
  },
};
