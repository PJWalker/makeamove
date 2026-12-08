"""
Sculpts heroic-proportion, dramatic MTG card-art inspired 360-degree character models
in Blender (7-7.5 head heroic anatomy, gothic fluted armour, wind-swept cloaks,
winged helms, sculpted NURBS hair/beards, and cavity/curvature vertex shading).

Exports to src/lobby/diorama/meshes/{warrior,dwarf,ranger,wizard}.json.
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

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

# Rich MTG painterly palette (sRGB)
SKIN_WARM = hex_to_srgb("#dba07a")
SKIN_FAIR = hex_to_srgb("#e8bc9c")
SKIN_OLDER = hex_to_srgb("#d29a78")
SKIN_CHEEK = hex_to_srgb("#be6c56")
EYE_WHITE = hex_to_srgb("#f2eee8")
EYE_SPEC = hex_to_srgb("#ffffff")
EYE_DARK = hex_to_srgb("#14121c")
EYE_EMERALD = hex_to_srgb("#288258")
EYE_ARCANE = hex_to_srgb("#7ee4ff")
EYE_AMBER = hex_to_srgb("#ffba48")
EYE_BLUE = hex_to_srgb("#3872b4")
LIP_TONE = hex_to_srgb("#a85c50")

LEATHER = hex_to_srgb("#4c301e")
DARK_LEATHER = hex_to_srgb("#2c1b12")
TAN_LEATHER = hex_to_srgb("#7e5c38")
FUR_PELT = hex_to_srgb("#4a423c")
BRASS = hex_to_srgb("#d4a03c")
GOLD = hex_to_srgb("#e4b848")
STEEL = hex_to_srgb("#a4b0c4")
STEEL_DARK = hex_to_srgb("#586274")
MAIL = hex_to_srgb("#6c7688")
BRONZE = hex_to_srgb("#b67e34")
IRON = hex_to_srgb("#282a34")
SILVER = hex_to_srgb("#cad4e0")

CRIMSON = hex_to_srgb("#9e2220")
BEARD_COPPER = hex_to_srgb("#c45c22")
HAIR_GOLD = hex_to_srgb("#ddb04e")
HAIR_SILVER = hex_to_srgb("#e4e6ec")
FOREST_CLOAK = hex_to_srgb("#1f5242")
TUNIC_OLIVE = hex_to_srgb("#483828")
ROBE_MIDNIGHT = hex_to_srgb("#22246e")
ROBE_DEEP = hex_to_srgb("#161848")
SASH_WINE = hex_to_srgb("#5c2058")
HAT_MIDNIGHT = hex_to_srgb("#1c1e5c")


def join_objects(objs: list[bpy.types.Object], name: str) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    return res


def add_ellipsoid(bm, center: Vector, radii: tuple[float, float, float], segs: int = 16, rings: int = 10, rot: Matrix | None = None):
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    mat = Matrix.Translation(center) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
    bmesh.ops.transform(bm, matrix=mat, verts=res["verts"])
    return res["verts"]


def add_box(bm, center: Vector, size: tuple[float, float, float], rot: Matrix | None = None):
    res = bmesh.ops.create_cube(bm, size=1.0)
    mat = Matrix.Translation(center) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.transform(bm, matrix=mat, verts=res["verts"])
    return res["verts"]


def add_loft(
    bm,
    sections: list[tuple[Vector, float, float, float]],
    *,
    segs: int = 18,
    fold_freq: int = 0,
    fold_amp: float = 0.0,
    fold_phase: float = 0.0,
    arc_start: float = 0.0,
    arc_len: float = math.tau,
    cap_bottom: bool = True,
    cap_top: bool = True,
):
    closed = abs(arc_len - math.tau) < 1e-3
    n_u = segs if closed else segs + 1
    rings = []
    for center, rx, ry, fw in sections:
        ring = []
        for i in range(n_u):
            a = arc_start + (i / segs) * arc_len
            fold = 1.0 + fold_amp * fw * math.sin(a * fold_freq + fold_phase) if fold_freq else 1.0
            ring.append(bm.verts.new(Vector((center.x + math.sin(a) * rx * fold, center.y + math.cos(a) * ry * fold, center.z))))
        rings.append(ring)

    for s in range(len(rings) - 1):
        r0, r1 = rings[s], rings[s + 1]
        if closed:
            for i in range(segs):
                j = (i + 1) % segs
                bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
        else:
            for i in range(segs):
                bm.faces.new((r0[i], r0[i + 1], r1[i + 1], r1[i]))
    if closed and cap_bottom:
        bm.faces.new(list(reversed(rings[0])))
    if closed and cap_top:
        bm.faces.new(rings[-1])


def add_tube(bm, p0: Vector, p1: Vector, r0: float, r1: float, segs: int = 10, cap: bool = True):
    vec = p1 - p0
    if vec.length < 1e-4:
        return
    z_ax = vec.normalized()
    ref = Vector((0, 0, 1)) if abs(z_ax.z) < 0.9 else Vector((1, 0, 0))
    x_ax = ref.cross(z_ax).normalized()
    y_ax = z_ax.cross(x_ax).normalized()
    ring0, ring1 = [], []
    for i in range(segs):
        a = (i / segs) * math.tau
        n = x_ax * math.cos(a) + y_ax * math.sin(a)
        ring0.append(bm.verts.new(p0 + n * r0))
        ring1.append(bm.verts.new(p1 + n * r1))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
    if cap:
        bm.faces.new(list(reversed(ring0)))
        bm.faces.new(ring1)


def add_torus(bm, center: Vector, major_r: float, minor_r: float, segs: int = 18, tube_segs: int = 6, rot: Matrix | None = None):
    rot = rot or Matrix.Identity(4)
    rings = []
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(tube_segs):
            b = (j / tube_segs) * math.tau
            r = major_r + minor_r * math.cos(b)
            ring.append(bm.verts.new(center + (rot @ Vector((r * ca, r * sa, minor_r * math.sin(b))))))
        rings.append(ring)
    for i in range(segs):
        inext = (i + 1) % segs
        for j in range(tube_segs):
            jnext = (j + 1) % tube_segs
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))


def build_heroic_head(
    part: str,
    center: Vector,
    *,
    rx: float = 0.106,
    ry: float = 0.118,
    rz: float = 0.132,
    skin: tuple[float, float, float] = SKIN_WARM,
    brow_color: tuple[float, float, float] = DARK_LEATHER,
    eye_iris: tuple[float, float, float] = EYE_BLUE,
    glowing_eyes: bool = False,
    nose_scale: float = 1.0,
    jaw_width: float = 0.68,
    elven_ears: bool = False,
    thick_brows: bool = False,
    show_mouth: bool = True,
):
    """Heroic-scale sculpted MTG head facing +Y with angular cheekbones, brow ridge, and expressive eyes."""
    bm_skin = bmesh.new()
    res = bmesh.ops.create_uvsphere(bm_skin, u_segments=20, v_segments=14, radius=1.0)
    for v in res["verts"]:
        x, y, z = v.co.x, v.co.y, v.co.z
        sx, sy, sz = rx, ry, rz
        if z < 0.0:
            t = min(1.0, -z)
            sx *= 1.0 - (1.0 - jaw_width) * (t ** 1.15)
            if y > 0.25 and z < -0.50:
                y += 0.12 * max(0.0, (-z - 0.50) / 0.50) * y
        if y > 0.25 and -0.22 < z < 0.15:
            sx *= 1.0 + 0.08 * math.exp(-((z + 0.04) / 0.13) ** 2)
        if y > 0.55 and -0.06 < z < 0.28:
            for side in (-1.0, 1.0):
                dx = (x - side * 0.36) / 0.20
                dz = (z - 0.10) / 0.14
                d2 = dx * dx + dz * dz
                if d2 < 1.25:
                    y -= 0.14 * math.exp(-d2 * 1.9)
        if y > 0.55 and 0.20 < z < 0.40:
            y += 0.07 * math.exp(-((z - 0.29) / 0.08) ** 2) * max(0.0, 1.0 - abs(x) * 1.1)
        if y > 0.72 and abs(x) < 0.20 and -0.22 < z < 0.18:
            nx = math.exp(-((x) / (0.10 * nose_scale)) ** 2)
            nz = math.exp(-((z + 0.06) / 0.15) ** 2)
            y += (0.25 * nose_scale) * nx * nz
        v.co = center + Vector((x * sx, y * sy, z * sz))

    add_tube(bm_skin, center + Vector((0, -0.01, -rz * 1.45)), center + Vector((0, 0.0, -rz * 0.55)), rx * 0.52, rx * 0.45, segs=12)

    if elven_ears:
        ear_objs = []
        for side in (-1.0, 1.0):
            ear_objs.append(
                make_curve_strand(
                    f"{part}_ear_{side}",
                    [
                        (center.x + side * rx * 0.86, center.y - ry * 0.02, center.z + rz * 0.02, 0.022),
                        (center.x + side * (rx + 0.052), center.y - ry * 0.18, center.z + rz * 0.14, 0.015),
                        (center.x + side * (rx + 0.115), center.y - ry * 0.36, center.z + rz * 0.29, 0.003),
                    ],
                    bevel_res=2,
                    res_u=6,
                )
            )
        paint_mesh_object(join_objects(ear_objs, f"{part}_ears"), lambda p, n: skin, part=part, batch="matte", smooth=True, ao_strength=0.2)
    else:
        for side in (-1.0, 1.0):
            add_ellipsoid(bm_skin, center + Vector((side * rx * 0.98, -ry * 0.04, 0.0)), (0.018, 0.024, 0.032), segs=8, rings=6)

    obj_skin = add_subsurf(bmesh_to_object(bm_skin, f"{part}_skin"), 1)
    paint_mesh_object(
        obj_skin,
        lambda p, n: blend_srgb(
            skin,
            SKIN_CHEEK,
            min(0.35, (math.exp(-((abs(p.x - center.x) - rx * 0.52) / 0.04) ** 2 - ((p.z - center.z + 0.015) / 0.035) ** 2) * 0.28) if p.y > center.y else 0.0),
        ),
        part=part,
        batch="matte",
        smooth=True,
        ao_strength=0.28,
        cavity_strength=0.28,
    )

    eye_z = center.z + rz * 0.10
    eye_y = center.y + ry * 0.87
    if glowing_eyes:
        bm_glow = bmesh.new()
        for side in (-1.0, 1.0):
            add_ellipsoid(bm_glow, Vector((center.x + side * rx * 0.36, eye_y + 0.006, eye_z)), (0.019, 0.014, 0.012), segs=10, rings=6)
        paint_mesh_object(bmesh_to_object(bm_glow, f"{part}_glow_eyes"), lambda p, n: eye_iris, part=part, batch="glow", smooth=True, cavity_strength=0.0)
    else:
        bm_sclera, bm_iris, bm_spec = bmesh.new(), bmesh.new(), bmesh.new()
        for side in (-1.0, 1.0):
            ex = center.x + side * rx * 0.36
            add_ellipsoid(bm_sclera, Vector((ex, eye_y, eye_z)), (0.020, 0.015, 0.014), segs=10, rings=8)
            add_ellipsoid(bm_iris, Vector((ex, eye_y + 0.010, eye_z)), (0.012, 0.009, 0.012), segs=10, rings=6)
            add_ellipsoid(bm_spec, Vector((ex + 0.005, eye_y + 0.017, eye_z + 0.004)), (0.004, 0.0035, 0.004), segs=6, rings=4)
            lash = make_curve_strand(
                f"{part}_lash_{side}",
                [
                    (ex - side * 0.020, eye_y + 0.007, eye_z + 0.010, 0.003),
                    (ex, eye_y + 0.012, eye_z + 0.015, 0.0045),
                    (ex + side * 0.022, eye_y + 0.004, eye_z + 0.011, 0.003),
                ],
                bevel_res=2,
                res_u=5,
            )
            paint_mesh_object(lash, lambda p, n: EYE_DARK, part=part, batch="matte", smooth=True, cavity_strength=0.0)
        paint_mesh_object(bmesh_to_object(bm_sclera, f"{part}_sclera"), lambda p, n: EYE_WHITE, part=part, batch="matte", smooth=True, cavity_strength=0.0)
        paint_mesh_object(bmesh_to_object(bm_iris, f"{part}_iris"), lambda p, n: eye_iris, part=part, batch="matte", smooth=True, cavity_strength=0.0)
        paint_mesh_object(bmesh_to_object(bm_spec, f"{part}_spec"), lambda p, n: EYE_SPEC, part=part, batch="glow", smooth=True, cavity_strength=0.0)

    brow_objs = []
    br = 0.013 if thick_brows else 0.0065
    for side in (-1.0, 1.0):
        brow_objs.append(
            make_curve_strand(
                f"{part}_brow_{side}",
                [
                    (center.x + side * rx * 0.12, center.y + ry * 0.96, center.z + rz * 0.25, br * 1.1),
                    (center.x + side * rx * 0.36, center.y + ry * 0.93, center.z + rz * 0.32, br),
                    (center.x + side * rx * 0.58, center.y + ry * 0.82, center.z + rz * 0.28, br * 0.55),
                ],
                bevel_res=2,
                res_u=5,
            )
        )
    paint_mesh_object(join_objects(brow_objs, f"{part}_brows"), lambda p, n: brow_color, part=part, batch="matte", smooth=True, cavity_strength=0.18)

    if show_mouth:
        lip = make_curve_strand(
            f"{part}_lips",
            [
                (center.x - 0.024, center.y + ry * 0.87, center.z - rz * 0.36, 0.0045),
                (center.x, center.y + ry * 0.93, center.z - rz * 0.38, 0.0085),
                (center.x + 0.024, center.y + ry * 0.87, center.z - rz * 0.36, 0.0045),
            ],
            bevel_res=2,
            res_u=5,
        )
        paint_mesh_object(lip, lambda p, n: LIP_TONE, part=part, batch="matte", smooth=True, cavity_strength=0.1)


def add_heroic_legs(bm_cloth, bm_boot, bm_metal, *, hip_z: float, hip_x: float, thigh_r: float, boot_scale: float = 1.0, stride: float = 0.14, greaves: bool = False):
    for side in (-1.0, 1.0):
        fwd = stride if side == -1.0 else -stride * 0.72
        hip = Vector((side * hip_x, 0.0, hip_z))
        knee_z = (hip_z + 0.30 * boot_scale) * 0.52
        knee = Vector((side * hip_x * 1.08, fwd * 0.52 + 0.045 * boot_scale, knee_z))
        ankle = Vector((side * hip_x * 1.14, fwd, 0.30 * boot_scale))

        add_tube(bm_cloth, hip, knee, thigh_r, thigh_r * 0.82, segs=12)
        shin_bm = bm_metal if (greaves and bm_metal is not None) else bm_cloth
        add_tube(shin_bm, knee, ankle, thigh_r * 0.82, thigh_r * 0.66, segs=12)
        if greaves and bm_metal is not None:
            # Pointed gothic knee poleyn
            add_ellipsoid(bm_metal, knee + Vector((0, 0.030, 0.01)), (thigh_r * 0.88, thigh_r * 0.98, thigh_r * 1.15), segs=10, rings=8)

        yaw = Matrix.Rotation(-side * 0.18, 4, "Z")
        foot = Vector((ankle.x, ankle.y, 0.0))
        s = boot_scale
        add_box(bm_boot, foot + (yaw @ Vector((0, 0.048 * s, 0.02 * s))), (0.13 * s, 0.26 * s, 0.04 * s), rot=yaw)
        add_ellipsoid(bm_boot, foot + (yaw @ Vector((0, 0.08 * s, 0.068 * s))), (0.068 * s, 0.13 * s, 0.052 * s), segs=12, rings=8, rot=yaw)
        add_tube(bm_boot, foot + Vector((0, 0, 0.05 * s)), foot + Vector((0, 0, 0.31 * s)), 0.066 * s, 0.078 * s, segs=12)
        add_tube(bm_boot, foot + Vector((0, 0, 0.29 * s)), foot + Vector((0, 0, 0.37 * s)), 0.088 * s, 0.098 * s, segs=12)


def add_belt(bm_leather, bm_brass, z: float, rx: float, ry: float):
    add_loft(bm_leather, [(Vector((0, 0, z - 0.042)), rx, ry, 0), (Vector((0, 0, z + 0.042)), rx * 0.99, ry * 0.99, 0)], segs=22)
    add_box(bm_brass, Vector((0, ry + 0.014, z)), (0.105, 0.026, 0.086))
    add_box(bm_leather, Vector((0, ry + 0.018, z)), (0.056, 0.024, 0.046))
    for side in (-1.0, 1.0):
        ang = side * 0.88
        px, py = math.sin(ang) * (rx + 0.036), math.cos(ang) * (ry + 0.036)
        rot = Matrix.Rotation(-ang, 4, "Z")
        add_box(bm_leather, Vector((px, py, z - 0.085)), (0.11, 0.065, 0.13), rot=rot)
        add_box(bm_leather, Vector((px, py, z - 0.03)), (0.115, 0.072, 0.044), rot=rot)
        add_ellipsoid(bm_brass, Vector((math.sin(ang) * (rx + 0.074), math.cos(ang) * (ry + 0.074), z - 0.055)), (0.013, 0.013, 0.013), segs=6, rings=5)


def build_windswept_cape(part: str, pivot: Vector, length: float, width: float, color: tuple[float, float, float], *, hood: bool = False, wind_x: float = 0.24):
    """Dramatic wind-swept MTG cloak flaring sideways & back with deep folds."""
    bm_cloth = bmesh.new()
    sections = []
    for i in range(9):
        v = i / 8.0
        z = pivot.z - v * length
        cx = wind_x * (v ** 1.55)
        cy = -0.04 - v * 0.22 - 0.08 * (v ** 2)
        r = width * (0.56 + 0.56 * (v ** 0.85))
        sections.append((Vector((cx, cy, z)), r, r * 0.78, 0.25 + 0.75 * v))
    add_loft(bm_cloth, sections, segs=24, fold_freq=9, fold_amp=0.095, fold_phase=0.5, arc_start=math.pi - 1.48, arc_len=2.96)

    mantle = [
        (Vector((0, -0.02, pivot.z + 0.03)), width * 0.58, width * 0.52, 0.2),
        (Vector((wind_x * 0.15, -0.05, pivot.z - length * 0.15)), width * 0.78, width * 0.66, 0.5),
        (Vector((wind_x * 0.28, -0.08, pivot.z - length * 0.28)), width * 0.90, width * 0.74, 0.75),
    ]
    add_loft(bm_cloth, mantle, segs=20, fold_freq=8, fold_amp=0.06, fold_phase=1.3, arc_start=math.pi - 1.65, arc_len=3.3)
    if hood:
        add_ellipsoid(bm_cloth, Vector((0, -0.13, pivot.z + 0.02)), (0.20, 0.14, 0.12), segs=14, rings=8)

    obj = add_subsurf(add_solidify(bmesh_to_object(bm_cloth, f"{part}_cape"), thickness=0.018, offset=0.0), 1)
    paint_mesh_object(
        obj,
        lambda p, n: blend_srgb(shade_srgb(color, 0.55), shade_srgb(color, 1.12), min(1.0, max(0.0, (p.z - (pivot.z - length)) / length * 1.25))),
        part=part,
        batch="velvet",
        smooth=True,
        ao_strength=0.28,
        cavity_strength=0.34,
    )


# ===========================================================================
# 1. WARRIOR — Gothic Oathsworn Paladin (Heroic V-taper, winged helm, glowing slit)
# ===========================================================================

def build_warrior():
    clear_scene()
    bm_steel, bm_mail, bm_gold, bm_leather, bm_tabard, bm_trousers = (bmesh.new() for _ in range(6))

    add_heroic_legs(bm_trousers, bm_leather, bm_steel, hip_z=0.96, hip_x=0.12, thigh_r=0.082, boot_scale=1.0, stride=0.15, greaves=True)

    # Flared mail hauberk skirt
    add_loft(bm_mail, [(Vector((0, 0, 0.68)), 0.28, 0.22, 1.0), (Vector((0, 0, 0.98)), 0.19, 0.16, 0.3)], segs=20, fold_freq=10, fold_amp=0.04, cap_top=False)

    # Heroic V-taper gothic fluted cuirass (narrow waist -> broad armored chest!)
    add_loft(
        bm_steel,
        [
            (Vector((0, 0, 0.96)), 0.185, 0.15, 0),
            (Vector((0, 0.012, 1.14)), 0.215, 0.175, 0),
            (Vector((0, 0.032, 1.34)), 0.295, 0.215, 0),
            (Vector((0, 0.01, 1.49)), 0.235, 0.175, 0),
        ],
        segs=20,
    )
    # High gothic flared gorget collar
    add_loft(bm_steel, [(Vector((0, 0, 1.46)), 0.165, 0.155, 0), (Vector((0, 0.01, 1.56)), 0.185, 0.175, 0)], segs=20, cap_bottom=False, cap_top=False)
    add_torus(bm_gold, Vector((0, 0.01, 1.555)), 0.182, 0.013, segs=22, tube_segs=6)

    # Gothic spiked/fluted layered pauldrons with dramatic upswept wing flanges!
    for side in (-1.0, 1.0):
        for tier in range(3):
            add_box(
                bm_steel,
                Vector((side * 0.21, 0.08 - tier * 0.01, 0.92 - tier * 0.095)),
                (0.15, 0.036, 0.088),
                rot=Matrix.Rotation(-side * 0.48, 4, "Z") @ Matrix.Rotation(side * 0.12, 4, "Y"),
            )
        for plate in range(3):
            r = 0.165 - plate * 0.016
            add_ellipsoid(bm_steel, Vector((side * (0.29 + plate * 0.032), 0.0, 1.47 - plate * 0.068)), (r, r * 0.92, r * 0.58), segs=14, rings=8, rot=Matrix.Rotation(side * 0.35, 4, "Y"))
        # Dramatic upswept gothic pauldron flange + gold trim
        add_box(bm_steel, Vector((side * 0.26, 0.0, 1.56)), (0.04, 0.16, 0.15), rot=Matrix.Rotation(-side * 0.35, 4, "Y"))
        add_torus(bm_gold, Vector((side * 0.30, 0.0, 1.46)), 0.155, 0.014, segs=18, tube_segs=6, rot=Matrix.Rotation(side * 0.35, 4, "Y"))
        add_ellipsoid(bm_gold, Vector((side * 0.18, 0.19, 1.47)), (0.036, 0.022, 0.036), segs=10, rings=6)

    # Crimson & gold war-tabard (front & back) cinched by heroic belt
    add_box(bm_tabard, Vector((0, 0.228, 1.02)), (0.26, 0.022, 0.76), rot=Matrix.Rotation(-0.02, 4, "X"))
    add_box(bm_tabard, Vector((0, -0.212, 1.02)), (0.26, 0.022, 0.76), rot=Matrix.Rotation(0.02, 4, "X"))
    add_box(bm_gold, Vector((0, 0.242, 1.02)), (0.030, 0.012, 0.74), rot=Matrix.Rotation(-0.02, 4, "X"))
    add_box(bm_gold, Vector((0, -0.226, 1.02)), (0.030, 0.012, 0.74), rot=Matrix.Rotation(0.02, 4, "X"))
    add_box(bm_gold, Vector((0, 0.248, 1.26)), (0.115, 0.018, 0.115), rot=Matrix.Rotation(math.pi / 4, 4, "Y"))

    add_belt(bm_leather, bm_gold, 0.98, 0.23, 0.246)
    add_box(bm_leather, Vector((0.0, 0.205, 1.26)), (0.045, 0.022, 0.56), rot=Matrix.Rotation(0.58, 4, "Y"))
    add_box(bm_leather, Vector((0.0, -0.205, 1.26)), (0.045, 0.022, 0.56), rot=Matrix.Rotation(-0.58, 4, "Y"))

    paint_mesh_object(add_bevel(bmesh_to_object(bm_steel, "w_steel"), width=0.007, segments=1), lambda p, n: shade_srgb(STEEL, 0.88 + 0.18 * max(0, n.z)), part="body", batch="metal", smooth=True, ao_strength=0.28, cavity_strength=0.28)
    paint_mesh_object(bmesh_to_object(bm_mail, "w_mail"), lambda p, n: MAIL, part="body", batch="metal", smooth=True, ao_strength=0.3)
    paint_mesh_object(add_bevel(bmesh_to_object(bm_gold, "w_gold"), width=0.004, segments=1), lambda p, n: GOLD, part="body", batch="metal", smooth=True)
    paint_mesh_object(add_bevel(bmesh_to_object(bm_leather, "w_leather"), width=0.005, segments=1), lambda p, n: DARK_LEATHER if p.z < 0.45 else LEATHER, part="body", batch="matte", smooth=True, ao_strength=0.26)
    paint_mesh_object(add_bevel(bmesh_to_object(bm_tabard, "w_tabard"), width=0.005, segments=1), lambda p, n: CRIMSON, part="body", batch="velvet", smooth=True, ao_strength=0.22)
    paint_mesh_object(bmesh_to_object(bm_trousers, "w_trousers"), lambda p, n: hex_to_srgb("#382c2a"), part="body", batch="matte", smooth=True, ao_strength=0.25)

    # --- HEAD: Dramatic Winged Gothic Knight Helm with glowing visor eyes! ---
    head_pivot = Vector((0, 0, 1.56))
    bm_helm, bm_htrim, bm_visor, bm_eyes = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()

    add_ellipsoid(bm_helm, head_pivot + Vector((0, 0, 0.135)), (0.132, 0.148, 0.155), segs=20, rings=12)
    add_box(bm_helm, head_pivot + Vector((0, -0.015, 0.25)), (0.028, 0.28, 0.095))
    # Angular gothic visor prow (+Y)
    add_box(bm_helm, head_pivot + Vector((0, 0.140, 0.065)), (0.175, 0.075, 0.105), rot=Matrix.Rotation(0.22, 4, "X"))
    add_box(bm_visor, head_pivot + Vector((0, 0.162, 0.125)), (0.155, 0.04, 0.030))
    add_box(bm_visor, head_pivot + Vector((0, 0.166, 0.065)), (0.028, 0.042, 0.105))
    # Subtle glowing oathsworn golden eyes inside the visor slit!
    for side in (-1.0, 1.0):
        add_ellipsoid(bm_eyes, head_pivot + Vector((side * 0.042, 0.172, 0.125)), (0.016, 0.010, 0.008), segs=8, rings=5)
    add_torus(bm_htrim, head_pivot + Vector((0, 0.005, 0.155)), 0.140, 0.015, segs=22, tube_segs=6)
    add_box(bm_htrim, head_pivot + Vector((0, 0.176, 0.115)), (0.018, 0.018, 0.095))

    # Swept-back gilded helm wings!
    wing_objs = []
    for side in (-1.0, 1.0):
        for w_i, (dz, dy, r0) in enumerate(((0.15, -0.02, 0.024), (0.11, -0.04, 0.020), (0.07, -0.06, 0.015))):
            wing_objs.append(
                make_curve_strand(
                    f"w_wing_{side}_{w_i}",
                    [
                        (head_pivot.x + side * 0.13, head_pivot.y + 0.02, head_pivot.z + dz, r0),
                        (head_pivot.x + side * (0.21 + w_i * 0.01), head_pivot.y - 0.07 + dy, head_pivot.z + dz + 0.07, r0 * 0.78),
                        (head_pivot.x + side * (0.26 - w_i * 0.02), head_pivot.y - 0.18 + dy, head_pivot.z + dz + 0.13 - w_i * 0.02, 0.005),
                    ],
                    bevel_res=2,
                    res_u=6,
                )
            )
    paint_mesh_object(join_objects(wing_objs, "w_wings"), lambda p, n: GOLD, part="head", batch="metal", smooth=True)
    paint_mesh_object(add_bevel(bmesh_to_object(bm_helm, "w_helm"), width=0.005, segments=1), lambda p, n: shade_srgb(STEEL, 0.90 + 0.16 * max(0, n.z)), part="head", batch="metal", smooth=True, ao_strength=0.25)
    paint_mesh_object(bmesh_to_object(bm_htrim, "w_htrim"), lambda p, n: GOLD, part="head", batch="metal", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_visor, "w_visor"), lambda p, n: hex_to_srgb("#101218"), part="head", batch="matte", smooth=False, cavity_strength=0.0)
    paint_mesh_object(bmesh_to_object(bm_eyes, "w_eyes"), lambda p, n: EYE_AMBER, part="head", batch="glow", smooth=True, cavity_strength=0.0)

    # Sweeping crimson war-plume
    plume_pivot = head_pivot + Vector((0, -0.02, 0.28))
    plume_objs = [
        make_curve_strand(
            f"w_plume_{i}",
            [
                (plume_pivot.x + (i - 2) * 0.014, plume_pivot.y + 0.07, plume_pivot.z + 0.01, 0.024),
                (plume_pivot.x + (i - 2) * 0.022 + 0.04, plume_pivot.y - 0.06, plume_pivot.z + 0.19, 0.036),
                (plume_pivot.x + (i - 2) * 0.028 + 0.10, plume_pivot.y - 0.25, plume_pivot.z + 0.10, 0.028),
                (plume_pivot.x + (i - 2) * 0.032 + 0.16, plume_pivot.y - 0.42, plume_pivot.z - 0.12, 0.006),
            ],
            bevel_res=2,
            res_u=7,
        )
        for i in range(5)
    ]
    paint_mesh_object(join_objects(plume_objs, "w_plume"), lambda p, n: shade_srgb(CRIMSON, 0.72 + 0.36 * max(0, (p.z - plume_pivot.z + 0.15) / 0.34)), part="plume", batch="velvet", smooth=True, cavity_strength=0.25)

    cape_pivot = Vector((0, 0, 1.49))
    build_windswept_cape("cape", cape_pivot, length=1.18, width=0.45, color=shade_srgb(CRIMSON, 0.84), wind_x=0.28)

    export_model(
        os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "warrior.json"),
        origin_by_part={"head": tuple(head_pivot), "plume": tuple(plume_pivot), "cape": tuple(cape_pivot)},
    )


# ===========================================================================
# 2. DWARF — Runesmith Mountain Thane (Angular V-taper, fur pelt, twin braids)
# ===========================================================================

def build_dwarf():
    clear_scene()
    bm_jerkin, bm_trousers, bm_leather, bm_bronze, bm_gold, bm_iron, bm_fur, bm_pack = (bmesh.new() for _ in range(8))

    add_heroic_legs(bm_trousers, bm_leather, bm_bronze, hip_z=0.58, hip_x=0.145, thigh_r=0.098, boot_scale=0.92, stride=0.11, greaves=True)

    # Athletic broad-shouldered dwarf torso (V-taper, not a barrel!)
    add_loft(
        bm_jerkin,
        [
            (Vector((0, 0, 0.48)), 0.33, 0.25, 1.0),
            (Vector((0, 0, 0.64)), 0.26, 0.21, 0.2),
            (Vector((0, 0.01, 0.90)), 0.32, 0.23, 0.0),
            (Vector((0, 0, 1.04)), 0.28, 0.20, 0.0),
            (Vector((0, 0, 1.11)), 0.17, 0.14, 0.0),
        ],
        segs=20,
        fold_freq=10,
        fold_amp=0.04,
    )
    # Thick sculpted wolf-fur shoulder pelt mantle!
    add_loft(
        bm_fur,
        [
            (Vector((0, -0.02, 0.92)), 0.38, 0.28, 1.0),
            (Vector((0, -0.01, 1.05)), 0.34, 0.24, 0.8),
            (Vector((0, 0.0, 1.13)), 0.20, 0.16, 0.3),
        ],
        segs=22,
        fold_freq=14,
        fold_amp=0.07,
    )
    # Angular runic bronze breastplate & shoulder straps
    add_box(bm_bronze, Vector((0, 0.22, 0.84)), (0.34, 0.07, 0.28))
    add_box(bm_gold, Vector((0, 0.26, 0.84)), (0.09, 0.02, 0.09), rot=Matrix.Rotation(math.pi / 4, 4, "Y"))
    for side in (-1.0, 1.0):
        add_box(bm_leather, Vector((side * 0.16, 0.225, 0.82)), (0.052, 0.026, 0.38))
        add_ellipsoid(bm_gold, Vector((side * 0.16, 0.255, 0.88)), (0.032, 0.022, 0.032), segs=10, rings=6)

    add_belt(bm_leather, bm_gold, 0.64, 0.295, 0.245)

    # Iron-bound backpack + bedroll + skillet
    add_box(bm_leather, Vector((0, -0.30, 0.88)), (0.44, 0.22, 0.44))
    add_box(bm_leather, Vector((0, -0.32, 1.06)), (0.46, 0.24, 0.14), rot=Matrix.Rotation(-0.22, 4, "X"))
    for sx in (-0.13, 0.13):
        add_box(bm_gold, Vector((sx, -0.43, 0.94)), (0.052, 0.024, 0.045))
    add_tube(bm_pack, Vector((-0.27, -0.29, 1.18)), Vector((0.27, -0.29, 1.18)), 0.10, 0.10, segs=14)
    add_tube(bm_iron, Vector((0.26, -0.38, 0.80)), Vector((0.26, -0.42, 0.80)), 0.11, 0.10, segs=16)
    add_tube(bm_iron, Vector((0.26, -0.40, 0.72)), Vector((0.28, -0.40, 0.56)), 0.015, 0.015, segs=6)

    paint_mesh_object(add_subsurf(bmesh_to_object(bm_jerkin, "d_jerkin"), 1), lambda p, n: hex_to_srgb("#683e26"), part="body", batch="matte", smooth=True, ao_strength=0.28)
    paint_mesh_object(bmesh_to_object(bm_fur, "d_fur"), lambda p, n: shade_srgb(FUR_PELT, 0.85 + 0.28 * max(0, n.z)), part="body", batch="velvet", smooth=True, ao_strength=0.32, cavity_strength=0.35)
    paint_mesh_object(bmesh_to_object(bm_trousers, "d_trousers"), lambda p, n: hex_to_srgb("#343e28"), part="body", batch="matte", smooth=True, ao_strength=0.25)
    paint_mesh_object(add_bevel(bmesh_to_object(bm_leather, "d_leather"), width=0.005, segments=1), lambda p, n: TAN_LEATHER if p.y < -0.20 else DARK_LEATHER, part="body", batch="matte", smooth=True, ao_strength=0.25)
    paint_mesh_object(add_bevel(bmesh_to_object(bm_bronze, "d_bronze"), width=0.006, segments=1), lambda p, n: BRONZE, part="body", batch="metal", smooth=True, ao_strength=0.22)
    paint_mesh_object(bmesh_to_object(bm_gold, "d_gold"), lambda p, n: GOLD, part="body", batch="metal", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_iron, "d_iron"), lambda p, n: IRON, part="body", batch="metal", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_pack, "d_bedroll"), lambda p, n: hex_to_srgb("#3a5a7a"), part="body", batch="velvet", smooth=True)

    # --- HEAD: Fierce Runesmith face + twin heavy braided beard + winged horned helm ---
    head_pivot = Vector((0, 0, 1.10))
    face_c = head_pivot + Vector((0, 0, 0.115))
    build_heroic_head(
        "head",
        face_c,
        rx=0.122,
        ry=0.128,
        rz=0.130,
        skin=SKIN_WARM,
        brow_color=BEARD_COPPER,
        eye_iris=EYE_BLUE,
        nose_scale=1.32,
        jaw_width=0.92,
        thick_brows=True,
        show_mouth=False,
    )

    beard_objs = []
    for side in (-1.0, 1.0):
        beard_objs.append(
            make_curve_strand(
                f"d_stache_{side}",
                [
                    (face_c.x, face_c.y + 0.132, face_c.z - 0.038, 0.030),
                    (face_c.x + side * 0.075, face_c.y + 0.15, face_c.z - 0.058, 0.032),
                    (face_c.x + side * 0.14, face_c.y + 0.125, face_c.z - 0.052, 0.022),
                    (face_c.x + side * 0.175, face_c.y + 0.09, face_c.z - 0.010, 0.009),
                ],
                bevel_res=2,
                res_u=7,
            )
        )
    for i, (bx, bz_end, r_mid) in enumerate([
        (-0.10, -0.35, 0.044),
        (-0.05, -0.43, 0.052),
        (0.0, -0.48, 0.060),
        (0.05, -0.43, 0.052),
        (0.10, -0.35, 0.044),
    ]):
        beard_objs.append(
            make_curve_strand(
                f"d_beard_{i}",
                [
                    (face_c.x + bx * 0.85, face_c.y + 0.09, face_c.z - 0.04, r_mid * 0.85),
                    (face_c.x + bx * 1.05, face_c.y + 0.23, face_c.z - 0.17, r_mid),
                    (face_c.x + bx * 0.72, face_c.y + 0.26, face_c.z + bz_end * 0.78, r_mid * 0.80),
                    (face_c.x + bx * 0.35, face_c.y + 0.24, face_c.z + bz_end, 0.014),
                ],
                bevel_res=2,
                res_u=7,
            )
        )
    bm_bhair = bmesh.new()
    add_ellipsoid(bm_bhair, face_c + Vector((0, -0.07, -0.04)), (0.14, 0.11, 0.12), segs=14, rings=10)
    beard_objs.append(bmesh_to_object(bm_bhair, "d_bhair"))
    paint_mesh_object(join_objects(beard_objs, "d_beard"), lambda p, n: shade_srgb(BEARD_COPPER, 0.84 + 0.24 * max(0, n.y * 0.5 + 0.5)), part="head", batch="matte", smooth=True, ao_strength=0.25, cavity_strength=0.34)

    bm_helm, bm_hgold = bmesh.new(), bmesh.new()
    add_ellipsoid(bm_helm, face_c + Vector((0, 0, 0.088)), (0.155, 0.162, 0.135), segs=22, rings=12)
    add_torus(bm_helm, face_c + Vector((0, 0, 0.080)), 0.158, 0.020, segs=24, tube_segs=6)
    add_box(bm_helm, face_c + Vector((0, 0.164, 0.050)), (0.022, 0.022, 0.068))
    # Angular dwarf cheek-guards
    for side in (-1.0, 1.0):
        add_box(bm_helm, face_c + Vector((side * 0.138, 0.055, -0.015)), (0.024, 0.085, 0.11), rot=Matrix.Rotation(-side * 0.25, 4, "Z"))
    add_torus(bm_hgold, face_c + Vector((0, 0.255, -0.35)), 0.062, 0.014, segs=14, tube_segs=6)

    horn_objs = []
    for side in (-1.0, 1.0):
        add_torus(bm_hgold, face_c + Vector((side * 0.16, 0, 0.135)), 0.044, 0.013, segs=12, tube_segs=6, rot=Matrix.Rotation(math.pi / 2, 4, "Y"))
        horn_objs.append(
            make_curve_strand(
                f"d_horn_{side}",
                [
                    (face_c.x + side * 0.15, face_c.y, face_c.z + 0.135, 0.044),
                    (face_c.x + side * 0.27, face_c.y + 0.04, face_c.z + 0.18, 0.034),
                    (face_c.x + side * 0.35, face_c.y + 0.09, face_c.z + 0.29, 0.020),
                    (face_c.x + side * 0.32, face_c.y + 0.12, face_c.z + 0.42, 0.005),
                ],
                bevel_res=3,
                res_u=8,
            )
        )
    paint_mesh_object(add_bevel(bmesh_to_object(bm_helm, "d_helm"), width=0.004, segments=1), lambda p, n: shade_srgb(BRONZE, 0.90 + 0.16 * max(0, n.z)), part="head", batch="metal", smooth=True, ao_strength=0.22)
    paint_mesh_object(bmesh_to_object(bm_hgold, "d_hgold"), lambda p, n: GOLD, part="head", batch="metal", smooth=True)
    paint_mesh_object(join_objects(horn_objs, "d_horns"), lambda p, n: blend_srgb(hex_to_srgb("#bfa87e"), hex_to_srgb("#f6efe0"), min(1.0, max(0.0, (p.z - (face_c.z + 0.12)) / 0.30))), part="head", batch="matte", smooth=True)

    braid_origins = {}
    for side, name in ((-1.0, "braidL"), (1.0, "braidR")):
        bp = head_pivot + Vector((side * 0.145, 0.04, -0.02))
        braid_origins[name] = tuple(bp)
        b_obj = make_curve_strand(f"d_{name}", [(bp.x, bp.y, bp.z, 0.032), (bp.x + side * 0.025, bp.y + 0.02, bp.z - 0.11, 0.028), (bp.x + side * 0.035, bp.y + 0.025, bp.z - 0.23, 0.014)], bevel_res=2, res_u=6)
        bm_br = bmesh.new()
        for dz in (-0.08, -0.17):
            add_torus(bm_br, bp + Vector((side * 0.022, 0.018, dz)), 0.030, 0.010, segs=10, tube_segs=5)
        paint_mesh_object(b_obj, lambda p, n: BEARD_COPPER, part=name, batch="matte", smooth=True)
        paint_mesh_object(bmesh_to_object(bm_br, f"d_{name}_ring"), lambda p, n: GOLD, part=name, batch="metal", smooth=True)

    export_model(
        os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "dwarf.json"),
        origin_by_part={"head": tuple(head_pivot), **braid_origins},
    )


# ===========================================================================
# 3. RANGER — Sylvan Elven Scout (Slender heroic 7.5 heads, wind-swept hair & cloak)
# ===========================================================================

def build_ranger():
    clear_scene()
    bm_tunic, bm_trousers, bm_leather, bm_gold, bm_shaft, bm_fletch = (bmesh.new() for _ in range(6))

    add_heroic_legs(bm_trousers, bm_leather, None, hip_z=0.94, hip_x=0.10, thigh_r=0.068, boot_scale=0.98, stride=0.17, greaves=False)

    # Slender heroic V-taper tunic with dramatic flared coat-tail skirt
    add_loft(
        bm_tunic,
        [
            (Vector((0, 0, 0.66)), 0.28, 0.23, 1.0),
            (Vector((0, 0, 0.94)), 0.165, 0.14, 0.2),
            (Vector((0, 0.01, 1.22)), 0.215, 0.165, 0.0),
            (Vector((0, 0.01, 1.42)), 0.205, 0.15, 0.0),
            (Vector((0, 0.005, 1.51)), 0.105, 0.095, 0.0),
        ],
        segs=20,
        fold_freq=8,
        fold_amp=0.05,
    )
    add_loft(
        bm_leather,
        [
            (Vector((0, 0.005, 0.98)), 0.172, 0.148, 0),
            (Vector((0, 0.015, 1.26)), 0.225, 0.175, 0),
            (Vector((0, 0.01, 1.42)), 0.20, 0.155, 0),
            (Vector((0, 0.005, 1.49)), 0.12, 0.105, 0),
        ],
        segs=18,
    )
    for lz in (1.28, 1.33, 1.38):
        add_box(bm_gold, Vector((0, 0.180, lz)), (0.056, 0.014, 0.010))
    add_ellipsoid(bm_gold, Vector((0, 0.172, 1.45)), (0.038, 0.016, 0.028), segs=10, rings=6)
    # Leaf-shaped asymmetrical leather shoulder pauldron
    add_ellipsoid(bm_leather, Vector((-0.23, 0.0, 1.44)), (0.14, 0.125, 0.088), segs=14, rings=8, rot=Matrix.Rotation(-0.38, 4, "Y"))

    add_belt(bm_leather, bm_gold, 0.95, 0.188, 0.168)
    add_box(bm_leather, Vector((0, 0.180, 1.22)), (0.038, 0.020, 0.56), rot=Matrix.Rotation(-0.56, 4, "Y"))
    add_box(bm_leather, Vector((0, -0.175, 1.22)), (0.038, 0.020, 0.56), rot=Matrix.Rotation(0.56, 4, "Y"))

    # Sleek angled quiver with fletched arrows
    q_rot = Matrix.Rotation(0.38, 4, "Y")
    q_bot, q_top = Vector((0.02, -0.24, 1.02)), Vector((0.23, -0.24, 1.56))
    add_tube(bm_leather, q_bot, q_top, 0.058, 0.076, segs=14)
    add_torus(bm_gold, q_top, 0.076, 0.012, segs=14, tube_segs=6, rot=q_rot)
    q_dir = (q_top - q_bot).normalized()
    for i in range(7):
        off = Vector(((i % 3 - 1) * 0.022, (i - 3) * 0.013, 0.0))
        a0 = q_top + off - q_dir * 0.04
        a1 = a0 + q_dir * 0.24
        add_tube(bm_shaft, a0, a1, 0.006, 0.006, segs=5)
        add_tube(bm_fletch, a1 - q_dir * 0.07, a1 + q_dir * 0.04, 0.024, 0.004, segs=4)

    paint_mesh_object(add_subsurf(bmesh_to_object(bm_tunic, "r_tunic"), 1), lambda p, n: TUNIC_OLIVE, part="body", batch="matte", smooth=True, ao_strength=0.25)
    paint_mesh_object(bmesh_to_object(bm_trousers, "r_trousers"), lambda p, n: hex_to_srgb("#382c24"), part="body", batch="matte", smooth=True, ao_strength=0.25)
    paint_mesh_object(add_bevel(bmesh_to_object(bm_leather, "r_leather"), width=0.005, segments=1), lambda p, n: DARK_LEATHER if p.z < 0.45 else LEATHER, part="body", batch="matte", smooth=True, ao_strength=0.25)
    paint_mesh_object(bmesh_to_object(bm_gold, "r_gold"), lambda p, n: GOLD, part="body", batch="metal", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_shaft, "r_shaft"), lambda p, n: hex_to_srgb("#c8a878"), part="body", batch="bark", smooth=False)
    paint_mesh_object(bmesh_to_object(bm_fletch, "r_fletch"), lambda p, n: hex_to_srgb("#eae2d2") if p.y < -0.24 else CRIMSON, part="body", batch="matte", smooth=False)

    # --- HEAD: Refined elven face + wind-swept golden hair locks ---
    head_pivot = Vector((0, 0, 1.54))
    face_c = head_pivot + Vector((0, 0, 0.125))
    build_heroic_head(
        "head",
        face_c,
        rx=0.104,
        ry=0.115,
        rz=0.130,
        skin=SKIN_FAIR,
        brow_color=shade_srgb(HAIR_GOLD, 0.72),
        eye_iris=EYE_EMERALD,
        nose_scale=0.80,
        jaw_width=0.62,
        elven_ears=True,
        show_mouth=True,
    )

    hair_objs = []
    bm_cap = bmesh.new()
    add_ellipsoid(bm_cap, face_c + Vector((0, -0.022, 0.038)), (0.118, 0.125, 0.116), segs=16, rings=10)
    hair_objs.append(bmesh_to_object(bm_cap, "r_hair_cap"))
    for side in (-1.0, 1.0):
        hair_objs.append(
            make_curve_strand(
                f"r_bang_{side}",
                [
                    (face_c.x + side * 0.01, face_c.y + 0.06, face_c.z + 0.135, 0.028),
                    (face_c.x + side * 0.08, face_c.y + 0.10, face_c.z + 0.06, 0.030),
                    (face_c.x + side * 0.115 + 0.03, face_c.y + 0.07, face_c.z - 0.05, 0.022),
                    (face_c.x + side * 0.12 + 0.08, face_c.y + 0.04, face_c.z - 0.22, 0.009),
                ],
                bevel_res=2,
                res_u=7,
            )
        )
    # Wind-swept golden hair streaming dramatically to +X and back!
    for i, hx in enumerate([-0.09, -0.055, -0.02, 0.015, 0.05, 0.085]):
        hair_objs.append(
            make_curve_strand(
                f"r_backhair_{i}",
                [
                    (face_c.x + hx, face_c.y - 0.05, face_c.z + 0.07, 0.036),
                    (face_c.x + hx * 1.1 + 0.05, face_c.y - 0.11, face_c.z - 0.10, 0.038),
                    (face_c.x + hx * 1.0 + 0.14, face_c.y - 0.15, face_c.z - 0.28, 0.028),
                    (face_c.x + hx * 0.8 + 0.24, face_c.y - 0.17, face_c.z - 0.45, 0.009),
                ],
                bevel_res=2,
                res_u=7,
            )
        )
    paint_mesh_object(join_objects(hair_objs, "r_hair"), lambda p, n: blend_srgb(shade_srgb(HAIR_GOLD, 0.70), shade_srgb(HAIR_GOLD, 1.15), min(1.0, max(0.0, (p.z - (face_c.z - 0.44)) / 0.58))), part="head", batch="matte", smooth=True, ao_strength=0.22, cavity_strength=0.28)

    cape_pivot = Vector((0, 0, 1.49))
    build_windswept_cape("cape", cape_pivot, length=1.24, width=0.40, color=FOREST_CLOAK, hood=True, wind_x=0.26)

    export_model(
        os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "ranger.json"),
        origin_by_part={"head": tuple(head_pivot), "cape": tuple(cape_pivot)},
    )


# ===========================================================================
# 4. WIZARD — Arcane Archmage (High gothic collar, glowing eyes, crooked tall hat)
# ===========================================================================

def build_wizard():
    clear_scene()
    bm_robe, bm_inner, bm_gold, bm_sash, bm_book, bm_pages, bm_potion, bm_dark = (bmesh.new() for _ in range(8))

    # Tall regal sweeping midnight-indigo velvet robes
    add_loft(
        bm_robe,
        [
            (Vector((0.06, -0.04, 0.02)), 0.50, 0.44, 1.0),
            (Vector((0.02, -0.01, 0.52)), 0.36, 0.31, 0.75),
            (Vector((0, 0, 1.00)), 0.21, 0.185, 0.30),
            (Vector((0, 0, 1.32)), 0.225, 0.185, 0.1),
            (Vector((0, 0, 1.44)), 0.16, 0.145, 0.0),
        ],
        segs=26,
        fold_freq=10,
        fold_amp=0.065,
    )
    # Dramatic high upturned gothic arcane collar + sweeping shoulder mantle!
    add_loft(
        bm_robe,
        [(Vector((0, 0, 1.10)), 0.35, 0.28, 0.7), (Vector((0, 0, 1.42)), 0.17, 0.15, 0.1)],
        segs=22,
        fold_freq=8,
        fold_amp=0.055,
        cap_bottom=False,
    )
    # High flaring collar wrapping behind the head (-Y)
    add_loft(
        bm_robe,
        [(Vector((0, -0.02, 1.40)), 0.15, 0.14, 0), (Vector((0, -0.06, 1.66)), 0.23, 0.19, 0)],
        segs=14,
        arc_start=math.pi - 1.35,
        arc_len=2.7,
    )
    add_box(bm_inner, Vector((0, 0.28, 0.52)), (0.14, 0.06, 0.90), rot=Matrix.Rotation(0.24, 4, "X"))
    for side in (-1.0, 1.0):
        add_tube(bm_gold, Vector((side * 0.08, 0.20, 0.98)), Vector((side * 0.14, 0.44, 0.08)), 0.022, 0.028, segs=6)
    add_loft(bm_gold, [(Vector((0, 0, 1.085)), 0.358, 0.288, 0.7), (Vector((0, 0, 1.115)), 0.348, 0.278, 0.7)], segs=22, fold_freq=8, fold_amp=0.055, cap_bottom=False, cap_top=False)
    add_loft(bm_gold, [(Vector((0.05, -0.035, 0.03)), 0.455, 0.402, 1.0), (Vector((0.046, -0.032, 0.095)), 0.442, 0.390, 1.0)], segs=26, fold_freq=10, fold_amp=0.06, cap_bottom=False, cap_top=False)

    add_loft(bm_sash, [(Vector((0, 0, 0.96)), 0.235, 0.205, 0), (Vector((0, 0, 1.06)), 0.225, 0.195, 0)], segs=22)
    add_ellipsoid(bm_sash, Vector((0.03, 0.22, 1.00)), (0.058, 0.040, 0.050), segs=10, rings=8)
    add_tube(bm_sash, Vector((0.02, 0.22, 0.98)), Vector((-0.04, 0.32, 0.54)), 0.032, 0.046, segs=6)
    add_tube(bm_sash, Vector((0.05, 0.22, 0.98)), Vector((0.11, 0.34, 0.46)), 0.030, 0.044, segs=6)

    bk_rot = Matrix.Rotation(0.65, 4, "Z") @ Matrix.Rotation(0.1, 4, "X")
    add_box(bm_book, Vector((-0.24, -0.17, 0.84)), (0.16, 0.058, 0.22), rot=bk_rot)
    add_box(bm_pages, Vector((-0.235, -0.165, 0.84)), (0.15, 0.044, 0.20), rot=bk_rot)
    add_box(bm_gold, Vector((-0.27, -0.20, 0.84)), (0.032, 0.065, 0.042), rot=bk_rot)
    add_ellipsoid(bm_potion, Vector((0.22, -0.17, 0.86)), (0.042, 0.042, 0.045), segs=10, rings=8)
    add_tube(bm_dark, Vector((0.22, -0.17, 0.89)), Vector((0.22, -0.17, 0.94)), 0.018, 0.016, segs=8)

    paint_mesh_object(add_subsurf(add_solidify(bmesh_to_object(bm_robe, "z_robe"), thickness=0.015), 1), lambda p, n: blend_srgb(ROBE_DEEP, ROBE_MIDNIGHT, min(1.0, p.z / 0.95)), part="body", batch="velvet", smooth=True, ao_strength=0.28, cavity_strength=0.30)
    paint_mesh_object(bmesh_to_object(bm_inner, "z_inner"), lambda p, n: ROBE_DEEP, part="body", batch="velvet", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_gold, "z_gold"), lambda p, n: GOLD, part="body", batch="metal", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_sash, "z_sash"), lambda p, n: SASH_WINE, part="body", batch="velvet", smooth=True)
    paint_mesh_object(add_bevel(bmesh_to_object(bm_book, "z_book"), width=0.004, segments=1), lambda p, n: hex_to_srgb("#5c1a22"), part="body", batch="matte", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_pages, "z_pages"), lambda p, n: hex_to_srgb("#e8dcc0"), part="body", batch="matte", smooth=False)
    paint_mesh_object(bmesh_to_object(bm_potion, "z_potion"), lambda p, n: hex_to_srgb("#52e8c0"), part="body", batch="glow", smooth=True, cavity_strength=0.0)
    paint_mesh_object(bmesh_to_object(bm_dark, "z_dark"), lambda p, n: DARK_LEATHER, part="body", batch="matte", smooth=True)

    # --- HEAD: Sharp weathered archmage face with glowing arcane cyan eyes & long flowing silver beard ---
    head_pivot = Vector((0, 0, 1.44))
    face_c = head_pivot + Vector((0, 0, 0.105))
    build_heroic_head(
        "head",
        face_c,
        rx=0.108,
        ry=0.118,
        rz=0.128,
        skin=SKIN_OLDER,
        brow_color=HAIR_SILVER,
        eye_iris=EYE_ARCANE,
        glowing_eyes=True,
        nose_scale=1.18,
        jaw_width=0.72,
        thick_brows=True,
        show_mouth=False,
    )

    hair_objs = []
    for side in (-1.0, 1.0):
        hair_objs.append(
            make_curve_strand(
                f"z_stache_{side}",
                [
                    (face_c.x, face_c.y + 0.12, face_c.z - 0.038, 0.025),
                    (face_c.x + side * 0.06, face_c.y + 0.125, face_c.z - 0.058, 0.023),
                    (face_c.x + side * 0.105, face_c.y + 0.10, face_c.z - 0.10, 0.014),
                ],
                bevel_res=2,
                res_u=6,
            )
        )
    for i, (bx, bz_end, r_mid) in enumerate([
        (-0.075, -0.36, 0.038),
        (-0.035, -0.48, 0.044),
        (0.0, -0.58, 0.050),
        (0.035, -0.48, 0.044),
        (0.075, -0.36, 0.038),
    ]):
        hair_objs.append(
            make_curve_strand(
                f"z_beard_{i}",
                [
                    (face_c.x + bx * 0.85, face_c.y + 0.10, face_c.z - 0.035, r_mid * 0.85),
                    (face_c.x + bx * 1.05, face_c.y + 0.21, face_c.z - 0.18, r_mid),
                    (face_c.x + bx * 0.72 + 0.04, face_c.y + 0.27, face_c.z + bz_end * 0.72, r_mid * 0.78),
                    (face_c.x + bx * 0.30 + 0.08, face_c.y + 0.28, face_c.z + bz_end, 0.010),
                ],
                bevel_res=2,
                res_u=7,
            )
        )
    for i, hx in enumerate([-0.085, -0.04, 0.0, 0.04, 0.085]):
        hair_objs.append(
            make_curve_strand(
                f"z_backhair_{i}",
                [
                    (face_c.x + hx, face_c.y - 0.04, face_c.z + 0.03, 0.036),
                    (face_c.x + hx * 1.1, face_c.y - 0.10, face_c.z - 0.14, 0.038),
                    (face_c.x + hx * 1.0, face_c.y - 0.11, face_c.z - 0.34, 0.018),
                ],
                bevel_res=2,
                res_u=6,
            )
        )
    paint_mesh_object(join_objects(hair_objs, "z_hair"), lambda p, n: shade_srgb(HAIR_SILVER, 0.85 + 0.18 * max(0, n.z * 0.5 + 0.5)), part="head", batch="matte", smooth=True, ao_strength=0.22, cavity_strength=0.26)

    # --- HAT: Tall crooked dramatic gothic archmage hat ---
    hat_pivot = head_pivot + Vector((0, 0, 0.145))
    bm_hat, bm_hgold, bm_hsilver = bmesh.new(), bmesh.new(), bmesh.new()
    add_loft(
        bm_hat,
        [
            (hat_pivot + Vector((0, 0, -0.012)), 0.44, 0.40, 1.0),
            (hat_pivot + Vector((0, 0, 0.018)), 0.42, 0.38, 1.0),
            (hat_pivot + Vector((0, 0, 0.038)), 0.185, 0.185, 0.2),
            (hat_pivot + Vector((0.02, -0.02, 0.25)), 0.135, 0.135, 0.35),
            (hat_pivot + Vector((0.06, -0.08, 0.48)), 0.085, 0.085, 0.45),
            (hat_pivot + Vector((0.12, -0.22, 0.68)), 0.042, 0.042, 0.3),
            (hat_pivot + Vector((0.18, -0.40, 0.72)), 0.008, 0.008, 0.0),
        ],
        segs=24,
        fold_freq=6,
        fold_amp=0.075,
    )
    add_loft(bm_hgold, [(hat_pivot + Vector((0, 0, 0.028)), 0.225, 0.220, 0), (hat_pivot + Vector((0, 0, 0.098)), 0.195, 0.192, 0)], segs=24)
    add_box(bm_hsilver, hat_pivot + Vector((0, 0.212, 0.062)), (0.070, 0.024, 0.066))

    paint_mesh_object(add_subsurf(bmesh_to_object(bm_hat, "z_hat"), 1), lambda p, n: blend_srgb(shade_srgb(HAT_MIDNIGHT, 0.70), HAT_MIDNIGHT, min(1.0, max(0.0, (p.z - hat_pivot.z) / 0.55))), part="hat", batch="velvet", smooth=True, ao_strength=0.25, cavity_strength=0.28)
    paint_mesh_object(bmesh_to_object(bm_hgold, "z_hgold"), lambda p, n: GOLD, part="hat", batch="metal", smooth=True)
    paint_mesh_object(add_bevel(bmesh_to_object(bm_hsilver, "z_hsilver"), width=0.004, segments=1), lambda p, n: SILVER, part="hat", batch="metal", smooth=True)

    export_model(
        os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "wizard.json"),
        origin_by_part={"head": tuple(head_pivot), "hat": tuple(hat_pivot)},
    )


if __name__ == "__main__":
    for fn in (build_warrior, build_dwarf, build_ranger, build_wizard):
        fn()
