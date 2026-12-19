import { io, type Socket } from 'socket.io-client';
import { getFirebaseIdTokenIfSignedIn } from '../lib/firebase.ts';

export async function apiRequest<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const fbToken = await getFirebaseIdTokenIfSignedIn();
  if (fbToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${fbToken}`);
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
    const fbToken = await getFirebaseIdTokenIfSignedIn();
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
