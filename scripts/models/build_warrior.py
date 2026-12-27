"""
Sculpts the warrior: a knight-captain in fluted plate, striding off with her
weight thrown forward, a great crimson crest streaming from her helm and a
torn cloak slung from one shoulder, so that the armour shows beside it.

Exports to src/lobby/diorama/meshes/warrior.json. Rig parts: body, head,
crest, cape, upperL/R and foreL/R (hanging straight down from their joints),
sword (hilt at its origin, point up) and shield (facing forward).
"""

import math
import os
import sys

import bpy  # noqa: F401 -- mathutils comes with it
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from anatomy import band, boot, fist
from export_diorama import blend_srgb, hex_to_srgb, shade_srgb
from sculpt import (
    SIDES, Figure, add_box, add_ellipsoid, add_ring, add_sweep, bevelled, facing, folds, graded, hoop, join, lock, ramp,
     rim, shape, sheet, sweep, turn,
)

STEEL = hex_to_srgb("#a9b4c8")
DARK_STEEL = hex_to_srgb("#5b6478")
MAIL = hex_to_srgb("#565f72")
GOLD = hex_to_srgb("#e2ad3f")
CRIMSON = hex_to_srgb("#b3202a")
WINE = hex_to_srgb("#560f22")
CREAM = hex_to_srgb("#eadfc8")
LEATHER = hex_to_srgb("#5a3822")
DARK_LEATHER = hex_to_srgb("#33201a")
CLOTH = hex_to_srgb("#3a2f3c")
SHADOW = hex_to_srgb("#0d0d13")
EMBER = hex_to_srgb("#ffbe5c")

ORIGINS = {
    "head": Vector((0, 0.03, 1.56)), "crest": Vector((0, 0.03, 1.82)), "cape": Vector((0, -0.03, 1.5)),
    "upperL": Vector((-4, 0, 0)), "foreL": Vector((-5, 0, 0)), "upperR": Vector((4, 0, 0)), "foreR": Vector((5, 0, 0)),
    "sword": Vector((7, 0, 0)), "shield": Vector((9, 0, 0)),
}
UPPER, FORE = 0.29, 0.27


def steel(p: Vector, n: Vector):
    """Blued plate, brighter towards the top of each curve."""
    return shade_srgb(blend_srgb(DARK_STEEL, STEEL, ramp(-0.7, 0.55, n.z)), 1 + 0.05 * math.sin(p.z * 31 + p.x * 17))


def legs(f: Figure):
    # A long stride: the left leg well forward, the right heel coming up.
    for side, hip, knee, ankle, foot, yaw, heel in (
        (-1, (-0.105, 0.02, 0.97), (-0.175, 0.25, 0.56), (-0.2, 0.24, 0.12), (-0.205, 0.245, 0), 0.25, 0.0),
        (1, (0.105, -0.01, 0.97), (0.185, 0.0, 0.52), (0.225, -0.285, 0.21), (0.232, -0.29, 0.0), -0.42, 0.5),
    ):
        hip, knee, ankle, foot = (Vector(v) for v in (hip, knee, ankle, foot))
        f.add(sweep("thigh", [(*hip, 0.105), (*hip.lerp(knee, 0.4), 0.1), (*knee, 0.066), (*knee.lerp(ankle, 0.35), 0.07), (*ankle, 0.045)], segs=14), CLOTH)
        thigh, shin = (knee - hip).normalized(), (ankle - knee).normalized()
        out = Vector((side * 0.35, 1, 0)).normalized()
        cuisse = [(*hip.lerp(knee, 0.3), 0.108), (*hip.lerp(knee, 0.6), 0.1), (*hip.lerp(knee, 0.88), 0.08)]
        f.add(sweep("cuisse", [(p[0] + out.x * 0.012, p[1] + out.y * 0.012, *p[2:]) for p in cuisse], segs=16), steel, "metal")
        calf = [(*knee.lerp(ankle, 0.14), 0.077), (*knee.lerp(ankle, 0.4), 0.084), (*knee.lerp(ankle, 0.75), 0.064), (*knee.lerp(ankle, 1.0), 0.06)]
        f.add(sweep("greave", calf, segs=16, section=lambda a, t: 1 + 0.05 * math.cos(a * 2) ** 8), steel, "metal")
        f.add([band("greave_rim", knee.lerp(ankle, 0.15), shin, 0.079, wide=0.009, thick=0.008), band("cuisse_rim", hip.lerp(knee, 0.86), thigh, 0.087, wide=0.009, thick=0.008)], GOLD, "metal")
        cap = knee + out * 0.028
        f.add(shape("poleyn", lambda bm: (
            add_ellipsoid(bm, cap, (0.078, 0.074, 0.092), 14, 10), add_ellipsoid(bm, cap + out * 0.05, (0.026, 0.036, 0.062), 10, 8),
            add_ellipsoid(bm, knee + Vector((side * 0.078, -0.005, 0.005)), (0.014, 0.062, 0.075), 12, 8),
        )), steel, "metal")
        # The sabaton: overlapping plates down a pointed foot.
        pivot = foot + turn(z=yaw) @ Vector((0, 0.13, 0.03))
        place = Matrix.Translation(pivot) @ turn(z=yaw) @ turn(x=-heel) @ Matrix.Translation((0, -0.13, -0.03))
        spin = place.to_3x3().to_4x4()
        f.add(shape("sabaton", lambda bm: [
            add_ellipsoid(bm, place @ Vector((0, y, 0.052 - i * 0.004)), (0.066 - i * 0.004, 0.056, 0.058 - i * 0.006), 14, 8, spin)
            for i, y in enumerate((-0.02, 0.045, 0.1, 0.15, 0.195))
        ]), steel, "metal")
        f.add(sweep("ankle", [(*(ankle + shin * -0.06), 0.069), (*(ankle + shin * 0.0), 0.062), (*(place @ Vector((0, 0.0, 0.085))), 0.062), (*(place @ Vector((0, 0.01, 0.05))), 0.06)], segs=14), steel, "metal", edge=0.4)
        f.add(bevelled(shape("sole", lambda bm: add_box(bm, place @ Vector((0, 0.08, 0.009)), (0.108, 0.3, 0.02), spin)), 0.01, 2), DARK_LEATHER)


