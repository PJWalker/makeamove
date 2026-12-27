"""
Sculpts the dragon crouched on its hoard, to src/lobby/diorama/meshes/dragon.json:
deep-chested, its forelegs planted, haunches bunched behind and tail curled
round before it, wings mantled over its gold, neck drawn up to strike.

Its colours are neutral lights and darks (scutes, ridges, mottling), which
dragon.ts tints for each kind of dragon: hide, belly, spines, wing, horn, eye.

It faces -Y (towards the party). Rig pivots, which dragon.ts turns about:
  shoulder (-1.6, -1.4, 1.4); head (0.2, -3.4, 3.6); jaw (0.2, -3.46, 3.5)
"""

import math
import os
import sys

from collections.abc import Callable, Sequence

import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from sculpt import SIDES, Figure, add_ellipsoid, add_sweep, curve, lock, melt, ramp, sheet, sweep, turn

SHOULDER = Vector((-1.6, -1.4, 1.4))
HEAD = Vector((0.2, -3.4, 3.6))
JAW = Vector((0.2, -3.46, 3.5))

Path = Sequence[Sequence[float]]

# Along the back from the shoulders to the tail's tip: (x, y, z, half width, half height).
BACK: Path = [
    (-1.6, -1.55, 1.62, 0.92, 1.0), (-1.55, -0.5, 1.78, 1.08, 1.12), (-1.1, 0.7, 1.6, 0.88, 0.92), (-0.2, 1.8, 1.42, 0.92, 0.95),
    (1.1, 2.35, 1.0, 0.74, 0.74), (2.6, 2.1, 0.66, 0.52, 0.5), (3.7, 1.0, 0.44, 0.38, 0.36), (4.05, -0.5, 0.32, 0.28, 0.26),
    (3.55, -1.8, 0.24, 0.2, 0.18), (2.5, -2.6, 0.2, 0.13, 0.12), (1.5, -2.75, 0.24, 0.07, 0.07),
]
# Up the neck from between the shoulders to the skull.
NECK: Path = [
    (-1.6, -1.25, 1.6, 0.92, 0.98), (-1.5, -2.05, 2.15, 0.74, 0.82), (-1.02, -2.5, 2.95, 0.56, 0.62), (-0.4, -2.55, 3.6, 0.46, 0.5),
    (0.05, -2.85, 3.86, 0.42, 0.44), (0.2, -3.3, 3.72, 0.4, 0.36),
]


def neutral(level: float = 0.9, *, mottle: float = 0.12, under: float = 0.0) -> Callable:
    """A light for tinting: mottled in patches, and paler `under`neath."""

    def paint(p: Vector, n: Vector):
        v = level * (1 + mottle * noise.noise(p * 1.7) + mottle * 0.6 * noise.noise(p * 6)) + under * max(0.0, -n.z)
        v = max(0.0, min(1.0, v))
        return (v, v, v)

    return paint


def framed(path: Path, steps: int = 8):
    """Points along a path, each with its way on, its up (away from its belly) and its radii."""
    points = curve(path, steps)
    at = [Vector(p[:3]) for p in points]
    out = []
    for i, p in enumerate(points):
        way = (at[min(i + 1, len(at) - 1)] - at[max(i - 1, 0)]).normalized()
        up = Vector((0, 0, 1)) - way * way.z
        if up.length < 0.35:
            up = up + Vector((0, 1, 0)) * 0.8
            up -= way * up.dot(way)
        up.normalize()
        out.append((at[i], way, up, p[3], p[4]))
    return out


def blades(name: str, path: Path, tall: Callable[[float], float], every: int, start: float = 0.0, stop: float = 1.0):
    """The crest along the back: flat blades swept towards the tail, great and small by turns."""
    frames = framed(path)
    last = len(frames) - 1
    objs = []
    for k, i in enumerate(range(0, last + 1, every)):
        t = i / last
        if not start <= t <= stop:
            continue
        at, way, up, _, high = frames[i]
        h = tall(t) * (1.0 if k % 2 else 0.68)
        foot = at + up * high * 0.86
        side = way.cross(up)
        points = [(*(foot + way * back * h + up * rise * h), broad * h, 0.05 * h + 0.012) for back, rise, broad in ((-0.22, 0.0, 0.34), (0.0, 0.42, 0.24), (0.3, 0.8, 0.12), (0.62, 1.05, 0.01))]
        objs.append(sweep(f"{name}{i}", points, segs=8, steps=3, side=way if abs(side.z) < 0.9 else up))
    return objs


