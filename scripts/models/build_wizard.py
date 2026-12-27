"""
Sculpts the wizard: old, bent and grand, leaning into the wind on a gnarled
staff, his beard blown over his shoulder and his hat crooked under its own
height. The night sky is sewn on his mantle.

Exports to src/lobby/diorama/meshes/wizard.json. Rig parts: body, robe (its
skirts, from the waist), head, beard, hat, upperL/R and foreL/R (hanging
straight down from their joints) and staff (held at its origin).
"""

import math
import os
import sys

import bpy  # noqa: F401 -- mathutils comes with it
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from anatomy import band, boot, face, fist
from export_diorama import blend_srgb, hex_to_srgb, shade_srgb
from sculpt import (
    SIDES, Figure, add_box, add_ellipsoid, add_ring, add_tube, bevelled, curve, folds, graded, hoop, join, lock,
    ramp, rim, shape, sheet, star, sweep, turn,
)

SKIN = hex_to_srgb("#d9a07c")
BLUSH = hex_to_srgb("#b75a4a")
SILVER = hex_to_srgb("#eef0f6")
ASH = hex_to_srgb("#8c93ab")
NIGHT = hex_to_srgb("#1a1a5c")
INDIGO = hex_to_srgb("#34339c")
VIOLET = hex_to_srgb("#6a3fb8")
PLUM = hex_to_srgb("#4a1f5e")
SKY = hex_to_srgb("#7fb0e8")
GOLD = hex_to_srgb("#eab94a")
LEATHER = hex_to_srgb("#6b3f26")
DARK_LEATHER = hex_to_srgb("#38221a")
PARCHMENT = hex_to_srgb("#eadcb8")
WOOD = hex_to_srgb("#7d5634")
DARK_WOOD = hex_to_srgb("#3d2618")
OXBLOOD = hex_to_srgb("#7a1f2b")

ORIGINS = {
    "head": Vector((0, 0.13, 1.46)), "beard": Vector((0, 0.24, 1.5)), "hat": Vector((0, 0.12, 1.66)), "robe": Vector((0, 0.02, 1.04)),
    "upperL": Vector((-4, 0, 0)), "foreL": Vector((-5, 0, 0)), "upperR": Vector((4, 0, 0)), "foreR": Vector((5, 0, 0)), "staff": Vector((8, 0, 0)),
}
UPPER, FORE = 0.27, 0.25