def torso(f: Figure):
    f.add(sweep("trunk", [(0, 0.0, 0.9, 0.17, 0.14), (0, 0.0, 1.05, 0.155, 0.128), (0, 0.02, 1.3, 0.21, 0.16), (0, 0.02, 1.46, 0.17, 0.12), (0, 0.03, 1.56, 0.075, 0.075), (0, 0.03, 1.64, 0.07, 0.07)], segs=20), MAIL, "metal")
    # Breast and back plates, drawn to a keel in front and fluted behind.
    front = lambda a, v: 1 + 0.07 * math.exp(-((a / 0.16) ** 2)) + 0.012 * math.cos(a * 14)
    back = lambda a, v: 1 + 0.018 * math.cos(a * 13) * ramp(0.05, 0.4, v)
    chest = hoop([(1.5, 0.14, 0.12, 0.02), (1.42, 0.235, 0.185, 0.02), (1.28, 0.247, 0.2, 0.025), (1.12, 0.176, 0.148, 0.01), (1.03, 0.2, 0.165, 0)], (-1.62, 1.62), front)
    spine = hoop([(1.52, 0.14, 0.12, 0.01), (1.42, 0.24, 0.182, 0.0), (1.26, 0.238, 0.183, 0.0), (1.12, 0.172, 0.142, 0.0), (1.03, 0.203, 0.166, 0)], (math.pi - 1.6, math.pi + 1.6), back)
    f.add([sheet("breast", chest, 40, 16, 0.016), sheet("backplate", spine, 44, 16, 0.016)], steel, "metal", edge=0.4)
    f.add([rim("breast_rim", chest, 0.0085, edges="tb"), rim("back_rim", spine, 0.0085, edges="tb")], GOLD, "metal")
    # The sun she rides under, in gold on her breast.
    for i in range(16):
        a = i / 16 * math.tau
        long = 0.1 if i % 2 == 0 else 0.07
        on = lambda r: chest(0.5 + math.cos(a) * r / 0.8, 0.43 - math.sin(a) * r / 0.5) + Vector((0, 0.01, 0))
        f.add(sweep("ray", [(*on(0.045), 0.009, 0.005), (*on(long * 0.7), 0.006, 0.004), (*on(long), 0.001, 0.002)], segs=5, steps=2), GOLD, "metal")
    f.add(shape("sun", lambda bm: add_ellipsoid(bm, chest(0.5, 0.43) + Vector((0, 0.004, 0)), (0.036, 0.016, 0.036), 16, 8)), GOLD, "metal")
    # A gorget standing up round the neck.
    collar = hoop([(1.61, 0.112, 0.108, 0.03), (1.55, 0.1, 0.098, 0.03), (1.49, 0.135, 0.118, 0.025)])
    f.add(sheet("gorget", collar, 28, 6, 0.012, closed=True), steel, "metal")
    f.add(rim("gorget_rim", lambda u, v: collar(u, v), 0.009, edges="t"), GOLD, "metal")
    # The skirt: cloth below, and flaring lames over the hips.
    def skirt(u, v):
        a = (u * 2 - 1) * math.pi
        flare = 0.2 + 0.13 * v ** 0.8 + 0.055 * v * folds(a, 1.7, 9)
        drift = Vector((-0.05, -0.1, 0)) * v * v
        return Vector((math.sin(a) * flare, math.cos(a) * flare * 0.84, 1.0 - 0.4 * v - 0.05 * v * math.cos(a * 2))) + drift
    f.add(sheet("skirt", skirt, 60, 12, 0.012, closed=True), graded(WINE, CRIMSON, 0.55, 1.0), "velvet", edge=0.5)
    f.add(sheet("hem", lambda u, v: skirt(u, 0.88 + 0.1 * v) + (skirt(u, 0.9) - Vector((0, 0, 0.64))).normalized() * 0.006, 60, 1, 0.016, closed=True), GOLD, "metal", edge=0.4)
    for i in range(3):
        z = 1.04 - i * 0.052
        for middle in (0.0, math.pi):
            lame = hoop([(z + 0.03, 0.2 + i * 0.018, 0.163 + i * 0.016, 0), (z - 0.04, 0.226 + i * 0.022, 0.188 + i * 0.02, 0)], (middle - 1.34, middle + 1.34))
            f.add(sheet("fauld", lame, 26, 3, 0.012), steel, "metal", edge=0.35)
            if i == 2:
                f.add(rim("fauld_rim", lame, 0.007, edges="b"), GOLD, "metal")
    for side in SIDES:
        # Tassets over the thighs.
        spot = Matrix.Translation((side * 0.145, 0.165, 0.87)) @ turn(x=-0.2, z=-side * 0.62)
        plate = lambda u, v, spot=spot: spot @ Vector(((u - 0.5) * (0.16 - 0.05 * v * v), 0.02 * math.cos((u - 0.5) * 3) , -0.2 * v - 0.03 * v * math.cos((u - 0.5) * math.pi)))
        f.add(sheet("tasset", plate, 8, 8, 0.013), steel, "metal", edge=0.35)
        f.add(rim("tasset_rim", plate, 0.0065, edges="blr"), GOLD, "metal")
    # A sword belt hung low on one hip, and a pouch.
    f.add(sweep("belt", [(math.sin(a) * 0.236, math.cos(a) * 0.197, 0.985 + 0.05 * math.sin(a), 0.021, 0.008) for a in (i / 24 * math.tau for i in range(25))], segs=8, steps=2, side=Vector((0, 0, 1))), LEATHER, "satin")
    f.add(bevelled(shape("pouch", lambda bm: (add_box(bm, Vector((0.225, -0.115, 0.93)), (0.1, 0.055, 0.105), turn(z=-1.05)), add_box(bm, Vector((0.235, -0.12, 0.965)), (0.108, 0.062, 0.05), turn(z=-1.05)))), 0.014, 2), LEATHER, "satin")
    f.add(shape("studs", lambda bm: (add_ellipsoid(bm, Vector((0.262, -0.135, 0.945)), (0.011,) * 3, 8, 6), add_ring(bm, Vector((0, 0.206, 0.985)), 0.034, 0.009, 16, 6, turn(x=math.pi / 2)))), GOLD, "metal")


