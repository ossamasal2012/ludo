import { io, type Socket } from 'socket.io-client';
import { getFirebaseIdTokenIfSignedIn } from '../lib/firebase.ts';

let backendAvailableCache: boolean | null = null;

export async function checkBackendAvailable(): Promise<boolean> {
  if (backendAvailableCache !== null) return backendAvailableCache;
  try {
    const res = await fetch('/api/health', { credentials: 'include' });
    const ct = res.headers.get('content-type') ?? '';
    if (!res.ok || !ct.includes('application/json')) {
      backendAvailableCache = false;
      return false;
    }
    const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    backendAvailableCache = Boolean(data?.ok);
    return backendAvailableCache;
  } catch {
    backendAvailableCache = false;
    return false;
  }
}

export async function apiRequest<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  try {
    const fbToken = await getFirebaseIdTokenIfSignedIn();
    if (fbToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${fbToken}`);
    }
  } catch {
    // Ignore Firebase auth initialization issues on unauthorized static domains
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

let socketInstance: Socket | null = null;

export async function getSocket(forceReconnect = false): Promise<Socket> {
  if (socketInstance && forceReconnect) {
    socketInstance.disconnect();
    socketInstance = null;
  }
  if (!socketInstance) {
    let fbToken: string | null = null;
    try {
      fbToken = await getFirebaseIdTokenIfSignedIn();
    } catch {
      fbToken = null;
    }
    socketInstance = io({
      path: '/socket.io/',
      withCredentials: true,
      auth: fbToken ? { token: fbToken } : {},
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 1000,
    });
  }
  return socketInstance;
}

export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