def body(f: Figure):
    f.add(sweep("trunk", [(0, 0, 0.95, 0.165, 0.145), (0, 0.0, 1.1, 0.16, 0.14), (0, 0.02, 1.28, 0.185, 0.145), (0, 0.045, 1.42, 0.14, 0.11), (0, 0.09, 1.52, 0.062, 0.062)], segs=22), graded(NIGHT, INDIGO, 0.9, 1.4), "velvet")
    # A pale robe showing down the front, under the dark one.
    f.add(sheet("placket", lambda u, v: Vector(((u - 0.5) * (0.13 + 0.05 * v), 0.17 - 0.012 * math.cos((u - 0.5) * 12) + 0.02 * v, 1.36 - 0.36 * v)), 10, 8, 0.012), SKY, "velvet")
    for side in SIDES:
        boot(f, Vector((side * 0.11, 0.12 if side < 0 else -0.05, 0)), Vector((side * 0.1, 0.1 if side < 0 else -0.06, 0.24)), yaw=-side * 0.2, size=1.0, leather=OXBLOOD, sole=DARK_LEATHER)
    # A sash wound twice about the waist, its ends flying.
    f.add([sweep("sash", [(math.sin(a) * (0.185 + 0.006 * k), 0.005 + math.cos(a) * (0.162 + 0.006 * k), 1.03 + 0.045 * k + 0.02 * math.sin(a + k * 2), 0.034, 0.016) for a in (i / 24 * math.tau for i in range(25))], segs=10, steps=1, side=Vector((0, 0, 1)), section=lambda a, t: 1 + 0.12 * math.cos(a * 4)) for k in (0, 1)], VIOLET, "velvet", edge=0.5)
    f.add(shape("clasp", lambda bm: (add_ellipsoid(bm, Vector((0, 0.185, 1.05)), (0.05, 0.02, 0.05), 16, 8), add_ring(bm, Vector((0, 0.196, 1.05)), 0.044, 0.008, 18, 6, turn(x=math.pi / 2)))), GOLD, "metal")
    # The mantle over his bent shoulders, the sky on its back.
    def mantle(u, v):
        a = (u * 2 - 1) * math.pi
        behind = max(0.0, -math.cos(a))
        r = 0.115 + 0.255 * v**0.72
        loose = 1 + (0.12 * folds(a, 1.1, 8)) * v
        return Vector((math.sin(a) * r * 1.02 * loose, 0.075 - 0.075 * v + math.cos(a) * r * 0.86 * loose - 0.05 * behind * math.sin(v * 2.4), 1.505 - 0.4 * v**1.45 - 0.075 * behind * v**2 - 0.05 * v * max(0.0, math.cos(a)) + 0.02 * math.sin(v * 3) * behind))
    f.add(sheet("mantle", mantle, 64, 18, 0.014, closed=True), graded(NIGHT, INDIGO, 1.05, 1.5), "velvet", edge=0.55)
    f.add(rim("mantle_rim", mantle, 0.0115, edges="b", steps=64), GOLD, "metal")
    f.add([sheet("mantle_band", lambda u, v: mantle(u, 0.885 + v * 0.03) + _outward(mantle(u, 0.9)) * 0.0075, 64, 1, 0.006, closed=True)], GOLD, "metal", edge=0.2)
    # A crescent moon and stars about it: u of 0 and 1 are the middle of his back.
    back = lambda u, v: mantle((u + 0.5) % 1.0, v)
    def moon(u, v):
        a = 0.6 + u * 4.6
        inner, outer = (0.052 + 0.026 * abs(2 * u - 1) ** 1.6), 0.082
        r = inner + (outer - inner) * v
        shift = 0.018 * (1 - v)
        du, dz = math.cos(a) * r + shift, math.sin(a) * r
        at = back(0.5 + du / 2.0, 0.6 - dz / 0.42)
        return at + _outward(at) * 0.013
    f.add(sheet("moon", moon, 26, 3, 0.009), GOLD, "metal", edge=0.2)
    f.add([star("star", back, u, v, size, spin=u * 9, lift=0.011) for u, v, size in ((0.52, 0.59, 0.026), (0.37, 0.52, 0.021), (0.41, 0.76, 0.017), (0.63, 0.5, 0.017), (0.65, 0.74, 0.024), (0.29, 0.72, 0.022), (0.73, 0.62, 0.018), (0.8, 0.77, 0.022), (0.2, 0.6, 0.017))], GOLD, "metal", edge=0.1)
    # A collar standing high behind his head.
    collar = hoop([(1.65, 0.2, 0.185, 0.06), (1.57, 0.155, 0.142, 0.07), (1.485, 0.118, 0.108, 0.075)], (math.pi - 2.0, math.pi + 2.0), lambda a, v: 1 + 0.05 * math.cos(a * 6) * (1 - v))
    lifted = lambda u, v: collar(u, v) + Vector((0, 0, 0.05 * (1 - v) * math.cos((u - 0.5) * 2.6)))
    f.add(sheet("collar", lifted, 30, 8, 0.013), graded(PLUM, VIOLET, 1.48, 1.66), "velvet", edge=0.4)
    f.add(rim("collar_rim", lifted, 0.009, edges="tlr", steps=30), GOLD, "metal")
    # What a wizard needs by him: a fat book on a chain, a scroll case, and something in a flask.
    spin = turn(x=0.1, y=0.18, z=-1.15)
    at = Vector((0.215, -0.06, 0.9))
    f.add(bevelled(shape("book", lambda bm: (add_box(bm, at + spin @ Vector((0, 0.034, 0)), (0.165, 0.014, 0.21), spin), add_box(bm, at + spin @ Vector((0, -0.034, 0)), (0.165, 0.014, 0.21), spin), add_box(bm, at + spin @ Vector((-0.08, 0, 0)), (0.016, 0.075, 0.21), spin))), 0.007, 2), OXBLOOD, "satin")
    f.add(shape("pages", lambda bm: add_box(bm, at + spin @ Vector((0.0, 0, 0)), (0.15, 0.058, 0.195), spin)), PARCHMENT)
    f.add(shape("corners", lambda bm: [add_box(bm, at + spin @ Vector((0.07 * x, 0.036 * y, 0.092 * z)), (0.034, 0.02, 0.034), spin) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)] + [add_ellipsoid(bm, at + spin @ Vector((0, 0.044, 0)), (0.026, 0.009, 0.026), 12, 6, spin)]), GOLD, "metal")
    f.add(sweep("satchel", [(-0.17, -0.02, 1.4, 0.02, 0.007), (0.0, -0.215, 1.22, 0.02, 0.007), (0.17, -0.13, 1.04, 0.02, 0.007), (0.21, -0.03, 1.0, 0.018, 0.007)], segs=6, side=Vector((0, 0, 1))), LEATHER, "satin")
    f.add(shape("flask", lambda bm: (add_ellipsoid(bm, Vector((-0.215, -0.02, 0.915)), (0.045, 0.045, 0.05), 14, 10), add_tube(bm, Vector((-0.215, -0.02, 0.95)), Vector((-0.21, -0.02, 1.0)), 0.016, 0.015))), hex_to_srgb("#3df0b8"), "glow", edge=0)
    f.add(shape("cork", lambda bm: (add_tube(bm, Vector((-0.2105, -0.02, 0.985)), Vector((-0.209, -0.02, 1.015)), 0.019, 0.017), add_ring(bm, Vector((-0.2135, -0.02, 0.957)), 0.02, 0.006, 12, 6))), LEATHER, "satin")