def scutes(name: str, path: Path, every: int, start: float, stop: float, spread: float = 1.0):
    """The broad plates down the throat and belly, each lapped over the next."""
    frames = framed(path, 10)
    last = len(frames) - 1
    objs = []
    for i in range(0, last - every, every):
        t = i / last
        if not start <= t <= stop:
            continue
        (at, way, up, wide, high), (to, _, up2, wide2, high2) = frames[i], frames[min(last, i + int(every * 1.5))]

        def plate(u: float, v: float, at=at, to=to, up=up, up2=up2, wide=wide, wide2=wide2, high=high, high2=high2, way=way):
            a = (u - 0.5) * 2 * spread
            c = at.lerp(to, v)
            rise = up.lerp(up2, v).normalized()
            side = way.cross(rise).normalized()
            lip = 1.02 + 0.075 * (1 - v) + 0.03 * math.cos(a * 1.4)
            return c + (side * math.sin(a) * (wide + (wide2 - wide) * v) - rise * math.cos(a) * (high + (high2 - high) * v)) * lip

        objs.append(sheet(f"{name}{i}", plate, 12, 3, 0.05))
    return objs


def flesh(bm):
    add_sweep(bm, BACK, segs=26, steps=7)
    # The keel of the breast, the shoulders and the great muscles behind them that work the wings.
    add_ellipsoid(bm, Vector((-1.6, -1.75, 1.42)), (0.8, 0.78, 0.92))
    for s in SIDES:
        add_ellipsoid(bm, Vector((-1.58 + s * 0.8, -0.35, 2.1)), (0.46, 0.75, 0.5), rot=turn(0, 0, s * 0.2))
        add_ellipsoid(bm, Vector((-1.6 + s * 0.98, -1.12, 1.42)), (0.48, 0.62, 0.78), rot=turn(0.25))
        elbow, wrist = Vector((-1.6 + s * 1.42, -0.62, 0.86)), Vector((-1.6 + s * 1.3, -2.05, 0.4))
        add_sweep(bm, [(-1.6 + s * 1.05, -1.2, 1.55, 0.42), (-1.6 + s * 1.36, -0.92, 1.12, 0.38), (*elbow, 0.27)], segs=14)
        add_sweep(bm, [(*elbow, 0.27), (-1.6 + s * 1.4, -1.2, 0.7, 0.31), (*wrist, 0.18), (-1.6 + s * 1.27, -2.32, 0.2, 0.24)], segs=14)
        paw(bm, Vector((-1.6 + s * 1.27, -2.38, 0.16)), 0.0, 1.0)
    # The near haunch, bunched to spring, its foot set down beside the ribs; and the far one behind.
    for (hip, knee, hock, foot, yaw) in HAUNCHES:
        add_ellipsoid(bm, hip.lerp(knee, 0.4) + Vector((0, 0, 0.05)), (0.62, 0.95, 0.82), rot=turn(0.35, 0, yaw))
        add_sweep(bm, [(*hip, 0.62), (*hip.lerp(knee, 0.55), 0.66), (*knee, 0.36)], segs=16)
        add_sweep(bm, [(*knee, 0.36), (*knee.lerp(hock, 0.4), 0.3), (*hock, 0.17)], segs=12)
        add_sweep(bm, [(*hock, 0.17), (*hock.lerp(foot, 0.6), 0.16), (*foot, 0.22)], segs=12)
        paw(bm, foot, yaw, 0.95)


HAUNCHES = [
    (Vector((0.5, 1.75, 1.25)), Vector((1.5, 0.55, 1.05)), Vector((1.6, 1.35, 0.35)), Vector((1.62, 0.35, 0.17)), 0.3),
    (Vector((-1.2, 1.9, 1.2)), Vector((-2.35, 0.95, 1.05)), Vector((-2.3, 1.7, 0.35)), Vector((-2.5, 0.75, 0.17)), -0.3),
]


