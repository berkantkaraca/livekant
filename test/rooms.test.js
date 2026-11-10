import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { TokenVerifier } from 'livekit-server-sdk';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { roomCodeFromInput, roomCodePattern } from '../shared/invite.js';

const config = loadConfig({ ROOM_MAX_PARTICIPANTS: '2', APP_ORIGIN: 'http://localhost:3000' });
const rooms = new Map();
const service = {
  async createRoom(options) {
    rooms.set(options.name, { ...options, numParticipants: 0 });
  },
  async listRooms(names) {
    return names.flatMap((name) => rooms.has(name) ? [rooms.get(name)] : []);
  },
};
let server;
let base;

before(async () => {
  server = createApp(config, service).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

const post = (path, body = {}, headers = {}) => fetch(base + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

test('room creation returns distinct invitation codes with a participant cap', async () => {
  const first = await post('/api/rooms');
  const second = await post('/api/rooms');
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const { code } = await first.json();
  assert.match(code, roomCodePattern);
  assert.notEqual(code, (await second.json()).code);
  assert.deepEqual(rooms.get(code), {
    name: code, emptyTimeout: 600, departureTimeout: 180, maxParticipants: 2, numParticipants: 0,
  });
});

test('tokens are private, room-scoped, short-lived and identify each guest separately', async () => {
  const { code } = await (await post('/api/rooms')).json();
  const endpoint = `/api/rooms/${code}/token`;
  const first = await post(endpoint, { name: ' Deniz ' });
  const second = await post(endpoint, { name: 'Deniz' });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  const { token, url } = await first.json();
  assert.equal(url, config.browserUrl);
  const verifier = new TokenVerifier(config.apiKey, config.apiSecret);
  const decoded = await verifier.verify(token);
  const other = await verifier.verify((await second.json()).token);
  assert.equal(decoded.name, 'Deniz');
  assert.notEqual(decoded.sub, other.sub);
  assert.deepEqual(decoded.video, {
    room: code, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true,
  });
  const now = Math.floor(Date.now() / 1000);
  assert.ok(decoded.exp - now > 290 && decoded.exp - now <= 300);
});

test('invalid, missing and full rooms cannot issue a token', async () => {
  const { code } = await (await post('/api/rooms')).json();
  const endpoint = `/api/rooms/${code}/token`;
  assert.equal((await post(endpoint, { name: '  ' })).status, 400);
  assert.equal((await post(endpoint, { name: 'a'.repeat(41) })).status, 400);
  assert.equal((await post('/api/rooms/invalid/token', { name: 'Deniz' })).status, 400);
  assert.equal((await post('/api/rooms/AAAAAAAAAAAAAAAAAAAAAA/token', { name: 'Deniz' })).status, 404);
  rooms.get(code).numParticipants = 2;
  assert.equal((await post(endpoint, { name: 'Deniz' })).status, 409);
});

test('cross-origin room creation and non-JSON requests are rejected', async () => {
  assert.equal((await post('/api/rooms', {}, { Origin: 'https://other.example' })).status, 403);
  assert.equal((await post('/api/rooms', {}, { 'Content-Type': 'text/plain' })).status, 415);
});

test('invitation parsing and production config enforce their boundaries', () => {
  const code = 'abc123_BCDabc123-12345';
  assert.equal(roomCodeFromInput(`  ${code} `), code);
  assert.equal(roomCodeFromInput(`https://paylas.example.com/oda/${code}?x=1`), code);
  assert.equal(roomCodeFromInput(`https://paylas.example.com/other/${code}`), null);
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }));
  assert.throws(() => loadConfig({ ROOM_MAX_PARTICIPANTS: '1' }));
});
