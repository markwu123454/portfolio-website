"""
Adds what the SprocketStats pipeline worked out for the SprocketStats clip to
src/content/hero/scouting.json, for the layers drawn over it.

    <SprocketStats-3.0>/.venv/Scripts/python scripts/scouting-layers.py

Runs on the CPU. Reads the clip in /hero and writes these keys, leaving the
rest (robots, tag corners, scoreboard boxes) as they are:

  features  the field's own layout files, projected through the solved camera
  digits    the templates the score reader matches, as images
  score     per frame, which template was placed where and how well it fits

For a new clip, robots, tags and overlay boxes have to be exported first.
"""

import base64
import json
import os
import sys
from pathlib import Path

os.environ['CUDA_VISIBLE_DEVICES'] = ''

import cv2
import numpy as np
from scipy.optimize import least_squares

PIPELINE = Path(os.environ.get('SPROCKETSTATS', 'E:/SprocketStats/SprocketStats-3.0'))
sys.path.insert(0, str(PIPELINE))

from broadcast.run.field_crops import field_mask, looks_changed
from broadcast.run.read_overlay import decode_field, ink_extent, load_templates, scale_bank
from homography.run.solve_pose import tag_corners_field

ROOT = Path(__file__).resolve().parent.parent
CLIP = ROOT / 'hero/02-sprocketstats.mp4'
OUT = ROOT / 'src/content/hero/scouting.json'
SEASON = '2026'
SIDES = ('blue', 'red')

data = json.loads(OUT.read_text(encoding='utf8'))
layout = json.loads((PIPELINE / f'homography/data/field/{SEASON}_tags.json').read_text())
elements = json.loads((PIPELINE / 'hrnet/data/field_elements.json').read_text())[SEASON]
tags = layout['tags']
length, width = layout['field_length_m'], layout['field_width_m']

video = cv2.VideoCapture(str(CLIP))
fps = video.get(cv2.CAP_PROP_FPS)
frames = []
while (read := video.read())[0]:
    frames.append(read[1])
H, W = frames[0].shape[:2]


# ── Camera ──────────────────────────────────────────────────────
def lens(p):
    """p is focal length, rotation, translation, lens centre, distortion."""
    return np.array([[p[0], 0, p[7]], [0, p[0], p[8]], [0, 0, 1.0]]), np.array([p[9], p[10], 0, 0, 0.0])


def project(points, p):
    K, dist = lens(p)
    return cv2.projectPoints(np.asarray(points, float), p[1:4], p[4:7], K, dist)[0].reshape(-1, 2)


def solve(spots, whole_lens):
    """Fit the camera to {tag: corners}. The broadcast crops its cameras, so the middle of the lens
    isn't the middle of the picture, but it takes tags on both sides of the field to tell."""
    known = np.concatenate([tag_corners_field(tags[n]) for n in spots])
    seen = np.concatenate(list(spots.values()))
    free = np.r_[np.arange(7), [7, 8] if whole_lens else [], 9, [10] if whole_lens else []].astype(int)
    scale = np.array([500, 0.1, 0.1, 0.1, 1, 1, 1, 50, 50, 0.1, 0.1])[free]
    fits = []
    for focal in (900, 1100, 1300):
        start = np.array([focal, 0, 0, 0, 0, 0, 0, W / 2, H / 2, 0, 0], float)
        _, r, t = cv2.solvePnP(known, seen, lens(start)[0], None, flags=cv2.SOLVEPNP_SQPNP)
        start[1:7] = np.concatenate([r.ravel(), t.ravel()])

        def full(q):
            p = start.copy()
            p[free] = q
            return p
        fit = least_squares(lambda q: (project(known, full(q)) - seen).ravel(), start[free], x_scale=scale)
        fits.append((fit.cost, full(fit.x)))
    cost, p = min(fits, key=lambda f: f[0])
    return p, float(np.sqrt(2 * cost / len(known)))


def eye_of(p):
    return -cv2.Rodrigues(p[1:4])[0].T @ p[4:7]


def facing(corners, eye):
    """How squarely a tag faces the camera: 1 is straight on, below 0 is its back."""
    outward, toward = np.cross(corners[1] - corners[0], corners[3] - corners[0]), eye - corners.mean(axis=0)
    return outward @ toward / np.linalg.norm(outward) / np.linalg.norm(toward)


patterns = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_APRILTAG_36h11)
# The camera is still, so the median frame has no noise and no robots in it.
still = np.median(np.stack([cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in frames[::6]]), axis=0).astype(np.float32)


