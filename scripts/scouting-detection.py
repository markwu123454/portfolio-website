"""
Runs the SprocketStats robot detector on the SprocketStats clip and saves what
it scored every cell of its grid, for the Detection layer.

    <SprocketStats-3.0>/.venv/Scripts/python scripts/scouting-detection.py

Needs a GPU to be quick. Writes public/hero/detection.png, one small picture
per sampled frame, side by side, and "detection" in scouting.json, which says
how they're laid out.

The detector scores three grids, coarse to fine. This keeps the best score in
each cell of the middle one: green where it sees a robot, clear where it doesn't.
"""

import json
import os
from pathlib import Path

import cv2
import numpy as np
import torch
from PIL import Image
from ultralytics import YOLO

PIPELINE = Path(os.environ.get('SPROCKETSTATS', 'E:/SprocketStats/SprocketStats-3.0'))
WEIGHTS = PIPELINE / 'yolo/data/runs/version_26x_pose_polished/weights/best.pt'
ROOT = Path(__file__).resolve().parent.parent
CLIP = ROOT / 'hero/02-sprocketstats.mp4'
SHEET = ROOT / 'public/hero/detection.png'
OUT = ROOT / 'src/content/hero/scouting.json'
SIZE, COLUMNS, SHADES = 1280, 10, 16
GREEN = (60, 230, 90)
OPACITY = 0.6

data = json.loads(OUT.read_text(encoding='utf8'))
model = YOLO(str(WEIGHTS))
head = model.model.model[-1]
scores = {}
for n, branch in enumerate(head.cv3):
    branch.register_forward_hook(lambda _, __, out, n=n: scores.__setitem__(n, out.detach().float().sigmoid().amax(1, keepdim=True)))

video = cv2.VideoCapture(str(CLIP))
fps, total = video.get(cv2.CAP_PROP_FPS), int(video.get(cv2.CAP_PROP_FRAME_COUNT))
every = round(fps / data['hz'])
grids = []
for n in range(total):
    ok, frame = video.read()
    if not ok:
        break
    if n % every:
        continue
    model.predict(frame, imgsz=SIZE, verbose=False)
    fine, middle, coarse = (scores[i] for i in range(3))
    grid = torch.stack([torch.nn.functional.max_pool2d(fine, 2), middle,
                        torch.nn.functional.interpolate(coarse, size=middle.shape[-2:])]).amax(0)[0, 0]
    grids.append(grid.mul(SHADES - 1).round().byte().cpu().numpy())

rows, columns = grids[0].shape
sheet = np.zeros((rows * -(-len(grids) // COLUMNS), columns * COLUMNS), np.uint8)
for n, grid in enumerate(grids):
    y, x = n // COLUMNS * rows, n % COLUMNS * columns
    sheet[y:y + rows, x:x + columns] = grid
picture = Image.fromarray(sheet, 'P')
picture.putpalette(GREEN * SHADES)
picture.save(SHEET, optimize=True, bits=4, transparency=bytes(round(255 * OPACITY * n / (SHADES - 1)) for n in range(SHADES)))

# The frame is padded to fit the grid, so the grid sticks out of it a little.
width, height = video.get(cv2.CAP_PROP_FRAME_WIDTH), video.get(cv2.CAP_PROP_FRAME_HEIGHT)
tall = rows * width / columns / height
data['detection'] = {'columns': columns, 'rows': rows, 'across': COLUMNS, 'count': len(grids), 'tall': round(tall, 4)}
OUT.write_text(json.dumps(data, separators=(',', ':')), encoding='utf8', newline='\n')
print(f'{len(grids)} frames of {columns} x {rows}, {SHEET.stat().st_size / 1e3:.0f} kB')
