"""
Dressed stone, block by block: walls laid in courses round a tower or pier,
each block cushioned, set a little out of true and of its own tone, with some
fallen from a ruined top; and rock hewn along flat faces.
"""

import math
import random
from collections.abc import Callable, Sequence

import bpy
import bmesh
from mathutils import Vector, noise

from export_diorama import blend_srgb, bmesh_to_object, hex_to_srgb, shade_srgb
from sculpt import Colour, Figure, add_box, bevelled, ramp, shape, turn

MOSS = hex_to_srgb("#3d5a30")

Outline = Callable[[float, float], Vector]


def squared(half: float, centre: Vector = Vector((0, 0, 0)), corner: float = 9.0, taper: float = 0.0) -> Outline:
    """A square pier `half` a side across the middle, its corners eased; narrowing by `taper` a metre."""

    def at(a: float, z: float) -> Vector:
        c, s = math.cos(a), math.sin(a)
        r = (half - taper * z) / (abs(c) ** corner + abs(s) ** corner) ** (1 / corner)
        return centre + Vector((c * r, s * r, z))

    return at


def rounded(radius: Callable[[float], float], centre: Vector = Vector((0, 0, 0))) -> Outline:
    """A round tower, `radius` at each height."""
    return lambda a, z: centre + Vector((math.cos(a) * radius(z), math.sin(a) * radius(z), z))


def stone_tone(colour: Colour, tone: float, green: float = 0.0, foot: float = 0.0):
    """A block's colour: its own tone, streaked by rain, mossed on its ledges and near `foot`."""

    def paint(p: Vector, n: Vector) -> Colour:
        streak = noise.noise(Vector((p.x * 2.6, p.y * 2.6, p.z * 0.5)))
        own = shade_srgb(colour, tone * (1 + 0.16 * streak + 0.1 * noise.noise(p * 7)))
        damp = green * (max(0.0, n.z) * 0.8 + ramp(1.6, 0.0, p.z - foot) * 0.8) * (0.6 + 0.7 * noise.noise(p * 1.3 + Vector((7, 3, 1))))
        return blend_srgb(own, MOSS, max(0.0, min(0.85, damp)))

    return paint


def lay(
    fig: Figure, name: str, outline: Outline, bottom: float, top: float, *, colour: Colour, part: str,
    course: float = 0.45, length: float = 0.9, ruin: float = 0.0, green: float = 0.5, seed: int = 1, proud: float = 0.05,
    gaps: Sequence[tuple[float, float, float, float]] = (), perimeter: float | None = None, finish: str = "stone",
):
    """
    Lays blocks in courses from `bottom` to `top`. Over the top `ruin` metres
    more and more have fallen. `gaps` are openings: (angle, half width in
    radians, from, to).
    """
    rng = random.Random(seed)
    rows = max(1, round((top - bottom) / course))
    high = (top - bottom) / rows
    round_it = perimeter or sum((outline((i + 1) / 40 * math.tau, bottom) - outline(i / 40 * math.tau, bottom)).length for i in range(40))
    count = max(4, round(round_it / length))
    tones = [bmesh.new() for _ in range(4)]
    skyline = [rng.random() for _ in range(count)]
    for row in range(rows):
        z0, z1 = bottom + row * high, bottom + (row + 1) * high
        fallen = ramp(top - ruin, top, z1) if ruin else 0.0
        for i in range(count):
            a0 = (i + (row % 2) * 0.5) / count * math.tau
            a1 = a0 + math.tau / count
            middle = (a0 + a1) / 2
            if fallen > 0.15 + 0.85 * (0.5 + 0.5 * math.sin(middle * 2 + seed)) * (0.6 + 0.4 * skyline[i]):
                continue
            if any(abs((middle - a + math.pi) % math.tau - math.pi) < half and z0 < high_ and z1 > low for a, half, low, high_ in gaps):
                continue
            bm = tones[rng.randrange(4)]
            out = proud * rng.uniform(0.5, 1.5)
            inset_a, inset_z = (a1 - a0) * 0.07, high * 0.12
            tilt = rng.uniform(-0.03, 0.03) * high
            steps = 2
            outer, base = [], []
            for z, dz, lean in ((z0, inset_z, 0.8), (z1, -inset_z, 1.0)):
                ring_o, ring_b = [], []
                for k in range(steps + 1):
                    t = k / steps
                    a = a0 + (a1 - a0) * t
                    p = outline(a, z)
                    q = outline(a0 + inset_a + (a1 - a0 - 2 * inset_a) * t, z + dz + tilt * (t - 0.5))
                    way = Vector((math.cos(a), math.sin(a), 0))
                    ring_o.append(bm.verts.new(q + way * out * lean))
                    ring_b.append(bm.verts.new(p - way * 0.03))
                outer.append(ring_o)
                base.append(ring_b)
            for k in range(steps):
                bm.faces.new((outer[0][k], outer[0][k + 1], outer[1][k + 1], outer[1][k]))
                bm.faces.new((base[0][k], base[0][k + 1], outer[0][k + 1], outer[0][k]))
                bm.faces.new((outer[1][k], outer[1][k + 1], base[1][k + 1], base[1][k]))
            bm.faces.new((base[0][0], outer[0][0], outer[1][0], base[1][0]))
            bm.faces.new((outer[0][-1], base[0][-1], base[1][-1], outer[1][-1]))
    for k, bm in enumerate(tones):
        if len(bm.verts):
            obj = bmesh_to_object(bm, f"{name}{k}")
            fig.add(obj, stone_tone(colour, 0.8 + k * 0.13, green, bottom), finish, part, edge=0.3, flat=28)
        else:
            bm.free()
    # The mortar and rubble behind, showing dark in the joints and where blocks have gone.
    core_top = top - ruin * 0.55

    def core(bm):
        rings = []
        lifts = max(2, round((core_top - bottom) / 0.8) + 1)
        for lift in range(lifts):
            z = bottom + (core_top - bottom) * lift / (lifts - 1)
            rings.append([bm.verts.new(outline(i / 24 * math.tau, z) - Vector((math.cos(i / 24 * math.tau), math.sin(i / 24 * math.tau), 0)) * 0.045) for i in range(24)])
        for one, other in zip(rings, rings[1:]):
            for i in range(24):
                j = (i + 1) % 24
                bm.faces.new((one[i], one[j], other[j], other[i]))
        bm.faces.new(rings[-1])

    fig.add(shape(f"{name}_core", core), shade_srgb(colour, 0.42), finish, part, edge=0.0)


