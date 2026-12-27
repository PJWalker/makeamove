"""
What the adventurers have in common under their gear: faces, fists that close
round a haft, and boots. Everyone faces +Y, up is +Z.
"""

import math
from collections.abc import Callable, Sequence

import bpy  # noqa: F401 -- mathutils comes with it
from mathutils import Matrix, Vector

from export_diorama import blend_srgb, hex_to_srgb, shade_srgb
from sculpt import SIDES, Colour, Figure, add_box, add_ellipsoid, add_sweep, add_tube, bevelled, join, melt, ramp, shape, sweep, turn

EYE_WHITE = hex_to_srgb("#f4ece0")
PUPIL = hex_to_srgb("#17121a")
SPARK = hex_to_srgb("#ffffff")


def boot(figure: Figure, foot: Vector, shin: Vector, *, yaw: float, size: float, leather: Colour, sole: Colour, cuff: Colour | None = None, heel: float = 0.0, wide: float = 1.0):
    """
    A boot with its sole at `foot`, laced up round the shin to `shin`, turned
    out by `yaw`; `heel` lifts the heel off the ground, as in a stride.
    """
    s = size
    pivot = foot + turn(z=yaw) @ Vector((0, 0.11 * s, 0.03 * s))
    lift = Matrix.Translation(pivot) @ turn(z=yaw) @ turn(x=-heel) @ turn(z=-yaw) @ Matrix.Translation(-pivot)
    place = lift @ Matrix.Translation(foot) @ turn(z=yaw)
    ankle = place @ Vector((0, -0.015 * s, 0.12 * s))

    def upper(bm):
        for at, radii in (
            ((0, -0.03, 0.06), (0.056 * wide, 0.062, 0.062)),
            ((0, 0.05, 0.062), (0.057 * wide, 0.085, 0.058)),
            ((0, 0.14, 0.048), (0.066 * wide, 0.082, 0.046)),
            ((0, 0.18, 0.043), (0.055 * wide, 0.06, 0.04)),
        ):
            add_ellipsoid(bm, place @ (Vector(at) * s), [r * s for r in radii], rot=place.to_3x3().to_4x4())
        add_sweep(bm, [(*(place @ Vector((0, -0.01 * s, 0.05 * s))), 0.056 * s), (*ankle, 0.054 * s), (*ankle.lerp(shin, 0.5), 0.066 * s), (*shin, 0.074 * s)], segs=14)

    figure.add(melt("boot", upper, 0.011 * s, 620, 4), lambda p, n: shade_srgb(leather, 0.72 + 0.4 * ramp(0.0, 0.3 * s, p.z)), "satin")
    figure.add(
        bevelled(shape("sole", lambda bm: (
            add_box(bm, place @ Vector((0, 0.115 * s, 0.011 * s)), (0.122 * s * wide, 0.225 * s, 0.024 * s), place.to_3x3().to_4x4()),
            add_box(bm, place @ Vector((0, -0.045 * s, 0.016 * s)), (0.1 * s * wide, 0.09 * s, 0.034 * s), place.to_3x3().to_4x4()),
        )), 0.014 * s, 2), sole,
    )
    # Straps round the instep and the shin, each with a buckle.
    way = (shin - ankle).normalized()
    straps = [sweep("strap", _girth(ankle.lerp(shin, t), way, (0.063 + 0.012 * t) * s), segs=6, steps=2, side=way) for t in (0.18, 0.62)]
    figure.add(straps, shade_srgb(leather, 0.55), "satin")
    if cuff:
        top = shin + way * 0.012 * s
        figure.add(
            sweep("cuff", [(*(top - way * 0.075 * s), 0.074 * s), (*(top - way * 0.05 * s), 0.09 * s), (*top, 0.1 * s), (*(top + way * 0.012 * s), 0.092 * s), (*(top - way * 0.01 * s), 0.07 * s)], segs=16, steps=3),
            lambda p, n: shade_srgb(cuff, 0.85 + 0.3 * ramp(-0.4, 0.8, n.z)), "satin",
        )


def _girth(centre: Vector, way: Vector, radius: float, count: int = 14) -> list[tuple[float, ...]]:
    """A strap's path round a limb: wide along it, thin out from it."""
    side = way.cross(Vector((0, 1, 0))).normalized()
    other = way.cross(side)
    return [
        (*(centre + (side * math.cos(i / count * math.tau) + other * math.sin(i / count * math.tau)) * radius), 0.011, 0.006)
        for i in range(count + 1)
    ]