def pauldrons(f: Figure):
    """The right shoulder's great layered pauldron, and a plainer one the cloak hides."""
    for side, grand in ((1.0, 1.22), (-1.0, 0.94)):
        root = Matrix.Translation((side * 0.245, 0.0, 1.415)) @ turn(y=side * 0.42) @ Matrix.Scale(grand, 4)
        for i in range(4):
            drop = i * 0.055
            grow = 1.0 - i * 0.055
            lame = lambda u, v, drop=drop, grow=grow: root @ Vector((
                side * (0.02 + math.cos((u - 0.5) * 2.5) * 0.15 * grow * math.sin(0.35 + v * 1.2) + drop * 0.32),
                math.sin((u - 0.5) * 2.7) * 0.165 * grow * math.sin(0.45 + v * 1.12),
                0.115 * math.cos(0.1 + v * 1.45) - drop - 0.015 * math.cos((u - 0.5) * 9),
            ))
            f.add(sheet("lame", lame, 22, 7, 0.014), steel, "metal", edge=0.45)
            if i in (0, 3):
                f.add(rim("lame_rim", lame, 0.0085 * grand, edges="b"), GOLD, "metal")
        if side > 0:
            # A standing guard, swept up beside the neck.
            guard = lambda u, v: root @ Vector((-0.03 + 0.03 * v + 0.05 * math.cos((u - 0.5) * 2.6), math.sin((u - 0.5) * 2.6) * 0.135, 0.085 + 0.125 * v * max(0.0, math.cos((u - 0.5) * 2.2)) ** 0.7))
            f.add(sheet("guard", guard, 18, 6, 0.013), steel, "metal", edge=0.4)
            f.add(rim("guard_rim", guard, 0.0085, edges="b"), GOLD, "metal")
            f.add(shape("boss", lambda bm: (add_ellipsoid(bm, root @ Vector((0.125, 0, 0.075)), (0.036, 0.036, 0.036), 12, 8), add_ring(bm, root @ Vector((0.115, 0, 0.07)), 0.046, 0.008, 16, 6, turn(y=0.95)))), GOLD, "metal")


