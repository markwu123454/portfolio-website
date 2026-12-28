"""
Reads the bumpers in the SprocketStats clip with the SprocketStats pipeline,
and saves where each number was read to src/content/hero/scouting.json.

    <SprocketStats-3.0>/.venv/Scripts/python scripts/scouting-bumpers.py [--gpu]

Runs PP-OCRv6 on the CPU unless told otherwise, which takes a few minutes. The
robots have to be in scouting.json already, since it looks around their dots.

Each robot gets "reads": [seconds, the box's four corners, log-probability per
character], for every time its own number was the best match.
"""

import json
import os
import sys
import time
from pathlib import Path

GPU = '--gpu' in sys.argv
if not GPU:
    os.environ['CUDA_VISIBLE_DEVICES'] = ''

PIPELINE = Path(os.environ.get('SPROCKETSTATS', 'E:/SprocketStats/SprocketStats-3.0'))
sys.path.insert(0, str(PIPELINE))

import torch

if not GPU:
    torch.set_num_threads(8)

from ocr.run import ocr_engine

if not GPU:
    ocr_engine.GPU_ENGINE.update(device='cpu', engine_config={'device_type': 'cpu'})

import cv2
from broadcast.run.layouts import layout_for
from ocr.run.read_bumpers import read_bumpers
from ocr.run.team_scorer import TeamScorer

ROOT = Path(__file__).resolve().parent.parent
CLIP = ROOT / 'hero/02-sprocketstats.mp4'
OUT = ROOT / 'src/content/hero/scouting.json'
EVENT = '2026caoec'
READS_PER_SECOND = 7.5
#: The pipeline's crop sizes are in pixels of a 1080p broadcast.
W, H = 1920, 1080

data = json.loads(OUT.read_text(encoding='utf8'))
robots, hz = data['robots'], data['hz']
teams = [r['team'] for r in robots]
layout = layout_for(EVENT)
scorer = TeamScorer()

video = cv2.VideoCapture(str(CLIP))
fps = video.get(cv2.CAP_PROP_FPS)
total = int(video.get(cv2.CAP_PROP_FRAME_COUNT))
limit = int(os.environ.get('LIMIT', 0))
reads = {team: [] for team in teams}
wrong = 0
started = time.time()
times = [n / READS_PER_SECOND for n in range(int(total / fps * READS_PER_SECOND))][:limit or None]
for t in times:
    video.set(cv2.CAP_PROP_POS_FRAMES, round(t * fps))
    ok, frame = video.read()
    if not ok:
        break
    frame = cv2.resize(frame, (W, H), interpolation=cv2.INTER_CUBIC)
    n = min(round(t * hz), len(robots[0]['kpt']) - 1)
    # Where a robot is hidden its dot is filled in, so there's nothing there to read.
    dots = [(r['team'], (r['kpt'][n][0] * W, r['kpt'][n][1] * H, 0, 0)) for r in robots if not r['gap'][n]]
    for read in read_bumpers(scorer, frame, dots, teams, layout):
        if read['team'] != read['track']:
            wrong += 1
            continue
        corners = [[round(x / W, 4), round(y / H, 4)] for x, y in read['quad']]
        reads[read['track']].append([round(t, 3), corners, round(read['per_char'], 2)])
    print(f'\r{t:.1f} s of the clip, {time.time() - started:.0f} s', end='', flush=True)

print()
for robot in robots:
    robot['reads'] = reads[robot['team']]
    print(robot['team'], len(robot['reads']), 'reads')
print(wrong, 'reads matched another team better and were left out')
if not limit:
    # Read it again, in case something else wrote to it in the meantime.
    latest = json.loads(OUT.read_text(encoding='utf8'))
    for robot in latest['robots']:
        robot['reads'] = reads[robot['team']]
    OUT.write_text(json.dumps(latest, separators=(',', ':')), encoding='utf8', newline='\n')
