import { createHash, timingSafeEqual } from 'node:crypto';

// Marks the site owner's own browsers, so their visits can be filtered out on any network. Opening /api/owner?key=<OWNER_KEY> once sets the cookie; visitors never get one.
export const OWNER_COOKIE = 'owner';

const ownerKey = process.env.OWNER_KEY;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

// The cookie holds a hash, so reading it doesn't reveal the key.
export const ownerToken = ownerKey ? sha256(ownerKey) : null;

export function isOwnerKey(key: string | null): boolean {
    if (!ownerToken || !key) return false;
    return timingSafeEqual(Buffer.from(sha256(key)), Buffer.from(ownerToken));
}

export function isOwner(headers: Headers): boolean {
    if (!ownerToken) return false;
    const cookies = headers.get('cookie')?.split(';') ?? [];
    return cookies.some((cookie) => cookie.trim() === `${OWNER_COOKIE}=${ownerToken}`);
}
