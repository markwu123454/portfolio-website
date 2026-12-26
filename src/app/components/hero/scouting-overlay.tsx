'use client';

/**
 * Drawn over the SprocketStats clip in the home page video: real output
 * from the scouting pipeline, saved per frame in content/hero/scouting.json.
 *
 *   pose   YOLO pose keypoint at the centre of each robot
 *   ocr    team number read off the bumper
 *   score  score and clock, template matched from the broadcast overlay
 *   map    keypoints projected onto the field through the camera solve, plus
 *          the AprilTags it was solved from and the field edge it gives. The
 *          map has the second frame, under the video, to itself on phones
 *
 * The parent calls update() with the time inside the clip on every video
 * frame. That writes straight to the DOM, so frames never re-render React.
 */

import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';

type Box = [number, number, number, number];

export type ScoutingData = {
    hz: number;
    /** Field length and width in metres. */
    field: [number, number];
    /** Field edge and centre line, projected into the video. */
    lines: Array<Array<[number, number]>>;
    tags: Array<{ id: number; corners: Array<[number, number]> }>;
    robots: Array<{
        team: string;
        side: 'blue' | 'red';
        id: 'ocr' | 'elimination';
        /** x, y, w, h as fractions of the video frame. Only used as the area to click. */
        box: Box[];
        kpt: Array<[number, number]>;
        /** Metres from the blue corner. */
        field: Array<[number, number]>;
        /** 1 where the robot was hidden and its position is filled in. */
        gap: number[];
    }>;
    /** What was read, as [time it first showed, text]. */
    overlay: Record<Field, { box: Box; values: Array<[number, string]> }>;
};

const FIELDS = ['blue', 'clock', 'red'] as const;
type Field = (typeof FIELDS)[number];

export const LAYERS = [
    { id: 'pose', label: 'YOLO pose' },
    { id: 'ocr', label: 'Bumper OCR' },
    { id: 'score', label: 'Score reader' },
    { id: 'map', label: 'Field map' },
] as const;

export type Layer = (typeof LAYERS)[number]['id'];

export type ScoutingHandle = {
    update: (t: number) => void;
    robotAt: (team: string) => { x: number; y: number; field: [number, number]; hidden: boolean } | null;
};

const COLOR = { blue: '#4da3ff', red: '#ff6464' };
const TRAIL_SECONDS = 1.5;
/** The main camera's part of the broadcast ends here, and other views start below it. */
const VIEW_BOTTOM = 707 / 1080;
/** Hub centres in metres, from the 2026 field's AprilTag layout. */
const HUBS = [{ x: 4.626, side: 'blue' }, { x: 11.915, side: 'red' }] as const;