def _outward(at: Vector) -> Vector:
    """Away from his middle, and a little up, as the shoulders' cloth faces."""
    return Vector((at.x, at.y - 0.03, 0.12)).normalized()


def robe(f: Figure):
    """Skirts that swell to the ground and trail off with the wind, parted before."""
    def cloth(u, v):
        a = (u * 2 - 1) * (math.pi - 0.02) + math.pi
        ahead = max(0.0, math.cos(a))
        r = 0.18 + 0.17 * v**0.8 + 0.09 * v**4
        ruck = 1 + (0.03 + 0.2 * v) * folds(a, 2.7, 11)
        wind = Vector((-0.17 * v**2, -0.15 * v**1.8 * (1 - 0.5 * ahead), 0))
        return Vector((math.sin(a) * r * ruck, 0.01 + math.cos(a) * r * 0.88 * ruck, 1.05 - v * (1.005 - 0.1 * ahead - 0.035 * math.sin(a * 3 + 1)))) + wind
    f.add(sheet("skirts", cloth, 84, 26, 0.013), graded(NIGHT, INDIGO, 0.1, 1.0), "velvet", "robe", edge=0.6)
    f.add(rim("hem", cloth, 0.011, edges="b", steps=84), GOLD, "metal", "robe")
    f.add(rim("front", cloth, 0.011, edges="lr", steps=30), GOLD, "metal", "robe")
    f.add(sheet("border", lambda u, v: cloth(u, 0.875 + 0.028 * v) + _outward(cloth(u, 0.9)) * 0.0085, 84, 1, 0.006), GOLD, "metal", "robe", edge=0.2)
    # Stars thinning out up the cloth from the hem, a few of them alight.
    dull, bright = [], []
    for i in range(30):
        u, v = (0.06 + i * 0.6180339) % 1.0, 0.8 - 0.62 * ((i * 0.7548776) % 1.0) ** 1.5
        if not 0.05 < u < 0.95:
            continue
        (bright if i % 4 == 0 else dull).append(star("star", cloth, u, v, 0.013 + 0.013 * ((i * 0.41) % 1.0), spin=i, lift=0.009))
    f.add(dull, GOLD, "metal", "robe", edge=0.1)
    f.add(bright, hex_to_srgb("#ffe9a0"), "glow", "robe", edge=0)
    # The pale under-robe filling the gap, and the sash's long ends.
    under = lambda u, v: Vector((math.sin((u - 0.5) * 2.4) * (0.15 + 0.12 * v), math.cos((u - 0.5) * 2.4) * (0.14 + 0.1 * v) + 0.012 * math.cos(u * 40) * v, 1.04 - 0.93 * v)) + Vector((-0.1 * v**2, -0.06 * v**1.8, 0))
    f.add(sheet("under", under, 26, 12, 0.012), graded(shade_srgb(SKY, 0.6), SKY, 0.1, 0.9), "velvet", "robe", edge=0.5)
    for i, (x, long, sway) in enumerate(((-0.03, 0.62, -0.14), (0.035, 0.74, -0.22))):
        tail = lambda u, v, x=x, long=long, sway=sway: Vector((x + (u - 0.5) * (0.05 + 0.035 * v) + sway * v**1.6 + 0.03 * math.sin(v * 7 + x * 40) * v, 0.205 + 0.11 * v + 0.022 * math.sin(v * 9 + u * 2), 1.04 - long * v))
        f.add(sheet("tail", tail, 4, 14, 0.01), graded(PLUM, VIOLET, 0.4, 1.0), "velvet", "robe", edge=0.5)
        f.add(rim("fringe", tail, 0.01, edges="b", steps=5), GOLD, "metal", "robe")


