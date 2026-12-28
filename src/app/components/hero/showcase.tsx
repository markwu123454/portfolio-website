'use client';

/**
 * Home page video: one loop with a clip per project, and live data drawn
 * on top of it.
 *
 * requestVideoFrameCallback reports the exact time of each frame shown.
 * That time looks up what the overlays, flight instruments and turret
 * should show, so they stay in step with the footage.
 *
 * The bar underneath can be clicked or dragged, and space pauses. Phones
 * get one full-width bar for the current clip, with buttons to change clip,
 * and tapping the video pauses it.
 *
 * Phones also get a second frame right under the video, for the instruments,
 * map or extra footage that desktop shows on top of it. Overlays reach it
 * with "top-full h-full", since it's exactly one video frame further down.
 *
 * /#play-caelifer starts on that clip and repeats it until someone uses the
 * bar or picks another. The name is the clip's id in timeline.json.
 *
 * Clips and text come from timeline.json, which scripts/build-hero.mjs
 * generates. To add a project, see that file.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import timelineJson from '@/content/hero/timeline.json';
import { useOpenWork } from '../work/open-work';
import { FlightHud, type FlightHandle } from './flight-hud';
import { ScoutingOverlay, type Layer, type ScoutingData, type ScoutingHandle } from './scouting-overlay';
import { preloadTurret, TurretPanel, type TurretHandle } from './turret-panel';

/** Where hero.mp4, hero-sm.mp4 and poster.jpg are served from. */
const MEDIA = '/hero';

type Clip = {
    id: string;
    title: string;
    line: string;
    href: string;
    start: number;
    end: number;
    overlay?: 'scouting' | 'flight' | 'turret';
    /** More footage, already part of the video files. build-hero.mjs works out where. */
    second?: { label: string; box: number[]; pane: number };
};

const CLIPS = timelineJson.clips as Clip[];
/** Just short of the end, so dragging all the way right doesn't wrap to the start. */
const LAST = timelineJson.duration - 0.05;
/** Phones: two frames, and the video file that has both. Everything from Tailwind's sm up is one frame. */
const PHONE = '(max-width: 639.98px)';

function clipAt(t: number) {
    const i = CLIPS.findIndex((c) => t < c.end - 0.001);
    return i === -1 ? CLIPS.length - 1 : i;
}