def slabs(fig: Figure, name: str, boxes: Sequence[tuple[Vector, Sequence[float], tuple[float, float, float]]], colour: Colour, part: str, *, green: float = 0.4, finish: str = "stone", bevel: float = 0.05, foot: float = 0.0):
    """Single dressed blocks: (centre, size, turn), their edges knocked off."""
    for k, (centre, size, spin) in enumerate(boxes):
        obj = bevelled(shape(f"{name}{k}", lambda bm, c=centre, s=size, r=spin: add_box(bm, c, s, turn(*r))), bevel, 1)
        fig.add(obj, stone_tone(colour, 0.84 + 0.11 * (k * 7 % 4), green, foot), finish, part, edge=0.35, flat=40)


def merlons(outline: Outline, top: float, size: Sequence[float], count: int, missing: Sequence[int] = ()):
    """Battlements round a tower's top, as `slabs` takes them."""
    out = []
    for i in range(count):
        if i in missing:
            continue
        a = (i + 0.5) / count * math.tau
        at = outline(a, top)
        out.append((Vector((at.x, at.y, top + size[2] / 2)), size, (0.0, 0.0, a)))
    return out


def hewn(name: str, centre: Vector, size: Sequence[float], *, seed: int = 1, detail: int = 4, faces: int = 12, rough: float = 0.09) -> bpy.types.Object:
    """A rock split along flat faces, the edges between them worn round."""
    rng = random.Random(seed)
    cuts = []
    for _ in range(faces):
        way = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.7))).normalized()
        cuts.append((way, rng.uniform(0.7, 1.1)))

    def build(bm):
        for vert in bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1.0)["verts"]:
            way = vert.co.normalized()
            reach = (sum((max(0.0, way.dot(cut)) / out) ** 13 for cut, out in cuts) + 1e-5) ** (-1 / 13)
            reach = min(1.4, reach) * (1 + rough * noise.noise(way * 2.4 + Vector((seed, 0, 0))) + rough * 0.5 * noise.noise(way * 6 + Vector((0, seed, 0))))
            vert.co = centre + Vector((way.x * size[0], way.y * size[1], way.z * size[2])) * reach

    return shape(name, build)

