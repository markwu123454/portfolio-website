import { after, type NextRequest } from 'next/server';
import { isPath, logVisit, type Visit } from '@/lib/visitors';

// Receives a beacon from <PageViewTracker> each time a page is hidden or left: whether the
// visitor did anything on it, and how long it was on screen.
const DAY_MS = 24 * 60 * 60 * 1000;

function parse(body: string): Visit | null {
    try {
        const { path, interacted, visibleMs, webdriver } = JSON.parse(body);
        if (!isPath(path) || !Number.isInteger(visibleMs) || visibleMs < 0) return null;
        return {
            event: 'activity',
            path,
            interacted: interacted === true,
            visibleMs: Math.min(visibleMs, DAY_MS),
            webdriver: webdriver === true,
        };
    } catch {
        return null;
    }
}

export async function POST(request: NextRequest) {
    const activity = parse(await request.text());
    if (!activity) return new Response(null, { status: 400 });

    after(() => logVisit(request.headers, activity));
    return new Response(null, { status: 204 });
}
