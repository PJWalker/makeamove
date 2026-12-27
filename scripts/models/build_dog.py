"""
Sculpts the party's dog in Blender: a young collie-shepherd, all ears and warm
eyes, standing square in a working harness with saddlebags and a bedroll.

Exports to src/lobby/diorama/meshes/dog.json. Its parts are `body`, `head`,
`tail` and `bandana` (pale, for tinting).
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from build_characters import BRASS, DARK_LEATHER, LEATHER, add_box, add_ellipsoid, add_tube, join_objects
from export_diorama import (
    add_bevel,
    add_solidify,
    add_subsurf,
    blend_srgb,
    bmesh_to_object,
    clear_scene,
    export_model,
    hex_to_srgb,
    make_curve_strand,
    paint_mesh_object,
    shade_srgb,
)

SABLE = hex_to_srgb("#8a4f28")
SADDLE = hex_to_srgb("#3d2a22")
CREAM = hex_to_srgb("#f3e6cf")
TAN = hex_to_srgb("#cf8a4a")
INNER_EAR = hex_to_srgb("#c98a78")
NOSE = hex_to_srgb("#1a1416")
IRIS = hex_to_srgb("#5a2e14")
SPARK = hex_to_srgb("#ffffff")
BLANKET = hex_to_srgb("#b8a684")
STRIPE = hex_to_srgb("#7c3a30")
CLOTH = hex_to_srgb("#f0f0f0")

NECK = Vector((0, 0.27, 0.62))
TAIL = Vector((0, -0.35, 0.53))
SIDES = (-1.0, 1.0)


def ramp(low: float, high: float, value: float) -> float:
    t = max(0.0, min(1.0, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


def flesh(bm, name: str, voxel: float, faces: int) -> bpy.types.Object:
    """Melts overlapping shapes into one smooth skin of about `faces` triangles."""
    obj = bmesh_to_object(bm, name)
    remesh = obj.modifiers.new("Melt", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = voxel
    smooth = obj.modifiers.new("Smooth", "SMOOTH")
    smooth.factor = 0.5
    smooth.iterations = 7
    bpy.context.view_layer.objects.active = obj
    for mod in ("Melt", "Smooth"):
        bpy.ops.object.modifier_apply(modifier=mod)
    thin = obj.modifiers.new("Thin", "DECIMATE")
    thin.ratio = min(1.0, faces / max(1, sum(len(p.vertices) - 2 for p in obj.data.polygons)))
    return obj


def coat(p: Vector, n: Vector):
    """Sable over the back, near black along the spine, tan at the edges, cream beneath, with four white socks."""
    fringe = math.sin(p.y * 46 + p.x * 21) * 0.014 + math.sin(p.y * 97 + 1.3) * 0.007
    height = p.z + fringe
    colour = blend_srgb(TAN, SABLE, ramp(0.38, 0.47, height))
    colour = blend_srgb(colour, SADDLE, ramp(0.5, 0.57, height) * ramp(0.24, 0.1, p.y))
    # A cream bib up the throat, belly and socks.
    bib = ramp(0.2, 0.28, p.y + fringe) * ramp(0.1, 0.065, abs(p.x)) * ramp(-0.1, 0.35, n.y)
    breeches = ramp(-0.33, -0.36, p.y) * ramp(0.3, 0.33, p.z) * ramp(0.46, 0.4, height)
    belly = ramp(-0.25, -0.75, n.z) * ramp(0.28, 0.32, p.z)
    sock = ramp(0.17, 0.13, height)
    return blend_srgb(colour, CREAM, max(bib, belly, sock, breeches * 0.5))


def face(p: Vector, n: Vector):
    """A cream muzzle and blaze, tan cheeks and brows, and a dark cap running back between the ears."""
    across = abs(p.x)
    colour = blend_srgb(TAN, SABLE, ramp(0.77, 0.83, p.z))
    colour = blend_srgb(colour, SADDLE, ramp(0.85, 0.9, p.z) * ramp(0.53, 0.46, p.y))
    # Expressive tan spots over the eyes.
    spot = math.exp(-(((across - 0.045) / 0.017) ** 2 + ((p.z - 0.88) / 0.013) ** 2)) * ramp(0.44, 0.48, p.y)
    colour = blend_srgb(colour, TAN, spot)
    muzzle = ramp(0.52, 0.565, p.y - across * 0.25)
    blaze = ramp(0.021, 0.011, across + max(0.0, p.z - 0.86) * 0.12) * ramp(0.43, 0.47, p.y)
    chin = ramp(0.765, 0.735, p.z)
    return blend_srgb(colour, CREAM, max(muzzle, blaze, chin))


def tuft(name: str, root: Vector, tip: Vector, width: float, sag: float = 0.0) -> bpy.types.Object:
    """A lock of fur, fat near its root and drawn out to a point."""
    middle = root.lerp(tip, 0.45) + Vector((0, 0, -sag))
    return make_curve_strand(
        name,
        [(*root, width * 0.6), (*middle, width), (*root.lerp(tip, 0.8), width * 0.55), (*tip, 0.002)],
        bevel_res=1,
        res_u=4,
    )


def build_body():
    bm = bmesh.new()
    add_ellipsoid(bm, Vector((0, 0.175, 0.45)), (0.122, 0.155, 0.158))
    add_ellipsoid(bm, Vector((0, 0.02, 0.465)), (0.116, 0.2, 0.13))
    add_ellipsoid(bm, Vector((0, -0.15, 0.48)), (0.092, 0.16, 0.1))
    add_ellipsoid(bm, Vector((0, -0.255, 0.475)), (0.112, 0.12, 0.118))
    # A thick mane, so the head sits in fur and not on a pole.
    add_tube(bm, Vector((0, 0.19, 0.51)), Vector((0, 0.325, 0.73)), 0.13, 0.097, segs=18)
    add_ellipsoid(bm, Vector((0, 0.29, 0.52)), (0.082, 0.085, 0.13))
    for side in SIDES:
        # One forepaw set a little ahead, as if about to go.
        step = 0.035 if side > 0 else 0.0
        add_ellipsoid(bm, Vector((side * 0.082, 0.19, 0.4)), (0.055, 0.085, 0.13))
        add_tube(bm, Vector((side * 0.078, 0.2, 0.38)), Vector((side * 0.077, 0.195 + step * 0.6, 0.2)), 0.05, 0.036)
        add_tube(bm, Vector((side * 0.077, 0.195 + step * 0.6, 0.2)), Vector((side * 0.077, 0.205 + step, 0.04)), 0.036, 0.034)
        add_ellipsoid(bm, Vector((side * 0.077, 0.235 + step, 0.034)), (0.047, 0.064, 0.036))
        add_ellipsoid(bm, Vector((side * 0.084, -0.25, 0.385)), (0.064, 0.108, 0.135))
        add_tube(bm, Vector((side * 0.088, -0.23, 0.31)), Vector((side * 0.086, -0.335, 0.19)), 0.058, 0.034)
        add_tube(bm, Vector((side * 0.086, -0.335, 0.19)), Vector((side * 0.084, -0.31, 0.04)), 0.034, 0.032)
        add_ellipsoid(bm, Vector((side * 0.084, -0.282, 0.034)), (0.045, 0.062, 0.036))
        # Feathering behind the thighs.
        add_ellipsoid(bm, Vector((side * 0.068, -0.325, 0.4)), (0.043, 0.05, 0.095), rot=Matrix.Rotation(-0.25, 4, "X"))
    skin = flesh(bm, "dog_body", 0.011, 3000)
    paint_mesh_object(skin, coat, part="body", batch="matte", ao_strength=0.35, cavity_strength=0.25)

    # A ruff showing under the bandana, in overlapping rows.
    locks = []
    for row, (z, y, spread, count) in enumerate([(0.5, 0.345, 0.062, 5), (0.44, 0.315, 0.046, 4)]):
        for index in range(count):
            u = (index / (count - 1)) * 2 - 1
            root = Vector((u * spread, y - abs(u) * 0.045, z))
            tip = root + Vector((u * 0.012, -0.012, -0.095 - 0.012 * ((index + row) % 2)))
            locks.append(tuft(f"ruff_{row}_{index}", root, tip, 0.027))
    paint_mesh_object(
        join_objects(locks, "dog_ruff"), lambda p, n: CREAM, part="body", batch="matte", ao_strength=0.4, cavity_strength=0.0,
    )
    return skin


def strap(bm, middle: Vector, around, width: float, thick: float = 0.009, segs: int = 24):
    """A band of leather in the plane across x or y; `around(angle, along)` says how far out from `middle` it lies."""
    rings = []
    for index in range(segs):
        a = index / segs * math.tau
        rings.append([bm.verts.new(middle + around(a, along, out)) for along, out in (
            (-width / 2, 0), (-width / 2, thick), (width / 2, thick), (width / 2, 0)
        )])
    for index in range(segs):
        one, other = rings[index], rings[(index + 1) % segs]
        for edge in range(4):
            bm.faces.new((one[edge], other[edge], other[(edge + 1) % 4], one[(edge + 1) % 4]))


def build_harness(skin: bpy.types.Object):
    leather, brass, cloth = bmesh.new(), bmesh.new(), bmesh.new()
    tree = BVHTree.FromObject(skin, bpy.context.evaluated_depsgraph_get())

    def reach(origin: Vector, way: Vector) -> float:
        """How far the dog's side is from inside it, that way."""
        return tree.ray_cast(origin, way)[3] or 0.12

    for y, width in ((0.09, 0.036), (-0.1, 0.028)):
        middle = Vector((0, y, 0.47))

        def girth(a, along, out, middle=middle):
            way = Vector((math.sin(a), 0, math.cos(a)))
            return way * (reach(middle, way) + out - 0.001) + Vector((0, along, 0))

        strap(leather, middle, girth, width)
    back = 0.47 + reach(Vector((0, -0.01, 0.47)), Vector((0, 0, 1)))
    flank = reach(Vector((0, -0.01, 0.49)), Vector((1, 0, 0)))
    for side in SIDES:
        tilt = Matrix.Rotation(side * 0.12, 4, "Y")
        add_box(leather, Vector((side * (flank + 0.02), -0.01, 0.48)), (0.054, 0.148, 0.112), tilt)
        add_box(leather, Vector((side * (flank + 0.024), -0.01, 0.522)), (0.064, 0.16, 0.048), tilt)
        add_box(brass, Vector((side * (flank + 0.056), -0.01, 0.496)), (0.012, 0.026, 0.03))
        # The breast strap, from the girth round to the chest.
        ends = [Vector((side * (reach(Vector((0, y, 0.5)), Vector((1, 0, 0))) + 0.002), y, 0.5)) for y in (0.09, 0.15, 0.21, 0.26)]
        for one, other in zip(ends, ends[1:]):
            add_tube(leather, one, other, 0.011, 0.011, segs=6)
        add_ellipsoid(brass, ends[0] + Vector((side * 0.008, 0, 0)), (0.011, 0.017, 0.017), segs=8, rings=6)
    # The pad and the straps that carry the bags, over the back.
    add_box(leather, Vector((0, -0.01, back + 0.004)), (0.17, 0.165, 0.02))
    roll = Vector((0, -0.012, back + 0.053))
    add_tube(cloth, roll - Vector((0.128, 0, 0)), roll + Vector((0.128, 0, 0)), 0.044, 0.044, segs=14)
    for side in SIDES:
        strap(
            leather, roll + Vector((side * 0.07, 0, 0)),
            lambda a, along, out: Vector((along, math.sin(a) * (0.043 + out), math.cos(a) * (0.043 + out))),
            0.018, 0.006, 14,
        )
    paint_mesh_object(
        add_bevel(bmesh_to_object(leather, "dog_harness"), 0.006, 1),
        lambda p, n: blend_srgb(LEATHER, DARK_LEATHER, 0.35 if p.z < 0.498 else 0.0),
        part="body", batch="matte", ao_strength=0.3, sharp_angle=50,
    )
    paint_mesh_object(add_bevel(bmesh_to_object(brass, "dog_brass"), 0.003, 1), lambda p, n: BRASS, part="body", batch="metal", sharp_angle=50)
    paint_mesh_object(
        add_bevel(bmesh_to_object(cloth, "dog_bedroll"), 0.01, 2),
        lambda p, n: STRIPE if 0.092 < abs(p.x) < 0.11 else (shade_srgb(BLANKET, 0.7) if abs(p.x) > 0.127 else BLANKET),
        part="body", batch="velvet", ao_strength=0.35, sharp_angle=40,
    )


