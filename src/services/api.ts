import type { BootstrapPayload, PublicUser } from '../types/workforce';

// Session token held strictly in memory (not localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Lỗi kết nối (${res.status})`);
  }
  return data as T;
}

export const api = {
  initDemoSession: async (userId?: string): Promise<{ token: string; user: PublicUser }> => {
    const res = await request<{ token: string; user: PublicUser }>('/api/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
    setAuthToken(res.token);
    return res;
  },

  login: async (username: string, password: string): Promise<{ token: string; user: PublicUser }> => {
    const res = await request<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setAuthToken(res.token);
    return res;
  },

  bootstrap: (): Promise<BootstrapPayload> => request<BootstrapPayload>('/api/bootstrap'),

  // Master data
  createVendor: (payload: Record<string, unknown>) =>
    request('/api/vendors', { method: 'POST', body: JSON.stringify(payload) }),
  updateVendor: (id: string, payload: Record<string, unknown>) =>
    request(`/api/vendors/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteVendor: (id: string) => request(`/api/vendors/${id}`, { method: 'DELETE' }),

  createPosition: (payload: Record<string, unknown>) =>
    request('/api/positions', { method: 'POST', body: JSON.stringify(payload) }),
  updatePosition: (id: string, payload: Record<string, unknown>) =>
    request(`/api/positions/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deletePosition: (id: string) => request(`/api/positions/${id}`, { method: 'DELETE' }),

  createTeam: (payload: Record<string, unknown>) =>
    request('/api/teams', { method: 'POST', body: JSON.stringify(payload) }),
  updateTeam: (id: string, payload: Record<string, unknown>) =>
    request(`/api/teams/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteTeam: (id: string) => request(`/api/teams/${id}`, { method: 'DELETE' }),

  createCycle: (payload: Record<string, unknown>) =>
    request('/api/cycles', { method: 'POST', body: JSON.stringify(payload) }),
  updateCycle: (id: string, payload: Record<string, unknown>) =>
    request(`/api/cycles/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  // Declarations
  saveDeclaration: (payload: Record<string, unknown>) =>
    request('/api/declarations/save', { method: 'POST', body: JSON.stringify(payload) }),

  // Approvals
  approveWeekly: (weeklyId: string, comment?: string) =>
    request(`/api/approvals/${weeklyId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    }),
  rejectWeekly: (weeklyId: string, reason: string) =>
    request(`/api/approvals/${weeklyId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  approveAllWeekly: (weekCode?: string) =>
    request('/api/approvals/approve-all', {
      method: 'POST',
      body: JSON.stringify({ weekCode }),
    }),

  // Workforce Changes
  createChange: (payload: Record<string, unknown>) =>
    request('/api/changes', { method: 'POST', body: JSON.stringify(payload) }),
  deleteChange: (id: string) => request(`/api/changes/${id}`, { method: 'DELETE' }),

  // Workforce Plans
  savePlan: (payload: Record<string, unknown>) =>
    request('/api/plans', { method: 'POST', body: JSON.stringify(payload) }),
  copyPreviousPlans: () => request('/api/plans/copy-previous', { method: 'POST' }),

  // Users & Roles
  createUser: (payload: Record<string, unknown>) =>
    request('/api/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id: string, payload: Record<string, unknown>) =>
    request(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  updateRole: (id: string, payload: Record<string, unknown>) =>
    request(`/api/roles/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  resetDemo: () => request('/api/reset-demo', { method: 'POST' }),
};
