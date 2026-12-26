'use client';

/**
 * Home page video: one loop with a clip per project, and buttons that sit
 * on things inside the video.
 *
 * requestVideoFrameCallback reports the exact time of each frame shown.
 * That time looks up where every button belongs, so they stay stuck to
 * the footage, and what the flight instruments and turret should show. The
 * video waits while a card is open.
 *
 * The bar underneath can be clicked or dragged, and space pauses. Phones
 * get one full-width bar for the current clip, with buttons to change clip,
 * tapping an empty part of the video pauses it, and cards pop up at the
 * bottom of the screen until the next tap.
 *
 * Phones also get a second frame right under the video, for the instruments,
 * map or extra footage that desktop shows on top of it. Overlays reach it
 * with "top-full h-full", since it's exactly one video frame further down.
 *
 * Clips, text and button positions come from timeline.json, which
 * scripts/build-hero.mjs generates. To add a project, see that file.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import timelineJson from '@/content/hero/timeline.json';
import { useOpenWork } from '../work/open-work';
import { FlightHud, type FlightHandle } from './flight-hud';
import { LAYERS, ScoutingOverlay, type Layer, type ScoutingData, type ScoutingHandle } from './scouting-overlay';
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
    buttons: Array<{ id: string; label: string; text: string; keys: number[][] }>;
};

type Card = { key: string; title: string; text: string; left: number; top: number };

const CLIPS = timelineJson.clips as Clip[];
/** Just short of the end, so dragging all the way right doesn't wrap to the start. */
const LAST = timelineJson.duration - 0.05;
const CARD_WIDTH = 288;
/** Phones: two frames, and the video file that has both. Everything from Tailwind's sm up is one frame. */
const PHONE = '(max-width: 639.98px)';
/** How far the mouse can get from the card and the thing it's about before the card fades. */
const AWAY_PX = 80;
/** How far the page can scroll before the card fades. */
const SCROLL_PX = 160;
const FADE_MS = 200;

function clipAt(t: number) {
    const i = CLIPS.findIndex((c) => t < c.end - 0.001);
    return i === -1 ? CLIPS.length - 1 : i;
}

function distanceTo(el: Element | null, x: number, y: number) {
    if (!el) return Infinity;
    const r = el.getBoundingClientRect();
    return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
}

function positionAt(keys: number[][], t: number) {
    const next = keys.findIndex((k) => k[0] >= t);
    if (next === 0) return { x: keys[0][1], y: keys[0][2] };
    if (next === -1) return { x: keys.at(-1)![1], y: keys.at(-1)![2] };
    const [t0, x0, y0] = keys[next - 1];
    const [t1, x1, y1] = keys[next];
    const k = (t - t0) / (t1 - t0);
    return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k };
}

