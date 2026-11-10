import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const cookieName = 'liveweb_owner';
const metadataPrefix = 'liveweb-owner:v1:';
const secretPattern = /^[A-Za-z0-9_-]{43}$/;

export function createOwner() {
  const secret = randomBytes(32).toString('base64url');
  return { secret, metadata: metadataPrefix + digest(secret) };
}

export function setOwnerCookie(response, code, secret, secure) {
  response.cookie(cookieName, secret, {
    path: `/api/rooms/${code}`,
    httpOnly: true,
    sameSite: 'strict',
    secure,
  });
}

export function isRoomOwner(request, room) {
  const prefix = `${cookieName}=`;
  const secret = request.get('cookie')?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(prefix))?.slice(prefix.length);
  if (!secret || !secretPattern.test(secret) || !room?.metadata?.startsWith(metadataPrefix)) return false;
  const expected = room.metadata.slice(metadataPrefix.length);
  return secretPattern.test(expected) && timingSafeEqual(Buffer.from(expected), Buffer.from(digest(secret)));
}

function digest(secret) {
  return createHash('sha256').update(secret).digest('base64url');
}