def band(name: str, centre: Vector, way: Vector, radius: float, *, wide: float = 0.011, thick: float = 0.006):
    """A strap or ring round a limb that runs along `way`."""
    return sweep(name, [(*p[:3], wide, thick) for p in _girth(centre, way, radius)], segs=6, steps=2, side=way)


def fist(name: str, at: Vector, size: float, thumb: float):
    """
    A hand closed round a haft that runs forward and back (along y) through
    `at`, on an arm hanging down; `thumb` is which way (in x) the body is.
    """
    s = size

    def build(bm):
        # The back of the hand lies away from the body.
        add_ellipsoid(bm, at + Vector((-thumb * 0.022 * s, 0, 0.022 * s)), (0.03 * s, 0.05 * s, 0.05 * s))
        add_sweep(bm, [(at.x, at.y - 0.004 * s, at.z + 0.085 * s, 0.034 * s), (at.x - thumb * 0.012 * s, at.y, at.z + 0.045 * s, 0.036 * s, 0.044 * s)], segs=10)
        for i in range(4):
            y = at.y + (0.037 - i * 0.0245) * s
            r = (0.0155 - 0.0012 * abs(i - 1)) * s
            add_sweep(bm, [
                (at.x - thumb * 0.034 * s, y, at.z + 0.012 * s, r), (at.x - thumb * 0.026 * s, y, at.z - 0.026 * s, r),
                (at.x + thumb * 0.006 * s, y, at.z - 0.036 * s, r), (at.x + thumb * 0.03 * s, y, at.z - 0.014 * s, r * 0.95),
                (at.x + thumb * 0.022 * s, y, at.z + 0.008 * s, r * 0.85),
            ], segs=8, steps=3)
        add_sweep(bm, [
            (at.x + thumb * 0.012 * s, at.y + 0.02 * s, at.z + 0.045 * s, 0.018 * s), (at.x + thumb * 0.034 * s, at.y + 0.042 * s, at.z + 0.02 * s, 0.017 * s),
            (at.x + thumb * 0.032 * s, at.y + 0.034 * s, at.z - 0.012 * s, 0.013 * s),
        ], segs=8, steps=3)

    return melt(name, build, 0.0065 * s, 560, 2)