def helm(f: Figure):
    c = Vector((0, 0.035, 1.71))
    def bowl(u, v):
        a = (u * 2 - 1) * math.pi
        e = 1.5 - v * 2.35
        keel = 1 + 0.035 * math.exp(-((math.sin(a) / 0.14) ** 2))
        flare = 1 + 0.32 * ramp(0.72, 1.0, v) * ramp(0.1, -0.7, math.cos(a))
        r = math.cos(e) * keel * flare if e > 0 else keel * flare * (1 - 0.08 * -e)
        return c + Vector((math.sin(a) * 0.125 * r, math.cos(a) * 0.15 * r - 0.03 * ramp(0.72, 1.0, v) * ramp(0.1, -0.7, math.cos(a)), 0.158 * math.sin(e) if e > 0 else e * 0.165))
    f.add(sheet("bowl", bowl, 44, 20, 0.012, closed=True), steel, "metal", "head", edge=0.4)
    f.add(rim("bowl_rim", bowl, 0.0085, edges="b", steps=40), GOLD, "metal", "head")
    # A visor drawn to a beak, with one dark sight across it.
    visor = lambda u, v: c + Vector((math.sin((u - 0.5) * 2.7) * 0.136, math.cos((u - 0.5) * 2.7) * 0.158 + 0.05 * math.exp(-(((u - 0.5) / 0.14) ** 2)) * (0.35 + math.sin(v * math.pi) * 0.8), 0.065 - v * 0.19))
    f.add(sheet("visor", visor, 26, 10, 0.012), steel, "metal", "head", edge=0.45)
    f.add(rim("visor_rim", visor, 0.0065, edges="tb"), GOLD, "metal", "head")
    f.add(sheet("sight", lambda u, v: visor(0.12 + u * 0.76, 0.2 + v * 0.1) + Vector((0, 0.007, 0)), 20, 1, 0.006), SHADOW, "matte", "head", edge=0)
    f.add([sheet("breath", lambda u, v, s=s, k=k: visor(0.5 + s * (0.1 + k * 0.045), 0.52 + v * 0.26) + Vector((s * u * 0.007, 0.0075, 0)), 1, 2, 0.004) for s in SIDES for k in range(3)], SHADOW, "matte", "head", edge=0)
    f.add([shape("eyes", lambda bm, s=s: add_ellipsoid(bm, visor(0.5 + s * 0.13, 0.25) + Vector((0, 0.008, 0)), (0.013, 0.007, 0.0065), 8, 6)) for s in SIDES], EMBER, "glow", "head", edge=0)
    f.add(shape("hinges", lambda bm: [add_ellipsoid(bm, c + Vector((s * 0.139, 0.02, 0.03)), (0.014, 0.026, 0.026), 12, 8) for s in SIDES]), GOLD, "metal", "head")
    # A gold comb, from which the crest grows.
    f.add(sweep("comb", [(0, 0.17, 1.8, 0.012, 0.02), (0, 0.11, 1.86, 0.017, 0.026), (0, 0.02, 1.885, 0.018, 0.028), (0, -0.075, 1.85, 0.016, 0.024), (0, -0.115, 1.78, 0.01, 0.014)], segs=8), GOLD, "metal", "head")