def build_bandana():
    """A kerchief knotted at the nape, its point down the chest."""
    bm = bmesh.new()
    across, down = 24, 5
    grid = []
    axis = Vector((0, 0.135, 0.2)).normalized()
    right = Vector((1, 0, 0))
    front = right.cross(axis) * -1
    if front.y < 0:
        front = -front
    for i in range(across):
        a = i / across * math.tau
        ahead = max(0.0, math.cos(a))
        row = []
        for j in range(down + 1):
            t = j / down
            drop = t * (0.036 + 0.105 * ahead**3)
            radius = 0.123 + t * 0.012 + 0.006 * math.sin(a * 5) * t + drop * 0.32 * ahead
            at = Vector((0, 0.283, 0.664)) + right * math.sin(a) * radius + front * math.cos(a) * radius - axis * drop
            row.append(bm.verts.new(at))
        grid.append(row)
    for i in range(across):
        for j in range(down):
            one, other = grid[i], grid[(i + 1) % across]
            bm.faces.new((one[j], one[j + 1], other[j + 1], other[j]))
    wrap = add_solidify(bmesh_to_object(bm, "dog_bandana"), 0.009, 1.0)
    paint_mesh_object(wrap, lambda p, n: shade_srgb(CLOTH, 0.82 + 0.18 * ramp(-0.4, 0.6, n.z)), part="bandana", batch="velvet", ao_strength=0.3)
    knot = bmesh.new()
    add_ellipsoid(knot, Vector((0, 0.178, 0.735)), (0.024, 0.02, 0.018), segs=10, rings=7)
    ends = [bmesh_to_object(knot, "dog_knot")]
    for side in SIDES:
        ends.append(tuft(f"knot_{side}", Vector((side * 0.008, 0.178, 0.735)), Vector((side * 0.066, 0.115, 0.69)), 0.016, -0.012))
    paint_mesh_object(join_objects(ends, "dog_knots"), lambda p, n: CLOTH, part="bandana", batch="velvet", ao_strength=0.3)


