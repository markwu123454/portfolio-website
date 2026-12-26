'use client';

/**
 * Flight instruments for the Aetherius and Caelifer clips in the home page
 * video: in a corner of it on desktop, and in the second frame under it on
 * phones. Everything shown is from the flight controller's log of that
 * flight, lined up with the footage by scripts/flight-hud.py.
 *
 * The parent calls update() with the time inside the clip on every video
 * frame. That writes straight to the DOM, so frames never re-render React.
 */

import { useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import flightJson from '@/content/hero/flight.json';

type Flight = {
    /** Degrees. */
    roll: number[];
    pitch: number[];
    /** -1 to 1. Pitch is positive with the stick pulled back. */
    sticks: Record<'roll' | 'pitch' | 'throttle' | 'yaw', number[]>;
    /** 0 to 1. */
    throttle: number[];
    /** GPS ground speed in m/s, and metres above the take-off spot. */
    speed?: number[];
    altitude?: number[];
    /** Front, right, rear, left. -1 to 1 of servo travel. */
    vanes?: number[][];
};

export type FlightHandle = { update: (t: number) => void };

const { hz } = flightJson;
const FLIGHTS = flightJson.flights as Record<string, Flight>;

type Instrument = 'sticks' | 'attitude' | 'vanes';

/** side is the bottom corner the aircraft stays out of, where the panel goes on desktop. */
const TEXT: Record<string, { mode: string; side: 'left' | 'right' } & Partial<Record<Instrument, { title: string; text: string }>>> = {
    aetherius: {
        mode: 'FBWA',
        side: 'left',
        sticks: {
            title: 'Transmitter sticks',
            text: 'In FBWA the right stick commands angles: up to 45° of bank, and +20° to −25° of pitch. The autopilot drives only throttle, elevator and ailerons. There is no rudder output, so turns are bank and elevator alone.',
        },
        attitude: {
            title: 'Attitude',
            text: 'EKF3 estimate from a Pixhawk 6X running ArduPlane 4.7. Bank error becomes a roll-rate target (0.5 s time constant), then a PI + feedforward loop on stock gains drives the ailerons.',
        },
    },
    caelifer: {
        mode: 'STABILIZE',
        side: 'right',
        sticks: {
            title: 'Transmitter sticks',
            text: 'Centred sticks command level, with a 30° lean limit. Both counter-rotating fans get the same throttle, so yaw comes from the exhaust vanes too.',
        },
        attitude: {
            title: 'Attitude',
            text: 'Cascaded loop at 400 Hz on a Pixhawk 6C Mini: angle P of 4.5, then a rate PID of 0.5 / 0.5 / 0.02. ArduCopter ships with 0.135 / 0.135 / 0.0036.',
        },
        vanes: {
            title: 'Exhaust vanes',
            text: 'ArduCopter SingleCopter mixing: one opposite pair handles roll, the other pitch, and all four together yaw. 50 Hz servos, 1100 to 1900 µs. Orange means a vane is at its limit.',
        },
    },
};

function at(values: number[], t: number) {
    const f = Math.min(Math.max(t * hz, 0), values.length - 1);
    const i = Math.floor(f);
    const next = values[Math.min(i + 1, values.length - 1)];
    return values[i] + (next - values[i]) * (f - i);
}

const STICK_TRAVEL = 34;
/** Attitude dial units per degree of pitch. */
const PITCH_SCALE = 1.5;
const VANE_TRAVEL = 17;

export function FlightHud({ id, selected, onSelect, ref }: {
    id: string;
    selected: string | null;
    onSelect: (instrument: string, title: string, text: string, panel: HTMLElement, el: HTMLElement) => void;
    ref: Ref<FlightHandle>;
}) {
    const flight = FLIGHTS[id];
    const text = TEXT[id];
    const panel = useRef<HTMLDivElement>(null);
    const left = useRef<SVGCircleElement>(null);
    const right = useRef<SVGCircleElement>(null);
    const horizon = useRef<SVGGElement>(null);
    const vanes = useRef<Array<SVGRectElement | null>>([]);
    const speed = useRef<HTMLSpanElement>(null);
    const altitude = useRef<HTMLSpanElement>(null);
    const throttle = useRef<HTMLSpanElement>(null);

    const update = (t: number) => {
        const { sticks } = flight;
        const move = (el: SVGCircleElement | null, x: number, y: number) =>
            el?.setAttribute('transform', `translate(${50 + x * STICK_TRAVEL} ${50 + y * STICK_TRAVEL})`);
        move(left.current, at(sticks.yaw, t), -at(sticks.throttle, t));
        move(right.current, at(sticks.roll, t), at(sticks.pitch, t));
        horizon.current?.setAttribute('transform',
            `rotate(${-at(flight.roll, t)} 50 50) translate(0 ${at(flight.pitch, t) * PITCH_SCALE})`);
        flight.vanes?.forEach((values, n) => {
            const el = vanes.current[n];
            if (!el) return;
            const v = at(values, t);
            el.setAttribute('x', String(50 + Math.min(0, v) * VANE_TRAVEL));
            el.setAttribute('width', String(Math.abs(v) * VANE_TRAVEL));
            el.setAttribute('fill', Math.abs(v) > 0.97 ? '#fb923c' : '#fff');
        });
        if (speed.current && flight.speed) speed.current.textContent = at(flight.speed, t).toFixed(0);
        if (altitude.current && flight.altitude) altitude.current.textContent = at(flight.altitude, t).toFixed(1);
        if (throttle.current) throttle.current.textContent = (at(flight.throttle, t) * 100).toFixed(0);
    };

    useImperativeHandle(ref, () => ({ update }));
    // So the first paint already has real numbers. The parent moves it on from there.
    useLayoutEffect(() => update(0), [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const instrument = (name: Instrument, label: string, drawing: ReactNode) => {
        const about = text[name];
        if (!about) return null;
        return (
            <button
                type="button"
                aria-label={about.title}
                aria-expanded={selected === name}
                onClick={(e) => { e.stopPropagation(); onSelect(name, about.title, about.text, panel.current!, e.currentTarget); }}
                className={`flex flex-col items-center gap-1 rounded-sm border-0 p-1 sm:p-1.5 text-white cursor-pointer transition-colors duration-150 ${selected === name ? 'bg-white/20' : 'bg-transparent hover:bg-white/10'}`}
            >
                <span className="flex gap-1.5 sm:gap-2">{drawing}</span>
                <span className="font-mono text-[11px] leading-none text-white/75">{label}</span>
            </button>
        );
    };

    // On phones they share the full width, so four have to be smaller than three.
    const dial = `block sm:w-18 sm:h-18 ${flight.vanes ? 'w-[20.5vw] h-[20.5vw]' : 'w-[28vw] h-[28vw]'}`;
    const stick = (dot: Ref<SVGCircleElement>) => (
        <svg viewBox="0 0 100 100" aria-hidden className={dial}>
            <rect x={3} y={3} width={94} height={94} rx={12} fill="#fff" fillOpacity={0.06} stroke="#fff" strokeOpacity={0.45} strokeWidth={2} />
            <path d="M50 10V90M10 50H90" stroke="#fff" strokeOpacity={0.25} strokeWidth={1.5} />
            <circle ref={dot} r={10} fill="#fff" transform="translate(50 50)" />
        </svg>
    );

    return (
        <div ref={panel}
             className={`absolute inset-x-0 top-full h-full flex flex-col bg-[#101114] px-1.5 pt-3 pb-1 text-white sm:inset-x-auto sm:top-auto sm:bottom-4 sm:h-auto sm:block sm:rounded-sm sm:bg-black/70 sm:border sm:border-white/20 sm:p-2 ${text.side === 'left' ? 'sm:left-4' : 'sm:right-4'}`}>
            <div aria-hidden className="flex items-baseline justify-between gap-4 px-2 sm:px-1.5 sm:pt-0.5 sm:pb-1 font-mono text-[14px] sm:text-[13px] leading-none tabular-nums whitespace-nowrap">
                <span className="text-[#4ade80]">{text.mode}</span>
                {flight.speed && <span><span ref={speed} className="inline-block min-w-[2ch] text-right" /> m/s</span>}
                {flight.altitude && <span><span ref={altitude} className="inline-block min-w-[3ch] text-right" /> m</span>}
                <span>THR <span ref={throttle} className="inline-block min-w-[2ch] text-right" />%</span>
            </div>

            <div className={`flex-1 flex items-center justify-evenly ${flight.vanes ? 'sm:grid sm:justify-items-center' : 'sm:justify-between'}`}>
                {instrument('sticks', 'sticks', <>{stick(left)}{stick(right)}</>)}
                <div className="contents sm:flex">
                    {instrument('attitude', 'attitude', (
                        <svg viewBox="0 0 100 100" aria-hidden className={`${dial} rounded-full`}>
                            <g ref={horizon}>
                                <rect x={-100} y={-150} width={300} height={200} fill="#2f74c0" />
                                <rect x={-100} y={50} width={300} height={200} fill="#80522c" />
                                <path d="M-100 50H200" stroke="#fff" strokeWidth={2} />
                                {[-20, -10, 10, 20].map((deg) => (
                                    <path key={deg} d={`M${deg % 20 ? 40 : 34} ${50 - deg * PITCH_SCALE}H${deg % 20 ? 60 : 66}`} stroke="#fff" strokeOpacity={0.8} strokeWidth={1.5} />
                                ))}
                            </g>
                            <path d="M18 50H38M62 50H82" stroke="#facc15" strokeWidth={5} />
                            <circle cx={50} cy={50} r={3.5} fill="#facc15" />
                            <circle cx={50} cy={50} r={48.5} fill="none" stroke="#fff" strokeOpacity={0.45} strokeWidth={3} />
                        </svg>
                    ))}
                    {flight.vanes && instrument('vanes', 'vanes', (
                        <svg viewBox="0 0 100 100" aria-hidden className={dial}>
                            <circle cx={50} cy={50} r={48.5} fill="#fff" fillOpacity={0.06} stroke="#fff" strokeOpacity={0.45} strokeWidth={2} />
                            <circle cx={50} cy={50} r={9} fill="none" stroke="#fff" strokeOpacity={0.45} strokeWidth={2} />
                            {/* Drawn as the front vane, then turned to its place. */}
                            {flight.vanes.map((_, n) => (
                                <g key={n} transform={`rotate(${n * 90} 50 50)`}>
                                    <rect ref={(el) => { vanes.current[n] = el; }} x={50} y={12} width={0} height={20} />
                                    <path d="M50 8V36" stroke="#fff" strokeOpacity={0.6} strokeWidth={2} />
                                </g>
                            ))}
                        </svg>
                    ))}
                </div>
            </div>
        </div>
    );
}