def crest(f: Figure):
    """Horsehair in a high mane, blown back in a long tail."""
    hairs = []
    for i in range(15):
        t = i / 14
        for lane in (-1, 0, 1):
            root = Vector((lane * 0.012, 0.15 - 0.25 * t, 1.845 + 0.045 * math.sin(math.pi * (0.25 + t * 0.6)) - 0.05 * t))
            rise = 0.15 * math.sin(math.pi * (0.32 + t * 0.5)) + 0.012 * math.sin(i * 2.4 + lane)
            reach = 0.17 + 0.42 * t**0.7
            sway = lane * 0.028 + 0.012 * math.sin(i * 1.9 + lane * 2)
            hairs.append(lock(f"hair{i}{lane}", [
                root, root + Vector((sway * 0.6 - 0.005, -0.03, rise * 0.75)), root + Vector((sway - 0.05 * t, -reach * 0.42, rise * 1.05)),
                root + Vector((sway * 1.3 - 0.13 * t, -reach * 0.82, rise * 0.45 - 0.07 * t)), root + Vector((sway * 1.5 - 0.24 * t, -reach * 1.2, rise * 0.1 - 0.26 * t + 0.03 * math.sin(i * 3.1))),
            ], 0.034, flat=0.62, segs=6, steps=4))
    f.add(join(hairs, "mane"), lambda p, n: shade_srgb(blend_srgb(WINE, CRIMSON, ramp(1.72, 1.92, p.z + n.z * 0.08)), 1.12), "velvet", "crest", edge=0.5)


def cape(f: Figure):
    """Slung over the left shoulder, streaming off to that side, its hem torn."""
    def cloth(u, v):
        a = math.pi + 1.72 - u * 2.6
        x, y = math.sin(a), math.cos(a)
        loose = v**1.25
        spread = 1 + 0.62 * loose
        ruck = folds(a + v * 0.35, 0.6, 11) * (0.012 + 0.085 * loose)
        wind = Vector((-0.34 * v**1.7 - 0.07 * math.sin(v * 5.2) * v, -0.24 * v**1.5 + 0.05 * math.sin(v * 6.0 + u * 3) * v, 0))
        long = 0.98 + 0.2 * math.sin(u * 2.6 + 0.4)
        tear = v**14 * (0.085 * abs(math.sin(u * 23 + 1)) ** 0.6 + 0.05 * math.sin(u * 61))
        height = 1.475 - 0.055 * (abs(a - math.pi) / 1.72) ** 2 + 0.035 * math.exp(-(((u - 0.12) / 0.16) ** 2))
        return Vector((x * (0.262 * spread + ruck), y * (0.185 * spread + ruck) - 0.03, height - v * long + tear * long)) + wind
    f.add(
        sheet("cloth", cloth, 70, 34, 0.012),
        lambda p, n: shade_srgb(blend_srgb(WINE, CRIMSON, ramp(0.35, 1.35, p.z + 0.12 * n.x)), 1.0), "velvet", "cape", edge=0.55,
    )
    # Its border, laid on just inside the hem.
    for low, high, colour, finish in ((0.845, 0.885, GOLD, "metal"), (0.9, 0.912, GOLD, "metal")):
        for way in (-1, 1):
            f.add(sheet("border", lambda u, v: cloth(u, low + (high - low) * v) + facing(cloth, u, low) * 0.011 * way, 70, 1, 0.005), colour, finish, "cape", edge=0.3)
    # Rolled about the neck, and pinned at the right breast with a great brooch.
    roll = [(0.2, 0.13, 1.43, 0.034), (0.13, 0.03, 1.5, 0.05), (0.1, -0.1, 1.53, 0.058), (-0.05, -0.135, 1.54, 0.064), (-0.2, -0.07, 1.515, 0.064), (-0.22, 0.06, 1.485, 0.058), (-0.1, 0.17, 1.44, 0.052), (0.06, 0.215, 1.4, 0.044), (0.2, 0.15, 1.4, 0.034)]
    f.add(sweep("roll", roll, segs=14, section=lambda a, t: 1 + 0.15 * math.sin(a * 4 + t * 17)), graded(WINE, CRIMSON, 1.36, 1.56), "velvet", "cape", edge=0.5)
    f.add(shape("brooch", lambda bm: (add_ellipsoid(bm, Vector((0.17, 0.2, 1.4)), (0.05, 0.02, 0.05), 16, 8), add_ring(bm, Vector((0.17, 0.212, 1.4)), 0.045, 0.01, 18, 6, turn(x=math.pi / 2)))), GOLD, "metal", "cape")


