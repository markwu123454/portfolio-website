'use client';

/**
 * The panel that opens over the page for a project in content/work.
 * It closes with the ✕, a click outside, Esc or the back button.
 */

import { useEffect, useLayoutEffect, useRef } from 'react';
import { LoopVideo, Shot } from '@/app/components/project/media';
import { WORK, type WorkItem, type WorkPhoto } from '@/content/work';
import { closeWork, openWork, useOpenWork, workIn } from './open-work';

export function WorkPanel() {
    const slug = useOpenWork();

    // Any link to a project's #slug opens its panel: the tiles, the video, or one added later.
    useEffect(() => {
        const onClick = (e: MouseEvent) => {
            if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            const href = e.target instanceof Element ? e.target.closest('a[href]')?.getAttribute('href') : null;
            if (!href) return;
            // Next does nothing for a link to the #section the address already has, so go there again.
            if (href.startsWith('/#') && href === `/${window.location.hash}`) {
                document.getElementById(href.slice(2))?.scrollIntoView();
            }
            const to = workIn(href);
            if (!to || e.defaultPrevented) return;
            e.preventDefault();
            openWork(to);
        };
        document.addEventListener('click', onClick);
        return () => document.removeEventListener('click', onClick);
    }, []);

    const work = WORK.find((w) => w.slug === slug);
    return work ? <Panel key={work.slug} work={work} /> : null;
}

function Panel({ work }: { work: WorkItem }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const closing = useRef(false);
    const pressedOutside = useRef(false);

    /** Going back takes a moment, and doing it twice would leave the page. */
    const close = () => {
        if (closing.current) return;
        closing.current = true;
        closeWork();
    };

    useLayoutEffect(() => {
        const el = dialog.current!;
        const root = document.documentElement;
        // Hiding the scrollbar would shift the page, so fill the space it took.
        const scrollbar = window.innerWidth - root.clientWidth;
        root.style.overflow = 'hidden';
        document.body.style.paddingRight = `${scrollbar}px`;
        el.showModal();
        return () => {
            el.close(); // puts focus back on the link that opened it
            window.history.scrollRestoration = 'auto'; // see openWork
            root.style.overflow = '';
            document.body.style.paddingRight = '';
        };
    }, []);

    return (
        <dialog
            ref={dialog}
            aria-labelledby="work-panel-title"
            onCancel={(e) => { e.preventDefault(); close(); }}
            onClose={() => { if (!dialog.current?.open) close(); }}
            onPointerDown={(e) => { pressedOutside.current = e.target === e.currentTarget; }}
            onClick={(e) => { if (e.target === e.currentTarget && pressedOutside.current) close(); }}
            className="
                m-auto p-0 border-0 scheme-light-dark bg-bg text-fg overflow-y-auto overscroll-contain
                w-full h-dvh max-w-none max-h-none
                sm:w-[min(920px,calc(100vw-64px))] sm:h-fit sm:max-h-[calc(100dvh-64px)]
                sm:border sm:border-rule-strong sm:rounded-lg
                backdrop:bg-black/70
                transition-opacity duration-150 starting:opacity-0 motion-reduce:transition-none
            "
        >
            <header className="sticky top-0 z-10 flex items-center justify-between gap-4 pl-4 sm:pl-7 pr-2 sm:pr-4 py-2 sm:py-3 bg-bg border-b border-rule">
                <h2 id="work-panel-title" className="m-0 text-[19px] sm:text-[24px] font-semibold tracking-[-0.015em] leading-tight">
                    {work.title}
                </h2>
                <button
                    type="button"
                    onClick={close}
                    aria-label="Close"
                    className="shrink-0 w-11 h-11 grid place-items-center rounded-full bg-transparent border-0 cursor-pointer text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                >
                    <svg viewBox="0 0 12 12" aria-hidden className="w-4 h-4 fill-none stroke-current" strokeWidth={1.4} strokeLinecap="round">
                        <path d="M1.5 1.5l9 9M10.5 1.5l-9 9" />
                    </svg>
                </button>
            </header>

            <div className="px-4 sm:px-7 pt-4 sm:pt-5 pb-8">
                <p className="m-0 max-w-155 text-[15.5px] sm:text-base leading-[1.6] text-fg-muted">{work.text}</p>
                {work.links && (
                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px]">
                        {work.links.map((l) => (
                            <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="py-1 text-accent no-underline hover:underline underline-offset-4">
                                {l.label} ↗
                            </a>
                        ))}
                    </div>
                )}

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-6">
                    {work.photos.map((p) => <Photo key={p.caption} photo={p} ratio={work.ratio} />)}
                </div>
            </div>
        </dialog>
    );
}

function Photo({ photo: p, ratio = '4/3' }: { photo: WorkPhoto; ratio?: string }) {
    const sizes = p.wide ? '(max-width: 639px) 100vw, 870px' : '(max-width: 639px) 100vw, 430px';
    return (
        <figure className={`m-0 ${p.wide ? 'sm:col-span-2' : ''}`}>
            <div
                className="relative overflow-hidden rounded-md border border-rule bg-bg-elev"
                style={{ aspectRatio: p.wide ? `${p.src.width}/${p.src.height}` : ratio }}
            >
                {p.video
                    ? <LoopVideo src={p.video} poster={p.src} alt={p.alt} sizes={sizes} />
                    : <Shot src={p.src} alt={p.alt} fit={p.fit} position={p.position} sizes={sizes} />}
            </div>
            <figcaption className="mt-2 text-[13.5px] leading-snug text-fg-muted">{p.caption}</figcaption>
        </figure>
    );
}
