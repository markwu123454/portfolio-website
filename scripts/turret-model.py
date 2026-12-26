"""
Makes the small 3D turret for the Harbinger clip out of a SolidWorks STEP export.

    python scripts/turret-model.py turret.step

Needs cadquery (for its OCP reader). Writes public/hero/turret.glb.

Parts are merged into the pieces that move together, each named for what
moves it in turret-scene.ts. Screws, wiring and electronics are left out,
bearings, pulleys and the belt are redrawn as plain rings, and curves are cut
coarsely, since it's shown a few hundred pixels wide. Positions are in mm,
with Y up, stored as 16-bit integers.

Materials ending in "-flat" have no smooth shading, so the gear teeth can
share points. The two ring gears are the same part, stored once.
"""

import json
import struct
import sys
from pathlib import Path

import numpy as np
from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepTools import BRepTools
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED, TopAbs_SOLID
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ShapeTool

OUT = Path(__file__).resolve().parent.parent / 'public/hero/turret.glb'
UNIT = 0.005  # mm per step of the stored integers

BLUE, BLACK, YELLOW, STEEL, WHITE = '#1b9ad6', '#34353a', '#f0c40a', '#b9b5aa', '#e9e8e2'
COLORS = [BLUE, BLACK, YELLOW, STEEL, WHITE]
NAMES = {BLUE: 'blue', BLACK: 'black', YELLOW: 'yellow', STEEL: 'steel', WHITE: 'white'}
MATERIALS = [(c, flat) for c in COLORS for flat in (False, True)]

# Points each piece turns around.
DRIVE_A, DRIVE_B, SHAFT = (51.1, 0, 91.7), (91.7, 0, 51.1), (0, 126, 0)
PIVOT = {'base': (0, 0, 0), 'upper': (0, 0, 0), 'lower': (0, 0, 0), 'frame': (0, 0, 0), 'arms': (0, 0, 0),
         'tilt': SHAFT, 'pinion': (0, 26, 0), 'idler': (0, 26, 0), 'driveA': DRIVE_A, 'driveB': DRIVE_B}


def near(c, p):
    return np.hypot(c[0] - p[0], c[2] - p[2]) < 4


def sort_part(name, c):
    """(piece, colour, how to draw it) for a part, from its file name and where its middle is. None leaves it out."""
    radius = np.hypot(c[0], c[2])
    if name.startswith('0101'):
        return 'base', BLACK, 'fine'
    if name.startswith('Mirror0101'):
        return 'base', BLUE, 'fine'
    if name[:4] in ('0114', '0117'):
        return 'base', BLACK, 'plain'
    if name[:4] in ('0120', '0121'):
        return 'base', YELLOW, 'plain'
    if name.startswith('0103'):
        return ('upper', BLACK, 'gear') if c[1] > 26 else ('lower', BLUE, 'gear')
    if name.startswith('0104'):
        return 'frame', BLUE, 'fine'
    if name.startswith('0119'):
        return 'arms', BLUE, 'fine'
    if name[:4] in ('0105', '0110'):
        return ('frame' if radius < 80 else 'base'), BLUE, 'plain'
    if name.startswith('0109'):
        return 'base', BLUE, 'plain'
    if name.startswith('SKF') and c[1] > 100:
        return 'arms', STEEL, 'bearing'
    if name.startswith('SKF'):
        return ('frame' if radius < 80 else 'base'), STEEL, 'bearing'
    if name.startswith('0107'):
        return ('pinion' if c[0] > 0 else 'idler'), BLUE, 'gear'
    if name.startswith('0111'):
        return ('pinion' if c[0] > 0 else 'idler'), BLUE, 'plain'
    if name.startswith('0108'):
        return ('driveA' if near(c, DRIVE_A) else 'driveB'), BLACK, 'gear'
    if name[:4] in ('0113', '0115', '0118'):
        return ('driveA' if near(c, DRIVE_A) else 'driveB'), YELLOW, 'plain'
    if name.startswith('GM4108') or name.startswith('slip ring'):
        return 'base', BLACK, 'rough'
    if name.startswith('C14'):
        return 'base', BLACK, 'boxes'
    if name.startswith('belt'):
        return 'frame', WHITE, 'belt'
    if name.startswith('pulley_HTD_3M_14T'):
        return 'pinion', BLUE, 'pulley'
    if name.startswith('pulley_HTD_3M_56T'):
        return 'tilt', BLUE, 'pulley'
    if name[:4] == '0122' or name.startswith(('shaft clamp', 'camera')):
        return 'tilt', BLUE, 'plain'
    if name.startswith('Seeed'):
        return 'tilt', BLACK, 'boxes'
    return None


