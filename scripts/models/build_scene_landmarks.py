"""
Sculpts the landmarks the lobby's scenes are framed about, each worn by its
own weather, to src/lobby/diorama/meshes/sceneLandmarks.json:

  gothicGatehouse  two ruined towers and the springers of the arch between them
  gothicBrazier    a wrought-iron fire basket on three clawed legs
  forestWaystone   a leaning, mossy standing stone cut with a glowing rune
  ruinedPillar     a fluted column with a leafed capital and the stub of its arch
  canyonSpire      a needle of banded sandstone under a hard cap
  alpineShrine     a snow-roofed wayside shrine with a lamp lit in its niche
  crystalObelisk   a basalt needle split by glowing crystal
  obsidianPillar   a broken black column bound in gold

Coordinates are Blender's: Z up, facing +Y, in metres.
"""

import math
import os
import random
import sys

import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from export_diorama import blend_srgb, hex_to_srgb, shade_srgb
from masonry import MOSS, hewn, lay, merlons, rounded, slabs, squared, stone_tone
from sculpt import Figure, add_ellipsoid, add_ring, add_sweep, add_tube, graded, join, mottled, ramp, shape, sheet, sweep, turn

STONE = hex_to_srgb("#7b7d88")
STONE_WARM = hex_to_srgb("#8d8478")
IRON = hex_to_srgb("#33343c")
GOLD = hex_to_srgb("#d4a03c")
BASALT = hex_to_srgb("#2a2c3a")
OBSIDIAN = hex_to_srgb("#1d1a28")
SNOW = hex_to_srgb("#eef4fc")
SAND = [hex_to_srgb(h) for h in ("#7a3320", "#a85230", "#ba623a", "#d88e56", "#e6ac74")]
RUNE = hex_to_srgb("#72e4d8")
CRYSTAL = hex_to_srgb("#88c8ff")
AMBER = hex_to_srgb("#ffbe5c")
IVY = hex_to_srgb("#35502c")


def ivy(fig: Figure, part: str, outline, a: float, low: float, high: float, seed: int):
    """Ivy climbing a wall: stems, and leaves crowding along them."""
    rng = random.Random(seed)

    def leaves(bm):
        for strand in range(5):
            at = a + rng.uniform(-0.35, 0.35)
            top = rng.uniform(low + (high - low) * 0.4, high)
            steps = int((top - low) / 0.11)
            for i in range(steps):
                z = low + (top - low) * i / steps
                at += rng.uniform(-0.05, 0.05)
                for _ in range(2):
                    b = at + rng.uniform(-0.16, 0.16)
                    p = outline(b, z + rng.uniform(-0.1, 0.1))
                    way = Vector((math.cos(b), math.sin(b), 0))
                    side = Vector((-way.y, way.x, 0))
                    size = rng.uniform(0.09, 0.17)
                    c = p + way * rng.uniform(0.06, 0.13)
                    drop = Vector((0, 0, -1)) + way * rng.uniform(0.1, 0.5) + side * rng.uniform(-0.5, 0.5)
                    corners = [c, c + side * size * 0.6 + drop * size * 0.45, c + drop * size * 1.2, c - side * size * 0.6 + drop * size * 0.45]
                    bm.faces.new([bm.verts.new(v) for v in corners])

    fig.add(shape(f"ivy{seed}", leaves), lambda p, n: shade_srgb(IVY, 1.05 + 0.6 * noise.noise(p * 5)), "foliage", part, edge=0.0)


