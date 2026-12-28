'use client';

/**
 * Drawn over the SprocketStats clip in the home page video: real output
 * from the scouting pipeline, saved in content/hero/scouting.json.
 *
 *   pose   the cells of YOLO's grid that see a robot
 *   ocr    the number on each bumper, in the frames where it was read
 *   score  the digit templates that fit the scoreboard, and how well
 *   field  the season's field layout, projected through the camera solve
 *
 * Every layer plays along with the video the whole time. The buttons only
 * show or hide them, with a line that sweeps across. The dot YOLO puts on each
 * robot is always there, and so is the map of where they are, which has the
 * second frame, under the video, to itself on phones.
 *
 * The parent calls update() with the time inside the clip on every video
 * frame. That writes straight to the DOM, so frames never re-render React.
 */

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';

type Box = [number, number, number, number];
type Side = 'blue' | 'red';
type Path = Array<[number, number]>;
/** Digit, left and width as fractions of the box, its match, then the runner-up and its match. */
type Glyph = [string, number, number, number, string, number];

export type ScoutingData = {
    hz: number;
    /** Field length and width in metres. */
    field: [number, number];
    /** "view" is in the video, "field" is in metres. */
    features: {
        edge: Path;
        centre: Path;
        zones: Array<{ side: Side; field: Path; view: Path }>;
        hubs: Array<{ side: Side; field: Path; view: Path[] }>;
        /** Every tag facing the camera, and whether the camera was solved from it. */
        tags: Array<{ id: number; used: boolean; corners: Path }>;
    };
    robots: Array<{
        team: string;
        side: Side;
        kpt: Array<[number, number]>;
        /** Metres from the blue corner. */
        field: Array<[number, number]>;
        /** 1 where the robot was hidden and its position is filled in. */
        gap: number[];
        /** [seconds, the number's corners, log-probability per character], whenever its own number was read. */
        reads: Array<[number, Path, number]>;
    }>;
    overlay: Record<Field, { box: Box }>;
    /** How /hero/detection.png is laid out. "tall" is the grid's height over the video's. */
    detection: { columns: number; rows: number; across: number; count: number; tall: number };
    /** Template images, white on transparent. */
    digits: Record<string, string>;
    /** What fits the scoreboard, as [time it first did, digits]. */
    score: Record<Field, Array<[number, Glyph[]]>>;
};

const FIELDS = ['blue', 'clock', 'red'] as const;
type Field = (typeof FIELDS)[number];

const LAYERS = [
    { id: 'pose', label: 'Detection' },
    { id: 'ocr', label: 'Bumper OCR' },
    { id: 'score', label: 'Score reader' },
    { id: 'field', label: 'Field layout' },
] as const;

export type Layer = (typeof LAYERS)[number]['id'];

export type ScoutingHandle = { update: (t: number) => void };

const COLOR = { blue: '#4da3ff', red: '#ff6464' };
const TRAIL_SECONDS = 1.5;
/** The main camera's part of the broadcast ends here, and other views start below it. */
const VIEW_BOTTOM = 707 / 1080;
const FIELD_LINE = '#67e8f9';
/** Has to show up on a white and black tag. */
const TAG_USED = '#ff2fd0';
/** Bumpers were read 7.5 times a second, so a read holds until the next one is due. */
const READ_SECONDS = 0.14;
/** Score reader panel, in the same 1600 x 900 units as everything over the video. */
const SLOT = 66;
const CELL_GAP = 26;

const points = (list: Array<[number, number]>) => list.map(([x, y]) => `${x * 1600},${y * 900}`).join(' ');

/**
 * A layer that a bright line uncovers, and covers again on the way back. The line and the edge
 * move by the same transition, so they stay together even when it's turned round halfway.
 */