def look_for(number, corners, reach):
    """Slide a drawing of a tag around where it should be. Returns how well it matches, and where."""
    face = np.rot90(cv2.aruco.generateImageMarker(patterns, number, 160, borderBits=1), 2)
    face = cv2.copyMakeBorder(np.ascontiguousarray(face), 20, 20, 20, 20, cv2.BORDER_CONSTANT, value=255).astype(np.float32)
    middle = corners.mean(axis=0)
    half = int(np.abs(corners - middle).max() * 1.5 + 3)
    origin, size, zoom = (np.floor(middle) - half).astype(int), 2 * half, 6
    (x, y), wide = origin - reach, size + 2 * reach
    if min(x, y) < 0 or x + wide > W or y + wide > H:
        return -1, corners
    warp = cv2.getPerspectiveTransform(np.float32([[20, 180], [180, 180], [180, 20], [20, 20]]), np.float32((corners - origin) * zoom))
    shape = (size * zoom, size * zoom)
    drawn = cv2.GaussianBlur(cv2.warpPerspective(face, warp, shape, flags=cv2.INTER_AREA), (0, 0), zoom * 0.8)
    inside = cv2.warpPerspective(np.ones((200, 200), np.float32), warp, shape)
    drawn, inside = [cv2.resize(i, (size * 3, size * 3), interpolation=cv2.INTER_AREA) for i in (drawn, inside)]
    around = cv2.resize(still[y:y + wide, x:x + wide], None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
    match = cv2.matchTemplate(around, drawn, cv2.TM_CCOEFF_NORMED, mask=(inside > 0.95).astype(np.float32))
    match[~np.isfinite(match)] = -1
    _, best, _, spot = cv2.minMaxLoc(match)
    return best, corners + np.array(spot) / 3 - reach


# Some tags are too blurry to decode, mostly on the walls, where the solve needs them most. Their
# number is known from where they are, so look for that pattern there, and solve again with them.
decoded = {str(t['id']): np.array(t['corners']) * [W, H] for t in data['tags']}
view, error = solve(decoded, whole_lens=False)
spots = decoded
for reach in (10, 10, 7, 7, 7, 7):
    matched = {}
    for number, tag in tags.items():
        corners = tag_corners_field(tag)
        if number in decoded or facing(corners, eye_of(view)) < 0.28:
            continue
        guess = project(corners, view)
        match, spot = look_for(int(number), guess, reach)
        # It has to look more like this tag than like any other, so a plain white square isn't enough.
        if match > 0.6 and match > 0.02 + max(look_for(n, guess, reach)[0] for n in (1, 7, 12, 20, 25, 31) if str(n) != number):
            matched[number] = spot
    spots = {**decoded, **matched}
    view, error = solve(spots, whole_lens=len(matched) > 1)
eye = eye_of(view)
print(f'camera at {eye.round(2)} m, {error:.2f} px off over tags {", ".join(spots)}')
assert error < 2, 'The camera solve is bad, so nothing drawn with it would line up.'


# ── Field features ──────────────────────────────────────────────
def path(points, closed=True):
    """Straight on the field, slightly curved on screen because of the lens."""
    points = np.asarray(points, float)
    ends = np.roll(points, -1, axis=0) if closed else points[1:]
    steps = [a + (b - a) * k for a, b in zip(points, ends) for k in np.linspace(0, 1, 13)[:-1]]
    steps = np.array(steps if closed else [*steps, points[-1]])
    return [[round(float(x / W), 4), round(float(y / H), 4)] for x, y in project(steps, view)]


def flat(points):
    return [[round(float(x), 3), round(float(y), 3)] for x, y in points]


def hub(side):
    """The hub is the only thing with tags on all four sides, so its tags give its outline."""
    near = [t for t in tags.values() if (t['x'] < length / 2) == (side == 'blue') and t['z'] > 1]
    xs, ys, z = [t['x'] for t in near], [t['y'] for t in near], near[0]['z']
    ring = [(min(xs), min(ys)), (max(xs), min(ys)), (max(xs), max(ys)), (min(xs), max(ys))]
    top, bottom = [[(*p, h) for p in ring] for h in (z, 0)]
    return {'side': side, 'field': flat(ring),
            'view': [path(top), path(bottom), *[path([a, b], closed=False) for a, b in zip(top, bottom)]]}


zones = []
for element in elements:
    ground = [(x * length, y * width) for x, y in element['points']]
    zones.append({'side': element['name'], 'field': flat(ground), 'view': path([(*p, 0) for p in ground])})

drawn = []
for number, tag in tags.items():
    corners = tag_corners_field(tag)
    if facing(corners, eye) <= 0:
        continue  # facing away from the camera
    spot = project(corners, view) / [W, H]
    if ((spot < 0) | (spot > 1)).any():
        continue
    drawn.append({'id': int(number), 'used': number in spots, 'corners': spot.round(4).tolist()})

data.pop('lines', None)  # now features.edge and features.centre
for region in data['overlay'].values():
    region.pop('values', None)  # now score
data['features'] = {
    'edge': path([(0, 0, 0), (length, 0, 0), (length, width, 0), (0, width, 0)]),
    'centre': path([(length / 2, 0, 0), (length / 2, width, 0)], closed=False),
    'zones': zones, 'hubs': [hub(side) for side in SIDES], 'tags': drawn,
}


# ── Score reader ────────────────────────────────────────────────
def calibrate(crops):
    """Light or dark digits, how tall they are, and which drawing of each one fits best.

    The pipeline's own calibrate_region compares how much ink gets explained. These boxes are
    cut so tight that the clock's white background counts as ink and wins, so this compares
    how well the digits match instead.
    """
    setups = []
    for polarity in ('light', 'dark'):
        rows = [ink_extent(field_mask(c, polarity)) for c in crops]
        tall = int(np.median([r[1] - r[0] + 1 for r in rows if r] or [0]))
        if tall < 6:
            continue
        scaled = scale_bank({char: drawings[:1] for char, drawings in bank.items()}, tall)
        reads = [r for c in crops if (r := decode_field(c, polarity, scaled, tall))]
        if reads:
            setups.append((float(np.median([r.mean_score for r in reads])), polarity, tall))
    quality, polarity, tall = max(setups)
    assert quality > 0.8, f'Best match is only {quality:.2f}'
    greys = [cv2.cvtColor(c, cv2.COLOR_BGR2GRAY).astype(np.float32) for c in crops]
    greys = [255 - g if polarity == 'dark' else g for g in greys]

    def peak(drawing):
        t = cv2.resize(drawing, (round(drawing.shape[1] * tall / drawing.shape[0]), tall), interpolation=cv2.INTER_AREA)
        return np.mean([cv2.matchTemplate(g, t.astype(np.float32), cv2.TM_CCOEFF_NORMED).max() for g in greys])

    return polarity, tall, {char: int(np.argmax([peak(d) for d in drawings])) for char, drawings in bank.items()}


def fits_at(crop, polarity, scaled, x):
    """The best match of every template at this spot, best first."""
    grey = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY).astype(np.float32)
    if polarity == 'dark':
        grey = 255 - grey
    found = {}
    for char, variants in scaled.items():
        for w, template, _ in variants:
            strip = grey[:, max(0, x - 1):x + w + 1]
            if strip.shape[1] >= w:
                found[char] = max(found.get(char, -1), float(cv2.matchTemplate(strip, template, cv2.TM_CCOEFF_NORMED).max()))
    return sorted(found.items(), key=lambda kv: -kv[1])