def gatehouse(fig: Figure):
    part = "gothicGatehouse"
    for side, high, seed in ((-1, 9.2, 3), (1, 7.6, 8)):
        at = Vector((side * 3.1, 0, 0))
        slit = [(math.pi / 2 * face, 0.16, z, z + 1.0) for face in (1, 3) for z in (3.3, 6.2)]
        lay(fig, f"plinth{seed}", squared(1.28, at, taper=0.07), -0.4, 1.5, colour=STONE, part=part, course=0.62, length=1.15, seed=seed, proud=0.07)
        shaft = squared(1.05, at, taper=0.006)
        lay(fig, f"shaft{seed}", shaft, 1.5, high, colour=STONE, part=part, course=0.5, length=1.0, seed=seed + 1, gaps=slit, ruin=1.2 if side > 0 else 0)
        # A string course, corbels under the parapet, and what's left of the battlements.
        slabs(fig, f"string{seed}", [(at + Vector((0, 0, 1.52)), (2.55, 2.55, 0.2), (0, 0, 0)), (at + Vector((0, 0, 5.1)), (2.3, 2.3, 0.16), (0, 0, 0))], STONE, part)
        if side < 0:
            crown = squared(1.28, at)
            corbels = [(crown(a, 0) * 0.94 + at * 0.06 + Vector((0, 0, high - 0.12)), (0.42, 0.24, 0.42), (0, 0, a)) for a in [(k + 0.5) / 12 * math.tau for k in range(12)]]
            slabs(fig, "corbel", corbels, STONE, part, bevel=0.07)
            lay(fig, "parapet", crown, high + 0.05, high + 0.75, colour=STONE, part=part, course=0.36, length=0.8, seed=5)
            slabs(fig, "merlon", merlons(squared(1.12, at), high + 0.72, (0.34, 0.62, 0.68), 8, (2,)), STONE, part)
        # The buttress on its outer side, stepped back twice and finished with a pinnacle.
        for step, (reach, top) in enumerate(((1.0, 0.36), (0.7, 0.58), (0.42, 0.72))):
            c = at + Vector((side * (1.0 + reach / 2), 0, 0))
            lay(fig, f"buttress{seed}{step}", squared(reach / 2 + 0.12, c), -0.3 if step == 0 else high * (0.36, 0.36, 0.58)[step] - 0.1, high * top, colour=STONE, part=part, course=0.5, length=0.7, seed=seed + 20 + step)
            slabs(fig, f"weather{seed}{step}", [(c + Vector((side * 0.05, 0, high * top + 0.06)), (reach + 0.3, reach + 0.34, 0.18), (0, side * 0.3, 0))], STONE, part, green=0.9)
        # The arch's springers, course on course, each a little farther out than the one below.
        voussoirs = []
        for k in range(5 if side < 0 else 4):
            a = 0.1 + k * 0.2
            voussoirs.append((Vector((side * (2.05 - (1 - math.cos(a)) * 2.6), 0, 4.55 + math.sin(a) * 2.6)), (0.62, 1.15 - k * 0.05, 0.5), (0, side * a, 0)))
        slabs(fig, f"voussoir{seed}", voussoirs, STONE, part, bevel=0.06)
        ivy(fig, part, shaft, math.pi / 2 + side * 0.5, 0.2, high * 0.72, seed)
    slabs(fig, "fallen", [(Vector((-1.2, 0.9, 0.12)), (0.7, 0.5, 0.42), (0.2, 0.3, 0.6)), (Vector((0.9, -0.5, 0.05)), (0.55, 0.5, 0.4), (0.4, -0.2, 1.3)), (Vector((1.5, 1.3, 0.1)), (0.6, 0.42, 0.4), (-0.3, 0.2, 2.2))], STONE, part, green=0.9)