const points = (list: Array<[number, number]>) => list.map(([x, y]) => `${x * 1600},${y * 900}`).join(' ');

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export function ScoutingOverlay({ data, layers, selected, onSelect, onExplain, onHold, ref }: {
    data: ScoutingData;
    layers: Record<Layer, boolean>;
    /** Key of the card that's open. */
    selected: string | null;
    onSelect: (team: string, el: HTMLElement) => void;
    onExplain: (name: string, title: string, text: string, el: HTMLElement) => void;
    /** Keyboard focus is on a moving robot, so the video should wait. */
    onHold: (held: boolean) => void;
    ref: Ref<ScoutingHandle>;
}) {
    const time = useRef(0);
    const marks = useRef<Record<string, SVGGElement | null>>({});
    const hits = useRef<Record<string, HTMLButtonElement | null>>({});
    const dots = useRef<Record<string, SVGGElement | null>>({});
    const trails = useRef<Record<string, SVGPolylineElement | null>>({});
    const reads = useRef<Partial<Record<Field, SVGTextElement | null>>>({});
    const [length, width] = data.field;

    const sample = (r: ScoutingData['robots'][number], t: number) => {
        const f = Math.min(Math.max(t * data.hz, 0), r.box.length - 1);
        const i = Math.floor(f);
        const j = Math.min(i + 1, r.box.length - 1);
        const k = f - i;
        return {
            box: r.box[i].map((v, n) => lerp(v, r.box[j][n], k)) as Box,
            kpt: [lerp(r.kpt[i][0], r.kpt[j][0], k), lerp(r.kpt[i][1], r.kpt[j][1], k)],
            field: [lerp(r.field[i][0], r.field[j][0], k), lerp(r.field[i][1], r.field[j][1], k)] as [number, number],
            hidden: r.gap[Math.round(f)] === 1,
        };
    };

    const readAt = (f: Field, t: number) => {
        const { values } = data.overlay[f];
        return (values.findLast(([at]) => at <= t + 0.01) ?? values[0])[1];
    };

    const update = (t: number) => {
        time.current = t;
        for (const r of data.robots) {
            const s = sample(r, t);
            const [x, y, w, h] = s.box;

            const mark = marks.current[r.team];
            if (mark) {
                mark.setAttribute('transform', `translate(${s.kpt[0] * 1600} ${s.kpt[1] * 900})`);
                mark.style.opacity = s.hidden ? '0' : '1';
            }
            const hit = hits.current[r.team];
            if (hit) {
                hit.style.left = `${(x + w / 2) * 100}%`;
                hit.style.top = `${(y + h / 2) * 100}%`;
                hit.style.width = `${w * 100}%`;
                hit.style.height = `${h * 100}%`;
            }
            const dot = dots.current[r.team];
            if (dot) {
                dot.setAttribute('transform', `translate(${s.field[0]} ${width - s.field[1]})`);
                dot.style.opacity = s.hidden ? '0.45' : '1';
            }
            const from = Math.max(0, Math.floor((t - TRAIL_SECONDS) * data.hz));
            const past = r.field.slice(from, Math.floor(t * data.hz) + 1).map(([a, b]) => `${a},${width - b}`);
            trails.current[r.team]?.setAttribute('points', [...past, `${s.field[0]},${width - s.field[1]}`].join(' '));
        }
        for (const f of FIELDS) {
            const el = reads.current[f];
            if (el) el.textContent = readAt(f, t);
        }
    };

    useImperativeHandle(ref, () => ({
        update,
        robotAt: (team) => {
            const r = data.robots.find((q) => q.team === team);
            if (!r) return null;
            const s = sample(r, time.current);
            return { x: s.box[0] + s.box[2] / 2, y: s.box[1] + s.box[3] / 2, field: s.field, hidden: s.hidden };
        },
    }));

    // Toggling a layer mounts new elements, so put them in place before paint.
    useLayoutEffect(() => update(time.current));

    const team = selected?.startsWith('robot/') ? selected.slice(6) : null;
    const fade = (t: string) => (team && team !== t ? 'opacity-30' : 'opacity-100');

    const [left, top] = data.overlay.blue.box;
    const [redLeft, , redWidth, boxHeight] = data.overlay.red.box;

    const explainScore = (el: HTMLElement) => onExplain('score', 'Score reader',
        'Normalized cross-correlation against a bank of broadcast digits, then dynamic programming picks the string that explains the most ink. Polarity and glyph height are calibrated per region.', el);
    const explainMap = (el: HTMLElement) => onExplain('map', 'Field map',
        'Six AprilTags (24 corners) give focal length, lens distortion and pose in one solve. The camera comes out 5.5 m up and 10 m off the sideline, and each keypoint is ray-cast to the carpet.', el);

    return (
        <>
            <svg viewBox="0 0 1600 900" aria-hidden className="absolute inset-0 w-full h-full pointer-events-none">
                {layers.map && (
                    <>
                        <clipPath id="scouting-view"><rect width={1600} height={VIEW_BOTTOM * 900} /></clipPath>
                        <g clipPath="url(#scouting-view)" fill="none" strokeLinejoin="round">
                            {data.lines.map((line, i) => (
                                <polyline key={i} points={points(line)} stroke="#fff" className="[stroke-width:8px] sm:[stroke-width:4.5px]" />
                            ))}
                            {data.tags.map((tag) => (
                                <polygon key={tag.id} points={points(tag.corners)} stroke="#4ade80" className="[stroke-width:8px] sm:[stroke-width:5px]" />
                            ))}
                        </g>
                    </>
                )}
                {data.robots.map((r) => (
                    <g key={r.team} className={`transition-opacity duration-200 ${fade(r.team)}`}>
                        <g ref={(el) => { marks.current[r.team] = el; }}>
                            {layers.pose && (
                                <circle fill="#fff" stroke={COLOR[r.side]} strokeWidth={5}
                                        className={team === r.team ? '[r:16px] sm:[r:12px]' : '[r:12px] sm:[r:8px]'} />
                            )}
                            {layers.ocr && (
                                <text x={20} dy="0.35em" fill="#fff" stroke="#000" strokeWidth={5} paintOrder="stroke"
                                      className="font-mono font-semibold text-[38px] sm:text-[22px]">
                                    {r.team}
                                </text>
                            )}
                        </g>
                    </g>
                ))}
                {layers.score && FIELDS.map((f) => {
                    const [x, y, w, h] = data.overlay[f].box;
                    return (
                        <g key={f} transform={`translate(${x * 1600} ${y * 900})`}>
                            <rect width={w * 1600} height={h * 900} fill="none" stroke="#facc15" strokeWidth={4} />
                            <rect y={h * 900} width={w * 1600} fill="#facc15" className="[height:46px] sm:[height:34px]" />
                            <text ref={(el) => { reads.current[f] = el; }} x={w * 800} y={h * 900} dy="0.98em" textAnchor="middle"
                                  fill="#111" className="font-mono font-semibold text-[38px] sm:text-[26px]" />
                        </g>
                    );
                })}
            </svg>

            {data.robots.map((r) => (
                <button
                    key={r.team}
                    ref={(el) => { hits.current[r.team] = el; }}
                    type="button"
                    aria-label={`Robot ${r.team}, ${r.side} alliance`}
                    aria-expanded={team === r.team}
                    onClick={(e) => { e.stopPropagation(); onSelect(r.team, e.currentTarget); }}
                    onFocus={(e) => onHold(e.currentTarget.matches(':focus-visible'))}
                    onBlur={() => onHold(false)}
                    className="absolute min-w-8 min-h-8 -translate-x-1/2 -translate-y-1/2 bg-transparent border-0 p-0 cursor-pointer rounded-sm"
                />
            ))}

            {layers.score && (
                <button
                    type="button"
                    aria-label="Score reader"
                    aria-expanded={selected === 'score'}
                    onClick={(e) => { e.stopPropagation(); explainScore(e.currentTarget); }}
                    style={{ left: `${left * 100}%`, top: `${top * 100}%`, width: `${(redLeft + redWidth - left) * 100}%`, height: `${(boxHeight + 34 / 900) * 100}%` }}
                    className="absolute p-0 border-0 cursor-pointer bg-transparent hover:bg-white/15 before:absolute before:-inset-3 sm:before:inset-0"
                />
            )}

            {!layers.map && (
                <div className="sm:hidden absolute inset-x-0 top-full h-full grid place-items-center bg-[#101114] text-[14px] text-white/60">Field map is off</div>
            )}
            {layers.map && (
                <button
                    type="button"
                    aria-label="Field map"
                    aria-expanded={selected === 'map'}
                    onClick={(e) => { e.stopPropagation(); explainMap(e.currentTarget); }}
                    className="absolute inset-x-0 top-full w-full h-full grid place-items-center border-0 bg-[#101114] p-2 cursor-pointer sm:inset-x-auto sm:top-auto sm:right-4 sm:bottom-4 sm:w-[36%] sm:h-auto sm:block sm:rounded-sm sm:bg-black/80 sm:border sm:border-white/20 sm:hover:border-white/50 sm:p-2.5"
                >
                    <svg viewBox={`-0.1 -0.1 ${length + 0.2} ${width + 0.2}`} role="img"
                         aria-label="Field map with a dot for each of the six robots" className="block w-full h-auto">
                        <rect width={length} height={width} fill="#1b1d22" stroke="#6b7280" strokeWidth={0.08} />
                        <line x1={length / 2} x2={length / 2} y2={width} stroke="#6b7280" strokeWidth={0.05} strokeDasharray="0.25 0.2" />
                        {HUBS.map((h) => (
                            <rect key={h.side} x={h.x - 0.6} y={width / 2 - 0.6} width={1.2} height={1.2}
                                  fill={COLOR[h.side]} fillOpacity={0.18} stroke={COLOR[h.side]} strokeWidth={0.07} />
                        ))}
                        {data.robots.map((r) => (
                            <g key={r.team} className={`transition-opacity duration-200 ${fade(r.team)}`}>
                                <polyline ref={(el) => { trails.current[r.team] = el; }} fill="none" stroke={COLOR[r.side]}
                                          strokeWidth={0.12} strokeOpacity={0.55} strokeLinejoin="round" />
                                <g ref={(el) => { dots.current[r.team] = el; }}>
                                    {team === r.team && <circle r={0.62} fill="none" stroke="#fff" strokeWidth={0.12} />}
                                    <circle r={0.34} fill={COLOR[r.side]} />
                                    <text y={-0.55} textAnchor="middle" fill="#fff" stroke="#000" strokeWidth={0.14} paintOrder="stroke"
                                          style={{ fontSize: 0.62 }} className="font-mono">
                                        {r.team}
                                    </text>
                                </g>
                            </g>
                        ))}
                    </svg>
                </button>
            )}
        </>
    );
}