def head(f: Figure):
    c = ORIGINS["head"] + Vector((0, 0.03, 0.125))
    s = 1.1
    face(f, c, size=s, skin=SKIN, blush=BLUSH, brow=SILVER, iris=hex_to_srgb("#8fe6ff"), nose=1.45, jaw=0.9, heavy=2.5, glow=True)
    hairs = []
    for i in range(17):
        a = math.pi + (i / 16 - 0.5) * 3.7
        root = c + Vector((math.sin(a) * 0.095, math.cos(a) * 0.1, 0.035)) * s
        out = Vector((math.sin(a), math.cos(a), 0))
        hairs.append(lock(f"hair{i}", [root, root + out * 0.045 + Vector((-0.01, 0, -0.085)), root + out * 0.055 + Vector((-0.045, -0.02, -0.19)), root + out * 0.07 + Vector((-0.1 - 0.02 * math.sin(i * 2), -0.05, -0.27 - 0.03 * math.sin(i * 1.7)))], 0.045, flat=0.55, segs=6, steps=4, side=Vector((out.y, -out.x, 0))))
    f.add(join(hairs, "hair"), lambda p, n: shade_srgb(blend_srgb(ASH, SILVER, ramp(-0.6, 0.4, n.z + 0.4 * n.y * -1)), 1.0), "satin", "head", edge=0.6)