def brazier(fig: Figure):
    part = "gothicBrazier"
    iron = mottled(IRON, 0.3, 0.06)
    legs = []
    for i in range(3):
        a = i / 3 * math.tau + 0.3
        c, s = math.cos(a), math.sin(a)
        legs.append(sweep(f"leg{i}", [(c * r, s * r, z, w) for r, z, w in ((0.05, 0.86, 0.03), (0.07, 0.6, 0.034), (0.24, 0.34, 0.032), (0.33, 0.12, 0.03), (0.4, 0.03, 0.036), (0.47, 0.05, 0.012))], segs=7, steps=4))
        legs.append(sweep(f"scroll{i}", [(c * r, s * r, z, 0.013) for r, z in ((0.07, 0.78), (0.2, 0.74), (0.22, 0.6), (0.13, 0.56), (0.12, 0.64))], segs=5, steps=4))
    fig.add(legs, iron, "metal", part)

    def stem(bm):
        # Twisted, as a smith would draw it.
        add_sweep(bm, [(0, 0, 0.5, 0.045), (0, 0, 0.9, 0.042), (0, 0, 1.36, 0.042)], segs=12, steps=9, section=lambda a, t: 1 + 0.22 * math.cos(a * 4 + t * 22))
        for z, r in ((0.52, 0.075), (0.9, 0.07), (1.34, 0.08)):
            add_ellipsoid(bm, Vector((0, 0, z)), (r, r, r * 0.55), segs=12, rings=6)

    fig.add(shape("stem", stem), iron, "metal", part)
    fig.add(shape("bowl", lambda bm: (add_sweep(bm, [(0, 0, 1.36, 0.07), (0, 0, 1.42, 0.19), (0, 0, 1.52, 0.27), (0, 0, 1.6, 0.3)], segs=20, steps=3), add_ring(bm, Vector((0, 0, 1.6)), 0.31, 0.024, segs=22), add_ring(bm, Vector((0, 0, 1.76)), 0.345, 0.016, segs=22))), iron, "metal", part)
    bars = []
    for i in range(10):
        a = i / 10 * math.tau
        c, s = math.cos(a), math.sin(a)
        bars.append(sweep(f"bar{i}", [(c * r, s * r, z, w) for r, z, w in ((0.29, 1.58, 0.014), (0.35, 1.72, 0.014), (0.36, 1.84, 0.013), (0.42, 1.93, 0.004))], segs=5, steps=3))
    fig.add(bars, iron, "metal", part)
    fig.add(hewn("coals", Vector((0, 0, 1.6)), (0.25, 0.25, 0.1), seed=4, detail=3, rough=0.4), lambda p, n: blend_srgb(hex_to_srgb("#ff7a1e"), hex_to_srgb("#7a1c08"), max(0.0, min(1.0, 0.5 + 1.1 * noise.noise(p * 16)))), "glow", part, edge=0.0)


def waystone(fig: Figure):
    part = "forestWaystone"

    def at(a: float, t: float) -> Vector:
        z = -0.35 + t * 4.55
        top = max(0.0, 1 - max(0.0, (t - 0.86) / 0.14) ** 2.2) ** 0.5
        rx = (0.72 - 0.3 * t ** 1.4) * top
        ry = (0.4 - 0.12 * t) * top
        c, s = math.cos(a), math.sin(a)
        r = 1 / (abs(c) ** 4 + abs(s) ** 4) ** 0.25
        chip = 1 + 0.12 * noise.noise(Vector((c * 1.6, s * 1.6, z * 0.9))) + 0.06 * noise.noise(Vector((c * 4, s * 4, z * 2.6)))
        return Vector((0.24 * t + c * rx * r * chip, s * ry * r * chip, z + 0.14 * c * t))

    stone = sheet("monolith", lambda u, v: at(-u * math.tau, 1 - v), 30, 34, thick=0.001, closed=True)

    def mossy(p, n):
        own = shade_srgb(STONE, 0.82 + 0.3 * noise.noise(p * 2.2) + 0.12 * noise.noise(p * 9))
        green = ramp(0.35, 0.95, max(0.0, n.z) + ramp(2.4, -0.2, p.z) * 0.62 + 0.42 * noise.noise(p * 1.6 + Vector((3, 0, 0))) - 0.1 * n.x)
        lichen = ramp(0.38, 0.5, noise.noise(p * 3.7 + Vector((0, 9, 0))))
        return blend_srgb(blend_srgb(own, hex_to_srgb("#b9b48a"), lichen * 0.6), MOSS, green * 0.9)

    fig.add(stone, mossy, "stone", part, edge=0.4)
    ring = []
    for i in range(9):
        a = i / 9 * math.tau + 0.2
        ring.append(hewn(f"kerb{i}", Vector((math.cos(a) * 0.98, math.sin(a) * 0.8, 0.02)), (0.3, 0.24, 0.22 + 0.05 * (i % 3)), seed=i + 2, detail=2))
    fig.add(ring, mossy, "stone", part, edge=0.4)
    # The rune, cut in both faces: a stave, its two arms and a ring about it.
    for face in (1.0, -1.0):
        def on(x: float, z: float) -> tuple[float, float, float]:
            t = (z + 0.35) / 4.55
            c = max(-1.0, min(1.0, x / (0.72 - 0.3 * t**1.4)))
            a = math.acos(c) if face > 0 else -math.acos(c)
            p = at(a, t)
            return (p.x, p.y + face * 0.006, p.z)

        strokes = [[(0.0, 1.35), (0.0, 2.1), (0.0, 3.1)], [(0.0, 2.45), (0.17, 2.68), (0.3, 2.92)], [(0.0, 2.45), (-0.17, 2.68), (-0.3, 2.92)], [(0.0, 1.95), (0.14, 1.78), (0.25, 1.6)], [(0.0, 1.95), (-0.14, 1.78), (-0.25, 1.6)]]
        cuts = [sweep(f"rune{face}{k}", [(*on(x, z), 0.02 if i else 0.012) for i, (x, z) in enumerate(stroke)], segs=5, steps=5) for k, stroke in enumerate(strokes)]
        fig.add(cuts, RUNE, "glow", part, edge=0.0)


