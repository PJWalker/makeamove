"""
Sculpts the ranger: an elven scout caught mid-step, light on the ball of one
foot, a great golden tail of hair and a leaf-cut cloak flying out behind her.

Exports to src/lobby/diorama/meshes/ranger.json. Rig parts: body, head, hair,
cape, upperL/R and foreL/R (hanging straight down from their joints), bow
(held at its origin, facing forward), and its string at rest and drawn.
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
    SIDES, Figure, add_box, add_ellipsoid, add_ring, add_sweep, add_tube, bevelled, facing, folds, graded, hoop, join, lock,
    mottled, ramp, rim, shape, sheet, sweep, turn,
)

SKIN = hex_to_srgb("#edb894")
BLUSH = hex_to_srgb("#d1715c")
GOLDEN = hex_to_srgb("#f2c04a")
HONEY = hex_to_srgb("#9c6420")
LEAF = hex_to_srgb("#2f7d4c")
PINE = hex_to_srgb("#123f33")
LIME = hex_to_srgb("#9dbf56")
BARK = hex_to_srgb("#7a4a28")
DARK_BARK = hex_to_srgb("#43281a")
SUEDE = hex_to_srgb("#8d6a45")
HOSE = hex_to_srgb("#4c4a33")
LINEN = hex_to_srgb("#cdbd98")
BRONZE = hex_to_srgb("#cf9440")
YEW = hex_to_srgb("#8c4a24")
YEW_PALE = hex_to_srgb("#d9a25c")
WHITE = hex_to_srgb("#f4efe2")
SCARLET = hex_to_srgb("#c9372c")
CORD = hex_to_srgb("#efe4c8")

ORIGINS = {
    "head": Vector((0, 0.05, 1.5)), "hair": Vector((0, -0.05, 1.73)), "cape": Vector((0, -0.02, 1.46)),
    "upperL": Vector((-4, 0, 0)), "foreL": Vector((-5, 0, 0)), "upperR": Vector((4, 0, 0)), "foreR": Vector((5, 0, 0)),
    "bow": Vector((8, 0, 0)), "string": Vector((8, 0, 0)), "drawn": Vector((8, 0, 0)),
}
UPPER, FORE = 0.27, 0.25


def legs(f: Figure):
    # Stepping off: the left leg bent and forward, the right stretched out behind on its toes.
    for side, hip, knee, foot, yaw, heel in (
        (-1, (-0.085, 0.02, 0.93), (-0.135, 0.3, 0.6), (-0.15, 0.25, 0), 0.12, 0.0),
        (1, (0.085, -0.01, 0.93), (0.13, -0.03, 0.5), (0.165, -0.36, 0.0), -0.3, 0.72),
    ):
        hip, knee, foot = Vector(hip), Vector(knee), Vector(foot)
        back = 0.06 if heel else 0.0
        shin = foot + (Vector((0, -0.01, 0.3)) if not heel else Vector((-0.02, 0.13, 0.4)))
        f.add(sweep("leggings", [(*hip, 0.098, 0.102), (*hip.lerp(knee, 0.35), 0.092), (*hip.lerp(knee, 0.75), 0.068), (*knee, 0.057), (*knee.lerp(shin, 0.6), 0.058)], segs=16, section=lambda a, t: 1 + 0.02 * math.sin(a * 5 + t * 9)), mottled(HOSE, 0.2), edge=0.4)
        boot(f, foot, shin, yaw=yaw, size=0.98, leather=BARK, sole=DARK_BARK, cuff=SUEDE, heel=heel)
        # Knee-high wrappings up from the boot, and a knife strapped to one thigh.
        way = (knee - shin).normalized()
        f.add([band("wrap", shin.lerp(knee, 0.12 + i * 0.2) + Vector((0, back * 0, 0)), (way + Vector((0.3 * side * (-1) ** i, 0, 0))).normalized(), 0.066 - 0.001 * i, wide=0.014, thick=0.006) for i in range(4)], DARK_BARK, "satin")
        if side > 0:
            mid = hip.lerp(knee, 0.42)
            f.add([band("garter", hip.lerp(knee, t), (knee - hip).normalized(), 0.097 - 0.02 * t, wide=0.013, thick=0.006) for t in (0.28, 0.52)], DARK_BARK, "satin")
            tilt = turn(x=-0.1, y=-0.12)
            f.add(bevelled(shape("sheath", lambda bm: add_box(bm, mid + Vector((0.1, 0.01, -0.01)), (0.026, 0.05, 0.2), tilt)), 0.01, 2), BARK, "satin")
            f.add(shape("hilt", lambda bm: (add_tube(bm, mid + Vector((0.112, 0.0, 0.095)), mid + Vector((0.125, -0.008, 0.18)), 0.013, 0.015, 8), add_ellipsoid(bm, mid + Vector((0.127, -0.009, 0.188)), (0.02, 0.02, 0.014), 10, 6), add_box(bm, mid + Vector((0.111, 0, 0.094)), (0.026, 0.07, 0.013), tilt))), BRONZE, "metal")


def torso(f: Figure):
    f.add(sweep("trunk", [(0, 0, 0.86, 0.14, 0.12), (0, 0.0, 0.96, 0.15, 0.125), (0, 0.01, 1.08, 0.122, 0.105), (0, 0.03, 1.26, 0.158, 0.125), (0, 0.03, 1.4, 0.15, 0.105), (0, 0.04, 1.49, 0.058, 0.058), (0, 0.05, 1.56, 0.052, 0.054)], segs=20), graded(PINE, LEAF, 0.9, 1.35), "velvet")
    # A bodice of overlapping leather leaves.
    bodice = hoop([(1.41, 0.156, 0.118, 0.028), (1.28, 0.172, 0.142, 0.032), (1.17, 0.147, 0.124, 0.022), (1.07, 0.133, 0.115, 0.012), (0.98, 0.157, 0.134, 0.002)])
    f.add(sheet("bodice", bodice, 36, 14, 0.013, closed=True), mottled(BARK, 0.22), "satin", edge=0.4)
    f.add(rim("bodice_rim", bodice, 0.008, edges="tb", steps=34), BRONZE, "metal")
    leaves = []
    for row, v in enumerate((0.2, 0.42, 0.62, 0.8)):
        for i in range(14):
            u = ((i + 0.5 * (row % 2)) / 14) % 1.0
            at = bodice(u, v)
            out = Vector((at.x, at.y - 0.02, 0)).normalized()
            leaves.append(lock(f"leaf{row}{i}", [at + out * 0.006 + Vector((0, 0, 0.045)), at + out * 0.016, at + out * 0.013 - Vector((0, 0, 0.075))], 0.052, flat=0.2, segs=7, steps=4, side=Vector((-out.y, out.x, 0))))
    f.add(join(leaves, "leaves"), lambda p, n: shade_srgb(blend_srgb(DARK_BARK, BARK, 0.6 + 0.4 * math.sin(p.x * 50 + p.z * 90)), 1.15), "satin", edge=0.7)
    # Tunic tails, cut like leaves, flicked back by the stride.
    for i, (middle, wide, long) in enumerate(((0.0, 0.5, 0.3), (0.95, 0.52, 0.34), (-0.95, 0.52, 0.34), (1.95, 0.55, 0.42), (-1.95, 0.55, 0.42), (math.pi, 0.6, 0.48))):
        def tail(u, v, middle=middle, wide=wide, long=long):
            a = middle + (u - 0.5) * 2 * wide * (1 + 0.25 * v) * (1 - v**3.2)
            r = 1 + 0.75 * v
            return Vector((math.sin(a) * 0.152 * r, math.cos(a) * 0.128 * r - 0.16 * v * v + 0.012 * math.cos((u - 0.5) * 9) * v, 0.99 - long * v + 0.012 * (i % 2)))
        f.add(sheet("tail", tail, 12, 12, 0.012), graded(PINE, LEAF, 0.6, 0.95), "velvet", edge=0.5)
        f.add(rim("tail_rim", tail, 0.0058, edges="lr", steps=24), LIME, "velvet")
    f.add(sweep("belt", [(math.sin(a) * 0.168, math.cos(a) * 0.145, 1.0 - 0.03 * math.sin(a), 0.024, 0.009) for a in (i / 24 * math.tau for i in range(25))], segs=8, steps=1, side=Vector((0, 0, 1))), DARK_BARK, "satin")
    f.add(shape("buckle", lambda bm: (add_ring(bm, Vector((0, 0.158, 1.0)), 0.03, 0.008, 14, 6, turn(x=math.pi / 2)),)), BRONZE, "metal")
    f.add(bevelled(shape("pouches", lambda bm: [(add_box(bm, Vector((math.sin(a) * 0.185, math.cos(a) * 0.16, 0.945)), (0.085, 0.045, 0.09), turn(z=-a)), add_box(bm, Vector((math.sin(a) * 0.19, math.cos(a) * 0.165, 0.975)), (0.092, 0.052, 0.04), turn(z=-a))) for a in (-1.2, 2.2)]), 0.012, 2), SUEDE, "satin")
    f.add(sweep("baldric", [(-0.13, 0.12, 1.4, 0.019, 0.006), (0.0, 0.182, 1.24, 0.019, 0.006), (0.12, 0.13, 1.08, 0.019, 0.006), (0.165, 0.0, 1.03, 0.019, 0.006), (0.1, -0.12, 1.12, 0.019, 0.006), (-0.04, -0.135, 1.3, 0.019, 0.006), (-0.13, -0.05, 1.44, 0.019, 0.006), (-0.13, 0.12, 1.4, 0.019, 0.006)], segs=6, side=Vector((0, 0, 1))), DARK_BARK, "satin")


def quiver(f: Figure):
    """High on the right of her back, outside the cloak, its arrows splayed."""
    low, high = Vector((-0.03, -0.215, 1.02)), Vector((0.165, -0.2, 1.47))
    way = (high - low).normalized()
    f.add(sweep("quiver", [(*(low - way * 0.012), 0.03), (*low, 0.05), (*low.lerp(high, 0.5), 0.057), (*high, 0.072)], segs=18, section=lambda a, t: 1 + 0.02 * math.cos(a * 6)), lambda p, n: shade_srgb(BARK, 0.7 + 0.5 * ramp(1.0, 1.45, p.z)), "satin")
    f.add([band("collar", low.lerp(high, t), way, r, wide=w, thick=0.009) for t, r, w in ((0.03, 0.052, 0.014), (0.55, 0.06, 0.012), (0.985, 0.075, 0.018))], BRONZE, "metal")
    vine = [low.lerp(high, 0.1 + 0.8 * i / 20) for i in range(21)]
    f.add(sweep("vine", [(*(p + Vector((0.5, -0.86, 0)) * (0.058 + 0.004 * i / 20) + Vector((0.86, 0.5, 0)) * 0.02 * math.sin(i * 0.95)), 0.004) for i, p in enumerate(vine)], segs=5, steps=2), LIME, "matte")
    shafts, white, red = [], [], []
    for i in range(8):
        a = i * 2.4
        root = high + Vector((math.cos(a), math.sin(a), 0)) * 0.042 * math.sqrt((i + 0.5) / 8)
        aim = (way + Vector((math.cos(a) * 0.12, math.sin(a) * 0.1, 0))).normalized()
        tip = root + aim * (0.2 + 0.035 * math.sin(i * 2.7))
        shafts.append(shape("shaft", lambda bm: add_tube(bm, root - aim * 0.05, tip, 0.0055, 0.0055, 5)))
        for k in range(3):
            b = k / 3 * math.tau + i
            side = aim.cross(Vector((math.cos(b), math.sin(b), 0.2))).normalized()
            vane = sheet("vane", lambda u, v: tip - aim * (0.012 + 0.105 * v) + side * (0.006 + u * 0.026 * math.sin(min(1.0, 0.25 + v * 1.2) * 1.6)), 1, 4, 0.004)
            (red if k == 0 or i % 3 == 0 else white).append(vane)
    f.add(join(shafts, "shafts"), YEW_PALE, "satin")
    f.add(join(white, "white"), WHITE, "velvet")
    f.add(join(red, "red"), SCARLET, "velvet")


def head(f: Figure):
    c = ORIGINS["head"] + Vector((0, 0.015, 0.145))
    face(f, c, size=1.04, skin=SKIN, blush=BLUSH, brow=HONEY, iris=hex_to_srgb("#2f9e62"), nose=0.78, jaw=0.86, ears=0.085, heavy=0.8, mouth=hex_to_srgb("#c0574c"))
    crown = ORIGINS["hair"]
    hairs = [shape("cap", lambda bm: add_ellipsoid(bm, c + Vector((0, -0.024, 0.045)), (0.104, 0.115, 0.108), 18, 12))]
    # Drawn back from the brow on every side to the tie.
    for i in range(20):
        a = -2.35 + 4.7 * i / 19
        root = c + Vector((math.sin(a) * 0.098, math.cos(a) * 0.106 - 0.004, 0.066 - 0.075 * (abs(a) / 2.35) ** 1.3))
        over = c + Vector((math.sin(a) * 0.092, math.cos(a) * 0.07 - 0.05, 0.128 - 0.07 * (abs(a) / 2.35) ** 1.5))
        hairs.append(lock(f"drawn{i}", [root, over, crown + Vector((math.sin(a) * 0.02, 0.02, 0.0))], 0.036, flat=0.45, segs=6, steps=4, side=Vector((math.cos(a), -math.sin(a), 0))))
    # Two long locks left loose before the ears.
    for side in SIDES:
        hairs.append(lock("loose", [c + Vector((side * 0.05, 0.085, 0.105)), c + Vector((side * 0.1, 0.075, 0.03)), c + Vector((side * 0.108 + 0.0, 0.055, -0.08)), c + Vector((side * 0.1 - 0.04, 0.03, -0.2))], 0.026, flat=0.6, segs=6, steps=5))
    f.add(join(hairs, "hair"), lambda p, n: shade_srgb(blend_srgb(HONEY, GOLDEN, ramp(-0.5, 0.5, n.z)), 1.05), "satin", "head", edge=0.6)
    # A circlet with a green stone, and leaves at the tie.
    f.add(sweep("circlet", [(math.sin(a) * 0.107, c.y + math.cos(a) * 0.118 - 0.012, c.z + 0.062 + 0.012 * math.cos(a), 0.0055, 0.004) for a in (-1.7 + 3.4 * i / 16 for i in range(17))], segs=6, steps=1, side=Vector((0, 0, 1))), BRONZE, "metal", "head")
    f.add(shape("stone", lambda bm: add_ellipsoid(bm, c + Vector((0, 0.111, 0.076)), (0.009, 0.007, 0.013), 8, 6)), hex_to_srgb("#7dffb0"), "glow", "head", edge=0)


def hair(f: Figure):
    """A tail of hair bound high, streaming back and to the side in one great S."""
    o = ORIGINS["hair"]
    locks = []
    for i in range(22):
        a = i * 2.4
        r = math.sqrt((i + 0.5) / 22)
        dx, dz = math.cos(a) * r, math.sin(a) * r
        long = 1 + 0.18 * math.sin(i * 1.7)
        path = [
            o + Vector((dx * 0.02, 0.0, dz * 0.02)), o + Vector((dx * 0.045 + 0.005, -0.085, 0.05 + dz * 0.045)), o + Vector((dx * 0.075 - 0.02, -0.2 * long, 0.02 + dz * 0.07)),
            o + Vector((dx * 0.085 - 0.075, -0.33 * long, -0.1 * long + dz * 0.075)), o + Vector((dx * 0.075 - 0.11, -0.43 * long, -0.26 * long + dz * 0.06)), o + Vector((dx * 0.06 - 0.09, -0.545 * long, -0.4 * long + dz * 0.04)), o + Vector((dx * 0.05 - 0.02, -0.67 * long, -0.47 * long)),
        ]
        locks.append(lock(f"tail{i}", path, 0.045, flat=0.62, segs=6, steps=4))
    f.add(join(locks, "tail"), lambda p, n: shade_srgb(blend_srgb(HONEY, GOLDEN, 0.35 + 0.65 * ramp(-0.7, 0.7, n.z)), 1.02 + 0.1 * math.sin(p.x * 90 + p.z * 25)), "satin", "hair", edge=0.75)
    f.add([band("tie", o + Vector((0, -0.028, 0.02)), Vector((0, -1, 0.4)).normalized(), 0.035, wide=0.02, thick=0.009)], BRONZE, "metal", "hair")


def cape(f: Figure):
    """A cloak cut into two long leaves, flying."""
    def cloth(u, v):
        x = u * 2 - 1
        a = math.pi - x * 1.5
        loose = v**1.2
        spread = 1 + 0.5 * loose
        ruck = folds(a + v * 0.3, 1.9, 10) * (0.01 + 0.07 * loose)
        # Split up the back, each half drawn to its own point.
        half = 1 - (abs(abs(x) - 0.52) / 0.52)
        long = 0.5 + 0.66 * max(0.0, half) ** 0.62 + (0.09 if x < 0 else 0)
        wind = Vector((-0.24 * v**1.6 - 0.05 * math.sin(v * 5.5) * v + 0.07 * x * v * v, -0.42 * v**1.35 - 0.05 * math.sin(v * 6 + x * 2) * v, 0))
        return Vector((math.sin(a) * (0.19 * spread + ruck), math.cos(a) * (0.15 * spread + ruck) - 0.01, 1.44 - 0.035 * x * x - v * long)) + wind
    f.add(sheet("cloak", cloth, 76, 32, 0.011), lambda p, n: shade_srgb(blend_srgb(PINE, LEAF, ramp(0.45, 1.3, p.z + 0.1 * n.x)), 1.0), "velvet", "cape", edge=0.55)
    f.add(rim("hem", cloth, 0.0085, edges="b", steps=76), LIME, "velvet", "cape")
    # Veins, as on a leaf, down each half.
    veins = []
    for middle in (0.24, 0.76):
        for way in (-1, 1):
            veins.append(sweep("rib", [(*(cloth(middle, v) + facing(cloth, middle, v) * 0.009 * way), 0.0065 * (1 - 0.6 * v)) for v in (0.12 + 0.8 * i / 12 for i in range(13))], segs=5, steps=2))
            for k in range(5):
                for side in SIDES:
                    start = 0.3 + k * 0.12
                    points = [(middle + side * t * 0.13, start + t * 0.1) for t in (0, 0.5, 1)]
                    veins.append(sweep("vein", [(*(cloth(u, v) + facing(cloth, u, v) * 0.009 * way), 0.004 * (1.1 - i * 0.4)) for i, (u, v) in enumerate(points)], segs=4, steps=3))
    f.add(join(veins, "veins"), LIME, "velvet", "cape", edge=0.1)
    # Its hood, thrown back in soft folds about the neck.
    cowl = hoop([(1.53, 0.088, 0.085, 0.03), (1.525, 0.135, 0.125, 0.01), (1.475, 0.185, 0.17, -0.012), (1.42, 0.2, 0.178, -0.005)], shaped=lambda a, v: 1 + 0.1 * folds(a, 2.3, 7) + 0.16 * v * max(0.0, -math.cos(a)))
    f.add(sheet("cowl", cowl, 44, 12, 0.014, closed=True), graded(PINE, LEAF, 1.4, 1.52), "velvet", "cape", edge=0.55)
    hood = lambda u, v: Vector((math.sin((u - 0.5) * 2.5) * (0.125 - 0.035 * v), -0.115 - math.sin(v * math.pi * 0.72) * 0.13 * math.cos((u - 0.5) * 2.2), 1.53 - 0.21 * v + 0.028 * math.cos((u - 0.5) * 3)))
    f.add(sheet("hood", hood, 20, 12, 0.014), graded(PINE, LEAF, 1.3, 1.52), "velvet", "cape", edge=0.55)
    f.add(rim("hood_rim", hood, 0.0085, edges="t"), LIME, "velvet", "cape")
    f.add(shape("clasp", lambda bm: [add_sweep(bm, [(side * 0.004, 0.172, 1.445, 0.004, 0.007), (side * 0.028, 0.176, 1.455, 0.018, 0.007), (side * 0.06, 0.165, 1.475, 0.001, 0.003)], segs=6, side=Vector((0, 0, 1))) for side in SIDES]), BRONZE, "metal", "cape")


def arms(f: Figure):
    for side, end in ((-1.0, "L"), (1.0, "R")):
        o = ORIGINS[f"upper{end}"]
        down = lambda d: (o.x, o.y, o.z - d)
        f.add(sweep("sleeve", [(*down(-0.025), 0.052), (*down(0.02), 0.068), (*down(0.09), 0.064), (*down(0.18), 0.052), (*down(UPPER), 0.046)], segs=14, section=lambda a, t: 1 + 0.05 * math.sin(a * 4 + t * 16)), LINEN, "matte", f"upper{end}", edge=0.5)
        # One leaf-shaped shoulder guard, three deep.
        for i in range(3 if side < 0 else 1):
            guard = lambda u, v, i=i: o + Vector((side * (0.006 + math.cos((u - 0.5) * 2.4) * (0.082 - i * 0.004) * math.sin(0.45 + v * 1.1)), math.sin((u - 0.5) * 2.4) * 0.088 * (1 - v**3 * 0.8), 0.062 * math.cos(v * 1.5) - i * 0.045 - v * 0.055))
            f.add(sheet("guard", guard, 14, 9, 0.011), mottled(BARK, 0.2), "satin", f"upper{end}", edge=0.5)
            f.add(rim("guard_rim", guard, 0.0055, edges="b"), BRONZE, "metal", f"upper{end}")
        o = ORIGINS[f"fore{end}"]
        f.add(sweep("forearm", [(*down(-0.01), 0.047), (*down(0.05), 0.054), (*down(0.12), 0.047), (*down(0.215), 0.034)], segs=14, section=lambda a, t: 1 + 0.03 * math.sin(a * 4)), LINEN, "matte", f"fore{end}", edge=0.4)
        f.add(sweep("bracer", [(*down(0.055), 0.061), (*down(0.12), 0.055), (*down(0.205), 0.042)], segs=16, section=lambda a, t: 1 + 0.02 * math.cos(a * 6)), mottled(BARK, 0.2), "satin", f"fore{end}")
        f.add([band("tie", o - Vector((0, 0, d)), Vector((0, 0, 1)), r, wide=0.008, thick=0.006) for d, r in ((0.06, 0.063), (0.11, 0.057), (0.155, 0.051), (0.2, 0.045))], BRONZE if side < 0 else DARK_BARK, "metal" if side < 0 else "satin", f"fore{end}")
        f.add(fist("fist", o - Vector((0, 0, FORE)), 0.95, -side), SKIN, "matte", f"fore{end}", edge=0.4)


def bow(f: Figure):
    """A recurve near as tall as she is, horn-tipped; it bends in the plane of y and z."""
    o = ORIGINS["bow"]
    for way in SIDES:
        limb = [(0, 0, 0.0, 0.017), (0, 0.008, 0.1, 0.019), (0, 0.045, 0.26, 0.02), (0, 0.04, 0.44, 0.0165), (0, -0.05, 0.6, 0.013), (0, -0.115, 0.7, 0.011), (0, -0.095, 0.78, 0.0105), (0, -0.03, 0.83, 0.004)]
        f.add(sweep("limb", [(o.x, o.y + y, o.z + z * way, r * 1.25, r * 0.72) for _, y, z, r in limb], segs=8, steps=5), lambda p, n: blend_srgb(YEW, YEW_PALE, ramp(-0.3, 0.5, -n.y)), "satin", "bow", edge=0.3)
        f.add([band("binding", o + Vector((0, y, z * way)), Vector((0, 0.1, 1)), 0.021, wide=0.016, thick=0.006) for y, z in ((0.018, 0.15), (0.047, 0.31), (-0.008, 0.52))], BRONZE, "metal", "bow")
    f.add(sweep("grip", [(o.x, o.y, o.z - 0.075, 0.02), (o.x, o.y, o.z, 0.025), (o.x, o.y, o.z + 0.075, 0.02)], segs=10, steps=7, section=lambda a, t: 1 + 0.07 * math.sin(t * 60)), DARK_BARK, "satin", "bow")
    ends = [o + Vector((0, -0.108, z)) for z in (0.725, -0.725)]
    f.add(shape("string", lambda bm: add_tube(bm, *ends, 0.0042, 0.0042, 5)), CORD, "matte", "string", edge=0)
    nock = o + Vector((0, -0.36, 0.0))
    f.add(shape("string", lambda bm: [add_tube(bm, end, nock, 0.0042, 0.0042, 5) for end in ends]), CORD, "matte", "drawn", edge=0)
    f.add(shape("shaft", lambda bm: add_tube(bm, nock, o + Vector((0, 0.36, 0.012)), 0.0065, 0.0065, 6)), YEW_PALE, "satin", "drawn")
    f.add(sweep("point", [(o.x, o.y + 0.35, o.z + 0.012, 0.007, 0.004), (o.x, o.y + 0.38, o.z + 0.012, 0.021, 0.006), (o.x, o.y + 0.455, o.z + 0.012, 0.001, 0.001)], segs=6), hex_to_srgb("#dfe7f2"), "metal", "drawn")
    f.add([sheet("vane", lambda u, v, a=a: nock + Vector((math.cos(a) * (0.006 + 0.026 * u * math.sin(0.4 + v)), 0.03 + 0.11 * v, math.sin(a) * (0.006 + 0.026 * u * math.sin(0.4 + v)))), 1, 4, 0.004) for a in (0.5, 2.6, 4.7)], SCARLET, "velvet", "drawn")


if __name__ == "__main__":
    figure = Figure("ranger", ORIGINS)
    for sculpt in (legs, torso, quiver, head, hair, cape, arms, bow):
        sculpt(figure)
    figure.pack(budget=26000)
