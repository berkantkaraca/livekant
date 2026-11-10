import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const metadataPrefix = 'liveweb-owner:v2:';
const legacyPrefix = 'liveweb-owner:v1:';
const secretPattern = /^[A-Za-z0-9_-]{43}$/;

export function createOwner() {
  const secret = randomBytes(32).toString('base64url');
  return { secret, metadata: metadataPrefix + digest(secret) };
}

export function isRoomOwner(request, room) {
  const metadata = room?.metadata ?? '';
  if (metadata.startsWith(metadataPrefix)) {
    const key = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.get('authorization') ?? '')?.[1];
    return matchesOwner(key, metadata.slice(metadataPrefix.length));
  }
  if (!metadata.startsWith(legacyPrefix)) return false;

  // Rooms created before tab-scoped ownership still recognize their original owner.
  const prefix = 'liveweb_owner=';
  const secret = request.get('cookie')?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(prefix))?.slice(prefix.length);
  return matchesOwner(secret, metadata.slice(legacyPrefix.length));
}

function matchesOwner(secret, expected) {
  return Boolean(secret && secretPattern.test(secret) && secretPattern.test(expected) &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(digest(secret))));
}

function digest(secret) {
  return createHash('sha256').update(secret).digest('base64url');
}