def pillar(fig: Figure):
    part = "ruinedPillar"
    slabs(fig, "base", [(Vector((0, 0, 0.1)), (1.35, 1.35, 0.42), (0, 0, 0.03)), (Vector((0, 0, 0.42)), (1.1, 1.1, 0.24), (0, 0, -0.03))], STONE_WARM, part, green=0.9)
    fig.add(shape("torus", lambda bm: (add_ring(bm, Vector((0, 0, 0.62)), 0.44, 0.09, segs=26, tube=8), add_ring(bm, Vector((0, 0, 0.77)), 0.41, 0.055, segs=26, tube=8))), stone_tone(STONE_WARM, 1.0, 0.8), "stone", part)
    # Drums, each turned a little on the last, fluted, with bites out of their edges.
    z = 0.8
    for k, high in enumerate((0.98, 0.86, 0.94, 0.72)):
        r = 0.42 - 0.012 * k
        path = [(0.012 * math.sin(k * 3), 0.012 * math.cos(k * 2), z + high * t, r * g) for t, g in ((0.0, 0.93), (0.04, 1.0), (0.5, 0.995), (0.96, 0.985), (1.0, 0.92))]
        fig.add(sweep(f"drum{k}", path, segs=40, steps=3, section=lambda a, t, k=k: 1 - 0.075 * abs(math.sin(a * 5 + k * 0.06)) ** 0.6 - 0.16 * ramp(0.35, 0.6, noise.noise(Vector((math.cos(a) * 1.7, math.sin(a) * 1.7, k * 3 + t * 2))))), stone_tone(STONE_WARM, 0.88 + 0.07 * (k * 5 % 3), 0.5), "stone", part, edge=0.4)
        z += high
    leaves = []
    for tier, (count, low, reach) in enumerate(((8, 0.0, 0.2), (8, 0.2, 0.27))):
        for i in range(count):
            a = (i + tier * 0.5) / count * math.tau
            c, s = math.cos(a), math.sin(a)
            leaves.append(sweep(f"leaf{tier}{i}", [(c * r, s * r, z + low + h, w, 0.03) for r, h, w in ((0.37, 0.0, 0.1), (0.42, 0.16, 0.13), (0.42 + reach * 0.6, 0.29, 0.1), (0.4 + reach, 0.27, 0.05), (0.38 + reach, 0.2, 0.02))], segs=7, steps=3, side=Vector((-s, c, 0))))
    fig.add(leaves, stone_tone(STONE_WARM, 1.08, 0.3), "stone", part, edge=0.45)
    fig.add(shape("bell", lambda bm: add_sweep(bm, [(0, 0, z - 0.02, 0.37), (0, 0, z + 0.25, 0.4), (0, 0, z + 0.5, 0.56)], segs=20, steps=3)), stone_tone(STONE_WARM, 0.8), "stone", part)
    slabs(fig, "abacus", [(Vector((0, 0, z + 0.57)), (1.26, 1.26, 0.18), (0, 0, 0.02))], STONE_WARM, part, green=0.9)
    slabs(fig, "springer", [(Vector((0.12, 0, z + 0.9)), (0.86, 0.78, 0.46), (0, 0.12, 0)), (Vector((0.34, 0, z + 1.32)), (0.78, 0.74, 0.44), (0, 0.34, 0)), (Vector((0.66, 0.02, z + 1.66)), (0.66, 0.7, 0.4), (0.05, 0.58, 0.05))], STONE_WARM, part, green=0.8, bevel=0.07)
    slabs(fig, "fallen", [(Vector((1.0, 0.5, 0.05)), (0.62, 0.5, 0.42), (0.3, 0.4, 0.7))], STONE_WARM, part, green=1.0, bevel=0.08)
    ivy(fig, part, rounded(lambda z: 0.42), 1.9, 0.5, 4.2, 6)


