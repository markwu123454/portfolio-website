/**
 * Builds the looping home page video from the clips in /hero.
 *
 *   npm run hero
 *
 * To add a project, drop two files in /hero and run it again:
 *   05-name.mp4    the trimmed clip (any size or frame rate, sound is dropped)
 *   05-name.json   title, line, href and buttons (copy an existing one)
 * Clips play in filename order. Needs ffmpeg on the PATH.
 *
 * Button positions are keyframes: [seconds into this clip, x, y], where x
 * and y run 0-1 from the top left. Positions between keyframes are
 * interpolated, and one keyframe is enough for something that stays put.
 *
 * "overlay": "flight" draws flight instruments from an ArduPilot log. See
 * flight-hud.py. "overlay": "turret" draws the 3D turret from a Harbinger
 * recording. See turret-telemetry.py and turret-model.py.
 *
 * On phones there's a second frame under the video, which holds the overlay's
 * instruments. A clip can also show more footage there:
 *   05-name-second.mp4    plays in step with 05-name.mp4
 *   "second": "..."       its label, in 05-name.json
 * On desktop it's a box in the top left of the video. A clip with no overlay
 * and no second video leaves the phone's second frame empty.
 *
 * All of it is one video file, so nothing can drift apart: hero-sm.mp4 is twice
 * as tall, with the second frame as its lower half.
 *
 * Writes public/hero/{hero.mp4,hero-sm.mp4,poster.jpg} and
 * src/content/hero/timeline.json, where every time has been shifted to
 * its place in the stitched video.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIPS = path.join(ROOT, 'hero');
const OUT = path.join(ROOT, 'public', 'hero');
const TIMELINE = path.join(ROOT, 'src', 'content', 'hero', 'timeline.json');
const FPS = 30;
const SIZES = [
    { file: 'hero.mp4', w: 1600, h: 900, crf: 27 },
    { file: 'hero-sm.mp4', w: 960, h: 540, crf: 28, twoFrames: true },
];
/** Left, top and width of the box a second video gets on desktop, as fractions of the video. */
const BOX = { x: 0.0156, y: 0.0278, w: 0.3 };

const round = (n, d) => Number(n.toFixed(d));
const even = (n) => 2 * Math.round(n / 2);
const probe = (file, what) => execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', what, '-of', 'csv=p=0', file,
], { encoding: 'utf8' }).trim();
const ffmpeg = (args) => execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { stdio: 'inherit' });

const names = readdirSync(CLIPS).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
if (names.length === 0) throw new Error(`No clips in ${CLIPS}`);

let frame = 0;
const clips = names.map((name) => {
    const video = path.join(CLIPS, `${name}.mp4`);
    if (!existsSync(video)) throw new Error(`${name}.json has no matching ${name}.mp4`);
    const meta = JSON.parse(readFileSync(path.join(CLIPS, `${name}.json`), 'utf8'));
    const seconds = Number(probe(video, 'format=duration'));
    const frames = Math.floor(seconds * FPS + 0.01);
    const start = frame / FPS;
    frame += frames;
    const { buttons = [], second: label, ...rest } = meta;
    const extra = path.join(CLIPS, `${name}-second.mp4`);
    let second;
    if (existsSync(extra)) {
        const [w, h] = probe(extra, 'stream=width,height').split(',').map(Number);
        second = { video: extra, shape: w / h };
    }
    return {
        video,
        frames,
        second,
        entry: {
            id: name.replace(/^\d+-/, ''),
            ...rest,
            start: round(start, 4),
            end: round(frame / FPS, 4),
            ...(second && { second: {
                label,
                /** Left, top, width and height on desktop, and how much of the phone's second frame it's wide. */
                box: [BOX.x, BOX.y, BOX.w, round(BOX.w * (16 / 9) / second.shape, 4)],
                pane: round(Math.min(1, second.shape / (16 / 9)), 4),
            } }),
            buttons: buttons.map((b) => ({ ...b, keys: b.keys.map(([t, x, y]) => [round(start + t, 3), x, y]) })),
        },
    };
});

mkdirSync(OUT, { recursive: true });
mkdirSync(path.dirname(TIMELINE), { recursive: true });

const files = [...clips.map((c) => c.video), ...clips.flatMap((c) => c.second?.video ?? [])];
const inputs = files.flatMap((f) => ['-i', f]);
const cuts = clips.map((c) => c.entry.start).join(',');
for (const { file, w, h, crf, twoFrames } of SIZES) {
    const parts = clips.map((c, i) => {
        const cut = `fps=${FPS},trim=end_frame=${c.frames},setpts=PTS-STARTPTS`;
        const main = `[${i}:v:0]${cut},scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1,format=yuv420p` +
            (twoFrames ? `,pad=${w}:${h * 2}:0:0:black` : '');
        if (!c.second) return `${main}[v${i}]`;
        const wide = twoFrames ? Math.min(w, even(h * c.second.shape)) : even(w * BOX.w);
        const [x, y] = twoFrames ? [0, h] : [even(w * BOX.x), even(h * BOX.y)];
        return `${main}[m${i}];[${files.indexOf(c.second.video)}:v:0]${cut},scale=${wide}:${even(wide / c.second.shape)}:flags=lanczos,setsar=1,format=yuv420p[s${i}];` +
            `[m${i}][s${i}]overlay=${x}:${y}[v${i}]`;
    });
    const joined = `${parts.join(';')};${clips.map((_, i) => `[v${i}]`).join('')}concat=n=${clips.length}:v=1[out]`;
    ffmpeg([
        ...inputs, '-filter_complex', joined, '-map', '[out]', '-an', '-r', String(FPS),
        '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-profile:v', 'high', '-pix_fmt', 'yuv420p',
        // A keyframe at every cut (and at least every 2 s) keeps jumping between projects quick.
        '-g', String(FPS * 2), '-force_key_frames', cuts, '-movflags', '+faststart',
        path.join(OUT, file),
    ]);
}
ffmpeg(['-i', path.join(OUT, 'hero.mp4'), '-frames:v', '1', '-q:v', '4', path.join(OUT, 'poster.jpg')]);

writeFileSync(TIMELINE, JSON.stringify({ duration: round(frame / FPS, 4), clips: clips.map((c) => c.entry) }) + '\n');

for (const { entry } of clips) console.log(`${entry.start.toFixed(2)}-${entry.end.toFixed(2)}s  ${entry.title}`);
for (const f of [...SIZES.map((s) => s.file), 'poster.jpg']) {
    console.log(`${f}  ${(statSync(path.join(OUT, f)).size / 1e6).toFixed(2)} MB`);
}
