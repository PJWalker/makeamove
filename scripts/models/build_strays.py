"""
Sculpts what's left lying about in the lobby's scenes, each with a story to
it, to src/lobby/diorama/meshes/strays.json:

  chest     a brass-bound chest, its lid thrown back on gold, a string of pearls spilling out
  armour    a suit of armour on its stand, gathering dust
  bones     somebody who got this far: a skull, ribs, a rusted dagger
  sword     a sword in a stone, runes along its fuller
  barrel    an oak barrel, staved and hooped, a tap in it dripping
  signpost  a leaning signpost, its boards pointing every which way, a lantern hung on it

Coordinates are Blender's: Z up, facing -Y (towards the viewer), in metres.
"""

import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from export_diorama import blend_srgb, hex_to_srgb, shade_srgb
from masonry import MOSS, hewn
from sculpt import (
    Figure, add_box, add_ellipsoid, add_ring, add_sweep, add_tube, bevelled, hoop, join, mottled, ramp, rim, shape, sheet, sweep, turn,
)

OAK = hex_to_srgb("#7a5030")
OAK_DARK = hex_to_srgb("#4a2f1e")
BRASS = hex_to_srgb("#d2a040")
GOLD = hex_to_srgb("#f2c040")
IRON = hex_to_srgb("#45444c")
STEEL = hex_to_srgb("#aab2c0")
BONE = hex_to_srgb("#e4d8bc")
LEATHER = hex_to_srgb("#5a3624")
STONE = hex_to_srgb("#74727e")
RED = hex_to_srgb("#8a2228")


def grain(colour, along: int = 0):
    """Wood: streaks of darker grain running along an axis, and knots."""

    def paint(p: Vector, n: Vector):
        q = Vector((p.x * 14, p.y * 14, p.z * 14))
        q[along] *= 0.09
        streak = noise.noise(q)
        return shade_srgb(colour, 0.96 + 0.42 * streak + 0.18 * noise.noise(p * 3))

    return paint


def tarnish(colour, worn=0.3):
    return lambda p, n: shade_srgb(blend_srgb(colour, hex_to_srgb("#5a4630"), max(0.0, noise.noise(p * 9)) * worn), 0.95 + 0.2 * noise.noise(p * 21))