def spire(fig: Figure):
    part = "canyonSpire"

    def at(u: float, v: float) -> Vector:
        t = 1 - v
        a = -u * math.tau
        z = -1.5 + t * 14.6
        c, s = math.cos(a), math.sin(a)
        bed = noise.noise(Vector((c * 0.25, s * 0.25, z * 0.75)))
        ledge = ramp(-0.12, 0.1, bed) * 0.22
        waist = 2.35 * (1 - t) ** 1.25 + 0.72 - 0.34 * math.exp(-(((t - 0.8) / 0.06) ** 2)) + 0.36 * math.exp(-(((t - 0.91) / 0.045) ** 2))
        crown = max(0.0, 1 - max(0.0, (t - 0.93) / 0.07) ** 2.5) ** 0.5
        rib = 0.24 * abs(noise.noise(Vector((c * 1.5, s * 1.5, z * 0.09)))) + 0.1 * noise.noise(Vector((c * 3, s * 3, z * 0.8)))
        r = waist * (0.82 + ledge + rib) * crown
        return Vector((c * r + math.sin(t * 2.4) * 0.45, s * r * 0.86, z))

    def strata(p, n):
        band = noise.noise(Vector((p.x * 0.06, p.y * 0.06, p.z * 0.75))) * 0.5 + 0.5
        fine = noise.noise(Vector((p.x * 0.2, p.y * 0.2, p.z * 4)))
        i = min(3.99, max(0.0, band * 5.5 - 0.8))
        own = blend_srgb(SAND[int(i)], SAND[int(i) + 1], i % 1)
        return blend_srgb(shade_srgb(own, 1 + fine * 0.22), SAND[4], max(0.0, n.z) * 0.6)

    fig.add(sheet("spire", at, 40, 110, thick=0.001, closed=True), strata, "shale", part, edge=0.4)


def shrine(fig: Figure):
    part = "alpineShrine"
    slabs(fig, "step", [(Vector((0, 0, 0.04)), (1.75, 1.6, 0.3), (0, 0, 0.03)), (Vector((0, 0, 0.32)), (1.36, 1.26, 0.28), (0, 0, -0.02))], STONE, part, green=0.0, bevel=0.07)
    niche = [(face, 0.5, 1.02, 1.72) for face in (math.pi / 2, -math.pi / 2)]
    lay(fig, "body", squared(0.5), 0.46, 2.02, colour=STONE, part=part, course=0.26, length=0.42, seed=6, gaps=niche, green=0.0, proud=0.035)
    for face in (1, -1):
        fig.add(sweep(f"arch{face}", [(-0.33, face * 0.53, 0.98, 0.05), (-0.33, face * 0.53, 1.42, 0.05), (-0.22, face * 0.53, 1.66, 0.05), (0, face * 0.53, 1.82, 0.055), (0.22, face * 0.53, 1.66, 0.05), (0.33, face * 0.53, 1.42, 0.05), (0.33, face * 0.53, 0.98, 0.05)], segs=8, steps=4), stone_tone(STONE, 1.1), "stone", part)
        slabs(fig, f"sill{face}", [(Vector((0, face * 0.52, 0.94)), (0.86, 0.22, 0.12), (0, 0, 0))], STONE, part, green=0)
        fig.add(shape(f"niche{face}", lambda bm: add_ellipsoid(bm, Vector((0, face * 0.44, 1.36)), (0.3, 0.05, 0.38), segs=16, rings=10)), lambda p, n: blend_srgb(hex_to_srgb("#fff0b8"), hex_to_srgb("#c8641c"), min(1.0, Vector((p.x, (p.z - 1.24) * 0.8)).length / 0.34)), "glow", part, edge=0.0)
        fig.add(shape(f"lamp{face}", lambda bm: (add_tube(bm, Vector((0, face * 0.5, 1.0)), Vector((0, face * 0.5, 1.07)), 0.09, 0.07), add_tube(bm, Vector((0, face * 0.5, 1.07)), Vector((0, face * 0.5, 1.2)), 0.03, 0.025))), GOLD, "metal", part)

    # A stone-flagged roof, swept up at its eaves, under a night's snow.
    def roof(lift: float, spread: float):
        def at(u: float, v: float) -> Vector:
            a = u * math.tau
            c, s = math.cos(a), math.sin(a)
            r = (0.05 + 0.93 * v**0.85 * spread) / max(abs(c), abs(s)) ** (0.92)
            corner = (min(abs(c), abs(s)) / max(abs(c), abs(s))) ** 3
            sag = 0.03 * noise.noise(Vector((c * 2, s * 2, v * 3)))
            return Vector((c * r, s * r, 2.9 - 0.86 * v**0.8 + corner * v**3 * 0.17 + lift * (1 - v**6) + sag))

        return at

    fig.add(sheet("roof", roof(0, 1.0), 40, 9, thick=0.09, closed=True), mottled(shade_srgb(STONE, 0.7), 0.3, 0.2), "stone", part)
    fig.add(sheet("snow", roof(0.1, 0.97), 40, 9, thick=0.1, closed=True), lambda p, n: blend_srgb(hex_to_srgb("#a9bbdd"), SNOW, ramp(-0.4, 0.6, n.z)), "snow", part, edge=0.1)
    fig.add(join([sweep(f"icicle{i}", [(x, y, 2.06 + 0.02 * (i % 3), 0.02), (x, y, 1.95, 0.012), (x, y, 1.84 - 0.1 * (i % 3), 0.002)], segs=5, steps=2) for i, (x, y) in enumerate([(sx * 0.98, k * 0.17) for sx in (-1, 1) for k in (-4, -2, 1, 3)] + [(k * 0.18, sy * 0.98) for sy in (-1, 1) for k in (-3, -1, 2, 4)])], "icicles"), hex_to_srgb("#cfe4fa"), "satin", part)
    fig.add(shape("finial", lambda bm: (add_ellipsoid(bm, Vector((0, 0, 2.98)), (0.1, 0.1, 0.08)), add_tube(bm, Vector((0, 0, 3.0)), Vector((0, 0, 3.4)), 0.025, 0.01), add_ring(bm, Vector((0, 0, 3.22)), 0.1, 0.016, rot=turn(math.pi / 2)))), GOLD, "metal", part)


