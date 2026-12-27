"""
Sculpts the dwarf: a brewer turned axeman, near as wide as he's tall, under a
ram-horned helm, with a keg of his own ale strapped to his back and half a
kitchen hung about it.

Exports to src/lobby/diorama/meshes/dwarf.json. Rig parts: body, head, beard,
upperL/R and foreL/R (hanging straight down from their joints), axe (held at
its origin, head up) and lantern (hung from its origin).
"""

import math
import os
import sys

import bpy  # noqa: F401 -- mathutils comes with it
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from anatomy import band, boot, face, fist
from export_diorama import blend_srgb, hex_to_srgb, shade_srgb
from sculpt import (
    SIDES, Figure, add_box, add_ellipsoid, add_ring, add_sweep, add_tube, braid, folds, graded, hoop, join, lock, mottled,
    ramp, shape, sheet, sweep, turn,
)

SKIN = hex_to_srgb("#d98f68")
BLUSH = hex_to_srgb("#b9493a")
COPPER = hex_to_srgb("#d2601c")
RUST = hex_to_srgb("#7c2c12")
IRON = hex_to_srgb("#5f6774")
STEEL = hex_to_srgb("#b9c2d0")
GOLD = hex_to_srgb("#e0a53a")
HORN = hex_to_srgb("#e6d3a8")
HORN_ROOT = hex_to_srgb("#4e3a2a")
TEAL = hex_to_srgb("#1f6b70")
DEEP_TEAL = hex_to_srgb("#123c44")
OAK = hex_to_srgb("#a5692f")
DARK_OAK = hex_to_srgb("#5a3418")
LEATHER = hex_to_srgb("#6b4023")
DARK_LEATHER = hex_to_srgb("#38231a")
FUR = hex_to_srgb("#8a7763")
DARK_FUR = hex_to_srgb("#43362d")
BLANKET = hex_to_srgb("#b8452f")
STRIPE = hex_to_srgb("#e8c987")
CLOTH = hex_to_srgb("#4a3b34")
FLAME = hex_to_srgb("#ffd27a")

ORIGINS = {
    "head": Vector((0, 0.05, 1.08)), "beard": Vector((0, 0.17, 1.12)), "lantern": Vector((12, 0, 0)),
    "upperL": Vector((-4, 0, 0)), "foreL": Vector((-5, 0, 0)), "upperR": Vector((4, 0, 0)), "foreR": Vector((5, 0, 0)), "axe": Vector((8, 0, 0)),
}
UPPER, FORE = 0.235, 0.22


def iron(p: Vector, n: Vector):
    return shade_srgb(blend_srgb(shade_srgb(IRON, 0.65), IRON, ramp(-0.6, 0.6, n.z)), 1 + 0.06 * math.sin(p.z * 41 + p.x * 27))


def legs(f: Figure):
    for side, foot, knee, yaw, heel in ((-1, (-0.225, 0.13, 0), (-0.21, 0.13, 0.33), 0.4, 0.0), (1, (0.235, -0.08, 0), (0.215, 0.03, 0.32), -0.5, 0.12)):
        hip, knee, foot = Vector((side * 0.13, 0, 0.56)), Vector(knee), Vector(foot)
        f.add(sweep("breeches", [(*hip, 0.15), (*hip.lerp(knee, 0.55), 0.15), (*knee, 0.118), (*(knee - Vector((0, 0, 0.08))), 0.09)], segs=16, section=lambda a, t: 1 + 0.05 * math.sin(a * 7 + t * 5)), CLOTH, edge=0.5)
        shin = foot + Vector((0, -0.012, 0.25))
        boot(f, foot, shin, yaw=yaw, size=1.28, leather=LEATHER, sole=DARK_LEATHER, heel=heel, wide=1.18)
        # Shaggy tops, and iron caps on the toes.
        tufts = []
        for i in range(16):
            a = i / 16 * math.tau
            out = Vector((math.cos(a), math.sin(a), 0))
            root = shin + out * 0.075 + Vector((0, 0, 0.055))
            tufts.append(lock(f"tuft{i}", [root, root + out * 0.05 + Vector((0, 0, -0.03)), root + out * 0.055 + Vector((0, 0, -0.085 - 0.02 * (i % 3)))], 0.036, segs=5, steps=3, side=Vector((-out.y, out.x, 0))))
        tufts.append(shape("band", lambda bm: add_ellipsoid(bm, shin + Vector((0, 0, 0.045)), (0.108, 0.108, 0.034), 16, 8)))
        f.add(join(tufts, "fur"), lambda p, n: blend_srgb(DARK_FUR, FUR, ramp(shin.z - 0.06, shin.z + 0.06, p.z)), "velvet", edge=0.6)
        toe = foot + turn(z=yaw) @ Vector((0, 0.225, 0.055))
        f.add(shape("toecap", lambda bm: add_ellipsoid(bm, toe, (0.092, 0.075, 0.062), 14, 8, turn(z=yaw))), iron, "metal")