def arms(f: Figure):
    for side, end in ((-1.0, "L"), (1.0, "R")):
        o = ORIGINS[f"upper{end}"]
        f.add(sweep("sleeve", [(*(o + Vector((0, 0, 0.02))), 0.07), (*(o - Vector((0, 0, 0.1))), 0.078), (*(o - Vector((0, 0, 0.2))), 0.066), (*(o - Vector((0, 0, UPPER))), 0.058)], segs=14), MAIL, "metal", f"upper{end}")
        f.add(sweep("rerebrace", [(*(o - Vector((0, 0, 0.09))), 0.082), (*(o - Vector((0, 0, 0.15))), 0.085), (*(o - Vector((0, 0, 0.225))), 0.072)], segs=16), steel, "metal", f"upper{end}")
        f.add(band("arm_rim", o - Vector((0, 0, 0.222)), Vector((0, 0, 1)), 0.074, wide=0.008, thick=0.007), GOLD, "metal", f"upper{end}")
        o = ORIGINS[f"fore{end}"]
        f.add(shape("couter", lambda bm: (add_ellipsoid(bm, o - Vector((0, 0.012, 0)), (0.068, 0.072, 0.07), 14, 10), add_ellipsoid(bm, o - Vector((0, 0.06, 0)), (0.028, 0.034, 0.04), 10, 8), add_ellipsoid(bm, o + Vector((side * 0.062, 0, 0)), (0.012, 0.06, 0.066), 12, 8))), steel, "metal", f"fore{end}")
        down = lambda d: (o.x, o.y, o.z - d)
        f.add(sweep("vambrace", [(*down(0.05), 0.058), (*down(0.1), 0.064), (*down(0.17), 0.052), (*down(0.195), 0.05), (*down(0.12), 0.06)][:4], segs=16, section=lambda a, t: 1 + 0.04 * math.cos(a * 5)), steel, "metal", f"fore{end}")
        f.add(sweep("gauntlet", [(*down(0.125), 0.088), (*down(0.15), 0.077), (*down(0.2), 0.056), (*down(0.215), 0.05)], segs=18, section=lambda a, t: 1 + 0.03 * math.cos(a * 6)), steel, "metal", f"fore{end}", edge=0.4)
        f.add(band("cuff_rim", o - Vector((0, 0, 0.125)), Vector((0, 0, 1)), 0.088, wide=0.007, thick=0.007), GOLD, "metal", f"fore{end}")
        f.add(fist("fist", o - Vector((0, 0, FORE)), 1.05, -side), DARK_STEEL, "metal", f"fore{end}", edge=0.5)


def sword(f: Figure):
    o = ORIGINS["sword"]
    long = 0.98
    def blade(bm):
        rows = []
        for i in range(15):
            t = i / 14
            w = 0.041 * (1 - 0.32 * t) * (1 if t < 0.86 else max(0.0, 1 - ((t - 0.86) / 0.14)) ** 0.8)
            z = o.z + 0.1 + long * t
            rows.append([bm.verts.new((o.x + x * w, o.y + y, z)) for x, y in ((-1, 0), (-0.36, 0.0085), (-0.12, 0.0045), (0.12, 0.0045), (0.36, 0.0085), (1, 0), (0.36, -0.0085), (0.12, -0.0045), (-0.12, -0.0045), (-0.36, -0.0085))])
        for one, other in zip(rows, rows[1:]):
            for j in range(10):
                bm.faces.new((one[j], one[(j + 1) % 10], other[(j + 1) % 10], other[j]))
        bm.faces.new(rows[0]); bm.faces.new(list(reversed(rows[-1])))
    f.add(shape("blade", blade), lambda p, n: hex_to_srgb("#e6edf8") if abs(p.x - o.x) > 0.013 else hex_to_srgb("#8d99b0"), "metal", "sword", edge=0, flat=20)
    f.add(sweep("guard", [(o.x - 0.185, o.y, o.z + 0.125, 0.012), (o.x - 0.12, o.y, o.z + 0.09, 0.017), (o.x, o.y, o.z + 0.085, 0.023), (o.x + 0.12, o.y, o.z + 0.09, 0.017), (o.x + 0.185, o.y, o.z + 0.125, 0.012)], segs=8), GOLD, "metal", "sword")
    f.add(shape("mounts", lambda bm: (add_ellipsoid(bm, o + Vector((0, 0, -0.145)), (0.036, 0.024, 0.036), 14, 10), *[add_ellipsoid(bm, o + Vector((s * 0.187, 0, 0.128)), (0.019, 0.016, 0.019), 10, 8) for s in SIDES], add_ring(bm, o + Vector((0, 0, 0.066)), 0.02, 0.006, 12, 6))), GOLD, "metal", "sword")
    f.add(sweep("grip", [(*(o + Vector((0, 0, -0.12))), 0.018), (*(o + Vector((0, 0, -0.03))), 0.023), (*(o + Vector((0, 0, 0.075))), 0.019)], segs=10, steps=9, section=lambda a, t: 1 + 0.09 * math.sin(t * 62)), DARK_LEATHER, "satin", "sword")
    f.add(shape("jewel", lambda bm: [add_ellipsoid(bm, o + Vector((0, s * 0.022, 0.086)), (0.015, 0.008, 0.015), 8, 6) for s in SIDES]), hex_to_srgb("#ff3b30"), "glow", "sword", edge=0)