def obelisk(fig: Figure):
    part = "crystalObelisk"
    body = hewn("rock", Vector((0, 0, 1.9)), (0.95, 0.85, 3.7), seed=21, detail=5, faces=16, rough=0.12)
    for vert in body.data.vertices:
        t = ramp(-0.5, 5.6, vert.co.z)
        vert.co.x = vert.co.x * (1.05 - 0.66 * t) + 0.3 * t * t
        vert.co.y *= 1.05 - 0.66 * t
    fig.add(body, lambda p, n: shade_srgb(blend_srgb(BASALT, hex_to_srgb("#5a5c72"), 0.4 * max(0.0, n.z) + 0.25 * ramp(0, 5, p.z)), 1 + 0.3 * noise.noise(p * 2)), "basalt", part, edge=0.5)
    fig.add([hewn(f"foot{i}", Vector((math.cos(a) * 0.85, math.sin(a) * 0.8, 0.05)), (0.4, 0.36, 0.3 + 0.1 * (i % 2)), seed=i + 30, detail=2) for i, a in enumerate((0.3, 1.5, 2.6, 3.9, 5.1))], mottled(BASALT, 0.3, 0.3), "basalt", part, edge=0.5)
    rng = random.Random(3)

    def shard(bm, foot: Vector, way: Vector, long: float, wide: float):
        way = way.normalized()
        side = way.cross(Vector((0, 0, 1))).normalized()
        other = way.cross(side)
        rings = []
        for t, r in ((0, 0.75), (0.72, 1.0)):
            rings.append([bm.verts.new(foot + way * long * t + (side * math.cos(k / 6 * math.tau) + other * math.sin(k / 6 * math.tau)) * wide * r * (1 if k % 2 else 0.8)) for k in range(6)])
        tip = bm.verts.new(foot + way * long + side * wide * 0.3)
        for k in range(6):
            j = (k + 1) % 6
            bm.faces.new((rings[0][k], rings[0][j], rings[1][j], rings[1][k]))
            bm.faces.new((rings[1][k], rings[1][j], tip))

    def clusters(bm):
        for a, z, big in ((0.4, 1.0, 1.0), (2.4, 2.0, 1.15), (4.5, 0.75, 0.95), (5.5, 3.1, 0.6)):
            for k in range(6):
                b = a + rng.uniform(-0.5, 0.5)
                out = Vector((math.cos(b), math.sin(b), 0))
                size = big * (1.0 if k == 0 else rng.uniform(0.35, 0.7))
                shard(bm, out * (0.62 - z * 0.06) + Vector((0.06 * z, 0, z + rng.uniform(-0.25, 0.25))), out + Vector((0, 0, rng.uniform(0.5, 1.5))), size, 0.13 * size)

    fig.add(shape("shards", clusters), lambda p, n: blend_srgb(hex_to_srgb("#2c6ec8"), hex_to_srgb("#d4f0ff"), ramp(0.55, 1.3, Vector((p.x, p.y)).length)), "crystal", part, edge=0.0, flat=5)