def chest(fig: Figure):
    part = "chest"
    wide, deep, high = 0.86, 0.54, 0.4
    planks = []
    for k in range(3):
        z = 0.08 + (k + 0.5) * high / 3
        for y in (-1, 1):
            planks.append(bevelled(shape(f"front{k}{y}", lambda bm: add_box(bm, Vector((0, y * deep / 2, z)), (wide, 0.045, high / 3 - 0.008))), 0.01))
        for x in (-1, 1):
            planks.append(bevelled(shape(f"side{k}{x}", lambda bm: add_box(bm, Vector((x * wide / 2, 0, z)), (0.045, deep, high / 3 - 0.008))), 0.01))
    fig.add(planks, grain(OAK), "satin", part, flat=40)
    # The lid, a barrel vault of staves, thrown back on its hinges.
    hinge = Matrix.Translation(Vector((0, deep / 2, high + 0.09))) @ turn(-1.85) @ Matrix.Translation(Vector((0, -deep / 2, 0)))
    staves = []
    for k in range(7):
        a = (k + 0.5) / 7 * math.pi
        c = Vector((0, -math.cos(a) * (deep / 2 + 0.005), math.sin(a) * 0.23))
        stave = bevelled(shape(f"stave{k}", lambda bm: add_box(bm, c, (wide, 0.128, 0.03), turn(math.pi / 2 - a))), 0.007)
        staves.append(stave)
    for x in (-1, 1):
        staves.append(shape(f"end{x}", lambda bm: add_tube(bm, Vector((x * wide / 2 - x * 0.02, 0, 0)), Vector((x * (wide / 2 - 0.05), 0, 0)), 0.23, 0.23, 22)))
    straps = []
    for x in (-0.36, 0.0, 0.36):
        path = [(x, -math.cos(a) * (deep / 2 + 0.03), math.sin(a) * 0.262, 0.034, 0.008) for a in [i / 14 * math.pi for i in range(15)]]
        straps.append(sweep(f"strap{x}", path, segs=8, steps=1))
        straps.append(shape(f"studs{x}", lambda bm: [add_ellipsoid(bm, Vector((x, -math.cos(a) * (deep / 2 + 0.036), math.sin(a) * 0.27)), (0.015, 0.015, 0.015), 7, 5) for a in [i / 7 * math.pi for i in range(1, 7)]]))
    for obj in staves + straps:
        obj.data.transform(hinge)
    fig.add(staves, grain(OAK), "satin", part, flat=40)
    fig.add(straps, tarnish(BRASS), "metal", part)
    iron = []
    for x in (-0.36, 0.36):
        iron.append(bevelled(shape(f"band{x}", lambda bm: (add_box(bm, Vector((x, -deep / 2 - 0.018, 0.08 + high / 2)), (0.07, 0.022, high + 0.02)), add_box(bm, Vector((x, deep / 2 + 0.018, 0.08 + high / 2)), (0.07, 0.022, high + 0.02)))), 0.006))
    for x in (-1, 1):
        for y in (-1, 1):
            iron.append(bevelled(shape(f"corner{x}{y}", lambda bm: (add_box(bm, Vector((x * wide / 2, y * deep / 2, 0.11)), (0.13, 0.1, 0.1)), add_ellipsoid(bm, Vector((x * wide / 2, y * deep / 2, 0.03)), (0.05, 0.05, 0.045)))), 0.012))
        iron.append(shape(f"handle{x}", lambda bm: add_ring(bm, Vector((x * (wide / 2 + 0.05), 0, 0.26)), 0.075, 0.012, rot=turn(0, x * 0.35) @ turn(0, math.pi / 2))))
    iron.append(bevelled(shape("lock", lambda bm: (add_box(bm, Vector((0, -deep / 2 - 0.03, 0.36)), (0.15, 0.03, 0.18)), add_ring(bm, Vector((0, -deep / 2 - 0.05, 0.37)), 0.025, 0.008, rot=turn(math.pi / 2)))), 0.012))
    fig.add(iron, tarnish(BRASS), "metal", part, flat=40)
    rng = random.Random(4)

    def coin(bm, at, tilt):
        add_tube(bm, at, at + tilt * 0.012, 0.042, 0.042, 12)

    def heap(x, y):
        return 0.36 + 0.13 * math.exp(-((x / 0.3) ** 2 + (y / 0.2) ** 2)) + 0.02 * noise.noise(Vector((x * 9, y * 9, 0)))

    def coins(bm):
        for _ in range(130):
            x, y = rng.uniform(-0.38, 0.38), rng.uniform(-0.22, 0.22)
            coin(bm, Vector((x, y, heap(x, y))), Vector((rng.gauss(0, 0.45), rng.gauss(0, 0.45), 1)).normalized())
        for _ in range(26):
            a, r = rng.uniform(math.pi * 1.1, math.pi * 1.9), abs(rng.gauss(0.42, 0.18))
            coin(bm, Vector((math.cos(a) * r, math.sin(a) * r - 0.12, 0.008 + rng.uniform(0, 0.012))), Vector((rng.gauss(0, 0.12), rng.gauss(0, 0.12), 1)).normalized())

    fig.add(sheet("heap", lambda u, v: Vector((-0.4 + 0.8 * u, 0.24 - 0.48 * v, heap(-0.4 + 0.8 * u, 0.24 - 0.48 * v) - 0.015)), 14, 10, 0.01), tarnish(GOLD, 0.5), "metal", part)
    fig.add(shape("coins", coins), lambda p, n: shade_srgb(GOLD, 0.9 + 0.3 * noise.noise(p * 30)), "metal", part, flat=30)
    fig.add(shape("cup", lambda bm: (add_sweep(bm, [(0.2, 0.02, 0.44, 0.05), (0.2, 0.02, 0.47, 0.018), (0.21, 0.01, 0.55, 0.016), (0.215, 0.0, 0.59, 0.055), (0.23, -0.01, 0.68, 0.07)], segs=14, steps=4), add_ring(bm, Vector((0.23, -0.01, 0.68)), 0.07, 0.008, rot=turn(0.1, 0.12)))), tarnish(GOLD, 0.2), "metal", part)
    pearls = [Vector((-0.18 + 0.1 * math.sin(i * 0.35), -0.2 - 0.09 * min(1, i / 8), 0.47 - 0.018 * i if i > 3 else 0.46)) for i in range(20)]
    fig.add(shape("pearls", lambda bm: [add_ellipsoid(bm, p, (0.016, 0.016, 0.016), 8, 6) for p in pearls]), hex_to_srgb("#f4ecdf"), "satin", part)
    for k, (x, y, tone) in enumerate(((-0.24, 0.05, "#ff4a5a"), (0.04, -0.1, "#58e0a0"), (0.31, -0.12, "#5aa8ff"))):
        fig.add(shape(f"gem{k}", lambda bm: add_ellipsoid(bm, Vector((x, y, heap(x, y) + 0.03)), (0.036, 0.036, 0.03), 6, 4)), hex_to_srgb(tone), "crystal", part, flat=5)


