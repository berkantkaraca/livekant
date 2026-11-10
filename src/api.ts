export type Session = { url: string; token: string; isHost: boolean };
export type ModerationAction = 'mute' | 'remove';

const tabOwnerKeys = new Map<string, string>();

function ownerKey(code: string) {
  if (tabOwnerKeys.has(code)) return tabOwnerKeys.get(code);
  try {
    return sessionStorage.getItem(`liveweb.owner.${code}`) ?? undefined;
  } catch {
    return undefined;
  }
}

async function post<T>(path: string, body: object, signal: AbortSignal, owner?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (owner) headers.Authorization = `Bearer ${owner}`;
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error('Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Error(data?.error ?? 'Sunucu geçici olarak yanıt veremiyor. Tekrar dene.');
  }
  return data;
}

export async function createRoom(signal: AbortSignal) {
  const { code, ownerKey: key } = await post<{ code: string; ownerKey: string }>('/api/rooms', {}, signal);
  tabOwnerKeys.set(code, key);
  try {
    sessionStorage.setItem(`liveweb.owner.${code}`, key);
  } catch {
    // Ownership remains available in this page if storage is blocked.
  }
  return { code };
}

export function joinRoom(code: string, name: string, signal: AbortSignal) {
  return post<Session>(`/api/rooms/${code}/token`, { name }, signal, ownerKey(code));
}

export function moderateParticipant(code: string, identity: string, action: ModerationAction) {
  return post<{ ok: true }>(
    `/api/rooms/${code}/moderate`, { identity, action }, AbortSignal.timeout(15_000), ownerKey(code),
  );
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
