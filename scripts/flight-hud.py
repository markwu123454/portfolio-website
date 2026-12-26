"""
Pulls the numbers for the flight HUDs on the home page out of ArduPilot logs.

    python scripts/flight-hud.py

Reads the .BIN logs listed in FLIGHTS and writes src/content/hero/flight.json.
Only what the HUD draws is saved. GPS positions never leave the log.

To add a flight, set "overlay": "flight" in the clip's JSON in /hero and add
an entry here under the same id (the clip's filename without the number).
"cuts" are the stretches of log the clip is made of, in order: log time in
seconds, how long it lasts in the clip, and its speed (0.5 is half speed).
"""

import json
import struct
from bisect import bisect_right
from pathlib import Path

LOGS = Path('E:/Robotics Software')
OUT = Path(__file__).resolve().parent.parent / 'src/content/hero/flight.json'
HZ = 10  # samples per second of clip

FLIGHTS = {
    # Lined up by matching the wing angle in the video to logged roll (1.4 deg
    # median error). The motor sound lands on the logged throttle-up as well.
    'aetherius': {
        'log': 'Aetherius GCS/flight data/APM/LOGS/00000115.BIN',
        'cuts': [(5.3 + 258.16, 12, 1)],
        'ground': (250, 258),  # parked before take-off, so altitude counts from there
    },
    # Offset from flight tests/2026-11-15/work/sync.json, hop 12.
    'caelifer': {
        'log': 'Caelifer/flight tests/2026-11-15/logs/00000153.BIN',
        'cuts': [(498.5 - 314.8297, 3, 1), (501.5 - 314.8297, 5, 0.5)],
    },
}

# DataFlash field codes: struct format and scale.
CODES = {
    'b': ('b', 1), 'B': ('B', 1), 'h': ('h', 1), 'H': ('H', 1), 'i': ('i', 1), 'I': ('I', 1), 'f': ('f', 1), 'd': ('d', 1),
    'n': ('4s', 1), 'N': ('16s', 1), 'Z': ('64s', 1), 'a': ('64s', 1), 'c': ('h', .01), 'C': ('H', .01), 'e': ('i', .01),
    'E': ('I', .01), 'L': ('i', 1e-7), 'M': ('B', 1), 'q': ('q', 1), 'Q': ('Q', 1), 'g': ('e', 1),
}


def read(path, wanted):
    """All messages of the wanted types, as {type: [{field: value}]}."""
    data = path.read_bytes()
    text = lambda raw: raw.split(b'\0')[0].decode('latin1')
    formats, out, i = {}, {name: [] for name in wanted}, 0
    while i + 3 <= len(data):
        kind = data[i + 2]
        if data[i:i + 2] != b'\xa3\x95' or (kind != 128 and kind not in formats):
            i += 1
            continue
        if kind == 128:
            if i + 89 > len(data):
                break
            code, size, name, fields, columns = struct.unpack('<BB4s16s64s', data[i + 3:i + 89])
            fields = [CODES[c] for c in text(fields)]
            formats[code] = (text(name), size, struct.Struct('<' + ''.join(f for f, _ in fields)), [s for _, s in fields], text(columns).split(','))
            i += 89
            continue
        name, size, layout, scales, columns = formats[kind]
        if name in out and i + size <= len(data):
            values = layout.unpack_from(data, i + 3)
            out[name].append({c: v if isinstance(v, bytes) else v * s for c, v, s in zip(columns, values, scales)})
        i += size
    return out


def series(rows, field):
    """A function giving the field's value at any log time, interpolated."""
    times = [r['TimeUS'] / 1e6 for r in rows]
    values = [r[field] for r in rows]

    def at(t):
        n = min(max(bisect_right(times, t), 1), len(times) - 1)
        k = min(max((t - times[n - 1]) / (times[n] - times[n - 1]), 0), 1)
        return values[n - 1] + (values[n] - values[n - 1]) * k
    return at


def build(flight):
    log = read(LOGS / flight['log'], ['ATT', 'RCIN', 'RCOU', 'CTUN', 'GPS', 'POS'])
    times = [start + n / HZ * speed for start, seconds, speed in flight['cuts'] for n in range(round(seconds * HZ))]
    start, seconds, speed = flight['cuts'][-1]
    times.append(start + seconds * speed)
    curve = lambda message, field, change=lambda v: v, digits=2: [round(change(value(t)), digits) + 0.0 for value in [series(log[message], field)] for t in times]
    centred = lambda pwm: (pwm - 1500) / 500

    out = {
        'roll': curve('ATT', 'Roll', digits=1),
        'pitch': curve('ATT', 'Pitch', digits=1),
        # -1 to 1. Pulling the pitch stick back raises its PWM.
        'sticks': {
            'roll': curve('RCIN', 'C1', centred), 'pitch': curve('RCIN', 'C2', centred),
            'throttle': curve('RCIN', 'C3', centred), 'yaw': curve('RCIN', 'C4', centred),
        },
    }
    if 'ground' in flight:
        a, b = flight['ground']
        parked = [r['RelHomeAlt'] for r in log['POS'] if a < r['TimeUS'] / 1e6 < b]
        level = sum(parked) / len(parked)
        out['throttle'] = curve('RCOU', 'C1', lambda pwm: (pwm - 1100) / 800)
        out['speed'] = curve('GPS', 'Spd', digits=1)
        out['altitude'] = curve('POS', 'RelHomeAlt', lambda m: m - level, 1)
    else:
        out['throttle'] = curve('CTUN', 'ThO')
        # Front, right, rear, left. 1 is a full 400 us of servo travel.
        out['vanes'] = [curve('RCOU', f'C{n}', lambda pwm: (pwm - 1500) / 400) for n in (1, 2, 3, 4)]
    return out


flights = {name: build(flight) for name, flight in FLIGHTS.items()}
OUT.write_text(json.dumps({'hz': HZ, 'flights': flights}, separators=(',', ':')) + '\n', encoding='utf8')
print(f'{OUT.name}: {OUT.stat().st_size / 1000:.1f} kB,', ', '.join(flights))