def beard(f: Figure):
    """To his belt and past it, caught by the wind."""
    c = ORIGINS["head"] + Vector((0, 0.03, 0.125))
    s = 1.1
    hairs = []
    for row, (z, y, wide, long, count) in enumerate(((-0.045, 0.075, 0.1, 0.36, 9), (-0.08, 0.1, 0.085, 0.56, 8), (-0.08, 0.115, 0.06, 0.72, 6))):
        for i in range(count):
            x = (i / (count - 1) * 2 - 1) * wide
            root = c + Vector((x, y - 2.8 * x * x, z)) * s
            w = 0.016 * math.sin(i * 2.3 + row)
            hairs.append(lock(f"beard{row}{i}", [
                root, root + Vector((x * 0.25 + w, 0.055 + row * 0.014, -long * 0.25)), root + Vector((x * 0.1 - 0.025 - w, 0.08 + row * 0.02, -long * 0.5)),
                root + Vector((-x * 0.2 - 0.1 + w, 0.085 + row * 0.02, -long * 0.77)), root + Vector((-x * 0.4 - 0.2 * long / 0.6, 0.05 + row * 0.015, -long * (0.98 + 0.05 * math.sin(i * 1.9)))),
            ], 0.056, flat=0.55, segs=6, steps=5))
    for side in SIDES:
        hairs.append(lock("moustache", [c + Vector((side * 0.006, 0.14, -0.045)) * s, c + Vector((side * 0.06, 0.142, -0.07)) * s, c + Vector((side * 0.1, 0.12, -0.14)) * s, c + Vector((side * 0.115 - 0.02, 0.125, -0.24)) * s, c + Vector((side * 0.09 - 0.06, 0.13, -0.33)) * s], 0.034, flat=0.8, segs=7, steps=5))
    f.add(join(hairs, "beard"), lambda p, n: shade_srgb(blend_srgb(ASH, SILVER, ramp(-0.5, 0.45, n.z + 0.35 * n.y)), 1 + 0.05 * math.sin(p.x * 80)), "satin", "beard", edge=0.65)


def hat(f: Figure):
    o = ORIGINS["hat"]
    def crown(u, v):
        a = u * math.tau
        spine = _HAT[min(int(v * 40), 40)]
        x, y, z, r, lean = spine
        ruck = 1 + 0.09 * math.sin(a * 3 + v * 19) * v * (1 - v) * 3 + 0.05 * folds(a, 0.7 + v * 6, 6)
        across = Vector((math.cos(a), 0, 0)) + Vector((0, math.sin(a) * math.cos(lean), -math.sin(a) * math.sin(lean)))
        return o + Vector((x, y, z)) + across * r * ruck
    f.add(sheet("crown", crown, 34, 40, 0.012, closed=True), lambda p, n: shade_srgb(blend_srgb(NIGHT, INDIGO, 0.35 + 0.65 * ramp(-0.4, 0.8, n.z + 0.4 * n.x)), 1.0), "velvet", "hat", edge=0.6)
    def brim(u, v):
        a = u * math.tau
        r = 0.115 + 0.275 * v
        dip = 0.055 * math.sin(a * 2 + 0.7) * v**1.5 + 0.03 * math.sin(a * 5 + 2) * v**2 - 0.06 * v**2 + 0.05 * v**5
        return o + Vector((math.cos(a) * r * 1.05, math.sin(a) * r, 0.018 + dip))
    f.add(sheet("brim", brim, 52, 9, 0.016, closed=True), lambda p, n: shade_srgb(blend_srgb(NIGHT, INDIGO, ramp(-0.5, 0.6, n.z)), 1.0), "velvet", "hat", edge=0.5)
    f.add(rim("brim_rim", brim, 0.0105, edges="b", steps=56), GOLD, "metal", "hat")
    # A plum band with a gold buckle, a feather and a charm in it.
    f.add(sheet("ribbon", lambda u, v: crown(u, 0.045 + v * 0.075) + Vector((math.cos(u * math.tau), math.sin(u * math.tau), 0)) * 0.011, 34, 2, 0.01, closed=True), VIOLET, "velvet", "hat")
    f.add([rim("ribbon_rim", lambda u, v: crown(u, 0.045 + v * 0.075) + Vector((math.cos(u * math.tau), math.sin(u * math.tau), 0)) * 0.015, 0.0065, edges="tb", steps=34), star("star", lambda u, v: crown(u, v), 0.75, 0.083, 0.045, lift=0.026, points=6)], GOLD, "metal", "hat")
    quill = [(0.115, -0.02, 0.05), (0.18, -0.07, 0.17), (0.2, -0.17, 0.29), (0.155, -0.31, 0.36), (0.06, -0.43, 0.345)]
    spine = [o + Vector(p) for p in curve(quill, 6)]
    def feather(u, v):
        i = min(int(v * (len(spine) - 1)), len(spine) - 2)
        at = spine[i].lerp(spine[i + 1], v * (len(spine) - 1) - i)
        x = u * 2 - 1
        return at + Vector((x * 0.8, 0.12 * x, 0.35 * x - 0.35 * abs(x))) * 0.062 * math.sin(math.pi * (0.06 + 0.94 * v) ** 0.8) * (1 + 0.13 * math.sin(v * 38))
    f.add(sheet("feather", feather, 6, 22, 0.006), lambda p, n: blend_srgb(hex_to_srgb("#dff4ff"), hex_to_srgb("#49b6d8"), ramp(0.12, 0.36, p.z - o.z)), "velvet", "hat", edge=0.4)
    tip = Vector(_HAT[40][:3]) + o
    f.add(sweep("chain", [(*tip, 0.004), (*(tip + Vector((0.0, -0.01, -0.05))), 0.004)], segs=5), GOLD, "metal", "hat")
    f.add(star("charm", lambda u, v: tip + Vector(((u - 0.5) * 0.1, -0.012, -0.075 - (v - 0.5) * 0.1)), 0.5, 0.5, 0.036, lift=0.01), hex_to_srgb("#ffe48a"), "glow", "hat", edge=0)