#        distance and angle a flat piece may be off a curve
DETAIL = {'fine': (.35, .7), 'plain': (.7, 1), 'rough': (1.5, 1.6), 'gear': (.8, 1.2)}


def triangles(shape, detail):
    """Vertices are only shared inside a face, so smooth shading keeps the edges sharp."""
    BRepTools.Clean_s(shape)
    off, angle = DETAIL[detail]
    BRepMesh_IncrementalMesh(shape, off, False, angle, True)
    points, faces, count = [], [], 0
    walk = TopExp_Explorer(shape, TopAbs_FACE)
    while walk.More():
        face = TopoDS.Face_s(walk.Current())
        place = TopLoc_Location()
        mesh = BRep_Tool.Triangulation_s(face, place)
        if mesh is not None:
            move = place.Transformation()
            nodes = [mesh.Node(i).Transformed(move) for i in range(1, mesh.NbNodes() + 1)]
            tri = np.array([mesh.Triangle(i).Get() for i in range(1, mesh.NbTriangles() + 1)]) - 1
            points.append(np.array([(p.X(), p.Y(), p.Z()) for p in nodes]))
            faces.append((tri[:, ::-1] if face.Orientation() == TopAbs_REVERSED else tri) + count)
            count += len(nodes)
        walk.Next()
    return np.vstack(points), np.vstack(faces)


def boxes(shape):
    """A box for each solid of a part that's too detailed to be worth drawing."""
    points, faces = [], []
    walk = TopExp_Explorer(shape, TopAbs_SOLID)
    while walk.More():
        bound = Bnd_Box()
        BRepBndLib.AddOptimal_s(walk.Current(), bound, False, False)
        lo, hi = np.array(bound.Get()[:3]), np.array(bound.Get()[3:])
        if np.prod(hi - lo) > 25:
            for axis in range(3):
                for side in (0, 1):
                    a, b = (axis + 1) % 3, (axis + 2) % 3
                    quad = np.tile(np.where(np.arange(3) == axis, hi if side else lo, lo), (4, 1)).astype(float)
                    quad[1:3, a] = hi[a]
                    quad[2:4, b] = hi[b]
                    faces.append(np.array([[0, 1, 2], [0, 2, 3]] if side else [[0, 2, 1], [0, 3, 2]]) + 4 * len(points))
                    points.append(quad)
        walk.Next()
    return np.vstack(points), np.vstack(faces)


def lathe(profile, steps, axis):
    """Turns an outline around an axis (0 is X). Each side of the outline gets its own points, so its corners stay sharp."""
    turn = np.arange(steps) * 2 * np.pi / steps
    points, faces = [], []
    for side, ((xa, ra), (xb, rb)) in enumerate(zip(profile, profile[1:])):
        for x, r in ((xa, ra), (xb, rb)):
            points.append(np.roll(np.c_[np.full(steps, x), r * np.cos(turn), r * np.sin(turn)], axis, 1))
        i, j = np.arange(steps), (np.arange(steps) + 1) % steps
        faces += [np.c_[i, i + steps, j] + 2 * steps * side, np.c_[j, i + steps, j + steps] + 2 * steps * side]
    return np.vstack(points), np.vstack(faces)


def bearing():
    """A 608 bearing lying along X, with sunken shields."""
    half = [(3.5, 4), (3.5, 6), (3, 6), (3, 9.3), (3.5, 9.3), (3.5, 11)]
    return lathe(half + [(-x, r) for x, r in half[::-1]], 20, 0)


