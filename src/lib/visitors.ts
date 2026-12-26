import { neon } from '@neondatabase/serverless';
import { isOwner } from './owner';

// Shared by the proxy (full page loads), /api/pv (client-side navigations) and /api/pv/activity
// (what the page script saw). This only collects: rows are stored as received, and telling
// people, bots and the owner apart happens after export. Columns: db/visitor-tracking.sql.
const TABLE = 'visitors';

// Off in local development, so working on the site doesn't add rows.
const url = process.env.NODE_ENV === 'production' ? process.env.VISITOR_DATABASE_URL : undefined;
const sql = url ? neon(url) : null;

export const visitorLoggingEnabled = sql !== null;

// Real browsers and bots differ in which of these they send. Never add cookie or authorization.
const KEPT_HEADERS = [
    'accept',
    'accept-encoding',
    'accept-language',
    'sec-ch-ua',
    'sec-ch-ua-mobile',
    'sec-ch-ua-platform',
    'sec-fetch-dest',
    'sec-fetch-mode',
    'sec-fetch-site',
    'sec-fetch-user',
    'x-vercel-ip-as-number', // the visitor's network; not in Vercel's docs, so it may be missing
];

export type Visit =
    | { event: 'load' | 'nav'; path: string }
    | { event: 'activity'; path: string; interacted: boolean; visibleMs: number; webdriver: boolean };

const MAX_PATH = 500;

// Anyone can post to the /api/pv routes, so only accept something shaped like a path.
export function isPath(value: unknown): value is string {
    return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && value.length <= MAX_PATH;
}

function clientIp(headers: Headers): string | null {
    const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    const ip = forwarded || headers.get('x-real-ip')?.trim();
    // The column is inet; anything that isn't a plain v4/v6 address would fail the insert.
    if (!ip || !/^[0-9a-fA-F:.]+$/.test(ip)) return null;
    return ip;
}

function keptHeaders(headers: Headers): string {
    return JSON.stringify(Object.fromEntries(KEPT_HEADERS.filter((name) => headers.has(name)).map((name) => [name, headers.get(name)])));
}

// Never throws: a failed insert is logged and dropped so it can't break a request.
export async function logVisit(headers: Headers, visit: Visit): Promise<void> {
    if (!sql) return;
    const activity = visit.event === 'activity' ? visit : null;
    try {
        await sql.query(
            `INSERT INTO ${TABLE}
                (ip, time, user_agent, path, event, is_owner, country, referrer, headers, interacted, visible_ms, webdriver)
             VALUES ($1, now(), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
                clientIp(headers),
                headers.get('user-agent'),
                visit.path,
                visit.event,
                isOwner(headers),
                headers.get('x-vercel-ip-country'),
                headers.get('referer'),
                keptHeaders(headers),
                activity?.interacted ?? null,
                activity?.visibleMs ?? null,
                activity?.webdriver ?? null,
            ],
        );
    } catch (err) {
        console.error('page view log failed', err);
    }
}