def _hat_spine() -> list[tuple[float, ...]]:
    """The run of the hat's crown: where its middle is, how wide, and how far it's bent over."""
    points = [(0, 0, 0.0, 0.15, 0.0), (0.0, -0.004, 0.1, 0.132, 0.05), (0.012, -0.03, 0.25, 0.105, 0.25), (0.035, -0.085, 0.4, 0.083, 0.45), (0.03, -0.16, 0.52, 0.062, 0.85), (-0.02, -0.27, 0.575, 0.045, 1.5), (-0.085, -0.37, 0.54, 0.03, 2.1), (-0.12, -0.43, 0.46, 0.014, 2.5), (-0.125, -0.445, 0.42, 0.002, 2.6)]
    return curve(points, 5)


_HAT = _hat_spine()


def arms(f: Figure):
    for side, end in ((-1.0, "L"), (1.0, "R")):
        o = ORIGINS[f"upper{end}"]
        f.add(sweep("sleeve", [(*(o + Vector((0, 0, 0.03))), 0.075), (*(o - Vector((0, 0, 0.05))), 0.09), (*(o - Vector((0, 0, 0.17))), 0.085), (*(o - Vector((0, 0, UPPER + 0.02))), 0.08)], segs=16, section=lambda a, t: 1 + 0.07 * math.sin(a * 4 + t * 9)), graded(NIGHT, INDIGO, -0.3, 0.05), "velvet", f"upper{end}", edge=0.5)
        o = ORIGINS[f"fore{end}"]
        # A great bell of a sleeve, hanging from the forearm: away from the bend of the elbow is down.
        def bell(u, v):
            a = u * math.tau
            droop = max(0.0, -math.sin(a))
            r = 0.078 + 0.04 * v + 0.05 * v * v
            ruck = 1 + 0.16 * folds(a, 0.9 + side, 7) * v
            return o + Vector((math.cos(a) * r * 0.92 * ruck, math.sin(a) * r * ruck - droop * (0.02 + 0.2 * v**1.5), 0.045 - 0.245 * v - 0.035 * droop * v))
        f.add(sheet("bell", bell, 32, 12, 0.012, closed=True), graded(NIGHT, INDIGO, -0.25, 0.05), "velvet", f"fore{end}", edge=0.55)
        f.add(rim("bell_rim", bell, 0.01, edges="b", steps=34), GOLD, "metal", f"fore{end}")
        f.add(sheet("bell_lining", lambda u, v: o + (bell(u, 0.62 + 0.36 * v) - o) * 0.95, 26, 4, 0.006, closed=True), VIOLET, "velvet", f"fore{end}")
        f.add(sweep("cuff", [(*(o - Vector((0, 0, 0.09))), 0.045), (*(o - Vector((0, 0, 0.2))), 0.04)], segs=12), SKY, "velvet", f"fore{end}")
        f.add(fist("fist", o - Vector((0, 0, FORE)), 1.02, -side), SKIN, "matte", f"fore{end}", edge=0.55)
        f.add(band("ring", o - Vector((0, 0, 0.196)), Vector((0, 0, 1)), 0.042, wide=0.009, thick=0.007), GOLD, "metal", f"fore{end}")