def torso(f: Figure):
    f.add(sweep("trunk", [(0, 0, 0.48, 0.2, 0.17), (0, 0.02, 0.62, 0.272, 0.235), (0, 0.03, 0.78, 0.305, 0.25), (0, 0.015, 0.94, 0.31, 0.22), (0, 0.02, 1.06, 0.18, 0.15), (0, 0.04, 1.16, 0.1, 0.1)], segs=24), graded(DEEP_TEAL, TEAL, 0.5, 1.0), "velvet")
    # A long mail-less coat of leather scales over the belly, and its split skirts.
    vest = hoop([(1.02, 0.262, 0.2, 0.02), (0.9, 0.318, 0.242, 0.02), (0.76, 0.32, 0.268, 0.03), (0.63, 0.292, 0.252, 0.02)])
    f.add(sheet("vest", vest, 40, 14, 0.016, closed=True), mottled(LEATHER, 0.2), "satin", edge=0.4)
    scales = []
    for row in range(5):
        for i in range(26):
            u, v = (i + 0.5 * (row % 2)) / 26 % 1.0, 0.12 + row * 0.165
            at, out = vest(u, v), Vector((vest(u, v).x, vest(u, v).y - 0.02, 0)).normalized()
            spin = turn(z=math.atan2(-out.x, out.y)) @ turn(x=0.16)
            scales.append(shape(f"scale{row}{i}", lambda bm: add_ellipsoid(bm, at + out * 0.012, (0.04, 0.011, 0.045), 7, 5, spin)))
    f.add(join(scales, "scales"), lambda p, n: shade_srgb(iron(p, n), 1.15), "metal", edge=0.7)
    def skirt(u, v):
        a = (u * 2 - 1) * math.pi
        flare = 1 + 0.42 * v + 0.05 * folds(a, 0.4, 10) * v * 2
        return Vector((math.sin(a) * 0.285 * flare, 0.02 + math.cos(a) * 0.25 * flare, 0.64 - 0.27 * v - 0.03 * v * math.cos(a * 2)))
    f.add(sheet("skirt", skirt, 56, 8, 0.014, closed=True), graded(DEEP_TEAL, TEAL, 0.36, 0.64), "velvet", edge=0.5)
    f.add(sheet("braiding", lambda u, v: skirt(u, 0.8 + v * 0.14) * 1.0 + Vector((skirt(u, 0.9).x, skirt(u, 0.9).y, 0)).normalized() * 0.008, 56, 1, 0.014, closed=True), GOLD, "metal", edge=0.4)
    f.add(sweep("belt", [(math.sin(a) * 0.303, 0.02 + math.cos(a) * 0.264, 0.645, 0.05, 0.013) for a in (i / 28 * math.tau for i in range(29))], segs=8, steps=1, side=Vector((0, 0, 1))), mottled(DARK_LEATHER), "satin")
    f.add(shape("buckle", lambda bm: (add_ring(bm, Vector((0, 0.298, 0.645)), 0.07, 0.017, 20, 8, turn(x=math.pi / 2)), add_ellipsoid(bm, Vector((0, 0.292, 0.645)), (0.05, 0.018, 0.05), 14, 8),
        *[add_ellipsoid(bm, Vector((math.sin(a) * 0.316, 0.02 + math.cos(a) * 0.277, 0.645)), (0.013,) * 3, 8, 6) for a in (0.45, 0.75, 1.05, 1.35, -0.45, -0.75, -1.05, -1.35)])), GOLD, "metal")
    # A pelt about the shoulders, tufted at its edge.
    pelt = hoop([(1.13, 0.17, 0.14, 0.02), (1.08, 0.29, 0.21, 0.01), (0.98, 0.385, 0.262, 0.0)], shaped=lambda a, v: 1 + 0.03 * math.sin(a * 9))
    hairs = [sheet("pelt", pelt, 34, 7, 0.03, closed=True)]
    for row, v in enumerate((0.3, 0.62, 0.92)):
        for i in range(24):
            u = (i + 0.5 * (row % 2)) / 24
            at = pelt(u, v)
            out = Vector((at.x, at.y, 0)).normalized()
            hairs.append(lock(f"hair{row}{i}", [at, at + out * 0.055 + Vector((0, 0, -0.025)), at + out * 0.06 + Vector((0.012 * math.sin(i * 2.3), 0, -0.095 - 0.025 * math.sin(i * 1.7)))], 0.044, segs=5, steps=3, side=Vector((-out.y, out.x, 0))))
    f.add(join(hairs, "mantle"), lambda p, n: blend_srgb(DARK_FUR, FUR, ramp(0.86, 1.1, p.z + 0.05 * n.z)), "velvet", edge=0.65)