def toes(foot: Vector, yaw: float, size: float):
    """Four toes, splayed: (knuckle, tip) of each, and the way it points."""
    for i, splay in enumerate((-0.62, -0.2, 0.22, 0.66)):
        a = yaw * 1.0 + splay
        way = Vector((math.sin(a), -math.cos(a), 0))
        long = (0.36, 0.46, 0.46, 0.36)[i] * size
        yield foot + way * long * 0.55 + Vector((0, 0, 0.1 * size)), foot + way * long + Vector((0, 0, -0.03)), way


def paw(bm, foot: Vector, yaw: float, size: float):
    add_ellipsoid(bm, foot, (0.27 * size, 0.27 * size, 0.18 * size))
    for knuckle, tip, _ in toes(foot, yaw, size):
        add_sweep(bm, [(*foot, 0.13 * size), (*knuckle, 0.115 * size), (*tip, 0.085 * size)], segs=9, steps=4)


def body(fig: Figure):
    def hide(p, n):
        # A dark saddle down the back, and pale, thin skin where the legs fold.
        v = 0.9 - 0.2 * ramp(0.35, 1.0, n.z) + 0.12 * noise.noise(p * 1.6) + 0.07 * noise.noise(p * 5)
        bar = 0.1 * ramp(0.1, 0.5, math.sin(p.y * 4.2 + p.x * 1.4 + 2 * noise.noise(p))) * ramp(0.2, 0.9, n.z)
        v = max(0.3, min(1.0, v - bar))
        return (v, v, v)

    fig.add(melt("flesh", flesh, 0.062, 10500, smooth=6), hide, "scales", "body_hide", edge=0.5)
    claws = []
    feet = [(Vector((-1.6 + s * 1.27, -2.38, 0.16)), 0.0, 1.0) for s in SIDES] + [(foot, yaw, 0.95) for *_, foot, yaw in HAUNCHES]
    for k, (foot, yaw, size) in enumerate(feet):
        for j, (_, tip, way) in enumerate(toes(foot, yaw, size)):
            claws.append(sweep(f"claw{k}{j}", [(*(tip - way * 0.05 + Vector((0, 0, 0.05))), 0.07), (*(tip + way * 0.1 + Vector((0, 0, 0.08))), 0.055), (*(tip + way * 0.22 + Vector((0, 0, 0.0))), 0.03), (*(tip + way * 0.27 + Vector((0, 0, -0.09))), 0.004)], segs=8, steps=3))
    fig.add(claws, lambda p, n: (0.95 - 0.5 * ramp(0.12, 0.3, p.z),) * 3, "satin", "body_claws")
    breast: Path = [(-1.6, -2.5, 2.05, 0.66, 0.2), (-1.6, -2.42, 1.45, 0.7, 0.2), (-1.6, -2.0, 0.85, 0.62, 0.3), (-1.55, -1.0, 0.62, 0.6, 0.2)]
    plates = []
    ribs = curve(breast, 5)
    for i in range(0, len(ribs) - 2, 2):
        a, b = Vector(ribs[i][:3]), Vector(ribs[min(len(ribs) - 1, i + 3)][:3])
        wide = ribs[i][3]
        out = (b - a).cross(Vector((1, 0, 0))).normalized()
        if out.y > 0 and out.z > -0.5:
            out = -out
        plates.append(sheet(f"breast{i}", lambda u, v, a=a, b=b, out=out, wide=wide: a.lerp(b, v) + Vector((math.sin((u - 0.5) * 2.2) * wide, 0, 0)) + out * (math.cos((u - 0.5) * 2.2) * 0.34 - 0.2 + 0.05 * (1 - v)), 14, 3, 0.05))
    fig.add(plates, neutral(0.92), "satin", "body_belly", edge=0.5)
    fig.add(scutes("belly", BACK, 4, 0.42, 0.93, 0.95), neutral(0.88), "satin", "body_belly", edge=0.5)
    crest = blades("back", BACK, lambda t: 0.2 + 0.62 * math.exp(-(((t - 0.12) / 0.3) ** 2)) + 0.16 * (1 - t), 3, 0.02, 0.95)
    # The tail's end, a barbed spade.
    tip = Vector(BACK[-1][:3])
    crest += [lock(f"spade{s}", [(tip.x + 0.25, tip.y + 0.02, tip.z), (tip.x - 0.1, tip.y + s * 0.3, tip.z + 0.03), (tip.x - 0.45, tip.y + s * 0.2, tip.z + 0.08), (tip.x - 0.85, tip.y + s * 0.02, tip.z + 0.14)], 0.2, flat=0.22, side=Vector((0, 1, 0))) for s in SIDES]
    crest += [sweep(f"barb{s}", [(tip.x - 0.05, tip.y + s * 0.28, tip.z + 0.03, 0.06), (tip.x + 0.12, tip.y + s * 0.5, tip.z + 0.05, 0.03), (tip.x + 0.36, tip.y + s * 0.56, tip.z + 0.08, 0.004)], segs=6, steps=3) for s in SIDES]
    fig.add(crest, lambda p, n: (0.95 - 0.3 * noise.noise(p * 5),) * 3, "satin", "body_spines", edge=0.5)