def staff(f: Figure):
    """A root pulled up and polished by his hands, its fingers closed about where the crystal hangs."""
    o = ORIGINS["staff"]
    knots = [(0.02, 0.0, -1.0, 0.021), (-0.012, 0.01, -0.72, 0.024), (0.014, -0.008, -0.42, 0.026), (-0.006, 0.0, -0.1, 0.024), (0.004, 0.004, 0.12, 0.025), (0.018, 0.0, 0.4, 0.03), (-0.004, 0.0, 0.62, 0.036), (0.0, 0.0, 0.72, 0.045), (0, 0, 0.76, 0.03)]
    grain = lambda a, t: 1 + 0.1 * math.sin(a * 3 + t * 21) + 0.05 * math.sin(a * 5 - t * 33)
    limbs = [sweep("stem", [(o.x + x, o.y + y, o.z + z, r) for x, y, z, r in knots], segs=12, steps=6, section=grain)]
    for i in range(5):
        a = i / 5 * math.tau + 0.4
        way = Vector((math.cos(a), math.sin(a), 0))
        high = 1.0 + 0.09 * math.sin(i * 2.2)
        limbs.append(sweep("finger", [(*(o + Vector((0, 0, 0.7))), 0.024), (*(o + way * 0.085 + Vector((0, 0, 0.76))), 0.02), (*(o + way * 0.125 + Vector((0, 0, 0.88))), 0.016), (*(o + way * 0.085 + Vector((0, 0, high))), 0.011), (*(o + way * 0.02 + Vector((0.02, 0, high + 0.075))), 0.003)], segs=8, steps=5, section=grain))
    f.add(join(limbs, "root"), lambda p, n: shade_srgb(blend_srgb(DARK_WOOD, WOOD, 0.55 + 0.45 * math.sin(p.z * 30 + p.x * 80)), 1.05), "satin", "staff", edge=0.7)
    f.add([band("ring", o + Vector((x, 0, z)), Vector((0, 0, 1)), r, wide=0.014, thick=0.008) for x, z, r in ((0.004, 0.13, 0.027), (0.018, 0.42, 0.034), (-0.012, -0.7, 0.027))], GOLD, "metal", "staff")
    f.add(sweep("wrap", [(o.x - 0.002, o.y, o.z - 0.09, 0.027), (o.x + 0.002, o.y, o.z + 0.1, 0.029)], segs=10, steps=16, section=lambda a, t: 1 + 0.07 * math.sin(t * 60)), OXBLOOD, "satin", "staff")
    f.add(sweep("ribbon", [(o.x + 0.018, o.y - 0.03, o.z + 0.42, 0.018, 0.003), (o.x - 0.03, o.y - 0.1, o.z + 0.36, 0.022, 0.003), (o.x - 0.05, o.y - 0.17, o.z + 0.22, 0.022, 0.003), (o.x - 0.12, o.y - 0.24, o.z + 0.12, 0.016, 0.003)], segs=5, side=Vector((0, 0, 1))), VIOLET, "velvet", "staff")


if __name__ == "__main__":
    figure = Figure("wizard", ORIGINS)
    for sculpt in (body, robe, head, beard, hat, arms, staff):
        sculpt(figure)
    figure.pack(budget=27000)