function Sweep({ on, children }: { on: boolean; children: ReactNode }) {
    const timing = 'duration-700 ease-in-out motion-reduce:transition-none';
    return (
        <>
            <div className={`absolute inset-0 pointer-events-none transition-[clip-path] ${timing}`}
                 style={{ clipPath: `inset(0 ${on ? '-14px' : 'calc(100% + 14px)'} 0 0)` }}>
                {children}
            </div>
            <div aria-hidden style={{ left: on ? 'calc(100% + 14px)' : '-14px' }}
                 className={`absolute z-10 inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_10px_2px_rgba(255,255,255,0.7)] pointer-events-none transition-[left] ${timing}`} />
        </>
    );
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export function ScoutingOverlay({ data, layers, onToggle, ref }: {
    data: ScoutingData;
    layers: Record<Layer, boolean>;
    onToggle: (layer: Layer) => void;
    ref: Ref<ScoutingHandle>;
}) {
    const time = useRef(0);
    const marks = useRef<Record<string, SVGGElement | null>>({});
    const labels = useRef<Record<string, SVGGElement | null>>({});
    const dots = useRef<Record<string, SVGGElement | null>>({});
    const trails = useRef<Record<string, SVGPolylineElement | null>>({});
    const grid = useRef<HTMLCanvasElement>(null);
    const sheet = useRef<HTMLImageElement | null>(null);
    const painted = useRef(-1);
    const slots = useRef<Record<string, SVGGElement | null>>({});
    const fitted = useRef<Partial<Record<Field, Glyph[]>>>({});
    const [length, width] = data.field;
    const SLOTS = Object.fromEntries(FIELDS.map((f) => [f, Math.max(...data.score[f].map(([, g]) => g.length))])) as Record<Field, number>;

    const sample = (r: ScoutingData['robots'][number], t: number) => {
        const f = Math.min(Math.max(t * data.hz, 0), r.kpt.length - 1);
        const i = Math.floor(f);
        const j = Math.min(i + 1, r.kpt.length - 1);
        const k = f - i;
        return {
            kpt: [lerp(r.kpt[i][0], r.kpt[j][0], k), lerp(r.kpt[i][1], r.kpt[j][1], k)],
            field: [lerp(r.field[i][0], r.field[j][0], k), lerp(r.field[i][1], r.field[j][1], k)] as [number, number],
            hidden: r.gap[Math.round(f)] === 1,
        };
    };

    const paint = (t: number) => {
        const canvas = grid.current?.getContext('2d');
        const { columns, rows, across, count } = data.detection;
        const n = Math.min(count - 1, Math.max(0, Math.floor(t * data.hz + 0.01)));
        if (!canvas || !sheet.current || painted.current === n) return;
        painted.current = n;
        canvas.clearRect(0, 0, columns, rows);
        canvas.drawImage(sheet.current, (n % across) * columns, Math.floor(n / across) * rows, columns, rows, 0, 0, columns, rows);
    };

    /** Put the digits that fit at time t into the panel. */
    const fit = (f: Field, t: number) => {
        const glyphs = (data.score[f].findLast(([from]) => from <= t + 0.01) ?? data.score[f][0])[1];
        if (fitted.current[f] === glyphs) return;
        fitted.current[f] = glyphs;
        for (let n = 0; n < SLOTS[f]; n++) {
            const slot = slots.current[`${f}/${n}`];
            if (!slot) continue;
            const glyph = glyphs[n];
            slot.style.display = glyph ? '' : 'none';
            if (!glyph) continue;
            const [digit, , , match, other, otherMatch] = glyph;
            const [image, score, rival] = slot.children;
            image.setAttribute('href', data.digits[digit]);
            score.textContent = match.toFixed(2);
            rival.textContent = `${other} ${otherMatch.toFixed(2).replace(/^0/, '')}`;
        }
    };

    const update = (t: number) => {
        time.current = t;
        for (const r of data.robots) {
            const s = sample(r, t);
            const mark = marks.current[r.team];
            if (mark) {
                mark.setAttribute('transform', `translate(${s.kpt[0] * 1600} ${s.kpt[1] * 900})`);
                mark.style.opacity = s.hidden ? '0' : '1';
            }
            const label = labels.current[r.team];
            if (label) {
                const read = r.reads.findLast(([at]) => at <= t + 0.01);
                const fresh = read !== undefined && t - read[0] < READ_SECONDS;
                label.style.display = fresh ? '' : 'none';
                if (fresh) {
                    // The box moves along with the robot until the next read.
                    const then = sample(r, read[0]).kpt;
                    const [dx, dy] = [s.kpt[0] - then[0], s.kpt[1] - then[1]];
                    const [box, text] = label.children;
                    box.setAttribute('points', points(read[1].map(([a, b]) => [a + dx, b + dy])));
                    text.setAttribute('x', String((read[1].reduce((sum, p) => sum + p[0], 0) / 4 + dx) * 1600));
                    text.setAttribute('y', String((Math.min(...read[1].map((p) => p[1])) + dy) * 900 - 14));
                }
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
        for (const f of FIELDS) fit(f, t);
        paint(t);
    };

    useImperativeHandle(ref, () => ({ update }));

    // In place before the first paint, and again whenever React has touched them.
    useLayoutEffect(() => update(time.current));

    useEffect(() => {
        const image = new Image();
        image.onload = () => { sheet.current = image; paint(time.current); };
        image.src = '/hero/detection.png';
        return () => { image.onload = null; };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const [, top, , boxHeight] = data.overlay.blue.box;
    const cells = FIELDS.map((f, i) => ({ f, x: FIELDS.slice(0, i).reduce((sum, g) => sum + SLOTS[g] * SLOT + CELL_GAP, 0) }));
    const panelWidth = FIELDS.reduce((sum, f) => sum + SLOTS[f] * SLOT, 0) + CELL_GAP * (FIELDS.length - 1);

    return (
        <>
            <Sweep on={layers.field}>
                <svg viewBox="0 0 1600 900" aria-hidden className="absolute inset-0 w-full h-full">
                    <clipPath id="scouting-view"><rect width={1600} height={VIEW_BOTTOM * 900} /></clipPath>
                    <g clipPath="url(#scouting-view)" fill="none" stroke={FIELD_LINE} strokeLinejoin="round" className="[stroke-width:7px] sm:[stroke-width:3.5px]">
                        <polygon points={points(data.features.edge)} />
                        <polyline points={points(data.features.centre)} />
                        {data.features.zones.map((z) => (
                            <polygon key={z.side} points={points(z.view)} fill={COLOR[z.side]} fillOpacity={0.3} />
                        ))}
                        {data.features.hubs.flatMap((h) => h.view.map((line, i) => (
                            <polyline key={`${h.side}${i}`} points={points(i < 2 ? [...line, line[0]] : line)} />
                        )))}
                        {data.features.tags.map((tag) => (
                            <polygon key={tag.id} points={points(tag.corners)} stroke={tag.used ? TAG_USED : FIELD_LINE} />
                        ))}
                    </g>
                </svg>
            </Sweep>

            <Sweep on={layers.pose}>
                <canvas ref={grid} aria-hidden width={data.detection.columns} height={data.detection.rows}
                        className="absolute left-0 w-full [image-rendering:pixelated]"
                        style={{ height: `${data.detection.tall * 100}%`, top: `${(1 - data.detection.tall) * 50}%` }} />
            </Sweep>

            <Sweep on={layers.ocr}>
                <svg viewBox="0 0 1600 900" aria-hidden className="absolute inset-0 w-full h-full">
                    {data.robots.map((r) => (
                        <g key={r.team} ref={(el) => { labels.current[r.team] = el; }}>
                            <polygon fill="none" stroke="#facc15" strokeLinejoin="round" className="[stroke-width:7px] sm:[stroke-width:4px]" />
                            <text textAnchor="middle" fill="#facc15" stroke="#000" strokeWidth={5} paintOrder="stroke"
                                  className="font-mono font-semibold text-[38px] sm:text-[24px]">
                                {r.team}
                            </text>
                        </g>
                    ))}
                </svg>
            </Sweep>

            <Sweep on={layers.score}>
                <svg viewBox="0 0 1600 900" aria-hidden className="absolute inset-0 w-full h-full">
                    {FIELDS.map((f) => {
                        const [x, y, w, h] = data.overlay[f].box;
                        return <rect key={f} x={x * 1600} y={y * 900} width={w * 1600} height={h * 900} fill="none" stroke="#facc15" strokeWidth={4} />;
                    })}
                    {/* Hangs from the middle of the scoreboard, bigger on phones. */}
                    <g transform={`translate(800 ${(top + boxHeight) * 900 + 8})`}>
                        <g className="[transform:scale(1.5)] sm:[transform:none]">
                            <rect x={-panelWidth / 2 - 14} width={panelWidth + 28} rx={6} fill="#000" fillOpacity={0.82} stroke="#facc15" strokeWidth={2.5}
                                  className="[height:66px] sm:[height:112px]" />
                            {cells.map(({ f, x }) => Array.from({ length: SLOTS[f] }, (_, n) => (
                                <g key={`${f}/${n}`} ref={(el) => { slots.current[`${f}/${n}`] = el; }}
                                   transform={`translate(${x + (n + 0.5) * SLOT - panelWidth / 2} 0)`} textAnchor="middle" className="font-mono">
                                    <image x={-24} y={10} width={48} height={46} />
                                    <text y={78} fill="#facc15" className="hidden sm:block text-[19px] font-semibold" />
                                    <text y={99} fill="#fff" fillOpacity={0.65} className="hidden sm:block text-[16px]" />
                                </g>
                            )))}
                        </g>
                    </g>
                </svg>
            </Sweep>

            {/* Always there, whichever layers are on. */}
            <svg viewBox="0 0 1600 900" aria-hidden className="absolute inset-0 w-full h-full pointer-events-none">
                {data.robots.map((r) => (
                    <g key={r.team} ref={(el) => { marks.current[r.team] = el; }}>
                        <circle fill={COLOR[r.side]} stroke="#fff" strokeWidth={2} className="[r:8px] sm:[r:5.5px]" />
                    </g>
                ))}
            </svg>

            <div className="absolute inset-x-0 top-full w-full h-full grid place-items-center bg-[#101114] p-2 sm:inset-x-auto sm:top-auto sm:right-4 sm:bottom-4 sm:w-[36%] sm:h-auto sm:block sm:rounded-sm sm:bg-black/80 sm:border sm:border-white/20 sm:p-2.5">
                <svg viewBox={`-0.1 -0.1 ${length + 0.2} ${width + 0.2}`} role="img"
                     aria-label="Field map with a dot for each of the six robots" className="block w-full h-auto">
                    <rect width={length} height={width} fill="#1b1d22" stroke="#6b7280" strokeWidth={0.08} />
                    <line x1={length / 2} x2={length / 2} y2={width} stroke="#6b7280" strokeWidth={0.05} strokeDasharray="0.25 0.2" />
                    {[...data.features.zones, ...data.features.hubs].map((shape, i) => (
                        <polygon key={i} points={shape.field.map(([x, y]) => `${x},${width - y}`).join(' ')}
                                 fill={COLOR[shape.side]} fillOpacity={0.14} stroke={COLOR[shape.side]} strokeWidth={0.06} />
                    ))}
                    {data.robots.map((r) => (
                        <g key={r.team}>
                            <polyline ref={(el) => { trails.current[r.team] = el; }} fill="none" stroke={COLOR[r.side]}
                                      strokeWidth={0.12} strokeOpacity={0.55} strokeLinejoin="round" />
                            <g ref={(el) => { dots.current[r.team] = el; }}>
                                <circle r={0.34} fill={COLOR[r.side]} />
                                <text y={-0.55} textAnchor="middle" fill="#fff" stroke="#000" strokeWidth={0.14} paintOrder="stroke"
                                      style={{ fontSize: 0.62 }} className="font-mono">
                                    {r.team}
                                </text>
                            </g>
                        </g>
                    ))}
                </svg>
            </div>

            {/* On the footage they change, so it's clear that they do something. */}
            <div role="group" aria-label="Layers" onClick={(e) => e.stopPropagation()}
                 className="absolute z-20 inset-x-1.5 bottom-1.5 flex flex-wrap justify-center gap-1 sm:inset-x-auto sm:left-4 sm:bottom-4 sm:max-w-[58%] sm:justify-start sm:gap-2">
                {LAYERS.map((l) => (
                    <button key={l.id} type="button" aria-pressed={layers[l.id]} onClick={() => onToggle(l.id)}
                            className={`flex items-center gap-1.5 rounded-full border px-2 max-[374px]:px-1.5 py-2.5 sm:px-3 sm:py-1.5 text-[11px] max-[374px]:text-[10px] sm:text-[13px] leading-none font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 ${layers[l.id] ? 'border-white bg-white text-black' : 'border-white/45 bg-black/70 text-white hover:bg-black/90 hover:border-white'}`}>
                        <span aria-hidden className={`hidden sm:block relative w-6 h-3.5 rounded-full transition-colors duration-150 ${layers[l.id] ? 'bg-black' : 'bg-white/35'}`}>
                            <span className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 rounded-full bg-white transition-transform duration-150 ${layers[l.id] ? 'translate-x-2.5' : ''}`} />
                        </span>
                        {l.label}
                    </button>
                ))}
            </div>
        </>
    );
}