def armour(fig: Figure):
    part = "armour"
    post = [sweep("post", [(0, 0.02, 0.0, 0.045), (0, 0.02, 0.8, 0.036), (0, 0.02, 1.62, 0.03)], segs=9, steps=4)]
    post += [sweep(f"foot{i}", [(math.cos(a) * r, 0.02 + math.sin(a) * r, z, 0.03) for r, z in ((0.03, 0.2), (0.17, 0.09), (0.34, 0.02))], segs=7, steps=3) for i, a in enumerate((0.5, 2.6, 4.7))]
    fig.add(post, grain(OAK_DARK, 2), "satin", part)
    steel = tarnish(STEEL, 0.6)
    breast = hoop([(1.42, 0.15, 0.1, 0.0), (1.36, 0.2, 0.135, 0.0), (1.2, 0.225, 0.16, 0.012), (1.04, 0.19, 0.14, 0.0), (0.95, 0.175, 0.125, 0.0)], shaped=lambda a, v: 1 + 0.09 * max(0.0, abs(a) / math.pi * 4 - 3) ** 0.5 * (1 - abs(v - 0.45)))
    fig.add([sheet("breast", breast, 34, 18, 0.014, closed=True), rim("collar", breast, 0.012, edges="tb", steps=30)], steel, "metal", part, edge=0.5)
    ridges = [sweep(f"flute{k}{s}", [(s * x * (1 + 0.3 * t), -0.0 - r, 1.36 - t * 0.33, 0.007) for t in (0, 0.33, 0.66, 1) for r in [0.137 + 0.022 * math.sin(t * math.pi) - x * 0.28]], segs=5, steps=3) for k, x in enumerate((0.05, 0.1)) for s in (-1, 1)]
    fig.add(ridges, tarnish(BRASS), "metal", part)
    tassets = []
    for k in range(4):
        g = 0.012 * k
        tassets.append(sheet(f"lame{k}", hoop([(0.97 - k * 0.068, 0.185 + g * 1.5, 0.133 + g * 1.4, 0), (0.885 - k * 0.068, 0.2 + g * 1.7, 0.148 + g * 1.6, 0)]), 30, 2, 0.01, closed=True))
    fig.add(tassets, steel, "metal", part, edge=0.6)
    fig.add(shape("belt", lambda bm: add_ring(bm, Vector((0, 0, 0.965)), 0.183, 0.018, 28, squash=0.74)), LEATHER, "satin", part)
    for s in (-1.0, 1.0):
        lames = []
        for k in range(4):
            r = 0.115 - 0.009 * k
            c = Vector((s * (0.245 + 0.022 * k), 0.0, 1.36 - 0.05 * k))
            lames.append(sheet(f"pauldron{s}{k}", lambda u, v, r=r, c=c: c + turn(0, -s * 0.5) @ Vector((math.cos(u * math.tau) * math.sin(v * 1.6) * r * 1.05, math.sin(u * math.tau) * math.sin(v * 1.6) * r * 1.1, math.cos(v * 1.6) * r * 0.85)), 20, 7, 0.008, closed=True))
        fig.add(lames, steel, "metal", part, edge=0.6)
        arm = [(s * 0.31, 0.0, 1.24), (s * 0.33, -0.02, 1.02), (s * 0.29, -0.09, 0.82)]
        fig.add(sweep(f"arm{s}", [(*arm[0], 0.055), (s * 0.335, -0.005, 1.12, 0.062), (*arm[1], 0.052), (s * 0.315, -0.05, 0.92, 0.056), (*arm[2], 0.04)], segs=12, steps=4), steel, "metal", part)
        fig.add(shape(f"couter{s}", lambda bm: add_ellipsoid(bm, Vector((s * 0.345, 0.0, 1.02)), (0.05, 0.075, 0.07))), steel, "metal", part)
        fig.add(sweep(f"gauntlet{s}", [(s * 0.293, -0.085, 0.84, 0.062), (s * 0.285, -0.1, 0.78, 0.042), (s * 0.27, -0.115, 0.72, 0.045), (s * 0.255, -0.12, 0.65, 0.03), (s * 0.25, -0.115, 0.6, 0.01)], segs=10, steps=3), steel, "metal", part)
    helm = hoop([(1.93, 0.012, 0.012, 0.0), (1.915, 0.07, 0.08, 0.0), (1.83, 0.122, 0.142, 0.0), (1.72, 0.128, 0.15, 0.0), (1.62, 0.11, 0.135, -0.004), (1.55, 0.115, 0.13, 0.0), (1.5, 0.15, 0.15, 0.0)], shaped=lambda a, v: 1 + 0.12 * math.exp(-(((abs(a) - math.pi) / 0.2) ** 2)) * ramp(0.35, 0.65, v))
    fig.add(sheet("helm", helm, 32, 22, 0.01, closed=True), steel, "metal", part, edge=0.5)
    fig.add(sweep("comb", [(0, y, z, 0.012, 0.03) for y, z in ((-0.13, 1.8), (-0.07, 1.93), (0.02, 1.955), (0.1, 1.9), (0.145, 1.78))], segs=8, steps=4), tarnish(BRASS), "metal", part)
    fig.add([bevelled(shape(f"slit{s}", lambda bm: add_box(bm, Vector((s * 0.052, -0.158, 1.725)), (0.082, 0.03, 0.017), turn(0, 0, s * 0.35))), 0.004) for s in (-1, 1)], (0.03, 0.03, 0.04), "matte", part)
    fig.add(shape("breaths", lambda bm: [add_ellipsoid(bm, Vector((s * (0.025 + 0.022 * i), -0.166 + 0.008 * i, 1.64 - 0.022 * j)), (0.006, 0.008, 0.006), 6, 4) for s in (-1, 1) for i in range(3) for j in range(3)]), (0.03, 0.03, 0.04), "matte", part)
    plume = [sweep(f"plume{i}", [(0.012 * (i % 3 - 1), 0.03 + 0.012 * i, 1.93, 0.02), (0.03 * (i % 3 - 1), 0.1 + 0.025 * i, 2.12 - 0.012 * i, 0.034), (0.045 * (i % 3 - 1), 0.24 + 0.025 * i, 2.1 - 0.05 * i, 0.03), (0.05 * (i % 3 - 1), 0.31 + 0.01 * i, 1.94 - 0.06 * i, 0.004)], segs=6, steps=4) for i in range(7)]
    fig.add(plume, lambda p, n: shade_srgb(RED, 0.8 + 0.5 * ramp(1.9, 2.15, p.z) + 0.3 * noise.noise(p * 25)), "satin", part)
    fig.add(sweep("webs", [(0.33, -0.02, 1.02, 0.002), (0.25, -0.05, 0.9, 0.002), (0.18, -0.1, 0.95, 0.002)], segs=4, steps=4), hex_to_srgb("#d8d8d8"), "matte", part)