def wings(fig: Figure):
    """Mantled: the arms flung up and out, the fingers fanned, and the skin between them taut at the bone and slack at the hem."""
    for s in SIDES:
        root = Vector((-1.6 + s * 0.78, -0.45, 2.35))
        elbow = Vector((-1.6 + s * 2.35, 0.55, 3.5))
        wrist = Vector((-1.6 + s * 4.2, -0.5, 5.25))
        tips = [wrist + Vector((s * 3.05, 0.75, 0.85)), wrist + Vector((s * 3.0, 1.55, -0.9)), wrist + Vector((s * 2.0, 2.15, -2.35)), wrist + Vector((s * 0.55, 2.35, -3.25))]
        flank = Vector((-1.6 + s * 0.95, 1.15, 1.75))
        bones = [
            sweep(f"arm{s}", [(*root, 0.34), (*root.lerp(elbow, 0.45), 0.29), (*elbow, 0.2)], segs=12, steps=5),
            sweep(f"forearm{s}", [(*elbow, 0.2), (*elbow.lerp(wrist, 0.35), 0.23), (*elbow.lerp(wrist, 0.8), 0.14), (*wrist, 0.16)], segs=12, steps=5),
            sweep(f"thumb{s}", [(*wrist, 0.12), (*(wrist + Vector((s * 0.22, -0.32, 0.42))), 0.085), (*(wrist + Vector((s * 0.32, -0.62, 0.72))), 0.045), (*(wrist + Vector((s * 0.2, -0.92, 0.78))), 0.004)], segs=9, steps=4),
        ]
        fingers = []
        for k, tip in enumerate(tips):
            knuckle = wrist.lerp(tip, 0.46) + Vector((0, -0.42, 0.5 - k * 0.1))
            fingers.append([wrist, knuckle, tip])
            bones.append(sweep(f"finger{s}{k}", [(*wrist, 0.115), (*wrist.lerp(knuckle, 0.5), 0.066), (*knuckle, 0.088), (*knuckle.lerp(tip, 0.55), 0.045), (*tip, 0.006)], segs=8, steps=4))
        fig.add(bones, neutral(0.95, mottle=0.2), "scales", "wings_bone", edge=0.6)

        def on(line: Sequence[Vector], u: float) -> Vector:
            points = curve([tuple(p) for p in line], 12)
            x = u * (len(points) - 1)
            i = min(len(points) - 2, int(x))
            return Vector(points[i]).lerp(Vector(points[i + 1]), x - i)

        lines = [*fingers, [elbow.lerp(wrist, 0.9), elbow, flank + Vector((0, 0.6, -0.1))]]
        for k in range(len(lines) - 1):
            a, b = lines[k], lines[k + 1]

            def skin(u: float, v: float, a=a, b=b, k=k) -> Vector:
                # v runs out from the wrist to the hem, u from one finger to the next.
                taut = math.sin(u * math.pi)
                torn = 0.05 * max(0.0, noise.noise(Vector((u * 7, k * 3 + s, 0)))) * ramp(0.8, 1.0, v)
                reach = v * (1 - 0.3 * taut**0.8 * v**2 - torn)
                p = on(a, reach).lerp(on(b, reach), u)
                ripple = 0.05 * math.sin(u * 19 + v * 2) * v * taut
                return p + Vector((0, -0.42 * taut * v + ripple, 0.2 * taut * v))

            def tone(p, n, wrist=wrist, k=k):
                # Paler where it's thin, veined, dark near the bones it hangs from.
                far = (p - wrist).length / 3.6
                vein = abs(noise.noise(Vector((p.x * 1.1, p.y * 1.1, p.z * 1.1)) * 1.6))
                v = 0.66 + 0.3 * min(1.0, far) - 0.26 * ramp(0.07, 0.0, vein) + 0.1 * noise.noise(p * 3)
                v = max(0.25, min(1.0, v))
                return (v, v, v)

            fig.add(sheet(f"skin{s}{k}", skin, 12, 14, 0.03), tone, "velvet", "wings_membrane", edge=0.15)


