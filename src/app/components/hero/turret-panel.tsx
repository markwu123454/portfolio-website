'use client';

/**
 * For the Harbinger clip in the home page video: the CAD model moving with
 * the real turret, and what its motors are drawing. The numbers are the
 * turret's own telemetry from that take, saved by scripts/turret-telemetry.py.
 *
 * The parent calls update() with the time inside the clip on every video
 * frame. That writes straight to the DOM, so frames never re-render React.
 *
 * Phones get the numbers without the model, in the second frame under the
 * video, next to what the turret's camera saw.
 */

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import turret from '@/content/hero/turret.json';
import type { TurretScene } from './turret-scene';

export type TurretHandle = { update: (t: number) => void };

const WIDE = '(min-width: 640px)';
/** Amps at the end of the bars. The most either motor draws in this clip is 0.11. */
const FULL_BAR = 0.12;

function at(values: number[], t: number) {
    const f = Math.min(Math.max(t * turret.hz, 0), values.length - 1);
    const i = Math.floor(f);
    const next = values[Math.min(i + 1, values.length - 1)];
    return values[i] + (next - values[i]) * (f - i);
}

const load = () => import('./turret-scene').then((m) => m.loadTurretScene());

/** Fetches the 3D model ahead of time, on screens that show it. */
export function preloadTurret() {
    if (window.matchMedia(WIDE).matches) load().catch(() => {});
}

export function TurretPanel({ ref }: { ref: Ref<TurretHandle> }) {
    const holder = useRef<HTMLSpanElement>(null);
    const scene = useRef<TurretScene | null>(null);
    const pan = useRef<HTMLSpanElement>(null);
    const tilt = useRef<HTMLSpanElement>(null);
    const bars = useRef<Array<HTMLSpanElement | null>>([]);
    const time = useRef(0);
    const [model, setModel] = useState<'loading' | 'ready' | 'none'>('loading');
    const [turned, setTurned] = useState(false);

    const update = useCallback((t: number) => {
        time.current = t;
        const now = { pan: at(turret.pan, t), tilt: at(turret.tilt, t) };
        if (pan.current) pan.current.textContent = now.pan.toFixed(0);
        if (tilt.current) tilt.current.textContent = now.tilt.toFixed(0);
        turret.current.forEach((values, n) => {
            const bar = bars.current[n];
            if (bar) bar.style.transform = `scaleX(${Math.min(1, at(values, t) / FULL_BAR)})`;
        });
        scene.current?.update(now, { pan: at(turret.hand.pan, t), tilt: at(turret.hand.tilt, t) });
    }, []);

    useImperativeHandle(ref, () => ({ update }), [update]);
    // So the first paint already has real numbers. The parent moves it on from there.
    useLayoutEffect(() => update(0), [update]);

    useEffect(() => {
        const box = holder.current;
        const wide = window.matchMedia(WIDE);
        let gone = false;
        const show = () => {
            if (!wide.matches || scene.current || !box) return;
            load().then((s) => {
                if (gone) return;
                scene.current = s;
                box.append(s.canvas);
                s.reset();
                s.resize();
                update(time.current);
                setModel('ready');
            }, () => { if (!gone) setModel('none'); });
        };
        show();
        wide.addEventListener('change', show);
        const watcher = new ResizeObserver(() => scene.current?.resize());
        if (box) watcher.observe(box);
        return () => {
            gone = true;
            wide.removeEventListener('change', show);
            watcher.disconnect();
            scene.current?.canvas.remove();
            scene.current = null;
        };
    }, [update]);

    return (
        <div aria-hidden className="@container absolute top-full right-0 h-full w-1/4 flex flex-col justify-between bg-[#101114] px-1 py-2 text-white sm:top-4 sm:right-4 sm:h-auto sm:w-[30%] sm:block sm:rounded-sm sm:bg-black/70 sm:border sm:border-white/20 sm:p-2">
            <div className="flex flex-col gap-2.5 px-1 font-mono leading-none tabular-nums whitespace-nowrap sm:flex-row sm:items-baseline sm:justify-between sm:gap-1 sm:px-1 sm:pt-0.5 sm:pb-1 sm:text-[10px] sm:@min-[12rem]:px-1.5 sm:@min-[12rem]:text-[13px]">
                {[{ name: 'PAN', el: pan }, { name: 'TILT', el: tilt }].map(({ name, el }) => (
                    <span key={name}>
                        <span className="block mb-1 text-[11px] text-white/75 sm:inline sm:text-[length:inherit] sm:text-white">{name}</span>{' '}
                        <span className="text-[20px] sm:text-[length:inherit]"><span ref={el} className="sm:inline-block sm:min-w-[3ch] sm:text-right" />°</span>
                    </span>
                ))}
            </div>

            {model !== 'none' && (
                <div
                    onPointerMove={(e) => { if (e.buttons) setTurned(true); }}
                    // Turning it with a finger shouldn't pause the video.
                    onClick={(e) => e.stopPropagation()}
                    className="hidden sm:block relative cursor-grab active:cursor-grabbing"
                >
                    <span ref={holder} className={`block aspect-4/3 overflow-hidden transition-opacity duration-300 ${model === 'ready' ? 'opacity-100' : 'opacity-0'}`} />
                    <span className="absolute left-1.5 bottom-1.5 pointer-events-none flex items-center gap-1.5 font-mono text-[11px] leading-none text-white/75">
                        <span className="w-2 h-2 rounded-full bg-[#4ade80]" />hand
                    </span>
                    <span className={`absolute right-1.5 bottom-1.5 font-mono text-[11px] leading-none text-white/75 pointer-events-none transition-opacity duration-300 ${model === 'ready' && !turned ? 'opacity-100' : 'opacity-0'}`}>
                        drag to turn
                    </span>
                </div>
            )}

            <div className="p-1 sm:p-1.5">
                <span className="grid gap-2 sm:grid-cols-2 sm:gap-3">
                    {['A', 'B'].map((name, n) => (
                        <span key={name} className="flex items-center gap-1.5 font-mono text-[11px] leading-none text-white/75">
                            {name}
                            <span className="block flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
                                <span ref={(el) => { bars.current[n] = el; }} className="block h-full bg-white origin-left" />
                            </span>
                        </span>
                    ))}
                </span>
                <span className="block mt-2 sm:mt-1.5 text-left sm:text-center font-mono text-[11px] leading-tight sm:leading-none text-white/75">motor current</span>
            </div>
        </div>
    );
}
