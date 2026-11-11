export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const apiKey = env.LIVEKIT_API_KEY ?? (production ? '' : 'devkey');
  const apiSecret = env.LIVEKIT_API_SECRET ?? (production ? '' : 'secret');
  const serverUrl = parseUrl(env.LIVEKIT_SERVER_URL ?? 'http://127.0.0.1:7880', ['http:', 'https:']);
  const browserUrl = parseUrl(
    env.LIVEKIT_PUBLIC_URL ?? (production ? '' : 'ws://127.0.0.1:7880'),
    production ? ['wss:'] : ['ws:', 'wss:'],
  );
  const appOrigin = env.APP_ORIGIN ? parseUrl(env.APP_ORIGIN, ['https:', 'http:']).origin : undefined;

  if (!apiKey || !apiSecret || (production && apiSecret.length < 32)) {
    throw new Error('LIVEKIT_API_KEY ve en az 32 karakterlik LIVEKIT_API_SECRET gerekli.');
  }
  if (production && !appOrigin?.startsWith('https://')) {
    throw new Error('Üretimde APP_ORIGIN bir HTTPS adresi olmalı.');
  }

  return {
    apiKey,
    apiSecret,
    serverUrl: serverUrl.origin,
    browserUrl: browserUrl.origin,
    appOrigin,
    host: env.HOST ?? '127.0.0.1',
    port: integer(env.PORT ?? '3000', 1, 65535, 'PORT'),
    maxParticipants: integer(env.ROOM_MAX_PARTICIPANTS ?? '12', 2, 100, 'ROOM_MAX_PARTICIPANTS'),
    trustProxy: env.TRUST_PROXY === '1' ? 1 : env.TRUST_PROXY === 'loopback' ? 'loopback' : false,
  };
}

function parseUrl(value, protocols) {
  const url = new URL(value);
  if (!protocols.includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Sunucu adresleri yalnızca protokol ve ana makine içermeli.');
  }
  return url;
}

function integer(value, min, max, label) {
  const result = Number(value);
  if (!Number.isInteger(result) || result < min || result > max) {
    throw new Error(`${label} için ${min}–${max} arası bir tam sayı gir.`);
  }
  return result;
}