def neck(fig: Figure):
    fig.add(melt("neck", lambda bm: (add_sweep(bm, NECK, segs=22, steps=7), [add_sweep(bm, [(*(Vector(NECK[1][:3]) + Vector((s * 0.4, 0.2, 0.25))), 0.2), (*(Vector(NECK[2][:3]) + Vector((s * 0.34, 0.12, 0.1))), 0.2), (*(Vector(NECK[4][:3]) + Vector((s * 0.22, 0.2, 0.12))), 0.12)], segs=10) for s in SIDES]), 0.045, 3400, smooth=5), neutral(0.84), "scales", "neck_hide", edge=0.5)
    fig.add(scutes("throat", NECK, 4, 0.12, 0.96, 0.92), neutral(0.92), "satin", "neck_belly", edge=0.5)
    fig.add(blades("nape", NECK, lambda t: 0.62 - 0.18 * t, 3, 0.2, 0.96), neutral(0.95, mottle=0.3), "satin", "neck_spines", edge=0.5)


def at_head(x: float, y: float, z: float) -> Vector:
    return HEAD + Vector((x, y, z))


def skull(bm):
    e = lambda x, y, z, rx, ry, rz, rot=None: add_ellipsoid(bm, at_head(x, y, z), (rx, ry, rz), 16, 10, rot)
    add_sweep(bm, [(*at_head(0, 0.55, 0.1), 0.34, 0.3), (*at_head(0, 0.12, 0.2), 0.46, 0.36), (*at_head(0, -0.4, 0.17), 0.38, 0.28), (*at_head(0, -0.95, 0.12), 0.27, 0.19), (*at_head(0, -1.45, 0.11), 0.23, 0.165), (*at_head(0, -1.74, 0.07), 0.15, 0.12)], segs=18, steps=6)
    e(0, -1.66, 0.02, 0.15, 0.16, 0.13)
    for s in SIDES:
        e(s * 0.36, 0.12, 0.02, 0.24, 0.42, 0.25)  # the jaw's great muscle
        e(s * 0.33, -0.28, 0.02, 0.14, 0.42, 0.12)  # cheekbone
        # The brow, low over the eye, running back into the horn's root.
        add_sweep(bm, [(*at_head(s * 0.15, -0.98, 0.25), 0.05), (*at_head(s * 0.27, -0.62, 0.37), 0.09), (*at_head(s * 0.38, -0.3, 0.45), 0.115), (*at_head(s * 0.4, 0.05, 0.44), 0.12), (*at_head(s * 0.33, 0.3, 0.42), 0.15)], segs=10, steps=5)
        # Nostril, flared, and the lip curling over the fangs.
        e(s * 0.135, -1.55, 0.22, 0.09, 0.14, 0.085, turn(0.35, 0, s * 0.35))
        add_sweep(bm, [(*at_head(s * 0.38, -0.12, -0.07), 0.07), (*at_head(s * 0.3, -0.6, -0.02), 0.06), (*at_head(s * 0.245, -1.0, -0.03), 0.055), (*at_head(s * 0.215, -1.4, -0.0), 0.055), (*at_head(s * 0.1, -1.76, -0.03), 0.05)], segs=8, steps=5)