def pack(f: Figure):
    """The keg on his back, across it a bedroll, and a pan and a mug that must clank at every step."""
    c = Vector((0, -0.42, 0.86))
    half = 0.27
    staves = [(c.x + half * x, c.y, c.z, 0.178 + 0.034 * (1 - x * x)) for x in (-1, -0.6, -0.2, 0.2, 0.6, 1)]
    f.add(sweep("keg", staves, segs=36, steps=3, side=Vector((0, 0, 1)), section=lambda a, t: 1 - 0.028 * max(0.0, math.cos(a * 18)) ** 6),
          lambda p, n: shade_srgb(blend_srgb(DARK_OAK, OAK, 0.4 + 0.6 * (0.5 + 0.5 * math.sin(math.floor((math.atan2(p.z - c.z, p.y - c.y) + math.pi) / math.tau * 18) * 2.4))), 0.8 if abs(p.x) > half * 0.985 else 1.0), "satin", edge=0.5, flat=40)
    hoops = [shape("hoop", lambda bm: add_ring(bm, c + Vector((half * x, 0, 0)), 0.18 + 0.034 * (1 - x * x), 0.0085, 30, 6, turn(y=math.pi / 2))) for x in (-0.93, -0.84, -0.42, 0.42, 0.84, 0.93)]
    f.add(hoops, GOLD, "metal", edge=0.4)
    # The tap, dripping never a drop.
    f.add(shape("tap", lambda bm: (add_tube(bm, c + Vector((half, 0, -0.1)), c + Vector((half + 0.08, 0, -0.1)), 0.014, 0.014), add_tube(bm, c + Vector((half + 0.06, 0, -0.1)), c + Vector((half + 0.062, 0, -0.145)), 0.011, 0.014), add_box(bm, c + Vector((half + 0.045, 0, -0.07)), (0.012, 0.05, 0.03)))), GOLD, "metal")
    for x in (-0.15, 0.15):
        way = [(x, 0.17, 0.72, 0.024, 0.008), (x * 1.25, 0.235, 0.92, 0.024, 0.008), (x * 1.3, 0.13, 1.115, 0.024, 0.009), (x * 1.1, -0.1, 1.13, 0.024, 0.009), (x, -0.36, 1.085, 0.024, 0.008), (x, -0.56, 1.03, 0.024, 0.008), (x, -0.645, 0.86, 0.024, 0.008), (x, -0.53, 0.68, 0.024, 0.008), (x, -0.26, 0.64, 0.024, 0.008)]
        f.add(sweep("strap", way, segs=6), DARK_LEATHER, "satin")
        f.add(shape("clasp", lambda bm: add_ring(bm, Vector((x, -0.648, 0.9)), 0.026, 0.007, 12, 6, turn(x=math.pi / 2))), GOLD, "metal")
    roll = Vector((0, -0.4, 1.165))
    f.add(sweep("bedroll", [(-0.33, roll.y, roll.z, 0.088), (-0.31, roll.y, roll.z, 0.097), (0.31, roll.y, roll.z, 0.097), (0.33, roll.y, roll.z, 0.088)], segs=20, steps=8, side=Vector((0, 0, 1)), section=lambda a, t: 1 + 0.03 * math.sin(t * 40) * (0.4 < abs(t - 0.5) * 2)),
          lambda p, n: DARK_LEATHER if abs(p.x) > 0.326 and math.sin(((p - roll).yz.length) * 260) > 0.2 else BLANKET, "velvet", edge=0.4)
    f.add([band("tie", Vector((x, roll.y, roll.z)), Vector((1, 0, 0)), 0.099, wide=0.014, thick=0.007) for x in (-0.13, 0.13)], DARK_LEATHER, "satin")
    f.add([band("stripe", Vector((x * side, roll.y, roll.z)), Vector((1, 0, 0)), 0.0965, wide=wide, thick=0.004) for side in SIDES for x, wide in ((0.215, 0.019), (0.258, 0.007))], STRIPE, "velvet")
    pan = Vector((-0.29, -0.5, 0.72))
    f.add(shape("pan", lambda bm: (add_ellipsoid(bm, pan, (0.024, 0.115, 0.115), 20, 10, turn(z=0.35)), add_ring(bm, pan + Vector((-0.012, -0.004, 0)), 0.112, 0.009, 24, 6, turn(z=0.35) @ turn(y=math.pi / 2)), add_tube(bm, pan + Vector((0, 0.0, 0.1)), pan + Vector((0.02, 0.02, 0.29)), 0.014, 0.011, 8))), iron, "metal")
    mug = Vector((0.24, -0.6, 0.66))
    f.add(shape("mug", lambda bm: (add_tube(bm, mug - Vector((0, 0, 0.045)), mug + Vector((0, 0, 0.045)), 0.044, 0.038, 14), add_ring(bm, mug + Vector((0.045, 0, 0)), 0.026, 0.008, 12, 6, turn(x=math.pi / 2)))), STEEL, "metal", flat=40)