bank = load_templates()
pictures, score = {}, {}
step = fps / data['hz']
for name, region in data['overlay'].items():
    x, y, w, h = region['box']
    box = [round(x * W), round(y * H), round((x + w) * W), round((y + h) * H)]
    cut = [f[box[1]:box[3], box[0]:box[2]] for f in frames]
    polarity, tall, drawing = calibrate(cut[::len(cut) // 8])
    scaled = scale_bank(bank, tall, drawing)
    values, last = [], None
    for n in range(round(len(frames) / step)):
        crop = cut[round(n * step)]
        if not looks_changed(last, crop):
            continue
        last = crop
        read = decode_field(crop, polarity, scaled, tall)
        if read is None:
            continue
        glyphs = []
        for char, (at, wide) in zip(read.raw, read.placements):
            ranked = fits_at(crop, polarity, scaled, at)
            own = dict(ranked)[char]
            other = next((c, s) for c, s in ranked if c != char)
            glyphs.append([char, round(at / (box[2] - box[0]), 3), round(wide / (box[2] - box[0]), 3),
                           round(own, 2), other[0], round(other[1], 2)])
            if char not in pictures:
                picture = cv2.resize(bank[char][drawing[char]], (round(wide * 48 / tall), 48), interpolation=cv2.INTER_AREA)
                # White with the template as its alpha, so it can go over anything.
                png = cv2.imencode('.png', np.dstack([np.full((*picture.shape, 3), 255, np.uint8), picture]))[1]
                pictures[char] = 'data:image/png;base64,' + base64.b64encode(png).decode()
        if not values or values[-1][1] != glyphs:
            values.append([round(n / data['hz'], 3), glyphs])
    score[name] = values
    texts = [''.join(g[0] for g in v[1]) for v in values]
    print(name, polarity, f"{tall} px", list(dict.fromkeys(texts)))
data['digits'] = pictures
data['score'] = score

OUT.write_text(json.dumps(data, separators=(',', ':')), encoding='utf8', newline='\n')
print(f'{OUT.name}  {OUT.stat().st_size / 1e3:.0f} kB')