def bones(fig: Figure):
    part = "bones"
    old = lambda p, n: shade_srgb(blend_srgb(BONE, hex_to_srgb("#8a744c"), ramp(0.1, 0.0, p.z) * 0.7 + max(0.0, noise.noise(p * 8)) * 0.6), 1 + 0.12 * noise.noise(p * 30))
    at = Vector((0.12, -0.18, 0.155))
    tilt = Matrix.Translation(at) @ turn(-0.25, 0.32, 0.3)

    def skull(u: float, v: float) -> Vector:
        a, b = u * math.tau, v * math.pi
        d = Vector((math.sin(b) * math.sin(a), -math.sin(b) * math.cos(a), math.cos(b)))
        r = 0.142
        face = max(0.0, -d.y)
        x, y, z = d.x * r * 0.86, d.y * r * 1.12, d.z * r * 0.95
        if d.z < -0.1:
            x *= 1 - 0.42 * ramp(-0.1, -0.8, d.z) * (0.4 + face)
            z -= 0.028 * face
        for s in (-1, 1):
            hole = math.exp(-(((d.x - s * 0.36) / 0.2) ** 2 + ((d.z + 0.1) / 0.2) ** 2)) * ramp(0.2, 0.6, face)
            y += hole * 0.075
            cheek = math.exp(-(((d.x - s * 0.62) / 0.16) ** 2 + ((d.z + 0.4) / 0.14) ** 2)) * ramp(0.1, 0.5, face)
            y -= cheek * 0.018
            x += s * cheek * 0.012
        nose = math.exp(-((d.x / 0.1) ** 2 + ((d.z + 0.42) / 0.12) ** 2)) * ramp(0.3, 0.7, face)
        y += nose * 0.045
        brow = math.exp(-(((d.z - 0.13) / 0.09) ** 2)) * ramp(0.35, 0.8, face)
        y -= brow * 0.012
        return tilt @ Vector((x, y, z))

    def in_skull(p, n):
        q = tilt.inverted() @ p
        deep = max(math.exp(-(((q.x - s * 0.044) / 0.026) ** 2 + ((q.z + 0.014) / 0.026) ** 2)) for s in (-1, 1)) if q.y < 0 else 0.0
        deep = max(deep, math.exp(-((q.x / 0.013) ** 2 + ((q.z + 0.058) / 0.018) ** 2)) if q.y < 0 else 0.0)
        return shade_srgb(old(p, n), 1 - 0.93 * min(1.0, deep * 1.3))

    fig.add(sheet("skull", skull, 46, 34, 0.001, closed=True), in_skull, "satin", part, edge=0.5)
    teeth = shape("teeth", lambda bm: [add_ellipsoid(bm, tilt @ Vector((math.sin(a) * 0.05, -0.105 - math.cos(a) * 0.022, -0.128)), (0.0085, 0.009, 0.016), 6, 4) for a in [(i - 4.5) * 0.27 for i in range(10)]])
    fig.add(teeth, shade_srgb(BONE, 1.05), "satin", part)
    jaw = sweep("jaw", [(0.0 + math.sin(a) * 0.075 + 0.34, -0.36 - math.cos(a) * 0.085, 0.03 + 0.035 * abs(math.sin(a)) ** 3, 0.014) for a in [(i - 4) * 0.42 for i in range(9)]], segs=7, steps=3)
    fig.add(jaw, old, "satin", part)

    def long_bone(name, a: Vector, b: Vector, r=0.017):
        way = b - a
        side = way.cross(Vector((0, 0, 1))).normalized() * r

        def build(bm):
            add_sweep(bm, [(*a, r * 1.5), (*(a + way * 0.14), r * 0.95), (*(a + way * 0.5 + Vector((0, 0, 0.012))), r * 0.85), (*(a + way * 0.86), r * 0.95), (*b, r * 1.5)], segs=8, steps=4)
            for end in (a, b):
                for s in (-1, 1):
                    add_ellipsoid(bm, end + side * s, (r * 1.35, r * 1.35, r * 1.3), 8, 6)

        return shape(name, build)

    fig.add([long_bone("femur", Vector((-0.5, -0.2, 0.03)), Vector((-0.08, -0.4, 0.03)), 0.02), long_bone("shin", Vector((-0.42, -0.42, 0.028)), Vector((-0.12, -0.12, 0.06))), long_bone("arm", Vector((0.42, 0.06, 0.025)), Vector((0.62, -0.26, 0.025)), 0.014)], old, "satin", part)
    ribs = []
    for i in range(6):
        y = 0.12 + i * 0.075
        for s in (-1, 1):
            size = 0.19 - 0.012 * abs(i - 2) ** 1.4
            ribs.append(sweep(f"rib{i}{s}", [(-0.1 + s * math.sin(a) * size, y - 0.03 * a, 0.03 + (1 - math.cos(a)) * size * 0.95, 0.011 - 0.002 * a) for a in [k * 0.44 for k in range(6 if (i * 3 + s) % 4 else 4)]], segs=6, steps=2))
    ribs.append(shape("spine", lambda bm: [add_ellipsoid(bm, Vector((-0.1 + 0.02 * math.sin(i), 0.02 + i * 0.05, 0.03)), (0.034, 0.02, 0.028), 8, 6) for i in range(12)]))
    fig.add(ribs, old, "satin", part)
    fig.add(sweep("blade", [(0.3, -0.05, 0.03, 0.022, 0.004), (0.36, 0.1, 0.035, 0.02, 0.004), (0.42, 0.26, 0.03, 0.002, 0.002)], segs=6, steps=3), tarnish(shade_srgb(STEEL, 0.7), 1.6), "metal", part)
    fig.add([sweep("grip", [(0.29, -0.075, 0.03, 0.015), (0.25, -0.17, 0.03, 0.015)], segs=7, steps=2), sweep("guard", [(0.35, -0.085, 0.03, 0.012), (0.24, -0.045, 0.03, 0.012)], segs=6, steps=2)], tarnish(BRASS, 0.8), "metal", part)