def head(f: Figure):
    c = ORIGINS["head"] + Vector((0, 0.02, 0.15))
    face(f, c, size=1.22, skin=SKIN, blush=BLUSH, brow=RUST, iris=hex_to_srgb("#2f6fae"), nose=1.35, jaw=1.12, heavy=2.0)
    # An iron helm bound in gold, a guard down the nose.
    dome = hoop([(c.z + 0.215, 0.004, 0.004, c.y - 0.01), (c.z + 0.195, 0.075, 0.08, c.y - 0.01), (c.z + 0.13, 0.13, 0.142, c.y - 0.01), (c.z + 0.045, 0.142, 0.16, c.y - 0.008)], shaped=lambda a, v: 1 + 0.018 * math.cos(a * 8))
    f.add(sheet("dome", dome, 36, 14, 0.012, closed=True), iron, "metal", "head", edge=0.4)
    f.add(sweep("brim", [(math.sin(a) * 0.147, c.y - 0.008 + math.cos(a) * 0.165, c.z + 0.052, 0.024, 0.011) for a in (i / 28 * math.tau for i in range(29))], segs=8, steps=1, side=Vector((0, 0, 1))), GOLD, "metal", "head")
    ribs = [sweep("rib", [(*(dome(u, v) + Vector((0, 0, 0.004))), 0.011, 0.007) for v in (0.02, 0.2, 0.4, 0.6, 0.8, 0.96)], segs=6, steps=3) for u in (0, 0.25, 0.5, 0.75)]
    ribs.append(shape("finial", lambda bm: (add_ellipsoid(bm, Vector((0, c.y - 0.01, c.z + 0.225)), (0.026, 0.026, 0.02), 12, 8), add_ellipsoid(bm, Vector((0, c.y - 0.01, c.z + 0.25)), (0.012, 0.012, 0.028), 10, 8), *[add_ellipsoid(bm, Vector((math.sin(a) * 0.158, c.y - 0.008 + math.cos(a) * 0.177, c.z + 0.052)), (0.009,) * 3, 8, 6) for a in (i / 12 * math.tau + 0.26 for i in range(12))])))
    ribs.append(sweep("nasal", [(0, c.y + 0.158, c.z + 0.06, 0.018, 0.008), (0, c.y + 0.176, c.z + 0.01, 0.013, 0.007), (0, c.y + 0.178, c.z - 0.03, 0.018, 0.006)], segs=6))
    f.add(ribs, GOLD, "metal", "head")
    for side in SIDES:
        # Rams' horns, curling out, back and round.
        path = []
        for i in range(12):
            t = i / 11
            a = 0.9 - t * 5.0
            r = 0.115 - 0.045 * t
            path.append((side * (0.128 + 0.045 + 0.13 * t**0.9), c.y - 0.045 - math.cos(a) * r * 1.05 + 0.06, c.z + 0.045 + math.sin(a) * r, 0.057 * (1 - t) ** 0.72 + 0.004))
        path.insert(0, (side * 0.115, path[0][1] + 0.01, path[0][2] - 0.01, 0.052))
        horn = sweep("horn", path, segs=12, steps=5, section=lambda a, t: 1 + 0.075 * math.sin(t * 118))
        f.add(horn, lambda p, n: blend_srgb(HORN_ROOT, HORN, ramp(0.13, 0.27, abs(p.x))), "satin", "head", edge=0.75)
        f.add(band("socket", Vector(path[1][:3]), (Vector(path[2][:3]) - Vector(path[0][:3])).normalized(), 0.058, wide=0.015, thick=0.009), GOLD, "metal", "head")
    # Hair out from under the helm behind, in two short plaits.
    for side in SIDES:
        at = c + Vector((side * 0.085, -0.115, -0.02))
        f.add(braid("plait", [tuple(at + Vector((0, 0.03, 0.04))), tuple(at + Vector((side * 0.02, -0.035, -0.07))), tuple(at + Vector((side * 0.045, -0.055, -0.19)))], 0.045, plaits=1.6), graded(RUST, COPPER, c.z - 0.25, c.z), "satin", "head", edge=0.6)
        f.add(band("bead", at + Vector((side * 0.045, -0.055, -0.185)), Vector((0, 0, 1)), 0.028, wide=0.013, thick=0.008), GOLD, "metal", "head")
    thatch = [lock(f"thatch{i}", [c + Vector((x * 0.9, -0.1, 0.05)), c + Vector((x * 1.15, -0.15 + abs(x) * 0.5, -0.06)), c + Vector((x * 1.1, -0.135 + abs(x) * 0.5, -0.17))], 0.05, segs=6, steps=3) for i, x in enumerate((-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12))]
    f.add(join(thatch, "thatch"), graded(RUST, COPPER, c.z - 0.2, c.z), "satin", "head", edge=0.6)


