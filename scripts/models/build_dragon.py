"""
Sculpts a dramatic, articulated dark-fantasy dragon in Blender and exports it
to src/lobby/diorama/meshes/dragon.json.

Exported in neutral greyscale/luminance vertex colours (carrying sculpted cavity
AO, scale/rib shading, and ridge highlights) split into semantic parts so
dragon.ts can tint hide, belly, spines, wing membranes, horns, and glowing eyes
dynamically for each elemental dragon kind (fire, acid, frost, gold).

Coordinate note:
  In lair.ts / dragon.ts, the dragon sits coiled around (0, 0, 0) facing +Z
  (toward the party!). In Blender (+Y -> Diorama -Z), facing Diorama +Z means
  facing Blender -Y!
  Pivots (Diorama -> Blender (dx, -dz, dy)):
    shoulder / neck pivot: Diorama (-1.6, 1.4, 1.4) -> Blender (-1.6, -1.4, 1.4)
    head pivot (world):    Diorama (0.2, 3.6, 3.4)  -> Blender (0.2, -3.4, 3.6)
    jaw pivot (world):     Diorama (0.2, 3.5, 3.46) -> Blender (0.2, -3.46, 3.5)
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
    bmesh_to_object,
    clear_scene,
    export_model,
    make_curve_strand,
    paint_mesh_object,
    render_preview,
)

WHITE = (0.94, 0.94, 0.94)
LIGHT = (0.86, 0.86, 0.86)
MID = (0.72, 0.72, 0.72)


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


def catmull_rom(pts: list[Vector], t: float) -> Vector:
    n = len(pts) - 1
    u = max(0.0, min(1.0, t)) * n
    i = min(n - 1, int(u))
    f = u - i
    p0 = pts[max(0, i - 1)]
    p1 = pts[i]
    p2 = pts[min(n, i + 1)]
    p3 = pts[min(n, i + 2)]
    f2, f3 = f * f, f * f * f
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * f
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * f3
    )


def add_sculpted_tube(
    bm,
    pts: list[Vector],
    r_fn,
    *,
    segs_along: int = 36,
    segs_around: int = 16,
    scale_ripples: float = 0.06,
    ridge_top: float = 0.14,
):
    """Builds a muscular, organically ridged draconic body/neck/tail tube along a Catmull-Rom spline."""
    rings = []
    centers = [catmull_rom(pts, i / segs_along) for i in range(segs_along + 1)]
    for i, c in enumerate(centers):
        t = i / segs_along
        prev_c = centers[max(0, i - 1)]
        next_c = centers[min(segs_along, i + 1)]
        tang = (next_c - prev_c).normalized()
        up_ref = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((0, 1, 0))
        right = tang.cross(up_ref).normalized()
        up = right.cross(tang).normalized()
        rx, rz = r_fn(t)
        ring = []
        for k in range(segs_around):
            a = (k / segs_around) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            # Subtle dorsal spine ridge at top (sa > 0.7) + organic scale/rib undulation
            dorsal = ridge_top * max(0.0, sa - 0.55) ** 1.5
            rib = scale_ripples * math.sin(t * math.tau * 18.0 + (k % 2) * 1.1)
            local = right * (ca * rx * (1.0 + rib)) + up * (sa * rz * (1.0 + rib + dorsal))
            ring.append(bm.verts.new(c + local))
        rings.append(ring)

    for i in range(segs_along):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs_around):
            kn = (k + 1) % segs_around
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return centers


def add_cyl(bm, p0: Vector, p1: Vector, r0: float, r1: float, segs: int = 8, cap: bool = True):
    vec = p1 - p0
    if vec.length < 1e-4:
        return
    z_ax = vec.normalized()
    ref = Vector((0, 0, 1)) if abs(z_ax.z) < 0.9 else Vector((1, 0, 0))
    x_ax = ref.cross(z_ax).normalized()
    y_ax = z_ax.cross(x_ax).normalized()
    r_a, r_b = [], []
    for i in range(segs):
        a = (i / segs) * math.tau
        n = x_ax * math.cos(a) + y_ax * math.sin(a)
        r_a.append(bm.verts.new(p0 + n * r0))
        r_b.append(bm.verts.new(p1 + n * r1))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((r_a[i], r_a[j], r_b[j], r_b[i]))
    if cap:
        bm.faces.new(list(reversed(r_a)))
        bm.faces.new(r_b)


def add_ellipsoid(bm, center: Vector, radii: tuple[float, float, float], segs: int = 14, rings: int = 10, rot: Matrix | None = None):
    res = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    mat = Matrix.Translation(center) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0))
    bmesh.ops.transform(bm, matrix=mat, verts=res["verts"])


def add_box(bm, center: Vector, size: tuple[float, float, float], rot: Matrix | None = None):
    res = bmesh.ops.create_cube(bm, size=1.0)
    mat = Matrix.Translation(center) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.transform(bm, matrix=mat, verts=res["verts"])


def paint_neutral(obj, *, part: str, batch: str = "scales", smooth: bool = True, ao: float = 0.28, cavity: float = 0.34):
    def col(p: Vector, n: Vector):
        # Smooth upward lighting gradient baked lightly into neutral luminance so tinting stays rich
        v = 0.80 + 0.18 * max(0.0, n.z * 0.5 + 0.5)
        return (v, v, v)
    return paint_mesh_object(obj, col, part=part, batch=batch, smooth=smooth, ao_strength=ao, cavity_strength=cavity)


def build_body_and_limbs():
    # Coiled muscular body from tail tip to heavy shoulders (Blender coords: +Y = away, -Y = toward party)
    coil_pts = [
        Vector((3.7, -2.5, 0.25)),
        Vector((4.6, -0.1, 0.35)),
        Vector((3.2, 2.7, 0.55)),
        Vector((0.0, 3.5, 0.85)),
        Vector((-3.1, 2.2, 1.0)),
        Vector((-3.4, -0.4, 1.2)),
        Vector((-1.6, -1.4, 1.45)),
    ]
    bm_hide = bmesh.new()
    centers = add_sculpted_tube(
        bm_hide,
        coil_pts,
        lambda t: (
            0.10 + 1.25 * (t ** 0.9) + math.sin(t * math.pi) * 0.28,
            0.09 + 1.12 * (t ** 0.9) + math.sin(t * math.pi) * 0.22,
        ),
        segs_along=44,
        segs_around=16,
        scale_ripples=0.055,
        ridge_top=0.18,
    )
    # Muscular armored chest swell at the shoulders
    add_ellipsoid(bm_hide, Vector((-1.4, -1.45, 1.42)), (1.32, 1.25, 1.12), segs=18, rings=12)

    # Four powerful muscular clawed limbs planted on the hoard
    limb_specs = [
        ([Vector((-2.35, -1.25, 1.5)), Vector((-2.65, -1.85, 0.72)), Vector((-2.6, -2.3, 0.12))], 0.50),
        ([Vector((-0.45, -1.35, 1.5)), Vector((0.05, -1.9, 0.72)), Vector((-0.05, -2.35, 0.12))], 0.50),
        ([Vector((2.75, 1.8, 1.25)), Vector((3.7, 1.0, 0.72)), Vector((3.85, 0.25, 0.12))], 0.58),
    ]
    bm_claws = bmesh.new()
    for pts, thick in limb_specs:
        add_sculpted_tube(bm_hide, pts, lambda t, th=thick: (th * (1.0 - 0.45 * t), th * (1.0 - 0.45 * t)), segs_along=12, segs_around=10, scale_ripples=0.04, ridge_top=0.05)
        foot = pts[-1]
        for claw_i in (-1, 0, 1):
            base = foot + Vector((claw_i * 0.18, -0.18, 0.08))
            tip = base + Vector((claw_i * 0.14, -0.36, -0.08))
            add_cyl(bm_claws, base, tip, 0.068, 0.012, segs=6)

    # Armored ventral belly plates running along the chest & coil underside
    bm_belly = bmesh.new()
    for i in range(6, len(centers) - 1, 2):
        t = i / (len(centers) - 1)
        c = centers[i]
        r = 0.10 + 1.15 * (t ** 0.9) + math.sin(t * math.pi) * 0.22
        add_ellipsoid(bm_belly, c + Vector((0, 0, -r * 0.55)), (r * 0.72, r * 0.72, r * 0.42), segs=10, rings=6)

    # Dramatic serrated dorsal spine blades & spade tail-blade!
    bm_spines = bmesh.new()
    for i in range(2, len(centers), 2):
        t = i / (len(centers) - 1)
        c = centers[i]
        r = 0.10 + 1.12 * (t ** 0.9) + math.sin(t * math.pi) * 0.22
        h = 0.25 + 0.72 * t
        prev_c = centers[max(0, i - 1)]
        tang = (c - prev_c).normalized()
        tip = c + Vector((0, 0, r * 0.85 + h)) - tang * (h * 0.45)
        add_cyl(bm_spines, c + Vector((0, 0, r * 0.75)), tip, 0.08 + 0.10 * t, 0.012, segs=5)
    # Wicked barbed tail-spade at tip (centers[0])
    tail_tip = centers[0]
    for side in (-1.0, 1.0):
        add_box(bm_spines, tail_tip + Vector((side * 0.18, -0.32, 0.04)), (0.32, 0.58, 0.06), rot=Matrix.Rotation(side * 0.45, 4, "Z"))

    paint_neutral(bmesh_to_object(bm_hide, "dragon_body_hide"), part="body_hide", batch="scales")
    paint_neutral(bmesh_to_object(bm_belly, "dragon_body_belly"), part="body_belly", batch="matte", cavity=0.28)
    paint_neutral(bmesh_to_object(bm_spines, "dragon_body_spines"), part="body_spines", batch="scales", smooth=False, cavity=0.25)
    paint_neutral(bmesh_to_object(bm_claws, "dragon_body_claws"), part="body_claws", batch="matte", smooth=True, cavity=0.18)


def build_wings():
    """Massive sculpted bat-like dragon wings arched dramatically on left & right flanks."""
    bone_objs = []
    bm_mem = bmesh.new()

    for side in (-1.0, 1.0):
        # Shoulder root on dragon back, arching out & up into a dramatic threat spread (keeping top-centre clear!)
        sh = Vector((-1.4 + side * 0.95, -0.95, 2.25))
        elbow = Vector((-1.4 + side * 2.55, 0.25, 3.65))
        wrist = Vector((-1.4 + side * 4.35, -0.35, 5.15))

        # Muscular wing arm & forearm
        bone_objs.append(
            make_curve_strand(
                f"wing_arm_{side}",
                [
                    (sh.x, sh.y, sh.z, 0.28),
                    (elbow.x, elbow.y, elbow.z, 0.22),
                    (wrist.x, wrist.y, wrist.z, 0.17),
                ],
                bevel_res=3,
                res_u=7,
            )
        )
        # Wing-thumb hooked talon at wrist
        bone_objs.append(
            make_curve_strand(
                f"wing_thumb_{side}",
                [
                    (wrist.x, wrist.y, wrist.z, 0.10),
                    (wrist.x + side * 0.35, wrist.y - 0.35, wrist.z + 0.55, 0.05),
                    (wrist.x + side * 0.45, wrist.y - 0.55, wrist.z + 0.85, 0.01),
                ],
                bevel_res=2,
                res_u=5,
            )
        )

        # 4 sweeping elongated wing finger spars fanning down & back
        finger_tips = [
            Vector((wrist.x + side * 2.95, wrist.y + 0.85, wrist.z + 0.95)),
            Vector((wrist.x + side * 2.55, wrist.y + 1.85, wrist.z - 1.15)),
            Vector((wrist.x + side * 1.45, wrist.y + 2.35, wrist.z - 2.65)),
            Vector((wrist.x - side * 0.15, wrist.y + 2.45, wrist.z - 3.35)),
        ]
        finger_curves = []
        for fi, tip in enumerate(finger_tips):
            mid = wrist.lerp(tip, 0.52) + Vector((0, -0.35, 0.45 - fi * 0.12))
            bone_objs.append(
                make_curve_strand(
                    f"wing_finger_{side}_{fi}",
                    [
                        (wrist.x, wrist.y, wrist.z, 0.11 - fi * 0.012),
                        (mid.x, mid.y, mid.z, 0.065 - fi * 0.008),
                        (tip.x, tip.y, tip.z, 0.018),
                    ],
                    bevel_res=2,
                    res_u=6,
                )
            )
            finger_curves.append([wrist, mid, tip])

        # Trailing anchor back to body flank
        flank = Vector((-1.4 + side * 1.15, 0.85, 1.55))
        finger_curves.append([sh, elbow.lerp(flank, 0.45), flank])

        # Sculpted taut scalloped leathery membrane panels between adjacent fingers!
        for p_idx in range(len(finger_curves) - 1):
            c_a = finger_curves[p_idx]
            c_b = finger_curves[p_idx + 1]
            nu, nv = 5, 6
            grid = []
            for iu in range(nu + 1):
                u = iu / nu  # 0 (wrist) -> 1 (outer scalloped edge)
                pa = catmull_rom(c_a, u)
                pb = catmull_rom(c_b, u)
                row = []
                for iv in range(nv + 1):
                    v = iv / nv
                    pt = pa.lerp(pb, v)
                    # Deep bat-wing scallop cutout along trailing edge (u near 1) + wind billow
                    scallop = math.sin(v * math.pi)
                    pull_in = (u ** 2.4) * scallop * 0.65
                    pt = pt.lerp(wrist, pull_in * 0.35) + Vector((0, -0.22 * scallop * u, 0.12 * scallop * u))
                    row.append(bm_mem.verts.new(pt))
                grid.append(row)
            for iu in range(nu):
                for iv in range(nv):
                    bm_mem.faces.new((grid[iu][iv], grid[iu + 1][iv], grid[iu + 1][iv + 1], grid[iu][iv + 1]))

    paint_neutral(join_objects(bone_objs, "dragon_wing_bones"), part="wings_bone", batch="scales", smooth=True, cavity=0.25)
    o_mem = add_solidify(bmesh_to_object(bm_mem, "dragon_wing_mem"), thickness=0.045, offset=0.0)
    paint_neutral(o_mem, part="wings_membrane", batch="velvet", smooth=True, ao=0.30, cavity=0.35)


def build_neck_and_head():
    # Pivots in Blender space
    shoulder = Vector((-1.6, -1.4, 1.4))
    head_p = Vector((0.2, -3.4, 3.6))
    jaw_p = Vector((0.2, -3.46, 3.5))

    # --- NECK (S-curved muscular draconic neck) ---
    neck_pts = [
        shoulder,
        Vector((-0.65, -2.05, 2.55)),
        Vector((-0.05, -2.75, 3.35)),
        head_p,
    ]
    bm_nhide = bmesh.new()
    ncenters = add_sculpted_tube(
        bm_nhide,
        neck_pts,
        lambda t: (1.12 - 0.56 * t, 1.05 - 0.52 * t),
        segs_along=24,
        segs_around=16,
        scale_ripples=0.05,
        ridge_top=0.16,
    )
    bm_nbelly = bmesh.new()
    bm_nspines = bmesh.new()
    for i in range(1, len(ncenters) - 1, 2):
        t = i / (len(ncenters) - 1)
        c = ncenters[i]
        r = 1.05 - 0.52 * t
        # Ribbed ventral throat armor plates
        add_ellipsoid(bm_nbelly, c + Vector((0, -r * 0.55, -r * 0.32)), (r * 0.68, r * 0.45, r * 0.42), segs=10, rings=6)
        # Swept-back dorsal neck spines
        h = 0.58 - 0.18 * t
        add_cyl(bm_nspines, c + Vector((0, r * 0.4, r * 0.72)), c + Vector((0, r * 0.85 + h * 0.5, r * 0.85 + h)), 0.11, 0.012, segs=5)

    paint_neutral(bmesh_to_object(bm_nhide, "dragon_neck_hide"), part="neck_hide", batch="scales")
    paint_neutral(bmesh_to_object(bm_nbelly, "dragon_neck_belly"), part="neck_belly", batch="matte")
    paint_neutral(bmesh_to_object(bm_nspines, "dragon_neck_spines"), part="neck_spines", batch="scales", smooth=False)

    # --- HEAD (Sleek, ferocious Subsurf-sculpted reptilian draconic skull facing -Y!) ---
    bm_skull = bmesh.new()
    bm_fangs = bmesh.new()
    bm_eyes = bmesh.new()
    bm_hspines = bmesh.new()

    # Loft a sleek tapered reptilian skull from back of cranium (+0.55) to pointed snout tip (-1.75)
    skull_sections = [
        (0.55, 0.34, 0.28, 0.14),   # occiput / neck join
        (0.15, 0.56, 0.44, 0.18),   # broad cheekbones / cranium
        (-0.28, 0.48, 0.38, 0.16),  # eye socket narrowing
        (-0.75, 0.34, 0.26, 0.12),  # mid snout bridge
        (-1.25, 0.25, 0.21, 0.10),  # narrow snarling muzzle
        (-1.62, 0.20, 0.17, 0.08),  # flared nostril tip
        (-1.82, 0.07, 0.09, 0.04),  # pointed reptilian snout beak
    ]
    s_rings = []
    segs_s = 12
    for sy, rx, rz, cz in skull_sections:
        ring = []
        for k in range(segs_s):
            a = (k / segs_s) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            # Flatter bottom palate (sa < 0) and sharp angular dorsal snout crest (sa > 0.7)
            z_off = sa * rz * (0.45 if sa < 0 else (1.0 + 0.18 * max(0, sa - 0.6)))
            ring.append(bm_skull.verts.new(head_p + Vector((ca * rx, sy, cz + z_off))))
        s_rings.append(ring)
    for i in range(len(s_rings) - 1):
        r0, r1 = s_rings[i], s_rings[i + 1]
        for k in range(segs_s):
            kn = (k + 1) % segs_s
            bm_skull.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm_skull.faces.new(list(reversed(s_rings[0])))
    bm_skull.faces.new(s_rings[-1])

    # Swept sculpted brow ridges (NURBS curves!), nostrils, glowing eyes, fangs, and cheek spikes
    brow_objs = []
    for side in (-1.0, 1.0):
        brow_objs.append(
            make_curve_strand(
                f"dragon_brow_{side}",
                [
                    (head_p.x + side * 0.18, head_p.y - 0.85, head_p.z + 0.24, 0.055),
                    (head_p.x + side * 0.36, head_p.y - 0.38, head_p.z + 0.36, 0.095),
                    (head_p.x + side * 0.44, head_p.y + 0.15, head_p.z + 0.38, 0.075),
                ],
                bevel_res=2,
                res_u=6,
            )
        )
        add_ellipsoid(bm_skull, head_p + Vector((side * 0.13, -1.52, 0.18)), (0.075, 0.12, 0.07), segs=8, rings=6)
        add_ellipsoid(bm_eyes, head_p + Vector((side * 0.35, -0.34, 0.22)), (0.085, 0.13, 0.06), segs=10, rings=6)
        for fi, (fy, fl) in enumerate(((-0.78, 0.22), (-1.05, 0.18), (-1.30, 0.25), (-1.52, 0.28))):
            add_cyl(bm_fangs, head_p + Vector((side * (0.24 - fi * 0.03), fy, 0.02)), head_p + Vector((side * (0.22 - fi * 0.03), fy - 0.02, 0.02 - fl)), 0.032, 0.005, segs=5)
        for si in range(4):
            base = head_p + Vector((side * (0.48 - si * 0.02), 0.10 + si * 0.14, 0.04 - si * 0.08))
            tip = base + Vector((side * (0.45 - si * 0.06), 0.42 + si * 0.05, 0.08 - si * 0.06))
            add_cyl(bm_hspines, base, tip, 0.062 - si * 0.008, 0.008, segs=6)

    for si in range(4):
        add_cyl(bm_hspines, head_p + Vector((0, -0.60 - si * 0.26, 0.32 - si * 0.03)), head_p + Vector((0, -0.46 - si * 0.26, 0.48 - si * 0.04)), 0.042, 0.007, segs=5)

    horn_objs = []
    for side in (-1.0, 1.0):
        horn_objs.append(
            make_curve_strand(
                f"dragon_horn_main_{side}",
                [
                    (head_p.x + side * 0.28, head_p.y + 0.18, head_p.z + 0.36, 0.145),
                    (head_p.x + side * 0.62, head_p.y + 0.85, head_p.z + 0.72, 0.105),
                    (head_p.x + side * 0.78, head_p.y + 1.65, head_p.z + 0.62, 0.062),
                    (head_p.x + side * 0.65, head_p.y + 2.38, head_p.z + 0.94, 0.012),
                ],
                bevel_res=3,
                res_u=9,
            )
        )
        horn_objs.append(
            make_curve_strand(
                f"dragon_horn_sub_{side}",
                [
                    (head_p.x + side * 0.40, head_p.y + 0.12, head_p.z + 0.16, 0.092),
                    (head_p.x + side * 0.78, head_p.y + 0.65, head_p.z + 0.28, 0.052),
                    (head_p.x + side * 0.96, head_p.y + 1.15, head_p.z + 0.42, 0.010),
                ],
                bevel_res=2,
                res_u=7,
            )
        )

    o_skull = add_subsurf(bmesh_to_object(bm_skull, "dragon_head_base"), 1)
    paint_neutral(join_objects([o_skull, *brow_objs], "dragon_head_hide"), part="head_hide", batch="scales", smooth=True, cavity=0.34)
    paint_neutral(join_objects(horn_objs, "dragon_head_horns"), part="head_horns", batch="matte", smooth=True, cavity=0.26)
    paint_neutral(bmesh_to_object(bm_hspines, "dragon_head_spines"), part="head_spines", batch="scales", smooth=False)
    paint_neutral(bmesh_to_object(bm_fangs, "dragon_head_fangs"), part="head_fangs", batch="matte", smooth=True, cavity=0.1)
    paint_neutral(bmesh_to_object(bm_eyes, "dragon_head_eyes"), part="head_eyes", batch="glow", smooth=True, ao=0.0, cavity=0.0)

    # --- HINGED LOWER JAW (Sleek tapered Subsurf mandible with chin spikes & fangs) ---
    bm_jaw = bmesh.new()
    bm_jfangs = bmesh.new()
    jaw_sections = [
        (0.15, 0.34, 0.16, -0.06),
        (-0.45, 0.28, 0.15, -0.10),
        (-1.05, 0.21, 0.13, -0.12),
        (-1.48, 0.14, 0.11, -0.10),
        (-1.65, 0.05, 0.06, -0.06),
    ]
    j_rings = []
    for jy, rx, rz, cz in jaw_sections:
        j_rings.append([
            bm_jaw.verts.new(jaw_p + Vector((math.cos(k / 10 * math.tau) * rx, jy, cz + math.sin(k / 10 * math.tau) * rz)))
            for k in range(10)
        ])
    for i in range(len(j_rings) - 1):
        r0, r1 = j_rings[i], j_rings[i + 1]
        for k in range(10):
            kn = (k + 1) % 10
            bm_jaw.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm_jaw.faces.new(list(reversed(j_rings[0])))
    bm_jaw.faces.new(j_rings[-1])
    add_cyl(bm_jaw, jaw_p + Vector((0, -1.35, -0.18)), jaw_p + Vector((0, -1.08, -0.45)), 0.075, 0.012, segs=5)
    for side in (-1.0, 1.0):
        for fi, (fy, fl) in enumerate(((-0.75, 0.16), (-1.02, 0.16), (-1.32, 0.22))):
            add_cyl(bm_jfangs, jaw_p + Vector((side * (0.18 - fi * 0.025), fy, -0.04)), jaw_p + Vector((side * (0.17 - fi * 0.025), fy - 0.02, -0.04 + fl)), 0.028, 0.005, segs=5)

    paint_neutral(add_subsurf(bmesh_to_object(bm_jaw, "dragon_jaw_hide"), 1), part="jaw_hide", batch="scales", smooth=True)
    paint_neutral(bmesh_to_object(bm_jfangs, "dragon_jaw_fangs"), part="jaw_fangs", batch="matte", smooth=True, cavity=0.1)

    return {
        "neck_hide": tuple(shoulder),
        "neck_belly": tuple(shoulder),
        "neck_spines": tuple(shoulder),
        "head_hide": tuple(head_p),
        "head_horns": tuple(head_p),
        "head_spines": tuple(head_p),
        "head_fangs": tuple(head_p),
        "head_eyes": tuple(head_p),
        "jaw_hide": tuple(jaw_p),
        "jaw_fangs": tuple(jaw_p),
    }


def main():
    clear_scene()
    build_body_and_limbs()
    build_wings()
    origins = build_neck_and_head()

    out_json = os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "dragon.json")
    export_model(out_json, origin_by_part=origins)

    preview_dir = os.environ.get("PREVIEW_DIR")
    if preview_dir:
        render_preview(os.path.join(preview_dir, "dragon_front34.png"), (3.5, -11.5, 4.8), (0.0, -1.2, 2.5), res=(640, 480))
        render_preview(os.path.join(preview_dir, "dragon_head.png"), (1.8, -6.8, 4.4), (0.2, -3.4, 3.6), res=(480, 480))


if __name__ == "__main__":
    main()