def sword(fig: Figure):
    part = "sword"
    rock = hewn("rock", Vector((0, 0, 0.1)), (0.52, 0.42, 0.34), seed=12, detail=4)
    fig.add(rock, lambda p, n: blend_srgb(shade_srgb(STONE, 0.9 + 0.35 * noise.noise(p * 4)), MOSS, ramp(0.35, 0.9, n.z + 0.5 * noise.noise(p * 5 + Vector((2, 0, 0)))) * 0.85), "stone", part, edge=0.5)
    lean = Matrix.Translation(Vector((0, 0, 0.3))) @ turn(0.09, 0.07, 0.25)

    def blade(bm):
        rings = []
        for z, w in ((-0.1, 0.045), (0.2, 0.047), (0.5, 0.05), (0.74, 0.053)):
            rings.append([bm.verts.new(lean @ Vector(p)) for p in ((-w, 0, z), (-w * 0.35, -0.011, z), (0, -0.006, z), (w * 0.35, -0.011, z), (w, 0, z), (w * 0.35, 0.011, z), (0, 0.006, z), (-w * 0.35, 0.011, z))])
        for one, other in zip(rings, rings[1:]):
            for i in range(8):
                j = (i + 1) % 8
                bm.faces.new((one[i], one[j], other[j], other[i]))

    fig.add(shape("blade", blade), lambda p, n: shade_srgb(STEEL, 1.1 + 0.12 * noise.noise(p * 40)), "metal", part, flat=8)
    runes = shape("runes", lambda bm: [add_box(bm, lean @ Vector((dx, y, z + dz)), (long, 0.004, 0.006), lean.to_3x3().to_4x4() @ turn(0, spin)) for y in (-0.009, 0.009) for i, z in enumerate((0.16, 0.27, 0.38, 0.49, 0.6)) for dx, dz, long, spin in ((0, 0, 0.05, math.pi / 2), (0.006, 0.012, 0.022, 0.7 if i % 2 else -0.7), (-0.006, -0.008, 0.022, 0.7))])
    fig.add(runes, hex_to_srgb("#9adfff"), "glow", part, edge=0)
    hilt = [sweep("guard", [(*(lean @ Vector((x, 0, z))), r) for x, z, r in ((-0.2, 0.83, 0.024), (-0.17, 0.8, 0.018), (-0.08, 0.765, 0.02), (0, 0.76, 0.028), (0.08, 0.765, 0.02), (0.17, 0.8, 0.018), (0.2, 0.83, 0.024))], segs=9, steps=4)]
    hilt.append(shape("pommel", lambda bm: (add_ellipsoid(bm, lean @ Vector((0, 0, 1.06)), (0.045, 0.028, 0.045)), add_ring(bm, lean @ Vector((0, 0, 0.8)), 0.024, 0.008))))
    fig.add(hilt, tarnish(GOLD, 0.4), "metal", part)
    fig.add(sweep("grip", [(*(lean @ Vector((0, 0, z))), r) for z, r in ((0.78, 0.02), (0.88, 0.024), (0.96, 0.021), (1.02, 0.018))], segs=10, steps=10, section=lambda a, t: 1 + 0.12 * math.cos(a + t * 45)), LEATHER, "satin", part)
    fig.add(shape("jewel", lambda bm: add_ellipsoid(bm, lean @ Vector((0, -0.028, 0.765)), (0.018, 0.012, 0.022), 8, 6)), hex_to_srgb("#ff4058"), "glow", part, edge=0)


