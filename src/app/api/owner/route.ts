import type { NextRequest } from 'next/server';
import { isOwnerKey, OWNER_COOKIE, ownerToken } from '@/lib/owner';

// Open /api/owner?key=<OWNER_KEY> once in each of your own browsers to mark its visits as yours.
// To undo it, clear the site's cookies.

const MAX_AGE = 400 * 24 * 60 * 60; // the longest browsers allow

export function GET(request: NextRequest) {
    if (!isOwnerKey(request.nextUrl.searchParams.get('key'))) {
        return new Response('Not found', { status: 404 });
    }
    return new Response('This browser is now marked as yours. Its visits are logged as is_owner.', {
        headers: {
            'Set-Cookie': `${OWNER_COOKIE}=${ownerToken}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
        },
    });
}