export function HeroShowcase() {
    const section = useRef<HTMLElement>(null);
    const stage = useRef<HTMLDivElement>(null);
    const video = useRef<HTMLVideoElement>(null);
    const spots = useRef<Record<string, HTMLButtonElement | null>>({});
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
    const [card, setCard] = useState<Card | null>(null);
    const cardBox = useRef<HTMLDivElement>(null);
    /** What was clicked to open the card. */
    const cardFor = useRef<Element | null>(null);
    /** null until we know whether the visitor asked for reduced motion. */
    const [paused, setPaused] = useState<boolean | null>(null);
    const [held, setHeld] = useState(false);
    const [scrubbing, setScrubbing] = useState(false);
    const [onScreen, setOnScreen] = useState(true);
    /** A project panel is covering the page. */
    const covered = useOpenWork() !== null;
    const [failed, setFailed] = useState(false);
    const [scouting, setScouting] = useState<ScoutingData | null>(null);
    const [layers, setLayers] = useState<Record<Layer, boolean>>({ pose: true, ocr: true, score: true, map: true });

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
        now.current = t;
        const i = clipAt(t);
        if (i !== shown.current) {
            shown.current = i;
            setActive(i);
        }
        const c = CLIPS[i];
        for (const b of c.buttons) {
            const el = spots.current[`${c.id}/${b.id}`];
            if (!el) continue;
            const { x, y } = positionAt(b.keys, t);
            el.style.left = `${x * 100}%`;
            el.style.top = `${y * 100}%`;
            // Labels sit on the right, and swap sides before they would run off the edge.
            if (x > 0.76) el.dataset.flip = 'true';
            else if (x < 0.7) el.dataset.flip = 'false';
        }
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

    // A new clip mounts new buttons, so place them before they are painted.
    useLayoutEffect(() => sync(now.current), [active, scouting, sync]);

    useEffect(() => {
        setPaused(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        import('@/content/hero/scouting.json').then((m) => setScouting(m.default as unknown as ScoutingData));
        const watcher = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.2 });
        if (stage.current) watcher.observe(stage.current);
        return () => watcher.disconnect();
    }, []);

    // The turret's 3D model is fetched one clip ahead.
    useEffect(() => {
        if ([active, (active + 1) % CLIPS.length].some((n) => CLIPS[n].overlay === 'turret')) preloadTurret();
    }, [active]);

    const playing = paused === false && !card && !held && !scrubbing && onScreen && !covered && !failed;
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

    // Turning a phone sideways can change the layout, and each one has its own video file.
    const wanted = useRef(playing);
    useEffect(() => { wanted.current = playing; }, [playing]);
    useEffect(() => {
        const phone = window.matchMedia(PHONE);
        const swap = () => {
            const v = video.current;
            if (!v?.videoWidth || phone.matches === v.videoHeight > v.videoWidth) return;
            const at = v.currentTime;
            v.addEventListener('loadedmetadata', () => {
                v.currentTime = at;
                if (wanted.current) v.play().catch(() => {});
            }, { once: true });
            v.load();
        };
        phone.addEventListener('change', swap);
        return () => phone.removeEventListener('change', swap);
    }, []);

    // The card stays as long as someone might be reading it. It goes on Escape, on a tap
    // elsewhere, after scrolling away, or once the mouse has moved off it.
    useEffect(() => {
        if (!card) return;
        const box = cardBox.current;
        // Opened from the keyboard, it waits for the mouse to come near first.
        let near = cardFor.current?.matches(':hover') ?? false;
        let timer = 0;
        const fade = () => {
            if (timer) return;
            if (box) box.style.opacity = '0';
            timer = window.setTimeout(() => setCard(null), FADE_MS);
        };
        const onMove = (e: PointerEvent) => {
            if (e.pointerType !== 'mouse') return;
            const away = Math.min(distanceTo(box, e.clientX, e.clientY), distanceTo(cardFor.current, e.clientX, e.clientY)) > AWAY_PX;
            if (!away) near = true;
            else if (near) fade();
        };
        // Presses inside the section are handled by its own click handlers.
        const onUp = (e: PointerEvent) => { if (!section.current?.contains(e.target as Node)) fade(); };
        const from = window.scrollY;
        const onScroll = () => { if (Math.abs(window.scrollY - from) > SCROLL_PX) fade(); };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCard(null); };
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('scroll', onScroll, { passive: true });
        document.addEventListener('keydown', onKey);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('scroll', onScroll);
            document.removeEventListener('keydown', onKey);
        };
    }, [card]);

    /** What the visitor sees as stopped: they paused it, or a card is open. */
    const stopped = paused === true || card !== null;
    const togglePlay = useCallback(() => {
        setCard(null);
        setPaused(!stopped);
    }, [stopped]);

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
    const seek = (to: number) => {
        const t = Math.min(LAST, Math.max(0, to));
        placeBar(t);
        const v = video.current;
        if (!v) return;
        if (v.seeking) queued.current = t;
        else v.currentTime = t;
    };

    const timeAt = (clientX: number) => {
        const bars = CLIPS.map((c, i) => ({ c, box: segments.current[i]!.getBoundingClientRect() })).filter(({ box }) => box.width > 0);
        const { c, box } = bars.find((b) => clientX <= b.box.right) ?? bars.at(-1)!;
        const k = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
        // Stop just short of the end, which already belongs to the next clip.
        return Math.min(c.end - 0.05, c.start + k * (c.end - c.start));
    };

    /** left and top are where the card goes on desktop, in pixels from the video's corner. */
    const openCard = (key: string, title: string, text: string, place: { left: number; top: number }, from: Element) => {
        if (card?.key === key) {
            setCard(null);
            return;
        }
        video.current?.pause();
        cardFor.current = from;
        const { width, height } = stage.current!.getBoundingClientRect();
        setCard({
            key, title, text,
            left: Math.max(12, Math.min(place.left, width - CARD_WIDTH - 12)),
            top: Math.max(12, Math.min(place.top, height - 200)),
        });
    };

    /** Next to a point in the video, on the right if it fits. */
    const beside = (at: { x: number; y: number }) => {
        const { width, height } = stage.current!.getBoundingClientRect();
        const x = at.x * width;
        return { left: x + 44 + CARD_WIDTH < width - 12 ? x + 44 : x - 44 - CARD_WIDTH, top: at.y * height - 60 };
    };

    const openRobot = (team: string, from: Element) => {
        const robot = scouting?.robots.find((r) => r.team === team);
        const at = scout.current?.robotAt(team);
        if (!robot || !at) return;
        const [x, y] = at.field.map((m) => m.toFixed(1));
        openCard(`robot/${team}`, `Team ${team}`, [
            robot.id === 'ocr'
                ? `PP-OCRv6's CTC output is scored against the six teams in this match, and the reads are combined over the track.`
                : 'No usable bumper read, so it is named by elimination: the other two red teams are already matched.',
            at.hidden
                ? 'Occluded here, so its position is interpolated between detections.'
                : `YOLO pose gives one floor keypoint, which projects to (${x}, ${y}) m.`,
        ].join(' '), beside(at), from);
    };

    /** Next to a whole panel, so the card doesn't cover it. */
    const openPanel = (key: string, title: string, text: string, panel: HTMLElement, from: Element) => {
        const onLeft = panel.offsetLeft < stage.current!.offsetWidth / 2;
        openCard(key, title, text, {
            left: onLeft ? panel.offsetLeft + panel.offsetWidth + 12 : panel.offsetLeft - 12 - CARD_WIDTH,
            top: panel.offsetTop,
        }, from);
    };

    /** Go to the start of a clip, wrapping round at either end. */
    const jump = (n: number) => {
        setCard(null);
        const t = CLIPS[(n + CLIPS.length) % CLIPS.length].start + 0.02;
        seek(t);
        sync(t);
    };

    return (
        <section ref={section} aria-label="Project showcase" onClick={() => setCard(null)} className="mx-auto w-full max-w-[min(68.75rem,calc(74svh*16/9+4rem))] sm:px-8 sm:pt-5">
            <div className="relative">
                <div className={`relative overflow-hidden bg-black sm:rounded-md ${failed ? 'aspect-video' : 'aspect-8/9 sm:aspect-video'}`}>
                    <div
                        ref={stage}
                        onPointerDown={(e) => { touched.current = e.pointerType !== 'mouse'; }}
                        // Buttons over the video stop their own clicks, so this is a tap on an empty part.
                        onClick={() => { if (touched.current && !failed) togglePlay(); }}
                        className="relative aspect-video touch-manipulation [-webkit-tap-highlight-color:transparent]"
                    >
                        <video ref={video} poster={`${MEDIA}/poster.jpg`} muted loop playsInline preload="auto" aria-hidden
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
                                selected={card?.key ?? null}
                                onSelect={openRobot}
                                onExplain={(name, title, text, el) => openPanel(name, title, text, el, el)}
                                onHold={setHeld}
                            />
                        )}

                        {!failed && clip.overlay === 'flight' && (
                            <FlightHud
                                key={clip.id}
                                ref={flight}
                                id={clip.id}
                                selected={card?.key.startsWith(`${clip.id}/`) ? card.key.slice(clip.id.length + 1) : null}
                                onSelect={(name, title, text, panel, el) => openPanel(`${clip.id}/${name}`, title, text, panel, el)}
                            />
                        )}

                        {!failed && clip.overlay === 'turret' && (
                            <TurretPanel
                                ref={turret}
                                selected={card?.key.startsWith(`${clip.id}/`) ? card.key.slice(clip.id.length + 1) : null}
                                onSelect={(name, title, text, panel, el) => openPanel(`${clip.id}/${name}`, title, text, panel, el)}
                            />
                        )}

                        {!failed && clip.second && (
                            <div style={Object.fromEntries([...clip.second.box, clip.second.pane].map((v, n) => [`--${'xywhp'[n]}`, `${v * 100}%`])) as React.CSSProperties}
                                 className="absolute pointer-events-none flex items-end p-1.5 left-0 top-full w-(--p) h-full sm:left-(--x) sm:top-(--y) sm:w-(--w) sm:h-(--h) sm:border sm:border-white/20">
                                <span className="rounded-sm bg-black/60 px-1.5 py-1 font-mono text-[11px] sm:text-[10px] lg:text-[11px] leading-none whitespace-nowrap text-white/90">{clip.second.label}</span>
                            </div>
                        )}
                        {!failed && <div aria-hidden className="sm:hidden absolute inset-x-0 top-full h-px bg-white/15" />}

                        {!failed && clip.buttons.map((b) => {
                            const key = `${clip.id}/${b.id}`;
                            const open = card?.key === key;
                            return (
                                <button
                                    key={key}
                                    ref={(el) => { spots.current[key] = el; }}
                                    type="button"
                                    aria-label={b.label}
                                    aria-expanded={open}
                                    onClick={(e) => { e.stopPropagation(); openCard(key, b.label, b.text, beside(positionAt(b.keys, now.current)), e.currentTarget); }}
                                    onFocus={(e) => setHeld(e.currentTarget.matches(':focus-visible'))}
                                    onBlur={() => setHeld(false)}
                                    className="group absolute w-11 h-11 -translate-x-1/2 -translate-y-1/2 bg-transparent border-0 p-0 cursor-pointer grid place-items-center rounded-full"
                                >
                                    <span className={`w-7 h-7 rounded-full border-2 border-white grid place-items-center shadow-[0_0_0_1px_rgba(0,0,0,0.5)] transition-colors duration-150 ${open ? 'bg-white' : 'bg-black/35 group-hover:bg-black/60'}`}>
                                        <span className={`w-2 h-2 rounded-full ${open ? 'bg-black' : 'bg-white'}`} />
                                    </span>
                                    <span className={`hidden absolute top-1/2 -translate-y-1/2 left-11 group-data-[flip=true]:left-auto group-data-[flip=true]:right-11 whitespace-nowrap rounded-sm bg-black/70 px-2 py-1 text-[13px] text-white ${card ? '' : 'sm:block'}`}>
                                        {b.label}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Beside the thing that was clicked on desktop, at the bottom of the screen on phones. */}
                {card && (
                    <div
                        key={card.key}
                        ref={cardBox}
                        role="status"
                        // A tap closes it like anywhere else, but a mouse can select the text.
                        onClick={(e) => { if (!touched.current) e.stopPropagation(); }}
                        style={{ '--x': `${card.left}px`, '--y': `${card.top}px`, transition: `opacity ${FADE_MS}ms` } as React.CSSProperties}
                        className="fixed z-50 inset-x-3 bottom-[max(0.875rem,env(safe-area-inset-bottom))] rounded-xl border border-rule-strong bg-bg-elev px-4 py-3 text-[14px] leading-relaxed text-fg-muted shadow-xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-(--x) sm:top-(--y) sm:w-72 sm:rounded-md sm:p-4"
                    >
                        <strong className="font-semibold text-fg sm:block sm:mb-1.5 sm:text-[15px]">
                            {card.title}<span className="sm:hidden">.</span>
                        </strong>{' '}
                        {card.text}
                    </div>
                )}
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
                                setCard(null);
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
                                    setCard(null);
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
            <div className="px-4 sm:px-0 mt-4 sm:mt-2 min-h-26 max-[374px]:min-h-35 sm:min-h-12 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-x-6 gap-y-3">
                <p className="m-0 text-[15px] leading-snug text-fg-muted">
                    {clip.line}{' '}
                    <a href={clip.href} className="text-accent no-underline hover:underline whitespace-nowrap">
                        See the project →
                    </a>
                </p>
                {!failed && clip.overlay === 'scouting' && (
                    <div role="group" aria-label="Layers" className="flex flex-wrap sm:flex-nowrap gap-1 sm:gap-1.5 shrink-0">
                        {LAYERS.map((l) => (
                            <button key={l.id} type="button" aria-pressed={layers[l.id]}
                                    onClick={() => setLayers((s) => ({ ...s, [l.id]: !s[l.id] }))}
                                    className={`px-2 sm:px-2.5 py-1 rounded-full border text-[12px] sm:text-[12.5px] cursor-pointer transition-colors duration-150 ${layers[l.id] ? 'border-accent bg-accent-soft text-fg' : 'border-rule-strong bg-transparent text-fg-muted hover:text-fg'}`}>
                                {l.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}