def build_ear(side: float) -> bpy.types.Object:
    """A tall ear, cupped forward; the left one's tip flops."""
    bm = bmesh.new()
    columns, rows = 6, 8
    grid = []
    for j in range(rows + 1):
        v = j / rows
        half = 0.05 * (1 - v**2.1) + 0.003
        lean = Vector((side * (0.062 + 0.022 * v), 0.405 - 0.012 * v, 0.885 + 0.135 * v))
        if side < 0 and v > 0.55:
            fold = (v - 0.55) / 0.45
            half *= 1.0 + 0.25 * fold
            lean = Vector((side * (0.0741 + 0.02 * fold), 0.398 + 0.05 * fold, 0.959 + 0.018 * math.sin(fold * math.pi) - 0.05 * fold * fold))
        row = []
        for i in range(columns + 1):
            u = i / columns * 2 - 1
            cup = (1 - u * u) * 0.02 * (1 - v * 0.7)
            row.append(bm.verts.new(lean + Vector((u * half * 0.86, u * side * -half * 0.42 - cup, 0))))
        grid.append(row)
    for j in range(rows):
        for i in range(columns):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    return add_subsurf(add_solidify(bmesh_to_object(bm, f"dog_ear_{side}"), 0.011, 0.0), 1)


def build_head():
    bm = bmesh.new()
    add_ellipsoid(bm, Vector((0, 0.425, 0.825)), (0.104, 0.108, 0.094))
    add_ellipsoid(bm, Vector((0, 0.335, 0.72)), (0.098, 0.1, 0.105))
    add_ellipsoid(bm, Vector((0, 0.545, 0.79)), (0.046, 0.086, 0.037))
    add_ellipsoid(bm, Vector((0, 0.535, 0.762)), (0.036, 0.07, 0.022))
    for side in SIDES:
        add_ellipsoid(bm, Vector((side * 0.052, 0.455, 0.79)), (0.056, 0.068, 0.054))
        # Fluff at the cheeks, swept back.
        add_ellipsoid(bm, Vector((side * 0.076, 0.405, 0.775)), (0.034, 0.05, 0.062), rot=Matrix.Rotation(side * 0.35, 4, "Y"))
        add_ellipsoid(bm, Vector((side * 0.02, 0.58, 0.782)), (0.026, 0.042, 0.025))
        add_ellipsoid(bm, Vector((side * 0.044, 0.492, 0.872)), (0.03, 0.026, 0.017))
    skin = flesh(bm, "dog_head", 0.0085, 2600)
    paint_mesh_object(skin, face, part="head", batch="matte", ao_strength=0.25, cavity_strength=0.2)

    paint_mesh_object(
        join_objects([build_ear(side) for side in SIDES], "dog_ears"),
        lambda p, n: blend_srgb(SADDLE, INNER_EAR, ramp(0.2, 0.65, n.y) * ramp(1.03, 0.98, p.z)),
        part="head", batch="matte", cavity_strength=0.0,
    )
    dark, sparks, iris = bmesh.new(), bmesh.new(), bmesh.new()
    add_ellipsoid(dark, Vector((0, 0.629, 0.806)), (0.023, 0.017, 0.017), segs=12, rings=8)
    for side in SIDES:
        eye = Vector((side * 0.047, 0.507, 0.836))
        look = Vector((side * 0.42, 1, 0.1)).normalized()
        add_ellipsoid(dark, eye, (0.0225, 0.0185, 0.0235), segs=14, rings=10)
        add_ellipsoid(iris, eye + look * 0.0075, (0.0165, 0.0135, 0.0175), segs=12, rings=8)
        add_ellipsoid(dark, eye + look * 0.0125, (0.0105, 0.0095, 0.0115), segs=10, rings=8)
        add_ellipsoid(sparks, eye + look * 0.0205 + Vector((side * 0.002, 0, 0.0085)), (0.0045, 0.003, 0.0048), segs=8, rings=6)
    paint_mesh_object(bmesh_to_object(dark, "dog_dark"), lambda p, n: NOSE, part="head", batch="metal", cavity_strength=0.0)
    paint_mesh_object(bmesh_to_object(iris, "dog_iris"), lambda p, n: IRIS, part="head", batch="metal", cavity_strength=0.0)
    paint_mesh_object(bmesh_to_object(sparks, "dog_sparks"), lambda p, n: SPARK, part="head", batch="glow", cavity_strength=0.0)
    # A closed mouth, laid on the skin and turned up at the corners.
    tree = BVHTree.FromObject(skin, bpy.context.evaluated_depsgraph_get())
    smile = []
    for side in SIDES:
        line = []
        for x, y, z in ((0.0, 0.64, 0.762), (0.014, 0.625, 0.761), (0.027, 0.6, 0.761), (0.038, 0.575, 0.763), (0.047, 0.55, 0.768), (0.058, 0.53, 0.777), (0.07, 0.505, 0.795)):
            at, way = tree.find_nearest(Vector((side * x, y, z)))[:2]
            at += way * 0.0014
            line.append((*at, 0.0034 if x < 0.06 else 0.0018))
        smile.append(make_curve_strand(f"smile_{side}", line, bevel_res=1, res_u=5))
    paint_mesh_object(join_objects(smile, "dog_smile"), lambda p, n: NOSE, part="head", batch="matte", cavity_strength=0.0)


