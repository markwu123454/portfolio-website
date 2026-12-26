"""
Pulls the numbers and the turret's own view for the Harbinger clip out of a
Harbinger recording.

    python scripts/turret-telemetry.py

Reads the .json and .avi the app saved and writes src/content/hero/turret.json
and hero/04-harbinger-second.mp4. Run "npm run hero" afterwards. Needs OpenCV
and ffmpeg.

For a new take, change RECORDING and START. START is the moment in the
recording that the clip in /hero begins at. It was found by matching how fast
the turret moves in the phone video to its logged speed.
"""

import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator

RECORDING = Path.home() / 'Videos/Harbinger/tracking 2026-12-25 15-03-20.json'
START, SECONDS, HZ = 960 / 30 - 3.32, 9, 30
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src/content/hero/turret.json'
VIEW = ROOT / 'hero/04-harbinger-second.mp4'

recording = json.loads(RECORDING.read_text(encoding='utf8'))
telemetry = recording['telemetry']
latency = recording['camera']['latencyMs'] / 1000
time = START + np.arange(SECONDS * HZ + 1) / HZ


def curve(times, values, digits):
    return [float(v) + 0.0 for v in PchipInterpolator(times, values)(time).round(digits)]


def turns(degrees):
    """Without jumps between 359 and 0."""
    return np.degrees(np.unwrap(np.radians(degrees)))


at, kept = np.unique([s['t'] for s in telemetry], return_index=True)
logged = lambda read: np.array([read(s) for s in telemetry])[kept]
pan = turns(logged(lambda s: s['heading']))

# Where the hand was when each camera frame was taken, as a direction from the turret.
seen = [(d['frameT'] - latency, d['measured']['heading'], d['measured']['elevation'])
        for d in recording['detections'] if d['following'] and d['measured']]
hand_at, kept_hand = np.unique([s[0] for s in seen], return_index=True)
hand_pan = turns(np.array([s[1] for s in seen]))[kept_hand]
hand_pan += 360 * np.round((pan.mean() - hand_pan.mean()) / 360)
around = hand_at[(hand_at > START - .3) & (hand_at < START + SECONDS + .3)]
assert np.diff(around).max() < .5, 'The hand was lost during the clip'

out = {
    'hz': HZ,
    'pan': curve(at, pan, 2),
    'tilt': curve(at, logged(lambda s: s['elevation']), 2),
    'hand': {'pan': curve(hand_at, hand_pan, 1), 'tilt': curve(hand_at, np.array([s[2] for s in seen])[kept_hand], 1)},
    # Amps, without the sign.
    'current': [curve(at, abs(logged(lambda s: s[m]['current'])), 3) for m in 'ab'],
}
OUT.write_text(json.dumps(out, separators=(',', ':')) + '\n', encoding='utf8')
print(f"{OUT.name}: {OUT.stat().st_size / 1000:.1f} kB, pan {min(out['pan'])} to {max(out['pan'])}, tilt {min(out['tilt'])} to {max(out['tilt'])},",
      f"current up to {max(map(max, out['current']))} A")

# The turret's view, showing at each moment the newest frame it had taken by then.
taken = np.array([f['t'] for f in recording['frames']]) - latency
wanted = np.searchsorted(taken, time[:-1], side='right') - 1
video = cv2.VideoCapture(str(RECORDING.with_suffix('.avi')))
# Reading in order from the start, since jumping around isn't exact in every file.
frames = {}
for n in range(wanted[-1] + 1):
    ok, frame = video.read()
    assert ok, f'The video ends at frame {n}'
    if n >= wanted[0]:
        # The camera is mounted upside down.
        frames[n] = cv2.rotate(frame, cv2.ROTATE_180) if recording['camera']['rotation'] == 180 else frame
height, width = frames[wanted[0]].shape[:2]
encoder = subprocess.Popen([
    'ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{width}x{height}', '-r', str(HZ), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', str(VIEW)], stdin=subprocess.PIPE)
for n in wanted:
    encoder.stdin.write(frames[n].tobytes())
encoder.stdin.close()
assert encoder.wait() == 0
print(f'{VIEW.name}: {len(wanted)} frames from {len(set(wanted))} of the recording')
