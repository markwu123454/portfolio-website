'use client';

/**
 * Reports client-side navigations to /api/pv, and what happened during each
 * page view to /api/pv/activity.
 *
 * Full page loads are already logged by the proxy, so the first path this
 * sees is only remembered, not sent. After that, every change of path or
 * query string sends one beacon. Prefetches never change the URL, so they
 * don't count.
 */

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

// Only things a person does. Plain "scroll" is left out because pages can scroll themselves.
const INTERACTIONS = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;

/**
 * Watches one page view and reports it when the page is hidden (the last
 * moment a browser reliably gives us) or left. Coming back to a hidden tab
 * and leaving again sends another report with the running totals.
 */
function watchView(path: string): () => void {
    let interacted = false;
    let shownMs = 0;
    let shownSince = document.hidden ? null : performance.now();

    const report = () => {
        const ms = shownMs + (shownSince === null ? 0 : performance.now() - shownSince);
        navigator.sendBeacon('/api/pv/activity', JSON.stringify({
            path,
            interacted,
            visibleMs: Math.round(ms),
            webdriver: navigator.webdriver === true,
        }));
    };

    const stopListening = () => INTERACTIONS.forEach((type) => window.removeEventListener(type, onInteraction, true));
    const onInteraction = (event: Event) => {
        if (!event.isTrusted) return; // dispatched by a script
        interacted = true;
        stopListening();
    };
    const onVisibilityChange = () => {
        if (document.hidden) {
            if (shownSince !== null) shownMs += performance.now() - shownSince;
            shownSince = null;
            report();
        } else {
            shownSince = performance.now();
        }
    };

    INTERACTIONS.forEach((type) => window.addEventListener(type, onInteraction, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', onVisibilityChange);
    // Automated browsers often close without ever hiding the page.
    if (navigator.webdriver) report();

    return () => {
        stopListening();
        document.removeEventListener('visibilitychange', onVisibilityChange);
        report();
    };
}

export function PageViewTracker() {
    const pathname = usePathname();
    const search = useSearchParams().toString();
    const lastPath = useRef<string | null>(null);

    useEffect(() => {
        // The address bar, not the hooks: useSearchParams re-encodes the query string, and
        // activity rows are matched to page views by path, so both have to be written the same way.
        const path = window.location.pathname + window.location.search;
        // Comparing against the last path (rather than a "first render" flag) also keeps
        // Strict Mode's double effect in dev from sending a duplicate.
        if (lastPath.current !== null && path !== lastPath.current) {
            navigator.sendBeacon('/api/pv', path);
        }
        lastPath.current = path;
        return watchView(path);
    }, [pathname, search]);

    return null;
}