def beard(f: Figure):
    c = ORIGINS["head"] + Vector((0, 0.02, 0.15))
    s = 1.22
    hairs = []
    for row, (z, y, wide, long, count) in enumerate(((-0.055, 0.09, 0.115, 0.22, 9), (-0.085, 0.115, 0.1, 0.32, 8), (-0.075, 0.135, 0.075, 0.4, 6))):
        for i in range(count):
            x = (i / (count - 1) * 2 - 1) * wide
            root = c + Vector((x, y * (1 - 2.6 * x * x / wide / 0.4) , z)) * s
            wave = 0.014 * math.sin(i * 2.1 + row)
            hairs.append(lock(f"beard{row}{i}", [root, root + Vector((x * 0.35 + wave, 0.06 + row * 0.012, -long * 0.32)), root + Vector((x * 0.1 - wave, 0.075 + row * 0.02, -long * 0.7)), root + Vector((-x * 0.5, 0.05 + row * 0.02, -long * 1.05 + 0.03 * math.sin(i * 1.9)))], 0.062, flat=0.55, segs=7, steps=4))
    for side in SIDES:
        hairs.append(lock("moustache", [c + Vector((side * 0.006, 0.142, -0.045)) * s, c + Vector((side * 0.055, 0.15, -0.066)) * s, c + Vector((side * 0.115, 0.118, -0.095)) * s, c + Vector((side * 0.16, 0.085, -0.07)) * s, c + Vector((side * 0.175, 0.075, -0.035)) * s], 0.04, flat=0.8, segs=8, steps=5))
    f.add(join(hairs, "beard"), lambda p, n: shade_srgb(blend_srgb(RUST, COPPER, ramp(0.72, 1.05, p.z + 0.12 * n.z)), 1 + 0.1 * math.sin(p.x * 70)), "satin", "beard", edge=0.7)
    # Its middle gathered in one great plait, and that in gold.
    tail = [tuple(c + Vector((0, 0.17, -0.2))), tuple(c + Vector((0, 0.235, -0.38))), tuple(c + Vector((0.01, 0.24, -0.56))), tuple(c + Vector((0.02, 0.215, -0.68)))]
    f.add(braid("tail", tail, 0.07, plaits=2.2), lambda p, n: shade_srgb(COPPER, 0.95), "satin", "beard", edge=0.6)
    f.add([band("ring", Vector(tail[1]) + Vector((0, 0, 0.03)), Vector((0, 0.2, -1)).normalized(), 0.066, wide=0.022, thick=0.01), band("ring", Vector(tail[3]) + Vector((0, 0, 0.02)), Vector((0, -0.2, -1)).normalized(), 0.04, wide=0.018, thick=0.009)], GOLD, "metal", "beard")