/** The clip a "#play-caelifer" address asks for, or -1. */
const linkedClip = () => CLIPS.findIndex((c) => window.location.hash === `#play-${c.id}`);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function HeroShowcase() {
    const stage = useRef<HTMLDivElement>(null);
    const video = useRef<HTMLVideoElement>(null);
    const segments = useRef<Array<HTMLSpanElement | null>>([]);
    const fills = useRef<Array<HTMLSpanElement | null>>([]);
    const dot = useRef<HTMLDivElement>(null);
    const scout = useRef<ScoutingHandle>(null);
    const flight = useRef<FlightHandle>(null);
    const turret = useRef<TurretHandle>(null);
    const now = useRef(0);
    const shown = useRef(0);
    /** Where to seek once the seek already under way finishes. */
    const queued = useRef<number | null>(null);
    const dragging = useRef(false);
    /** Whether the last press on the video was a finger rather than a mouse. */
    const touched = useRef(false);

    const [active, setActive] = useState(0);
    /** null until we know whether the visitor asked for reduced motion. */
    const [paused, setPaused] = useState<boolean | null>(null);
    const [scrubbing, setScrubbing] = useState(false);
    const [onScreen, setOnScreen] = useState(true);
    /** A project panel is covering the page. */
    const covered = useOpenWork() !== null;
    const [failed, setFailed] = useState(false);
    const [scouting, setScouting] = useState<ScoutingData | null>(null);
    const [layers, setLayers] = useState<Record<Layer, boolean>>({ pose: false, ocr: false, score: false, field: true });
    /** The clip a link asked for, or that someone is trying layers on. It repeats until they move the video themselves. */
    const staying = useRef<number | null>(null);

    const clip = CLIPS[active];

    /** Fill the bar and move the dot to time t. */
    const placeBar = useCallback((t: number) => {
        const i = clipAt(t);
        const { title, start, end } = CLIPS[i];
        const k = Math.min(1, Math.max(0, (t - start) / (end - start)));
        const segment = segments.current[i];
        const el = dot.current;
        if (segment && el) {
            // On phones only the current clip's bar is laid out, and it fills the row.
            const width = (segment.offsetParent as HTMLElement | null)?.offsetWidth;
            el.style.left = `${(width ? (segment.offsetLeft + k * segment.offsetWidth) / width : k) * 100}%`;
            const text = `${title}, ${Math.round(t - start)} of ${Math.round(end - start)} seconds`;
            if (el.getAttribute('aria-valuetext') !== text) {
                el.setAttribute('aria-valuetext', text);
                el.setAttribute('aria-valuenow', t.toFixed(1));
            }
        }
        fills.current.forEach((fill, n) => {
            if (fill) fill.style.transform = `scaleX(${n < i ? 1 : n > i ? 0 : k})`;
        });
    }, []);

    /** Put everything where it belongs for the frame at time t. */
    const sync = useCallback((t: number) => {
        const stay = staying.current === null ? null : CLIPS[staying.current];
        const v = video.current;
        // Before the start: the last clip ran into the video's own loop, or the first frame came before the jump to a linked clip.
        if (v && stay && !v.seeking && !dragging.current && (t > stay.end - 0.1 || t < stay.start - 0.02)) {
            v.currentTime = stay.start + 0.02;
            return;
        }
        now.current = t;
        const i = clipAt(t);
        if (i !== shown.current) {
            shown.current = i;
            setActive(i);
        }
        const c = CLIPS[i];
        if (c.overlay === 'scouting') scout.current?.update(t - c.start);
        if (c.overlay === 'flight') flight.current?.update(t - c.start);
        if (c.overlay === 'turret') turret.current?.update(t - c.start);
        // While seeking, the bar is already where it's going and this frame is an old one.
        if (!dragging.current && !video.current?.seeking) placeBar(t);
    }, [placeBar]);

    // Follow the video frame by frame.
    useEffect(() => {
        const v = video.current;
        if (!v) return;
        let id = 0;
        if (typeof v.requestVideoFrameCallback === 'function') {
            const onFrame = (_: number, frame: VideoFrameCallbackMetadata) => {
                sync(frame.mediaTime);
                id = v.requestVideoFrameCallback(onFrame);
            };
            id = v.requestVideoFrameCallback(onFrame);
            return () => v.cancelVideoFrameCallback(id);
        }
        const loop = () => {
            if (!v.paused || v.currentTime !== now.current) sync(v.currentTime);
            id = requestAnimationFrame(loop);
        };
        id = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(id);
    }, [sync]);

    // A new clip mounts a new overlay, so give it the right frame before it's painted.
    useLayoutEffect(() => sync(now.current), [active, scouting, sync]);

    useEffect(() => {
        setPaused(reducedMotion());
        import('@/content/hero/scouting.json').then((m) => setScouting(m.default as unknown as ScoutingData));
        const watcher = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.2 });
        if (stage.current) watcher.observe(stage.current);
        return () => watcher.disconnect();
    }, []);

    // The turret's 3D model is fetched one clip ahead.
    useEffect(() => {
        if ([active, (active + 1) % CLIPS.length].some((n) => CLIPS[n].overlay === 'turret')) preloadTurret();
    }, [active]);

    const playing = paused === false && !scrubbing && onScreen && !covered && !failed;
    useEffect(() => {
        const v = video.current;
        if (!v) return;
        if (!playing) {
            v.pause();
            return;
        }
        v.play().catch((e: DOMException) => {
            // Autoplay can be blocked (iOS low power mode). Leave the play button showing.
            if (e.name === 'NotAllowedError') setPaused(true);
        });
    }, [playing]);

    // Each layout has its own video file. Safari can pick the wrong <source> on the first load, and
    // turning a phone sideways can change the layout, so check what was loaded and set src if it's wrong.
    const wanted = useRef(playing);
    useEffect(() => { wanted.current = playing; }, [playing]);
    useEffect(() => {
        const v = video.current;
        if (!v) return;
        const phone = window.matchMedia(PHONE);
        /** Where to carry on from after changing files. */
        let resume: number | null = null;
        const check = () => {
            if (!v.videoWidth) return;
            if (phone.matches !== v.videoHeight > v.videoWidth) {
                resume ??= v.currentTime;
                v.src = `${MEDIA}/${phone.matches ? 'hero-sm' : 'hero'}.mp4`;
            } else if (resume !== null) {
                v.currentTime = resume;
                resume = null;
                if (wanted.current) v.play().catch(() => {});
            }
        };
        check();
        v.addEventListener('loadedmetadata', check);
        phone.addEventListener('change', check);
        return () => {
            v.removeEventListener('loadedmetadata', check);
            phone.removeEventListener('change', check);
        };
    }, []);

    const stopped = paused === true;
    const togglePlay = useCallback(() => setPaused((p) => p !== true), []);

    // Space pauses and plays while the video is on screen. Off screen it scrolls the page as usual.
    const tabbedTo = useRef(false);
    const spaceTaken = useRef(false);
    useEffect(() => {
        if (!onScreen || covered || failed) return;
        const onFocus = (e: FocusEvent) => {
            tabbedTo.current = e.target instanceof Element && e.target.matches(':focus-visible');
        };
        const onDown = (e: KeyboardEvent) => {
            if (e.key !== ' ' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return;
            if (e.target.closest('input, textarea, select, [contenteditable]')) return;
            // Someone tabbing through needs space to press the button they're on. After a mouse
            // click the button only happens to have focus, so space should still pause.
            if (tabbedTo.current && e.target.closest('button, summary')) return;
            e.preventDefault();
            spaceTaken.current = true;
            if (!e.repeat) togglePlay();
        };
        const onUp = (e: KeyboardEvent) => {
            // Buttons fire on release, so that has to be stopped as well.
            if (e.key === ' ' && spaceTaken.current) e.preventDefault();
            spaceTaken.current = false;
        };
        document.addEventListener('focusin', onFocus);
        document.addEventListener('keydown', onDown);
        document.addEventListener('keyup', onUp);
        return () => {
            document.removeEventListener('focusin', onFocus);
            document.removeEventListener('keydown', onDown);
            document.removeEventListener('keyup', onUp);
        };
    }, [onScreen, covered, failed, togglePlay]);

    /** Move the bar right away, and the video as fast as it can keep up. */
    const move = useCallback((t: number) => {
        placeBar(t);
        const v = video.current;
        if (!v) return;
        if (v.seeking) queued.current = t;
        else v.currentTime = t;
    }, [placeBar]);

    /** The same, when it's someone using the controls. That ends any repeating. */
    const seek = (to: number) => {
        staying.current = null;
        // Drop #play-..., or closing a project panel would go back to it and start that clip again.
        if (linkedClip() !== -1) window.history.replaceState(null, '', window.location.pathname + window.location.search);
        move(Math.min(LAST, Math.max(0, to)));
    };

    // Start on the clip in the address, before the first one is painted.
    useLayoutEffect(() => {
        const follow = () => {
            const n = linkedClip();
            if (n === -1 || n === staying.current) return false;
            const t = CLIPS[n].start + 0.02;
            // The poster is from the first clip.
            video.current?.removeAttribute('poster');
            staying.current = n;
            move(t);
            sync(t);
            return true;
        };
        const onHash = () => {
            if (!follow()) return;
            setPaused(reducedMotion());
            window.scrollTo(0, 0);
        };
        follow();
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, [move, sync]);

    const timeAt = (clientX: number) => {
        const bars = CLIPS.map((c, i) => ({ c, box: segments.current[i]!.getBoundingClientRect() })).filter(({ box }) => box.width > 0);
        const { c, box } = bars.find((b) => clientX <= b.box.right) ?? bars.at(-1)!;
        const k = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
        // Stop just short of the end, which already belongs to the next clip.
        return Math.min(c.end - 0.05, c.start + k * (c.end - c.start));
    };

    /** Go to the start of a clip, wrapping round at either end. */
    const jump = (n: number) => {
        const t = CLIPS[(n + CLIPS.length) % CLIPS.length].start + 0.02;
        seek(t);
        sync(t);
    };

    return (
        <section aria-label="Project showcase" className="mx-auto w-full max-w-[min(68.75rem,calc(74svh*16/9+4rem))] sm:px-8 sm:pt-5">
            <div className={`relative overflow-hidden bg-black sm:rounded-md ${failed ? 'aspect-video' : 'aspect-8/9 sm:aspect-video'}`}>
                <div
                    ref={stage}
                    onPointerDown={(e) => { touched.current = e.pointerType !== 'mouse'; }}
                    // Controls over the video stop their own clicks, so this is a tap on the video itself.
                    onClick={() => { if (touched.current && !failed) togglePlay(); }}
                    className="relative aspect-video touch-manipulation [-webkit-tap-highlight-color:transparent]"
                >
                    <video ref={video} poster={`${MEDIA}/poster.jpg`} muted loop playsInline preload="auto" aria-hidden
                           // Only for a src set by the check above. A <source> reports its own errors.
                           onError={() => setFailed(true)}
                           onSeeked={(e) => {
                               const v = e.currentTarget;
                               const at = v.currentTime;
                               if (queued.current !== null) {
                                   v.currentTime = queued.current;
                                   queued.current = null;
                               }
                               // While paused, the frame callback can come late or not at all.
                               sync(at);
                           }}
                           // Covers both frames on phones. The fit only matters if the other layout's file is loaded.
                           className="absolute inset-x-0 top-0 w-full h-[200%] object-contain object-top sm:h-full sm:object-cover">
                        <source src={`${MEDIA}/hero-sm.mp4`} type="video/mp4" media={PHONE} />
                        <source src={`${MEDIA}/hero.mp4`} type="video/mp4" onError={() => setFailed(true)} />
                    </video>

                    {!failed && clip.overlay === 'scouting' && scouting && (
                        <ScoutingOverlay
                            ref={scout}
                            data={scouting}
                            layers={layers}
                            onToggle={(l) => {
                                staying.current = active;
                                setLayers((on) => ({ ...on, [l]: !on[l] }));
                            }}
                        />
                    )}

                    {!failed && clip.overlay === 'flight' && <FlightHud key={clip.id} ref={flight} id={clip.id} />}

                    {!failed && clip.overlay === 'turret' && <TurretPanel ref={turret} />}

                    {!failed && clip.second && (
                        <div style={Object.fromEntries([...clip.second.box, clip.second.pane].map((v, n) => [`--${'xywhp'[n]}`, `${v * 100}%`])) as React.CSSProperties}
                             className="absolute pointer-events-none flex items-end p-1.5 left-0 top-full w-(--p) h-full sm:left-(--x) sm:top-(--y) sm:w-(--w) sm:h-(--h) sm:border sm:border-white/20">
                            <span className="rounded-sm bg-black/60 px-1.5 py-1 font-mono text-[11px] sm:text-[10px] lg:text-[11px] leading-none whitespace-nowrap text-white/90">{clip.second.label}</span>
                        </div>
                    )}
                    {!failed && <div aria-hidden className="sm:hidden absolute inset-x-0 top-full h-px bg-white/15" />}
                </div>
            </div>

            <div className="px-4 sm:px-0 flex flex-wrap sm:flex-nowrap items-center sm:items-start gap-x-3 sm:gap-x-4">
                <div className="relative w-full sm:w-auto sm:flex-1 grid sm:grid-cols-(--bars) gap-x-4"
                     style={{ '--bars': `repeat(${CLIPS.length}, minmax(${CLIPS.length > 4 ? '0' : 'min-content'}, 1fr))` } as React.CSSProperties}>
                    {CLIPS.map((c, i) => (
                        <span key={c.id} ref={(el) => { segments.current[i] = el; }} className={`${i === active ? 'block' : 'hidden sm:block'} mt-4 mb-3.5 h-1 sm:mt-3 sm:mb-2.5 sm:h-0.75 rounded-full bg-rule-strong overflow-hidden`}>
                            <span ref={(el) => { fills.current[i] = el; }} className="block h-full bg-accent origin-left" style={{ transform: 'scaleX(0)' }} />
                        </span>
                    ))}

                    {/* Covers the bars above with a taller area that's easier to grab. */}
                    {!failed && (
                        <div
                            onPointerDown={(e) => {
                                if (e.button !== 0) return;
                                e.currentTarget.setPointerCapture(e.pointerId);
                                dragging.current = true;
                                setScrubbing(true);
                                seek(timeAt(e.clientX));
                            }}
                            onPointerMove={(e) => { if (dragging.current) seek(timeAt(e.clientX)); }}
                            onLostPointerCapture={() => { dragging.current = false; setScrubbing(false); }}
                            className="group absolute inset-x-0 top-0 h-8.5 sm:h-6.25 cursor-pointer touch-pan-y select-none"
                        >
                            <div
                                ref={dot}
                                role="slider"
                                tabIndex={0}
                                aria-label="Video position"
                                aria-valuemin={0}
                                aria-valuemax={timelineJson.duration}
                                aria-valuenow={0}
                                onKeyDown={(e) => {
                                    const at = queued.current ?? video.current?.currentTime ?? 0;
                                    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: LAST }[e.key];
                                    if (to === undefined) return;
                                    e.preventDefault();
                                    seek(to);
                                }}
                                className="absolute left-0 top-[18px] w-4.5 h-4.5 sm:top-[13.5px] sm:w-3.5 sm:h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-bg"
                            >
                                <span className={`block w-full h-full rounded-full bg-accent transition-transform duration-150 ${scrubbing ? 'scale-130' : 'group-hover:scale-130'}`} />
                            </div>
                        </div>
                    )}

                    {CLIPS.map((c, i) => (
                        <button key={c.id} type="button" onClick={() => jump(i)} aria-current={i === active ? 'true' : undefined}
                                className={`hidden sm:block bg-transparent border-0 p-0 pb-1 text-left cursor-pointer min-w-0 truncate text-[15px] transition-colors duration-150 ${i === active ? 'text-fg font-semibold' : 'text-fg-muted hover:text-fg'}`}>
                            {c.title}
                        </button>
                    ))}
                </div>
                <div className="sm:hidden flex-1 min-w-0 flex items-center gap-3">
                    {[{ step: -1, label: 'Previous project', d: 'M7.5 2 3.5 6l4 4' }, { step: 1, label: 'Next project', d: 'M4.5 2l4 4-4 4' }].map(({ step, label, d }) => (
                        <button key={label} type="button" onClick={() => jump(active + step)} aria-label={label}
                                className={`shrink-0 w-11 h-11 grid place-items-center rounded-full border border-rule-strong bg-transparent cursor-pointer text-fg ${step === 1 ? 'order-last' : ''}`}>
                            <svg viewBox="0 0 12 12" aria-hidden className="w-4 h-4 fill-none stroke-current stroke-[1.5]" strokeLinecap="round" strokeLinejoin="round">
                                <path d={d} />
                            </svg>
                        </button>
                    ))}
                    <span className="flex-1 min-w-0 text-center leading-tight">
                        <span className="block truncate text-[16px] font-semibold text-fg">{clip.title}</span>
                        <span className="block text-[12px] text-fg-muted tabular-nums">{active + 1} of {CLIPS.length}</span>
                    </span>
                </div>
                {!failed && (
                    <button type="button" onClick={togglePlay} aria-label={stopped ? 'Play video' : 'Pause video'} aria-keyshortcuts="Space"
                            className="shrink-0 w-11 h-11 sm:w-8 sm:h-8 sm:mt-2 grid place-items-center rounded-full border border-rule-strong bg-transparent cursor-pointer text-fg-muted hover:text-fg">
                        <svg viewBox="0 0 12 12" aria-hidden className="w-4 h-4 sm:w-3 sm:h-3 fill-current">
                            {stopped ? <path d="M3 1.5v9l7.5-4.5z" /> : <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" />}
                        </svg>
                    </button>
                )}
            </div>

            {/* Fixed minimum height, so the page below doesn't move when the clip changes. */}
            <div className="px-4 sm:px-0 mt-4 sm:mt-2 min-h-16 max-[374px]:min-h-21 sm:min-h-12 sm:flex sm:items-center">
                <p className="m-0 text-[15px] leading-snug text-fg-muted">
                    {clip.line}{' '}
                    <a href={clip.href} className="text-accent no-underline hover:underline whitespace-nowrap">
                        See the project →
                    </a>
                </p>
            </div>
        </section>
    );
}
