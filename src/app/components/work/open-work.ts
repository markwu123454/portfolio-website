'use client';

/**
 * Which project panel is open. The address is the only place it's kept
 * (/#caelifer), so links, reloads and the back button all just work.
 */

import { useSyncExternalStore } from 'react';
import { WORK } from '@/content/work';

const CHANGED = 'work:changed';
const EVENTS = ['popstate', 'hashchange', CHANGED];

/** The project a "#slug" or "/#slug" address points to, if there is one. */
export function workIn(href: string): string | null {
    const slug = /^\/?#(.+)$/.exec(href)?.[1];
    return WORK.some((w) => w.slug === slug) ? slug! : null;
}

function subscribe(onChange: () => void) {
    EVENTS.forEach((e) => window.addEventListener(e, onChange));
    return () => EVENTS.forEach((e) => window.removeEventListener(e, onChange));
}

export function useOpenWork(): string | null {
    return useSyncExternalStore(subscribe, () => workIn(window.location.hash), () => null);
}

export function openWork(slug: string) {
    // Closing goes back to this entry. The page hasn't moved by then, but the browser may
    // remember an older position for it and jump there, so tell it not to.
    window.history.scrollRestoration = 'manual';
    window.history.pushState({ workPanel: true }, '', `#${slug}`);
    window.history.scrollRestoration = 'auto';
    window.dispatchEvent(new Event(CHANGED));
}

export function closeWork() {
    // Opened from this page: go back, so the panel leaves nothing behind in the history.
    if (window.history.state?.workPanel) {
        window.history.back();
        return;
    }
    // Opened straight from a link: stay on the page and drop the #slug.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    window.dispatchEvent(new Event(CHANGED));
}