def arms(f: Figure):
    for side, end in ((-1.0, "L"), (1.0, "R")):
        o = ORIGINS[f"upper{end}"]
        down = lambda d, y=0.0: (o.x, o.y + y, o.z - d)
        f.add(sweep("arm", [(*down(-0.03), 0.09), (*down(0.05, 0.004), 0.108), (*down(0.13, 0.012), 0.1, 0.106), (*down(0.2), 0.075), (*down(UPPER + 0.02), 0.07)], segs=16), graded(shade_srgb(SKIN, 0.85), SKIN, -0.25, 0.0), "matte", f"upper{end}")
        f.add(sweep("sleeve", [(*down(-0.05), 0.09), (*down(0.03), 0.122), (*down(0.075), 0.128), (*down(0.085), 0.118)], segs=20, section=lambda a, t: 1 + 0.04 * math.sin(a * 8)), graded(DEEP_TEAL, TEAL, -0.08, 0.05), "velvet", f"upper{end}", edge=0.5)
        f.add(band("armring", o - Vector((0, 0, 0.145)), Vector((0, 0, 1)), 0.106, wide=0.02, thick=0.011), GOLD, "metal", f"upper{end}")
        o = ORIGINS[f"fore{end}"]
        f.add(sweep("forearm", [(*down(-0.02), 0.07), (*down(0.05, 0.005), 0.087), (*down(0.11), 0.08), (*down(0.19), 0.055)], segs=16), graded(shade_srgb(SKIN, 0.88), SKIN, -0.2, 0.0), "matte", f"fore{end}")
        f.add(sweep("bracer", [(*down(0.075), 0.094), (*down(0.12), 0.087), (*down(0.185), 0.068)], segs=18, section=lambda a, t: 1 + 0.02 * math.sin(a * 6)), mottled(LEATHER, 0.2), "satin", f"fore{end}")
        f.add([band("edge", o - Vector((0, 0, d)), Vector((0, 0, 1)), r, wide=0.011, thick=0.009) for d, r in ((0.08, 0.095), (0.182, 0.071))], GOLD, "metal", f"fore{end}")
        f.add(shape("studs", lambda bm: [add_ellipsoid(bm, o + Vector((math.cos(a) * 0.084, math.sin(a) * 0.084, -0.13)), (0.011,) * 3, 8, 6) for a in (i / 8 * math.tau for i in range(8))]), GOLD, "metal", f"fore{end}")
        f.add(fist("fist", o - Vector((0, 0, FORE)), 1.32, -side), lambda p, n: blend_srgb(SKIN, BLUSH, 0.25 * ramp(0.2, -0.6, n.z)), "matte", f"fore{end}", edge=0.5)