def pulley(size):
    """A flanged pulley the size of the real one, lying along its short side. The belt hides the teeth."""
    axis = int(np.argmin(size))
    x, r = size[axis] / 2, np.max(size) / 2
    return lathe([(x, 0), (x, r), (x - 1.5, r), (x - 1.5, r - 1.2), (1.5 - x, r - 1.2), (1.5 - x, r), (-x, r), (-x, 0)], 40, axis)


def belt(size, middle):
    """A band round both pulleys, in the belt's own axes: long side, then across, then its width."""
    long, across, width = np.argsort(-size)
    big, half = size[across] / 2, size[width] / 2
    small, gap = 8.3, size[long] - big - 8.3
    lean = np.arcsin((big - small) / gap)
    turns = [(big, -gap / 2, np.linspace(np.pi / 2 - lean, 3 * np.pi / 2 + lean, 30)), (small, gap / 2, np.linspace(-np.pi / 2 + lean, np.pi / 2 - lean, 12))]
    ring = lambda inset: np.vstack([np.c_[at + (r - inset) * np.cos(a), (r - inset) * np.sin(a)] for r, at, a in turns])
    outer, inner = ring(0), ring(1.6)
    points, faces = [], []
    for (p, u), (q, v) in (((outer, -half), (outer, half)), ((outer, half), (inner, half)), ((inner, half), (inner, -half)), ((inner, -half), (outer, -half))):
        n, first = len(p), sum(map(len, points))
        for flat, w in ((p, u), (q, v)):
            made = np.zeros((n, 3))
            made[:, long], made[:, across], made[:, width] = flat[:, 0], flat[:, 1], w
            points.append(made + middle)
        i, j = np.arange(n), (np.arange(n) + 1) % n
        faces += [np.c_[i, j, i + n] + first, np.c_[j, j + n, i + n] + first]
    return np.vstack(points), np.vstack(faces)


def label(item):
    name = TDataStd_Name()
    return name.Get().ToExtString() if item.FindAttribute(TDataStd_Name.GetID_s(), name) else ''


doc = TDocStd_Document(TCollection_ExtendedString('turret'))
reader = STEPCAFControl_Reader()
reader.SetNameMode(True)
if int(reader.ReadFile(sys.argv[1])) != 1:
    raise SystemExit(f"Couldn't read {sys.argv[1]}")
reader.Transfer(doc)
top, parts = TDF_LabelSequence(), TDF_LabelSequence()
XCAFDoc_DocumentTool.ShapeTool_s(doc.Main()).GetFreeShapes(top)
XCAFDoc_ShapeTool.GetComponents_s(top.Value(1), parts, False)

made, pieces, rings, dropped = {}, {}, {}, set()
for n in range(1, parts.Length() + 1):
    source = TDF_Label()
    XCAFDoc_ShapeTool.GetReferredShape_s(parts.Value(n), source)
    name = label(source)
    move = XCAFDoc_ShapeTool.GetLocation_s(parts.Value(n)).Transformation()
    place = np.array([[move.Value(r, c) for c in range(1, 5)] for r in range(1, 4)])
    shape = XCAFDoc_ShapeTool.GetShape_s(source)
    bound = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, bound, False, False)
    lo, hi = np.array(bound.Get()[:3]), np.array(bound.Get()[3:])
    sorted_as = sort_part(name, place[:, :3] @ (lo + hi) / 2 + place[:, 3])
    if sorted_as is None:
        dropped.add(name)
        continue
    piece, color, draw = sorted_as
    if name not in made:
        if draw == 'bearing':
            made[name] = bearing()
        elif draw == 'pulley':
            points, faces = pulley(hi - lo)
            made[name] = points + (lo + hi) / 2, faces
        elif draw == 'belt':
            made[name] = belt(hi - lo, (lo + hi) / 2)
        elif draw == 'boxes':
            made[name] = boxes(shape)
        else:
            made[name] = triangles(shape, draw)
    points, faces = made[name]
    material = MATERIALS.index((color, draw == 'gear'))
    if piece in ('upper', 'lower'):
        rings[piece] = material, place
        pieces['ring', None] = [(points, faces)]
    else:
        pieces.setdefault((piece, material), []).append((points @ place[:, :3].T + place[:, 3] - PIVOT[piece], faces))