def barrel(fig: Figure):
    part = "barrel"
    staves = 16
    bulge = lambda z: 0.255 + 0.062 * math.sin(max(0.0, min(1.0, z / 0.82)) * math.pi) ** 0.8

    def oak(tone):
        return lambda p, n: shade_srgb(grain(OAK, 2)(p, n), tone * (0.72 + 0.35 * ramp(0.0, 0.3, p.z)))

    for k in range(4):
        fig.add(sheet(f"staves{k}", lambda u, v, k=k: (lambda s, w, z: Vector((math.cos((s + w) / staves * math.tau) * (bulge(z) - 0.012 * abs(w * 2 - 1) ** 6), math.sin((s + w) / staves * math.tau) * (bulge(z) - 0.012 * abs(w * 2 - 1) ** 6), z)))(k * 4 + min(3, int(u * 4)), (u * 4) % 1 if u < 1 else 1.0, 0.82 * (1 - v)), 32, 12, 0.02), oak(0.85 + 0.12 * (k * 3 % 4)), "satin", part, edge=0.5)
    fig.add(shape("head", lambda bm: add_tube(bm, Vector((0, 0, 0.74)), Vector((0, 0, 0.775)), 0.25, 0.25, 24)), grain(OAK), "satin", part, flat=40)
    hoops = [shape(f"hoop{z}", lambda bm: add_sweep(bm, [(0, 0, z - 0.028, bulge(z - 0.028) + 0.004), (0, 0, z - 0.026, bulge(z) + 0.014), (0, 0, z + 0.026, bulge(z) + 0.014), (0, 0, z + 0.028, bulge(z + 0.028) + 0.004)], segs=30, steps=1)) for z in (0.07, 0.24, 0.58, 0.75)]
    hoops.append(shape("rivets", lambda bm: [add_ellipsoid(bm, Vector((math.cos(a) * (bulge(z) + 0.016), math.sin(a) * (bulge(z) + 0.016), z)), (0.011, 0.011, 0.011), 6, 4) for z in (0.07, 0.24, 0.58, 0.75) for a in (4.0, 4.12)]))
    fig.add(hoops, tarnish(IRON, 1.4), "metal", part)
    fig.add([sweep("tap", [(0.02, -0.28, 0.17, 0.018), (0.02, -0.37, 0.17, 0.018), (0.02, -0.41, 0.16, 0.02), (0.02, -0.415, 0.115, 0.016)], segs=8, steps=3), shape("key", lambda bm: add_box(bm, Vector((0.02, -0.37, 0.215)), (0.075, 0.016, 0.02)))], tarnish(BRASS), "metal", part)
    # A tankard left on its head, and a puddle under the tap.
    fig.add(shape("mug", lambda bm: (add_tube(bm, Vector((-0.08, 0.02, 0.775)), Vector((-0.08, 0.02, 0.9)), 0.052, 0.046, 14), add_ring(bm, Vector((-0.145, 0.02, 0.84)), 0.035, 0.008, rot=turn(math.pi / 2)))), tarnish(shade_srgb(STEEL, 0.8)), "metal", part, flat=40)
    fig.add(shape("froth", lambda bm: [add_ellipsoid(bm, Vector((-0.08 + 0.022 * math.cos(i * 2.2), 0.02 + 0.022 * math.sin(i * 2.2), 0.903)), (0.028, 0.028, 0.016), 8, 6) for i in range(5)]), hex_to_srgb("#f4ead0"), "matte", part)
    fig.add(shape("puddle", lambda bm: [add_ellipsoid(bm, Vector((0.02 + dx, -0.43 + dy, 0.004)), (r, r * 0.7, 0.008), 14, 4) for dx, dy, r in ((0, 0, 0.13), (0.1, 0.03, 0.08), (-0.09, -0.03, 0.06))]), hex_to_srgb("#5a3416"), "metal", part)


