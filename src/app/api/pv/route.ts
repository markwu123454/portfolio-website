import { after, type NextRequest } from 'next/server';
import { isPath, logVisit } from '@/lib/visitors';

// Receives a beacon from <PageViewTracker> for each client-side navigation. The body is the
// plain path + query string.

export async function POST(request: NextRequest) {
    const path = (await request.text()).trim();
    if (!isPath(path)) {
        return new Response(null, { status: 400 });
    }

    after(() => logVisit(request.headers, { event: 'nav', path }));
    return new Response(null, { status: 204 });
}