def horn(name: str, points: Path):
    """A horn, ringed where it's grown year on year."""
    last = len(points) - 1
    return sweep(name, points, segs=12, steps=18 // last + 5, section=lambda a, t: 1 + 0.075 * (0.5 + 0.5 * math.sin(t * 88)) * (1 - t) ** 0.6 + 0.05 * math.cos(a * 3 + t * 5))


def head(fig: Figure):
    def hide(p, n):
        q = p - HEAD
        socket = max(math.exp(-(((q.y + 0.42) / 0.17) ** 2 + ((q.z - 0.22) / 0.09) ** 2)) if abs(q.x) > 0.2 else 0.0, 0.0)
        nostril = math.exp(-(((abs(q.x) - 0.15) / 0.035) ** 2 + ((q.y + 1.67) / 0.05) ** 2 + ((q.z - 0.235) / 0.04) ** 2))
        v = 0.86 - 0.12 * ramp(0.4, 1.0, n.z) + 0.12 * noise.noise(p * 4) - 0.65 * socket - 0.7 * nostril
        v = max(0.12, min(1.0, v))
        return (v, v, v)

    fig.add(melt("skull", skull, 0.028, 5200, smooth=4), hide, "scales", "head_hide", edge=0.6)
    # Scales grown to studs along the snout and the brow.
    studs = []
    for i in range(6):
        y = -1.36 + i * 0.17
        studs.append(sweep(f"stud{i}", [(*at_head(0, y - 0.05, 0.27 + 0.03 * i), 0.055), (*at_head(0, y + 0.02, 0.34 + 0.036 * i), 0.04), (*at_head(0, y + 0.12, 0.39 + 0.042 * i), 0.004)], segs=7, steps=3))
    for s in SIDES:
        for i in range(4):
            studs.append(sweep(f"brow{s}{i}", [(*at_head(s * (0.27 + 0.045 * i), -0.62 + 0.2 * i, 0.42 + 0.03 * i), 0.05), (*at_head(s * (0.34 + 0.055 * i), -0.54 + 0.22 * i, 0.52 + 0.035 * i), 0.034), (*at_head(s * (0.38 + 0.06 * i), -0.38 + 0.24 * i, 0.58 + 0.04 * i), 0.004)], segs=7, steps=3))
        # The frill: spines off the jaw's hinge, webbed at the root.
        for i in range(5):
            a = -0.75 + i * 0.36
            long = (0.5, 0.68, 0.76, 0.66, 0.48)[i]
            foot = at_head(s * 0.45, 0.22 + 0.05 * i, -0.12 + 0.1 * i)
            way = Vector((s * 0.72, 0.62, math.sin(a) * 0.8)).normalized()
            studs.append(sweep(f"frill{s}{i}", [(*foot, 0.075), (*(foot + way * long * 0.5 + Vector((0, -0.05, 0))), 0.05), (*(foot + way * long + Vector((0, 0.12, 0.05))), 0.004)], segs=7, steps=3))
        fig.add(sheet(f"web{s}", lambda u, v, s=s: (lambda i, f: (lambda p, q: p.lerp(q, f) + Vector((0, 0.05 * math.sin(f * math.pi) * v, 0)))(*(at_head(s * 0.45, 0.22 + 0.05 * j, -0.12 + 0.1 * j) + Vector((s * 0.72, 0.62, math.sin(-0.75 + j * 0.36) * 0.8)).normalized() * (0.5, 0.68, 0.76, 0.66, 0.48)[j] * 0.68 * v for j in (i, i + 1))))(min(3, int(u * 4)), u * 4 - min(3, int(u * 4))), 16, 5, 0.02), neutral(0.6, mottle=0.3), "velvet", "head_hide", edge=0.1)
    fig.add(studs, neutral(0.95, mottle=0.2), "satin", "head_spines", edge=0.5)
    horns = []
    for s in SIDES:
        horns.append(horn(f"horn{s}", [(*at_head(s * 0.3, 0.2, 0.4), 0.17), (*at_head(s * 0.52, 0.72, 0.72), 0.135), (*at_head(s * 0.82, 1.35, 0.86), 0.095), (*at_head(s * 0.9, 1.95, 1.12), 0.055), (*at_head(s * 0.76, 2.35, 1.55), 0.006)]))
        horns.append(horn(f"tine{s}", [(*at_head(s * 0.42, 0.24, 0.22), 0.1), (*at_head(s * 0.72, 0.62, 0.26), 0.072), (*at_head(s * 0.98, 1.02, 0.42), 0.04), (*at_head(s * 1.02, 1.28, 0.66), 0.004)]))
    fig.add(horns, lambda p, n: (0.98 - 0.5 * ramp(1.2, 0.0, (p - HEAD).y) - 0.1 * noise.noise(p * 9),) * 3, "satin", "head_horns", edge=0.6)

    def eye(p, n):
        # Burning, slit by a dark pupil.
        q = p - HEAD
        slit = math.exp(-(((q.y + 0.43 + (q.z - 0.22) * 0.25) / 0.014) ** 2))
        v = 1.0 - 0.92 * slit
        return (v, v, v)

    fig.add([sheet(f"eye{s}", lambda u, v, s=s: at_head(s * 0.31, -0.42, 0.22) + turn(0, 0, s * 0.3) @ Vector((math.cos(u * math.tau) * math.sin(v * math.pi) * 0.075, math.sin(u * math.tau) * math.sin(v * math.pi) * 0.115, math.cos(v * math.pi) * 0.075)), 24, 12, 0.001, closed=True) for s in SIDES], eye, "glow", "head_eyes", edge=0.0)
    fangs = []
    for s in SIDES:
        for i in range(9):
            y = -0.52 - i * 0.135
            x = 0.285 - 0.013 * i - (0.06 if i == 8 else 0)
            long = (0.1, 0.13, 0.12, 0.17, 0.13, 0.15, 0.3, 0.16, 0.24)[i]
            fangs.append(sweep(f"fang{s}{i}", [(*at_head(s * x, y, 0.0), 0.034), (*at_head(s * (x + 0.012), y - 0.025, -long * 0.5), 0.026), (*at_head(s * (x - 0.01), y + 0.015, -long), 0.003)], segs=6, steps=2))
    fig.add(fangs, neutral(0.97, mottle=0.06), "satin", "head_fangs", edge=0.1)


def jaw(fig: Figure):
    j = lambda x, y, z: JAW + Vector((x, y, z))

    def bone(bm):
        for s in SIDES:
            add_sweep(bm, [(*j(s * 0.36, 0.2, 0.02), 0.15), (*j(s * 0.31, -0.2, -0.08), 0.12), (*j(s * 0.24, -0.75, -0.12), 0.09), (*j(s * 0.17, -1.25, -0.1), 0.08), (*j(s * 0.05, -1.6, -0.06), 0.085)], segs=12, steps=6)
        add_sweep(bm, [(*j(0, 0.2, -0.05), 0.26, 0.1), (*j(0, -0.5, -0.16), 0.2, 0.07), (*j(0, -1.1, -0.15), 0.13, 0.06), (*j(0, -1.5, -0.1), 0.07, 0.06)], segs=12, steps=5)
        add_sweep(bm, [(*j(0, -1.42, -0.14), 0.09), (*j(0, -1.36, -0.32), 0.05), (*j(0, -1.18, -0.48), 0.006)], segs=8, steps=4)

    fig.add(melt("jaw", bone, 0.028, 1700, smooth=3), neutral(0.84), "scales", "jaw_hide", edge=0.5)
    fig.add(sweep("tongue", [(*j(0, 0.0, 0.0), 0.12, 0.045), (*j(0, -0.6, -0.02), 0.11, 0.04), (*j(0, -1.1, 0.04), 0.07, 0.03), (*j(0, -1.42, 0.13), 0.02, 0.01)], segs=10, steps=5), (0.5, 0.42, 0.42), "satin", "jaw_hide")
    fangs = []
    for s in SIDES:
        for i in range(8):
            y = -0.45 - i * 0.145
            x = 0.275 - 0.022 * i
            long = (0.09, 0.11, 0.1, 0.14, 0.11, 0.13, 0.24, 0.13)[i]
            fangs.append(sweep(f"tooth{s}{i}", [(*j(s * x, y, -0.05), 0.03), (*j(s * (x + 0.012), y - 0.02, long * 0.45), 0.023), (*j(s * (x - 0.005), y + 0.01, long), 0.003)], segs=6, steps=2))
    fig.add(fangs, neutral(0.97, mottle=0.06), "satin", "jaw_fangs", edge=0.1)


def main():
    pivots = {part: SHOULDER for part in ("neck_hide", "neck_belly", "neck_spines")}
    pivots |= {part: HEAD for part in ("head_hide", "head_horns", "head_spines", "head_fangs", "head_eyes")}
    pivots |= {part: JAW for part in ("jaw_hide", "jaw_fangs")}
    fig = Figure("dragon", pivots)
    for build in (body, wings, neck, head, jaw):
        build(fig)
    fig.pack(budget=40000, reach=0.55, depth=0.7)


if __name__ == "__main__":
    main()