# Write the GLB: one node per piece, one mesh part per material in it.
data, views, accessors, meshes, nodes = bytearray(), [], [], [], []


def store(array, target, kind, **extra):
    raw = array.tobytes()
    views.append({'buffer': 0, 'byteOffset': len(data), 'byteLength': len(raw), 'target': target, **({'byteStride': 8} if kind == 'VEC3' else {})})
    data.extend(raw + b'\0' * (-len(raw) % 4))
    accessors.append({'bufferView': len(views) - 1, 'componentType': 5122 if kind == 'VEC3' else 5123, 'count': len(array), 'type': kind, **extra})
    return len(accessors) - 1


def primitive(group, flat):
    shift = np.cumsum([0] + [len(p) for p, _ in group[:-1]])
    stored = np.round(np.vstack([p for p, _ in group]) / UNIT).astype(np.int32)
    faces = np.vstack([f + s for (_, f), s in zip(group, shift)])
    assert abs(stored).max() < 32768
    if flat:
        stored, same = np.unique(stored, axis=0, return_inverse=True)
        faces = same.reshape(-1)[faces]
    a, b, c = (stored[faces[:, i]] for i in range(3))
    faces = faces[~((a == b).all(1) | (b == c).all(1) | (a == c).all(1))]
    used, faces = np.unique(faces, return_inverse=True)
    stored, faces = stored[used].astype('<i2'), faces.reshape(-1)
    assert len(stored) < 65536
    spot = store(np.c_[stored, np.zeros(len(stored), '<i2')], 34962, 'VEC3', min=stored.min(0).tolist(), max=stored.max(0).tolist())
    return {'attributes': {'POSITION': spot}, 'indices': store(faces.astype('<u2'), 34963, 'SCALAR')}, len(faces) // 3


total = 0
ring, count = primitive(pieces.pop(('ring', None)), True)
for piece, pivot in PIVOT.items():
    if piece in rings:
        material, place = rings[piece]
        meshes.append({'primitives': [{**ring, 'material': material}]})
        # The part's own place in the assembly goes on an inner node, so the outer one is free to turn.
        turn = np.eye(4)
        turn[:3, :3], turn[:3, 3] = place[:, :3] * UNIT, place[:, 3]
        nodes += [{'name': piece, 'children': [len(nodes) + 1]}, {'mesh': len(meshes) - 1, 'matrix': turn.T.reshape(-1).round(9).tolist()}]
        total += count
        continue
    prims = []
    for material, (_, flat) in enumerate(MATERIALS):
        if (piece, material) in pieces:
            made_of, n = primitive(pieces[piece, material], flat)
            prims.append({**made_of, 'material': material})
            total += n
    meshes.append({'primitives': prims})
    nodes.append({'name': piece, 'mesh': len(meshes) - 1, 'translation': list(pivot), 'scale': [UNIT] * 3})

linear = lambda v: round(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4, 4)
gltf = {
    'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': [n for n, node in enumerate(nodes) if 'name' in node]}], 'nodes': nodes, 'meshes': meshes,
    'materials': [{'name': NAMES[c] + ('-flat' if flat else ''), 'pbrMetallicRoughness': {
        'baseColorFactor': [linear(int(c[i:i + 2], 16) / 255) for i in (1, 3, 5)] + [1],
        'metallicFactor': .35 if c == STEEL else 0, 'roughnessFactor': .4 if c == STEEL else .62}} for c, flat in MATERIALS],
    'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
    'buffers': [{'byteLength': len(data)}], 'bufferViews': views, 'accessors': accessors,
}
text = json.dumps(gltf, separators=(',', ':')).encode()
text += b' ' * (-len(text) % 4)
OUT.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(data)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(data), b'BIN\0') + data)
print(f'{OUT.name}: {OUT.stat().st_size / 1000:.0f} kB, {total} triangles')
print('left out:', ', '.join(sorted(dropped)))
