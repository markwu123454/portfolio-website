'use client';

/**
 * Header — site nav bar.
 *
 * Sticky, hairline-bottomed, token-driven.
 *
 * Desktop:
 *   [ MW · Mark Wu ]   [ Work About Contact ]
 *
 * Mobile:
 *   [ MW · Mark Wu ]   [ ☰ ]
 *   → hamburger opens a full-screen drawer with all nav links
 *
 * Work, About and Contact jump to sections of the home page.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export function Header() {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const drawerRef = useRef<HTMLDivElement>(null);
    const pathname = usePathname();

    // Close drawer on route change
    useEffect(() => { setDrawerOpen(false); }, [pathname]);

    // Close on Escape
    useEffect(() => {
        if (!drawerOpen) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [drawerOpen]);

    // Prevent body scroll when drawer is open
    useEffect(() => {
        document.body.style.overflow = drawerOpen ? 'hidden' : '';
        return () => { document.body.style.overflow = ''; };
    }, [drawerOpen]);

    return (
        <>
            <header
                className="
                    sticky top-0 z-40
                    border-b border-rule
                    bg-[color-mix(in_srgb,var(--bg)_92%,transparent)]
                    backdrop-saturate-150 backdrop-blur-md
                "
            >
                <div className="max-w-275 mx-auto px-4 sm:px-8 py-3.5 flex items-center justify-between gap-6">
                    <Wordmark />

                    {/* Desktop nav */}
                    <nav className="hidden md:flex items-center gap-5.5">
                        <NavLink href="/#work">Work</NavLink>
                        <NavLink href="/#about">About</NavLink>
                        <NavLink href="/#contact">Contact</NavLink>
                    </nav>

                    {/* Mobile right side */}
                    <div className="flex md:hidden items-center gap-3">
                        <button
                            aria-label={drawerOpen ? 'Close menu' : 'Open menu'}
                            aria-expanded={drawerOpen}
                            aria-controls="mobile-drawer"
                            onClick={() => setDrawerOpen((v) => !v)}
                            className="
                                inline-flex items-center justify-center
                                w-8 h-8 rounded
                                text-fg-muted hover:text-fg
                                transition-colors duration-150
                                focus:outline-none focus-visible:ring-2 focus-visible:ring-accent
                            "
                        >
                            {/* Animated hamburger → X */}
                            <span className="relative flex flex-col gap-1.25 w-4.5">
                                <span className={`block h-[1.5px] w-full bg-current rounded-full origin-center transition-transform duration-200 ${drawerOpen ? 'translate-y-[6.5px] rotate-45' : ''}`} />
                                <span className={`block h-[1.5px] w-full bg-current rounded-full transition-opacity duration-200 ${drawerOpen ? 'opacity-0' : ''}`} />
                                <span className={`block h-[1.5px] w-full bg-current rounded-full origin-center transition-transform duration-200 ${drawerOpen ? 'translate-y-[-6.5px] -rotate-45' : ''}`} />
                            </span>
                        </button>
                    </div>
                </div>
            </header>

            {/* Mobile drawer overlay */}
            <div
                aria-hidden={!drawerOpen}
                onClick={() => setDrawerOpen(false)}
                className={`
                    fixed inset-0 z-30 bg-black/40 backdrop-blur-sm md:hidden
                    transition-opacity duration-200
                    ${drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}
                `}
            />

            {/* Mobile drawer panel */}
            <div
                id="mobile-drawer"
                ref={drawerRef}
                aria-hidden={!drawerOpen}
                className={`
                    fixed top-0 right-0 bottom-0 z-50 w-[min(320px,100vw)]
                    bg-bg border-l border-rule
                    flex flex-col
                    md:hidden
                    transition-transform duration-300 ease-out
                    ${drawerOpen ? 'translate-x-0' : 'translate-x-full'}
                `}
            >
                {/* Drawer header */}
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-rule">
                    <span className="font-mono text-[11px] tracking-[0.12em] uppercase text-fg-soft">
                        Navigation
                    </span>
                    <button
                        aria-label="Close menu"
                        onClick={() => setDrawerOpen(false)}
                        className="text-fg-muted hover:text-fg transition-colors duration-150 focus:outline-none"
                    >
                        <span className="font-mono text-base leading-none">✕</span>
                    </button>
                </div>

                {/* Drawer links */}
                <nav className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-1">
                    <DrawerLink href="/#work" onClick={() => setDrawerOpen(false)}>
                        Work
                    </DrawerLink>
                    <DrawerLink href="/#about" onClick={() => setDrawerOpen(false)}>
                        About
                    </DrawerLink>
                    <DrawerLink href="/#contact" onClick={() => setDrawerOpen(false)}>
                        Contact
                    </DrawerLink>
                </nav>
            </div>
        </>
    );
}

/* ─────────────────────────────────────────────────────────────────
   Sub-components
   ───────────────────────────────────────────────────────────────── */

function Wordmark() {
    return (
        <Link
            href="/"
            aria-label="Mark Wu — home"
            className="inline-flex items-baseline gap-2.5 no-underline text-fg"
        >
            <span
                aria-hidden
                className="font-mono text-[11px] tracking-kicker text-accent border border-rule-strong rounded-sm px-1.5 py-0.75"
            >
                MW
            </span>
            <span className="text-sm font-semibold tracking-[-0.01em]">Mark Wu</span>
        </Link>
    );
}

function NavLink({
                     href,
                     children,
                 }: {
    href: string;
    children: ReactNode;
}) {
    return (
        <Link
            href={href}
            className={`
                font-mono text-xs tracking-[0.08em] uppercase
                py-1 no-underline
                transition-colors duration-150
                text-fg-muted hover:text-accent
            `}
        >
            {children}
        </Link>
    );
}

function DrawerLink({
                        href,
                        onClick,
                        children,
                    }: {
    href: string;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <Link
            href={href}
            onClick={onClick}
            className={`
                flex items-center justify-between
                px-3 py-3 rounded
                font-mono text-xs tracking-[0.08em] uppercase
                no-underline transition-colors duration-150
                text-fg-muted hover:text-fg hover:bg-accent-soft
            `}
        >
            {children}
        </Link>
    );
}