def build_tail():
    """A plume carried high, its fur hanging long behind."""
    path = [(-0.33, 0.52, 0.04), (-0.4, 0.55, 0.056), (-0.455, 0.61, 0.074), (-0.48, 0.69, 0.082), (-0.462, 0.77, 0.07), (-0.415, 0.835, 0.042), (-0.375, 0.86, 0.014)]
    bm = bmesh.new()
    for (y0, z0, r0), (y1, z1, r1) in zip(path, path[1:]):
        for step in range(4):
            t = step / 4
            r = r0 + (r1 - r0) * t
            add_ellipsoid(bm, Vector((0, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t)), (r * 0.72, r * 0.9, r), segs=12, rings=8)
    # Long locks break up its outline.
    for index, (y, z, r) in enumerate(path[1:5]):
        for side in (-0.55, 0.55):
            at = Vector((side * r * 0.5, y - r * 0.55, z - r * 0.35))
            add_ellipsoid(bm, at, (r * 0.34, r * 0.4, r * 0.85), segs=10, rings=7, rot=Matrix.Rotation(-0.75 + index * 0.25, 4, "X"))
    plume = flesh(bm, "dog_tail", 0.009, 1100)
    paint_mesh_object(
        plume,
        lambda p, n: blend_srgb(
            blend_srgb(SADDLE, SABLE, ramp(-0.42, -0.5, p.y)), CREAM, ramp(0.755, 0.8, p.z + math.sin(p.x * 90 + p.y * 60) * 0.012)
        ),
        part="tail", batch="matte", ao_strength=0.3, cavity_strength=0.35,
    )


if __name__ == "__main__":
    clear_scene()
    build_harness(build_body())
    build_bandana()
    build_head()
    build_tail()
    # A little big for its body, being young.
    grown = Matrix.Translation(NECK) @ Matrix.Scale(1.13, 4) @ Matrix.Translation(-NECK)
    for obj in bpy.context.scene.objects:
        if obj.get("part") == "head":
            obj.matrix_world = grown @ obj.matrix_world
    bpy.context.view_layer.update()
    export_model(
        os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "dog.json"),
        origin_by_part={"head": tuple(NECK), "tail": tuple(TAIL)},
    )