def shield(f: Figure):
    """A heater: crimson and cream quarters under a gold sun, its edges knocked about."""
    o = ORIGINS["shield"]
    def board(u, v):
        x = u * 2 - 1
        half = 0.25 * (1 if v < 0.42 else max(0.0, math.cos((v - 0.42) / 0.58 * math.pi / 2)) ** 0.62)
        return o + Vector((x * half, 0.03 + 0.075 * (1 - x * x) - 0.03 * v, 0.29 - 0.035 * (1 - x * x) * (1 - v) * -1 - v * 0.7))
    def field(p, n):
        q = p - o
        left, top = q.x < 0, q.z > 0.02
        colour = CRIMSON if left == top else CREAM
        return shade_srgb(colour, 0.9 + 0.12 * math.sin(q.x * 60 + math.sin(q.z * 40)))
    f.add(sheet("board", board, 26, 28, 0.02), lambda p, n: field(p, n) if n.y > 0.0 else LEATHER, "satin", "shield", edge=0.2)
    f.add(rim("shield_rim", board, 0.0135, edges="tlr", steps=24), GOLD, "metal", "shield")
    centre = board(0.5, 0.38) + Vector((0, 0.014, 0))
    def sun(bm):
        add_ellipsoid(bm, centre, (0.062, 0.032, 0.062), 18, 10)
        for i in range(12):
            a = i / 12 * math.tau
            way = Vector((math.cos(a), 0, math.sin(a)))
            long = 0.135 if i % 2 == 0 else 0.1
            bend = Vector((0, -0.5 * abs(way.x) * long * abs(way.x), 0))
            add_sweep(bm, [(*(centre + way * 0.055), 0.017, 0.008), (*(centre + way * long * 0.75 + bend * 0.6), 0.013, 0.007), (*(centre + way * long + bend), 0.002, 0.003)], segs=6, steps=2, side=Vector((-way.z, 0, way.x)))
    f.add(shape("sun", sun), GOLD, "metal", "shield")
    f.add(shape("rivets", lambda bm: [add_ellipsoid(bm, board(u, v) + Vector((0, 0.012, 0)), (0.0095, 0.008, 0.0095), 8, 6) for u, v in ((0.09, 0.07), (0.5, 0.05), (0.91, 0.07), (0.08, 0.4), (0.92, 0.4), (0.12, 0.68), (0.88, 0.68), (0.5, 0.92))]), GOLD, "metal", "shield")
    f.add(sweep("strap", [(o.x - 0.09, o.y + 0.07, o.z + 0.0, 0.022, 0.006), (o.x, o.y - 0.0, o.z, 0.022, 0.006), (o.x + 0.09, o.y + 0.07, o.z, 0.022, 0.006)], segs=6, side=Vector((0, 0, 1))), DARK_LEATHER, "satin", "shield")


if __name__ == "__main__":
    figure = Figure("warrior", ORIGINS)
    for sculpt in (legs, torso, pauldrons, helm, crest, cape, arms, sword, shield):
        sculpt(figure)
    figure.pack()
