export type Session = { url: string; token: string; isHost: boolean };
export type ModerationAction = 'mute' | 'remove';

async function post<T>(path: string, body: object, signal: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

export function createRoom(signal: AbortSignal) {
  return post<{ code: string }>('/api/rooms', {}, signal);
}

export function joinRoom(code: string, name: string, signal: AbortSignal) {
  return post<Session>(`/api/rooms/${code}/token`, { name }, signal);
}

export function moderateParticipant(code: string, identity: string, action: ModerationAction) {
  return post<{ ok: true }>(`/api/rooms/${code}/moderate`, { identity, action }, AbortSignal.timeout(15_000));
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