def signpost(fig: Figure):
    part = "signpost"
    fig.add(sweep("post", [(0, 0, -0.1, 0.075), (0.015, 0, 0.6, 0.058), (0.05, 0, 1.3, 0.052), (0.09, 0.01, 1.92, 0.046), (0.1, 0.01, 2.0, 0.015)], segs=9, steps=5, section=lambda a, t: 1 + 0.1 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, t * 4)))), grain(OAK_DARK, 2), "bark", part)
    for k, (z, spin, way, tone) in enumerate(((1.72, 0.3, 1, "#8a6540"), (1.46, -0.45, -1, "#7a5a3c"), (1.2, 0.75, 1, "#94714c"))):
        frame = Matrix.Translation(Vector((0.07 - 0.02 * k, -0.06, z))) @ turn(0, 0.05 * (k - 1), spin * way)

        def board(bm):
            # Sawn to a point at one end, split at the other.
            edge = [(-0.16, 0.075), (0.42, 0.08), (0.56, 0.0), (0.42, -0.078), (-0.17, -0.07), (-0.13, -0.02), (-0.18, 0.02)]
            loops = [[bm.verts.new(frame @ Vector((x * way, y, dz))) for x, dz in edge] for y in (-0.017, 0.017)]
            bm.faces.new(loops[0])
            bm.faces.new(list(reversed(loops[1])))
            for i in range(len(edge)):
                j = (i + 1) % len(edge)
                bm.faces.new((loops[0][j], loops[0][i], loops[1][i], loops[1][j]))

        fig.add(bevelled(shape(f"board{k}", board), 0.008), grain(hex_to_srgb(tone)), "bark", part, flat=35)
        rng = random.Random(k)
        letters = shape(f"letters{k}", lambda bm: [add_box(bm, frame @ Vector((way * (-0.06 + 0.075 * i), -0.02, rng.uniform(-0.012, 0.012))), (0.012, 0.006, rng.uniform(0.045, 0.07)), frame.to_3x3().to_4x4() @ turn(0, rng.uniform(-0.6, 0.6))) for i in range(6)])
        fig.add(letters, (0.12, 0.08, 0.06), "matte", part)
        fig.add(shape(f"nails{k}", lambda bm: [add_ellipsoid(bm, frame @ Vector((dx, -0.02, dz)), (0.01, 0.008, 0.01), 6, 4) for dx, dz in ((-0.015, 0.035), (0.02, -0.035))]), IRON, "metal", part)
    fig.add(sweep("hook", [(0.09, 0.0, 1.9, 0.01), (-0.08, -0.05, 1.96, 0.01), (-0.2, -0.08, 1.92, 0.009), (-0.21, -0.08, 1.87, 0.008)], segs=6, steps=4), IRON, "metal", part)
    lamp = Vector((-0.21, -0.08, 1.7))
    fig.add(shape("cage", lambda bm: (add_tube(bm, lamp + Vector((0, 0, 0.09)), lamp + Vector((0, 0, 0.16)), 0.062, 0.015, 8), add_tube(bm, lamp + Vector((0, 0, -0.1)), lamp + Vector((0, 0, -0.08)), 0.06, 0.055, 8), add_ring(bm, lamp + Vector((0, 0, 0.17)), 0.016, 0.004, rot=turn(math.pi / 2)), [add_tube(bm, lamp + Vector((math.cos(a) * 0.05, math.sin(a) * 0.05, -0.09)), lamp + Vector((math.cos(a) * 0.05, math.sin(a) * 0.05, 0.1)), 0.005, 0.005, 5) for a in [i / 6 * math.tau for i in range(6)]])), IRON, "metal", part)
    fig.add(shape("flame", lambda bm: add_ellipsoid(bm, lamp, (0.034, 0.034, 0.062), 10, 8)), lambda p, n: blend_srgb(hex_to_srgb("#ff9a30"), hex_to_srgb("#fff2b0"), ramp(0.06, -0.04, p.z - lamp.z)), "glow", part, edge=0)
    fig.add([hewn(f"stone{i}", Vector((math.cos(a) * 0.17, math.sin(a) * 0.15, 0.03)), (0.11, 0.1, 0.08), seed=i + 50, detail=2) for i, a in enumerate((0.2, 1.4, 2.7, 3.9, 5.2))], lambda p, n: blend_srgb(STONE, MOSS, max(0.0, n.z) * 0.6), "stone", part)


def main():
    fig = Figure("strays")
    for build in (chest, armour, bones, sword, barrel, signpost):
        build(fig)
    fig.pack(budget=26000, reach=0.16, depth=0.75, apart=True)


if __name__ == "__main__":
    main()
