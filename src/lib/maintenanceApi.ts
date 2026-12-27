import { auth } from './firebase';

export interface PublicMaintenancePayload {
  active: boolean;
  lastDevNote: string;
}

export interface AdminMaintenancePayload {
  active: boolean;
  keyVersion: number;
  enabledAt: number | null;
  disabledAt: number | null;
  activeDeveloperCount: number;
  lastDevNote: string;
  policyNote: string;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchMaintenanceStatus(): Promise<PublicMaintenancePayload> {
  const res = await fetch('/api/maintenance/status');
  return parseJsonOrThrow<PublicMaintenancePayload>(res);
}

export async function fetchAdminMaintenanceStatus(): Promise<AdminMaintenancePayload> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/maintenance/admin/status', { headers });
  return parseJsonOrThrow<AdminMaintenancePayload>(res);
}

export async function enableServerMaintenance(): Promise<{
  status: AdminMaintenancePayload;
  accessKey: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/maintenance/admin/enable', {
    method: 'POST',
    headers,
  });
  return parseJsonOrThrow(res);
}

export async function disableServerMaintenance(): Promise<AdminMaintenancePayload> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/maintenance/admin/disable', {
    method: 'POST',
    headers,
  });
  return parseJsonOrThrow<AdminMaintenancePayload>(res);
}

export async function verifyServerDeveloperKey(enteredKey: string): Promise<{
  unlocked: boolean;
  keyVersion: number;
  message: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/maintenance/developer/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ enteredKey }),
  });
  return parseJsonOrThrow(res);
}

export async function submitServerDeveloperNote(
  note: string,
): Promise<PublicMaintenancePayload> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/maintenance/developer/note', {
    method: 'POST',
    headers,
    body: JSON.stringify({ note }),
  });
  return parseJsonOrThrow<PublicMaintenancePayload>(res);
}
