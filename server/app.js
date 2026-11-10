import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { roomCodePattern } from '../shared/invite.js';
import { createOwner, isRoomOwner, setOwnerCookie } from './owner.js';

const guestIdentityPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function createApp(config, rooms = new RoomServiceClient(
  config.serverUrl, config.apiKey, config.apiSecret, { requestTimeout: 5 },
)) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use((_request, response, next) => {
    response.set({
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    });
    next();
  });

  app.use('/api', (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));
  app.use('/api/rooms', (request, response, next) => {
    if (request.method !== 'POST') return next();
    const origin = request.get('origin');
    if (request.get('sec-fetch-site') === 'cross-site' ||
        (config.appOrigin && origin && origin !== config.appOrigin)) {
      return response.status(403).json({ error: 'Bu kaynaktan oda isteği kabul edilmiyor.' });
    }
    if (!request.is('application/json')) {
      return response.status(415).json({ error: 'JSON isteği bekleniyor.' });
    }
    next();
  }, express.json({ limit: '2kb' }));

  app.post('/api/rooms', limit(10), async (_request, response) => {
    const code = randomBytes(16).toString('base64url');
    const owner = createOwner();
    await rooms.createRoom({
      name: code,
      metadata: owner.metadata,
      emptyTimeout: 600,
      departureTimeout: 180,
      maxParticipants: config.maxParticipants,
    });
    setOwnerCookie(response, code, owner.secret, config.appOrigin?.startsWith('https:'));
    response.status(201).json({ code });
  });

  app.post('/api/rooms/:code/token', limit(60), async (request, response) => {
    const { code } = request.params;
    const name = typeof request.body?.name === 'string' ? request.body.name.trim() : '';
    if (!roomCodePattern.test(code) || !name || name.length > 40 || /[\p{Cc}\p{Cf}]/u.test(name)) {
      return response.status(400).json({ error: 'Geçerli bir oda kodu ve en fazla 40 karakterlik ad gir.' });
    }
    const [room] = await rooms.listRooms([code]);
    if (!room || room.name !== code) {
      return response.status(404).json({ error: 'Oda bulunamadı. Davet bağlantısının süresi dolmuş olabilir.' });
    }
    if (room.maxParticipants > 0 && room.numParticipants >= room.maxParticipants) {
      return response.status(409).json({ error: 'Oda dolu. Bir katılımcı ayrılınca tekrar deneyebilirsin.' });
    }

    const isHost = isRoomOwner(request, room);
    const token = new AccessToken(config.apiKey, config.apiSecret, {
      identity: isHost ? `host-${code}` : randomUUID(),
      name,
      ttl: '5m',
    });
    token.addGrant({
      room: code,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    response.json({ url: config.browserUrl, token: await token.toJwt(), isHost });
  });

  app.post('/api/rooms/:code/moderate', limit(60), async (request, response) => {
    const { code } = request.params;
    const { identity, action } = request.body ?? {};
    if (!roomCodePattern.test(code) || typeof identity !== 'string' || !guestIdentityPattern.test(identity) ||
        (action !== 'mute' && action !== 'remove')) {
      return response.status(400).json({ error: 'Geçerli bir katılımcı ve işlem seç.' });
    }
    const [room] = await rooms.listRooms([code]);
    if (room?.name !== code || !isRoomOwner(request, room)) {
      return response.status(403).json({ error: 'Bu işlemi yalnızca oda sahibi yapabilir.' });
    }

    try {
      if (action === 'remove') {
        await rooms.removeParticipant(code, identity);
      } else {
        const participant = await rooms.getParticipant(code, identity);
        const mic = participant.tracks.find((track) => track.source === TrackSource.MICROPHONE);
        if (mic && !mic.muted) await rooms.mutePublishedTrack(code, identity, mic.sid, true);
      }
    } catch (error) {
      if (error.code === 'not_found') {
        return response.status(404).json({ error: 'Katılımcı artık odada değil veya mikrofonu kapalı.' });
      }
      throw error;
    }
    response.json({ ok: true });
  });

  app.use('/api', (_request, response) => response.status(404).json({ error: 'İstek bulunamadı.' }));
  const dist = resolve('dist');
  app.use('/assets', express.static(resolve(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(dist, { index: false }));
  app.get('/{*path}', (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    response.sendFile(resolve(dist, 'index.html'), (error) => {
      if (error) next(error);
    });
  });
  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error);
    if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
      return response.status(error.status).json({ error: 'İstek okunamadı. Alanları kontrol edip tekrar dene.' });
    }
    if (!request.path.startsWith('/api/')) {
      return response.status(error.status === 404 ? 404 : 500).send('Uygulama bulunamadı.');
    }
    console.error('LiveKit oda isteği başarısız', { status: error.status, code: error.code });
    response.status(503).json({ error: 'Medya sunucusuna ulaşılamıyor. Biraz sonra tekrar dene.' });
  });
  return app;
}

function limit(count) {
  return rateLimit({
    windowMs: 60_000,
    limit: count,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Çok fazla istek gönderildi. Bir dakika sonra tekrar dene.' },
  });
}
