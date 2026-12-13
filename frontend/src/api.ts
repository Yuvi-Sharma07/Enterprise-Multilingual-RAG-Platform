const API_URL = import.meta.env.VITE_API_URL || '/api/v1';

/** Static demo build: the backend is replaced by an in-browser mock with sample data. */
export const DEMO = import.meta.env.VITE_DEMO_MODE === 'true';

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

// Backend errors come either as FastAPI `{detail}` (string or validation list)
// or as the custom middleware's `{message}`.
export function extractErrorMessage(data: any): string | null {
  if (!data) return null;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail.map((d: any) => d?.msg).filter(Boolean).join('; ') || null;
  }
  if (typeof data.message === 'string') return data.message;
  return null;
}

// Common request function
async function request(endpoint: string, options: RequestInit = {}) {
  if (DEMO) {
    const { demoRequest } = await import('./demo/mockApi');
    return demoRequest(endpoint, options);
  }

  const token = getToken();
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(extractErrorMessage(data) || `Request failed (${response.status})`);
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