def axe(f: Figure):
    o = ORIGINS["axe"]
    at = lambda x, z, y=0.0: o + Vector((x, y, z))
    f.add(sweep("haft", [(*at(0.012, -0.42), 0.021), (*at(-0.004, -0.2), 0.019), (*at(0.004, 0.1), 0.02), (*at(0, 0.62), 0.021)], segs=10, steps=5), mottled(DARK_OAK, 0.3, 0.05), "satin", "axe")
    f.add(sweep("wrap", [(*at(-0.002, -0.12), 0.024), (*at(0.002, 0.0), 0.026), (*at(0.004, 0.13), 0.024)], segs=10, steps=9, section=lambda a, t: 1 + 0.07 * math.sin(t * 70)), LEATHER, "satin", "axe")
    for side in SIDES:
        # Each blade sweeps to two horns, thick at the eye and ground to an edge.
        def bit(u, v, face, side=side):
            z = (u - 0.5) * 2
            reach = 0.05 + (0.215 + 0.035 * z * z) * v
            spread = 0.075 + 0.165 * v**1.7
            return at(side * reach, 0.5 + z * spread, face * (0.021 * (1 - v) ** 0.7 + 0.0012))
        def blade(bm, side=side):
            for face_ in SIDES:
                grid = [[bm.verts.new(bit(i / 14, j / 8, face_)) for i in range(15)] for j in range(9)]
                for j in range(8):
                    for i in range(14):
                        bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.003)
        f.add(shape("bit", blade), lambda p, n: STEEL if abs(p.x - o.x) > 0.215 else shade_srgb(IRON, 1.0), "metal", "axe", edge=0.1, flat=50)
        rune = [(0.075, 0.5), (0.115, 0.545), (0.155, 0.5), (0.115, 0.455), (0.075, 0.5)]
        f.add([sweep("rune", [(*at(side * x, z, y * 0.0165), 0.005, 0.003) for x, z in rune], segs=5, steps=1) for y in SIDES], GOLD, "metal", "axe")
    f.add(shape("eye", lambda bm: (add_ellipsoid(bm, at(0, 0.5), (0.062, 0.036, 0.075), 14, 10), add_ellipsoid(bm, at(0, 0.61), (0.026, 0.026, 0.026), 12, 8), add_sweep(bm, [(*at(0, 0.62), 0.02), (*at(0, 0.7), 0.013), (*at(0, 0.78), 0.001)], segs=8), add_ellipsoid(bm, at(0.012, -0.43), (0.03, 0.03, 0.036), 12, 8))), GOLD, "metal", "axe")


def lantern(f: Figure):
    o = ORIGINS["lantern"]
    f.add(shape("frame", lambda bm: (
        add_ring(bm, o - Vector((0, 0, 0.02)), 0.026, 0.0055, 14, 6, turn(x=math.pi / 2)), add_sweep(bm, [(*(o - Vector((0, 0, 0.045))), 0.012), (*(o - Vector((0, 0, 0.065))), 0.034), (*(o - Vector((0, 0, 0.09))), 0.056), (*(o - Vector((0, 0, 0.097))), 0.056)], segs=14, steps=3),
        add_tube(bm, o - Vector((0, 0, 0.19)), o - Vector((0, 0, 0.21)), 0.052, 0.058, 14), *[add_tube(bm, o + Vector((math.cos(a) * 0.047, math.sin(a) * 0.047, -0.095)), o + Vector((math.cos(a) * 0.047, math.sin(a) * 0.047, -0.192)), 0.005, 0.005, 6) for a in (i / 6 * math.tau for i in range(6))],
    )), GOLD, "metal", "lantern")
    f.add(shape("light", lambda bm: add_ellipsoid(bm, o - Vector((0, 0, 0.143)), (0.037, 0.037, 0.046), 12, 10)), FLAME, "glow", "lantern", edge=0)


if __name__ == "__main__":
    figure = Figure("dwarf", ORIGINS)
    for sculpt in (legs, torso, pack, head, beard, arms, axe, lantern):
        sculpt(figure)
    figure.pack(budget=26000)