def face(
    figure: Figure, centre: Vector, *, size: float, skin: Colour, blush: Colour, brow: Colour, iris: Colour, nose: float = 1.0,
    jaw: float = 1.0, ears: float = 0.0, heavy: float = 1.0, glow: bool = False, mouth: Colour | None = None,
):
    """A head: skull, brow, cheeks, nose and jaw melted into one, with eyes set under the brow and ears `ears` long if pointed."""
    s = size

    def at(x: float, y: float, z: float) -> Vector:
        return centre + Vector((x, y, z)) * s

    def build(bm):
        add_ellipsoid(bm, at(0, -0.008, 0.03), (0.094 * s, 0.112 * s, 0.106 * s))
        add_ellipsoid(bm, at(0, 0.034, -0.04), (0.071 * s * jaw, 0.07 * s, 0.078 * s))
        add_ellipsoid(bm, at(0, 0.075, -0.094), (0.034 * s * jaw, 0.03 * s, 0.027 * s))
        add_sweep(bm, [(*at(0, -0.02, -0.06), 0.052 * s), (*at(0, -0.03, -0.16), 0.054 * s)], segs=12)
        add_sweep(bm, [(*at(0, 0.098, 0.026), 0.011 * s), (*at(0, 0.115, -0.004), 0.013 * s), (*at(0, 0.128, -0.026 * nose), 0.0185 * s * nose), (*at(0, 0.106, -0.038 * nose), 0.013 * s)], segs=8, steps=3)
        for side in SIDES:
            add_ellipsoid(bm, at(side * 0.052, 0.062, -0.022), (0.031 * s, 0.03 * s, 0.026 * s))
            add_sweep(bm, [(*at(side * 0.014, 0.1, 0.03), 0.013 * s), (*at(side * 0.042, 0.095, 0.036), 0.0145 * s), (*at(side * 0.07, 0.07, 0.026), 0.012 * s)], segs=8, steps=3)
            add_ellipsoid(bm, at(side * 0.013 * nose, 0.112, -0.028 * nose), (0.011 * s * nose, 0.011 * s * nose, 0.01 * s * nose))
        add_ellipsoid(bm, at(0, 0.092, -0.062), (0.024 * s, 0.014 * s, 0.011 * s))

    def flesh(p: Vector, n: Vector) -> Colour:
        q = (p - centre) / s
        warm = max(
            math.exp(-((((abs(q.x) - 0.056) / 0.026) ** 2) + ((q.z + 0.026) / 0.024) ** 2)) * ramp(0.02, 0.06, q.y) * 0.6,
            math.exp(-((q.x / 0.026) ** 2 + ((q.z + 0.024) / 0.018) ** 2)) * ramp(0.09, 0.115, q.y) * 0.7,
        )
        tone = blend_srgb(skin, blush, warm)
        socket = math.exp(-((((abs(q.x) - 0.036) / 0.022) ** 2) + ((q.z - 0.006) / 0.014) ** 2)) * ramp(0.05, 0.08, q.y)
        return shade_srgb(tone, 1 - 0.34 * socket)

    figure.add(melt("skull", build, 0.0075 * s, 1500, 3), flesh, "matte", "head")
    for side in SIDES:
        eye = at(side * 0.036, 0.083, 0.006)
        if glow:
            figure.add(shape("eye", lambda bm: add_ellipsoid(bm, eye + Vector((0, 0.006 * s, 0)), (0.0155 * s, 0.01 * s, 0.0085 * s), 10, 6)), iris, "glow", "head", edge=0)
        else:
            look = Vector((side * 0.12, 1, -0.02)).normalized()
            figure.add(shape("eye", lambda bm: add_ellipsoid(bm, eye, (0.0165 * s, 0.013 * s, 0.0115 * s), 10, 8)), EYE_WHITE, "satin", "head", edge=0)
            figure.add(shape("iris", lambda bm: add_ellipsoid(bm, eye + look * 0.0075 * s, (0.0095 * s, 0.0075 * s, 0.0098 * s), 10, 6)), iris, "satin", "head", edge=0)
            figure.add(shape("pupil", lambda bm: add_ellipsoid(bm, eye + look * 0.0115 * s, (0.0052 * s, 0.0048 * s, 0.0056 * s), 8, 6)), PUPIL, "satin", "head", edge=0)
            figure.add(shape("spark", lambda bm: add_ellipsoid(bm, eye + look * 0.0165 * s + Vector((0.003 * s, 0, 0.0035 * s)), (0.0022 * s,) * 3, 6, 4)), SPARK, "glow", "head", edge=0)
            figure.add(sweep("lash", [(*(eye + Vector((-side * 0.016, 0.009, 0.004)) * s), 0.003 * s), (*(eye + Vector((0, 0.0145, 0.0095)) * s), 0.0046 * s), (*(eye + Vector((side * 0.019, 0.004, 0.006)) * s), 0.0026 * s)], segs=6, steps=3), shade_srgb(brow, 0.4), "matte", "head", edge=0)
        figure.add(
            sweep("brow", [(*at(side * 0.014, 0.115, 0.028), 0.006 * s * heavy, 0.004 * s * heavy), (*at(side * 0.043, 0.112, 0.043), 0.0075 * s * heavy, 0.0045 * s * heavy), (*at(side * 0.076, 0.078, 0.034), 0.003 * s * heavy)], segs=6, steps=4, side=Vector((0, 0, 1))),
            brow, "satin", "head",
        )
        figure.add(_ear(at, side, s, ears), lambda p, n: blend_srgb(skin, blush, 0.45 * ramp(0.02, 0.09, ((p - centre) / s).x * side - 0.06)), "matte", "head")
    if mouth:
        figure.add(sweep("lips", [(*at(-0.026, 0.093, -0.06), 0.003 * s), (*at(-0.008, 0.106, -0.061), 0.0062 * s), (*at(0.008, 0.106, -0.061), 0.0062 * s), (*at(0.026, 0.093, -0.057), 0.003 * s)], segs=7, steps=4), mouth, "satin", "head")


def _ear(at: Callable[[float, float, float], Vector], side: float, s: float, long: float):
    if long:
        return sweep("ear", [
            (*at(side * 0.088, 0.0, -0.012), 0.013 * s, 0.006 * s), (*at(side * 0.103, -0.012, 0.014), 0.027 * s, 0.008 * s),
            (*at(side * (0.115 + long * 0.45), -0.035, 0.04 + long * 0.22), 0.019 * s, 0.006 * s), (*at(side * (0.115 + long), -0.07, 0.05 + long * 0.55), 0.002 * s, 0.002 * s),
        ], segs=8, side=Vector((0, 1, 0)), steps=5)
    return melt("ear", lambda bm: (add_ellipsoid(bm, at(side * 0.096, -0.008, 0.002), (0.011 * s, 0.022 * s, 0.032 * s), rot=turn(z=side * 0.35)), add_ellipsoid(bm, at(side * 0.092, -0.002, -0.022), (0.009 * s, 0.013 * s, 0.014 * s))), 0.006 * s, 120, 1)