def obsidian(fig: Figure):
    part = "obsidianPillar"
    slabs(fig, "foot", [(Vector((0, 0, 0.12)), (1.8, 1.8, 0.5), (0, 0, 0.02)), (Vector((0, 0, 0.55)), (1.5, 1.5, 0.4), (0, 0, -0.02))], shade_srgb(OBSIDIAN, 1.5), part, green=0, finish="basalt", bevel=0.09)

    def at(u: float, v: float) -> Vector:
        t = 1 - v
        a = -u * math.tau
        c, s = math.cos(a), math.sin(a)
        # Broken off slantwise, in splinters.
        jag = 6.6 + 1.0 * math.sin(a + 0.5) + 0.7 * abs(math.sin(a * 3.5)) + 0.4 * noise.noise(Vector((c * 3, s * 3, 1)))
        z = 0.7 + (jag - 0.7) * t
        r = (0.66 - 0.018 * z) * (1 - 0.09 * abs(math.sin(a * 4)) ** 0.5)
        chip = 1 - 0.14 * ramp(0.3, 0.5, noise.noise(Vector((c * 1.6, s * 1.6, z * 0.8))))
        return Vector((c * r * chip, s * r * chip, z))

    fig.add(sheet("shaft", at, 48, 40, thick=0.16, closed=True), lambda p, n: shade_srgb(blend_srgb(OBSIDIAN, hex_to_srgb("#5a3a4a"), ramp(2.5, 0.4, p.z) * 0.5), 1.1 + 0.4 * noise.noise(p * 2.5)), "basalt", part, edge=0.6)
    fig.add(shape("heart", lambda bm: add_tube(bm, Vector((0, 0, 0.7)), Vector((0.05, 0, 6.2)), 0.42, 0.34, 14)), shade_srgb(OBSIDIAN, 0.8), "basalt", part)
    bands = []
    for z, r in ((1.35, 0.655), (3.85, 0.61), (5.3, 0.585)):
        bands.append(shape(f"band{z}", lambda bm: (add_sweep(bm, [(0, 0, z + dz, r + dr) for dz, dr in ((-0.13, -0.05), (-0.12, 0.03), (0.0, 0.045), (0.12, 0.03), (0.13, -0.05))], segs=32, steps=1), add_ring(bm, Vector((0, 0, z - 0.12)), r + 0.03, 0.025, 32), add_ring(bm, Vector((0, 0, z + 0.12)), r + 0.03, 0.025, 32))))
        bands.append(shape(f"studs{z}", lambda bm: [add_ellipsoid(bm, Vector((math.cos(a) * (r + 0.045), math.sin(a) * (r + 0.045), z)), (0.05, 0.05, 0.05), segs=8, rings=5) for a in [k / 12 * math.tau for k in range(12)]]))
    fig.add(bands, lambda p, n: shade_srgb(GOLD, 0.82 + 0.4 * noise.noise(p * 4)), "metal", part, edge=0.4)


def main():
    fig = Figure("sceneLandmarks")
    # Each is built about the same origin, but stands apart from the rest while its hollows are shaded.
    for build in (gatehouse, brazier, waystone, pillar, spire, shrine, obelisk, obsidian):
        build(fig)
    fig.pack(budget=30000, reach=0.7, depth=0.75, apart=True)


if __name__ == "__main__":
    main()
