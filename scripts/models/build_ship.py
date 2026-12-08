"""
Sculpts a dramatic, MTG card-art inspired gothic fantasy galleon in Blender
and exports it to src/lobby/diorama/meshes/ship.json.

Design pillars (MTG Ixalan / Innistrad aesthetic):
  - Aggressive high-sheer crescent hull sweeping steeply to a 3-tier gothic stern castle
  - Pointed lancet-arch glowing stern windows with gilded gothic tracery & buttresses
  - Twin wrought-iron stern lanterns + sculpted winged dragon figurehead at the prow
  - Raked masts, crow's nests, sweeping yards, full billowing crescent sails with
    crimson/gold heraldic stripe, dense standing rigging, and streaming swallowtail pennons

Run live via blender-mcp or headlessly via:
  blender --background --python scripts/models/build_ship.py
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
    render_preview,
    shade_srgb,
)

# Rich MTG nocturnal-gothic palette (sRGB)
HULL_EBONY = hex_to_srgb("#221713")
HULL_TIMBER = hex_to_srgb("#3e281d")
HULL_WEATH = hex_to_srgb("#543a2a")
DECK_WOOD = hex_to_srgb("#684d35")
MAST_WOOD = hex_to_srgb("#5a402a")
GOLD_GILT = hex_to_srgb("#d4a242")
BRONZE_DARK = hex_to_srgb("#7e5b2c")
IRON_DARK = hex_to_srgb("#22242c")
ROPE_DARK = hex_to_srgb("#261f1a")
SAIL_IVORY = hex_to_srgb("#d8ccb4")
SAIL_SHADE = hex_to_srgb("#948670")
HERALD_RED = hex_to_srgb("#9c2220")
WINDOW_AMBER = hex_to_srgb("#ffbc54")
LANTERN_CORE = hex_to_srgb("#ffe08a")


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


def hull_half_beam(t: float) -> float:
    """t in [-1 (stern), +1 (bow)]. Sleek galleon beam with sharp prow."""
    if t >= 0.0:
        return 2.05 * (1.0 - t ** 2.0) ** 0.78
    u = -t
    return 2.05 * (1.0 - 0.34 * (u ** 1.75))


def hull_sheer_z(t: float) -> float:
    """Dramatic crescent sheer rising high toward stern castle & sweeping bow."""
    return 1.55 + 0.65 * (t * t) + 1.05 * (max(0.0, -t) ** 1.7) + 0.62 * (max(0.0, t) ** 1.9)


def hull_keel_z(t: float) -> float:
    base = -0.95
    if t > 0.62:
        u = (t - 0.62) / 0.38
        return base + 2.35 * (u ** 1.9)
    if t < -0.76:
        u = (-t - 0.76) / 0.24
        return base + 0.85 * (u ** 1.7)
    return base


def hull_profile(t: float, s: float) -> tuple[float, float]:
    """Cross-section at station t, vertical s in [0..1] with pronounced gothic tumblehome."""
    bw = hull_half_beam(t)
    kz = hull_keel_z(t)
    gz = hull_sheer_z(t)
    z = kz + (gz - kz) * s
    if s < 0.02:
        return (0.04, z)
    belly = math.sin(min(1.0, s / 0.62) * math.pi * 0.5)
    tumble = 1.0 - 0.20 * (max(0.0, (s - 0.56) / 0.44) ** 1.45)
    if t < -0.68:
        tm = (-t - 0.68) / 0.32
        belly = belly * (1.0 - tm * 0.22) + (s ** 0.48) * (tm * 0.22)
    return (max(0.04, bw * belly * tumble), z)


def add_cyl(bm, p0: Vector, p1: Vector, r0: float, r1: float, segs: int = 8, cap: bool = True):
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


def add_box(bm, size: tuple[float, float, float], mat: Matrix):
    res = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(bm, matrix=mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0)), verts=res["verts"])


def add_tapered_cabin(bm, y0: float, y1: float, z0: float, z1: float, inset: float = 0.04, tumble: float = 0.14):
    n_y = 6
    rings = []
    for i in range(n_y + 1):
        y = y0 + (y1 - y0) * (i / n_y)
        t = max(-1.0, min(1.0, (y - (-6.2)) / (7.2 - (-6.2)) * 2.0 - 1.0))
        hx_bot = max(0.35, hull_profile(t, 0.96)[0] - inset)
        hx_top = max(0.28, hx_bot * (1.0 - tumble))
        rings.append([
            bm.verts.new(Vector((hx_bot, y, z0))),
            bm.verts.new(Vector((hx_top, y, z1))),
            bm.verts.new(Vector((-hx_top, y, z1))),
            bm.verts.new(Vector((-hx_bot, y, z0))),
        ])
    for i in range(n_y):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((r0[k], r1[k], r1[kn], r0[kn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


def add_lancet_window(bm_frame, bm_glow, center: Vector, w: float, h: float, rot_z: float = 0.0):
    """Pointed gothic lancet arch window with mullion tracery and warm glowing panes."""
    rot = Matrix.Translation(center) @ Matrix.Rotation(rot_z, 4, "Z")
    # Outer vertical jambs & sill
    add_box(bm_frame, (0.045, 0.12, h * 0.72), rot @ Matrix.Translation((-w * 0.5, 0, -h * 0.14)))
    add_box(bm_frame, (0.045, 0.12, h * 0.72), rot @ Matrix.Translation((w * 0.5, 0, -h * 0.14)))
    add_box(bm_frame, (w + 0.09, 0.14, 0.055), rot @ Matrix.Translation((0, 0, -h * 0.5)))
    # Pointed lancet arch gables
    arch_len = math.hypot(w * 0.52, h * 0.30)
    ang = math.atan2(h * 0.28, w * 0.5)
    add_box(bm_frame, (arch_len, 0.12, 0.05), rot @ Matrix.Translation((-w * 0.25, 0, h * 0.34)) @ Matrix.Rotation(ang, 4, "Y"))
    add_box(bm_frame, (arch_len, 0.12, 0.05), rot @ Matrix.Translation((w * 0.25, 0, h * 0.34)) @ Matrix.Rotation(-ang, 4, "Y"))
    # Central mullion & transom bar
    add_box(bm_frame, (0.032, 0.13, h * 0.92), rot @ Matrix.Translation((0, -0.015, -0.02)))
    add_box(bm_frame, (w * 0.92, 0.13, 0.032), rot @ Matrix.Translation((0, -0.015, 0.04)))
    # Glowing pane (pointed top)
    p_pts = [
        Vector((-w * 0.44, -0.02, -h * 0.46)),
        Vector((w * 0.44, -0.02, -h * 0.46)),
        Vector((w * 0.44, -0.02, h * 0.18)),
        Vector((0.0, -0.02, h * 0.44)),
        Vector((-w * 0.44, -0.02, h * 0.18)),
    ]
    front_v = [bm_glow.verts.new(rot @ p) for p in p_pts]
    back_v = [bm_glow.verts.new(rot @ (p + Vector((0, 0.06, 0)))) for p in p_pts]
    bm_glow.faces.new(front_v)
    bm_glow.faces.new(list(reversed(back_v)))


def build_hull():
    bm = bmesh.new()
    y_min, y_max = -6.2, 7.2
    n_len, n_prof = 24, 10

    rings = []
    for i in range(n_len + 1):
        t = -1.0 + 2.0 * (i / n_len)
        y = y_min + (y_max - y_min) * (i / n_len)
        pts = [(*hull_profile(t, j / n_prof),)[::1] for j in range(n_prof + 1)]
        ring_pts = [(hx, y, z) for hx, z in pts]
        hx_top, z_top = hull_profile(t, 1.0)
        in_x = max(0.02, hx_top - 0.16)
        deck_z = z_top - 0.48
        ring_pts += [(in_x, y, z_top), (in_x, y, deck_z), (-in_x, y, deck_z), (-in_x, y, z_top)]
        ring_pts += [(-hx, y, z) for hx, z in reversed(pts)]
        rings.append([bm.verts.new(Vector(p)) for p in ring_pts])

    m = len(rings[0])
    for i in range(n_len):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(m):
            kn = (k + 1) % m
            bm.faces.new((r0[k], r1[k], r1[kn], r0[kn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

    # Sweeping keel & high gothic curved stempost
    keel_pts = [Vector((0.0, y_min + (y_max - y_min) * (i / n_len), hull_keel_z(-1.0 + 2.0 * i / n_len) - 0.10)) for i in range(n_len + 1)]
    keel_pts += [Vector((0.0, y_max + 0.55, 2.35)), Vector((0.0, y_max + 1.15, 3.25))]
    for i in range(len(keel_pts) - 1):
        add_cyl(bm, keel_pts[i], keel_pts[i + 1], 0.13, 0.11, segs=6)

    # Heavy dark rubbing wales & vertical gothic hull ribs
    for s_wale in (0.48, 0.68, 0.86, 0.98):
        for side in (-1.0, 1.0):
            pts = [Vector((side * (hull_profile(-1 + 2 * i / n_len, s_wale)[0] + 0.04), y_min + (y_max - y_min) * i / n_len, hull_profile(-1 + 2 * i / n_len, s_wale)[1])) for i in range(n_len + 1)]
            for i in range(len(pts) - 1):
                add_cyl(bm, pts[i], pts[i + 1], 0.062, 0.062, segs=5, cap=False)

    obj = bmesh_to_object(bm, "ShipHull")

    def hull_col(wpos: Vector, wnorm: Vector):
        if wnorm.z > 0.68 and wpos.z > 1.0 and abs(wpos.x) < 1.85:
            plank = 0.90 + 0.14 * math.sin(wpos.x * 18.0 + math.sin(wpos.y * 2.2))
            return shade_srgb(DECK_WOOD, plank)
        water_t = max(0.0, min(1.0, (wpos.z - 0.05) / 0.85))
        plank_band = 0.86 + 0.20 * math.sin(wpos.z * 12.0)
        base = blend_srgb(HULL_EBONY, HULL_TIMBER, water_t)
        return shade_srgb(base, plank_band)

    paint_mesh_object(obj, hull_col, part="ship", batch="bark", smooth=True, ao_strength=0.30, sharp_angle=44.0, cavity_strength=0.28)


def build_superstructure_and_figurehead():
    bm_wood = bmesh.new()
    bm_gilt = bmesh.new()
    bm_glow = bmesh.new()
    bm_iron = bmesh.new()

    # Towering 3-tier gothic stern castle following hull tumblehome
    add_tapered_cabin(bm_wood, -6.35, -2.20, 2.25, 3.68, inset=0.02, tumble=0.10)
    add_tapered_cabin(bm_wood, -6.48, -3.75, 3.64, 4.72, inset=0.14, tumble=0.10)
    # Ornate arched stern gallery deck & gothic carved buttresses
    add_box(bm_wood, (2.55, 0.56, 0.18), Matrix.Translation((0.0, -6.58, 2.92)))
    for bx in (-1.05, -0.42, 0.42, 1.05):
        add_box(bm_gilt, (0.14, 0.48, 0.62), Matrix.Translation((bx, -6.46, 2.60)) @ Matrix.Rotation(math.radians(-20), 4, "X"))
    # High gothic arched taffrail crest with central finial spire
    add_box(bm_gilt, (2.28, 0.18, 0.24), Matrix.Translation((0.0, -6.48, 4.84)))
    add_box(bm_gilt, (1.42, 0.20, 0.34), Matrix.Translation((0.0, -6.48, 5.10)))
    add_cyl(bm_gilt, Vector((0, -6.48, 5.25)), Vector((0, -6.48, 5.82)), 0.12, 0.015, 6)

    # Pointed gothic lancet windows on lower gallery (5) & upper poop (3)
    for wx in (-0.86, -0.43, 0.0, 0.43, 0.86):
        add_lancet_window(bm_gilt, bm_glow, Vector((wx, -6.50, 3.38)), 0.34, 0.72)
    for wx in (-0.60, 0.0, 0.60):
        add_lancet_window(bm_gilt, bm_glow, Vector((wx, -6.52, 4.30)), 0.40, 0.68)
    # Side quarter-gallery lancet windows
    for side in (-1.0, 1.0):
        for wy in (-5.45, -4.55):
            t_w = (wy - (-6.2)) / (7.2 - (-6.2)) * 2.0 - 1.0
            wx_s = (hull_profile(t_w, 0.96)[0] - 0.14) * 0.94
            add_lancet_window(bm_gilt, bm_glow, Vector((side * wx_s, wy, 4.22)), 0.36, 0.62, rot_z=side * math.pi / 2)

    # Three ornate wrought-iron gothic stern lanterns (tall central + twin flanking)
    for lx, lz, sc in ((0.0, 5.38, 1.18), (-0.98, 4.92, 0.85), (0.98, 4.92, 0.85)):
        add_cyl(bm_iron, Vector((lx, -6.52, lz - 0.28)), Vector((lx, -6.62, lz)), 0.04 * sc, 0.04 * sc, 6)
        add_cyl(bm_iron, Vector((lx, -6.62, lz)), Vector((lx, -6.62, lz + 0.10 * sc)), 0.17 * sc, 0.22 * sc, 6)
        add_cyl(bm_glow, Vector((lx, -6.62, lz + 0.10 * sc)), Vector((lx, -6.62, lz + 0.48 * sc)), 0.16 * sc, 0.20 * sc, 6)
        add_cyl(bm_iron, Vector((lx, -6.62, lz + 0.48 * sc)), Vector((lx, -6.62, lz + 0.82 * sc)), 0.24 * sc, 0.02 * sc, 6)

    # Poop & quarterdeck gothic balustrades
    for side in (-1.0, 1.0):
        p_a, p_b = Vector((side * 1.12, -6.42, 5.18)), Vector((side * 1.32, -3.76, 5.18))
        add_cyl(bm_wood, p_a, p_b, 0.052, 0.052, 6)
        for i in range(6):
            pt = p_a.lerp(p_b, i / 5)
            add_cyl(bm_wood, Vector((pt.x, pt.y, 4.70)), pt, 0.032, 0.032, 5, cap=False)
        q_a, q_b = Vector((side * 1.46, -3.74, 4.14)), Vector((side * 1.60, -2.22, 4.14))
        add_cyl(bm_wood, q_a, q_b, 0.052, 0.052, 6)
        for i in range(4):
            pt = q_a.lerp(q_b, i / 3)
            add_cyl(bm_wood, Vector((pt.x, pt.y, 3.66)), pt, 0.032, 0.032, 5, cap=False)
    add_box(bm_wood, (2.62, 0.10, 0.10), Matrix.Translation((0.0, -3.76, 5.18)))

    # Forecastle with gothic battlements
    add_tapered_cabin(bm_wood, 3.65, 6.45, 2.05, 3.12, inset=0.04, tumble=0.12)
    for side in (-1.0, 1.0):
        f_a, f_b = Vector((side * 1.24, 3.72, 3.52)), Vector((side * 0.66, 6.25, 3.52))
        add_cyl(bm_wood, f_a, f_b, 0.05, 0.05, 6)
        for i in range(5):
            pt = f_a.lerp(f_b, i / 4)
            add_cyl(bm_wood, Vector((pt.x, pt.y, 3.10)), pt, 0.032, 0.032, 5, cap=False)

    # Deck cargo hatch, lashed ship's boat, barrels, helm wheel, cannons & anchor
    add_box(bm_wood, (1.55, 1.85, 0.30), Matrix.Translation((0.0, 1.25, 1.48)))
    add_cyl(bm_wood, Vector((0.78, -1.65, 1.70)), Vector((0.78, 0.30, 1.70)), 0.35, 0.30, 8)
    for bx, by in ((-0.92, -1.2), (-0.92, -0.5), (-0.80, 2.3)):
        add_cyl(bm_wood, Vector((bx, by, 1.32)), Vector((bx, by, 2.02)), 0.23, 0.23, 10)
    # Rudder + iron pintles
    add_box(bm_wood, (0.18, 0.80, 2.95), Matrix.Translation((0.0, -6.54, 0.65)))
    for rz in (-0.35, 0.65, 1.65):
        add_box(bm_iron, (0.24, 0.62, 0.10), Matrix.Translation((0.0, -6.42, rz)))
    # Flank cannons + lifted gunport lids
    for side in (-1.0, 1.0):
        for gy in (-2.0, -0.5, 1.0, 2.5):
            t = (gy - (-6.2)) / (7.2 - (-6.2)) * 2.0 - 1.0
            hx, gz = hull_profile(t, 0.82)
            add_cyl(bm_iron, Vector((side * (hx - 0.12), gy, gz)), Vector((side * (hx + 0.38), gy, gz + 0.02)), 0.09, 0.072, 8)
            add_box(bm_wood, (0.30, 0.36, 0.055), Matrix.Translation((side * (hx + 0.16), gy, gz + 0.28)) @ Matrix.Rotation(math.radians(side * -28), 4, "Y"))
    # Hanging iron anchor
    anc = Vector((1.35, 5.75, 2.65))
    add_cyl(bm_iron, anc, anc + Vector((0.08, 0, -1.2)), 0.06, 0.055, 6)
    add_box(bm_wood, (0.78, 0.13, 0.13), Matrix.Translation(anc + Vector((0.02, 0, -0.18))))
    add_cyl(bm_iron, anc + Vector((0.08, 0, -1.14)), anc + Vector((0.08, 0.38, -0.88)), 0.055, 0.02, 5)
    add_cyl(bm_iron, anc + Vector((0.08, 0, -1.14)), anc + Vector((0.08, -0.38, -0.88)), 0.055, 0.02, 5)

    # Sculpted gilded dragon / sea-serpent figurehead surging forward under the bowsprit!
    fig_objs = [
        make_curve_strand(
            "fig_neck",
            [
                (0.0, 6.75, 2.35, 0.22),
                (0.0, 7.65, 2.95, 0.18),
                (0.0, 8.35, 3.65, 0.16),
                (0.0, 8.75, 3.55, 0.10),
            ],
            bevel_res=3,
            res_u=8,
        )
    ]
    for side in (-1.0, 1.0):
        # Swept-back gilded dragon wings along the prow cheeks
        fig_objs.append(
            make_curve_strand(
                f"fig_wing_{side}",
                [
                    (side * 0.18, 7.35, 2.85, 0.10),
                    (side * 0.72, 6.85, 3.35, 0.12),
                    (side * 1.15, 6.05, 3.75, 0.06),
                    (side * 1.32, 5.45, 3.60, 0.02),
                ],
                bevel_res=2,
                res_u=7,
            )
        )
        # Swept horns on dragon head
        fig_objs.append(
            make_curve_strand(
                f"fig_horn_{side}",
                [
                    (side * 0.08, 8.28, 3.72, 0.045),
                    (side * 0.22, 7.95, 4.02, 0.028),
                    (side * 0.30, 7.65, 4.22, 0.008),
                ],
                bevel_res=2,
                res_u=5,
            )
        )
    fig = join_objects(fig_objs, "ShipFigurehead")
    paint_mesh_object(fig, lambda p, n: blend_srgb(BRONZE_DARK, GOLD_GILT, max(0, n.z * 0.5 + 0.5)), part="ship", batch="metal", smooth=True, ao_strength=0.22, cavity_strength=0.30)

    paint_mesh_object(
        bmesh_to_object(bm_wood, "ShipSuperstructure"),
        lambda p, n: shade_srgb(HULL_WEATH if p.z > 3.5 else HULL_TIMBER, 0.90 + 0.15 * math.sin(p.z * 9.0)),
        part="ship",
        batch="bark",
        smooth=False,
        ao_strength=0.28,
        cavity_strength=0.22,
    )
    paint_mesh_object(bmesh_to_object(bm_gilt, "ShipGilt"), lambda p, n: GOLD_GILT, part="ship", batch="metal", smooth=True, ao_strength=0.18)
    paint_mesh_object(bmesh_to_object(bm_iron, "ShipIron"), lambda p, n: IRON_DARK, part="ship", batch="metal", smooth=True, ao_strength=0.22)
    paint_mesh_object(
        bmesh_to_object(bm_glow, "ShipWindows"),
        lambda p, n: LANTERN_CORE if p.z > 4.7 else WINDOW_AMBER,
        part="ship",
        batch="glow",
        smooth=False,
        cavity_strength=0.0,
    )


def build_masts_sails_and_rigging():
    bm_spar = bmesh.new()
    bm_sail = bmesh.new()
    bm_rope = bmesh.new()
    bm_pennon = bmesh.new()

    # Sweeping steep bowsprit + jib-boom + spritsail yard
    bs_base = Vector((0.0, 5.8, 2.85))
    bs_tip = Vector((0.0, 12.2, 5.95))
    add_cyl(bm_spar, bs_base, bs_tip, 0.20, 0.065, 8)
    bs_mid = bs_base.lerp(bs_tip, 0.56)
    add_cyl(bm_spar, bs_mid + Vector((-1.95, 0, -0.15)), bs_mid + Vector((1.95, 0, -0.15)), 0.052, 0.052, 6)
    add_cyl(bm_rope, Vector((0.0, 7.45, 2.35)), bs_mid, 0.024, 0.024, 3, cap=False)
    add_cyl(bm_rope, Vector((0.0, 7.65, 2.95)), bs_tip, 0.022, 0.022, 3, cap=False)

    # Tall raked gothic masts with dramatic full billowing crescent sails!
    # (y, base_z, height, base_r, rake_y, yards: [(frac, half_span, drop, billow, stripe)])
    masts = [
        (
            2.95,
            1.45,
            11.4,
            0.21,
            -0.45,
            [
                (0.42, 2.75, 2.65, 0.85, False),
                (0.73, 2.05, 1.95, 0.62, False),
            ],
        ),
        (
            -0.55,
            1.40,
            14.2,
            0.25,
            -0.65,
            [
                (0.39, 3.45, 3.35, 1.15, True),
                (0.68, 2.65, 2.35, 0.78, False),
                (0.88, 1.75, 1.35, 0.45, False),
            ],
        ),
        (
            -4.10,
            3.55,
            8.4,
            0.16,
            -0.55,
            [
                (0.52, 2.05, 1.95, 0.62, False),
            ],
        ),
    ]

    mast_tops = []
    for my, base_z, height, base_r, rake_y, yards in masts:
        p_bot = Vector((0.0, my, base_z))
        p_top = Vector((0.0, my + rake_y, base_z + height))
        mast_tops.append(p_top)
        add_cyl(bm_spar, p_bot, p_top, base_r, base_r * 0.38, 10)

        if height > 9.5:
            nest_p = p_bot.lerp(p_top, 0.57)
            add_cyl(bm_spar, nest_p, nest_p + Vector((0, 0, 0.16)), 0.44, 0.74, 10)
            add_cyl(bm_spar, nest_p + Vector((0, 0, 0.16)), nest_p + Vector((0, 0, 0.62)), 0.74, 0.82, 10)

        yard_yaw = 0.24
        cy, sy = math.cos(yard_yaw), math.sin(yard_yaw)
        for frac, half_span, drop, billow, _stripe in yards:
            yc = p_bot.lerp(p_top, frac)
            p_left = yc + Vector((-half_span * cy, -half_span * sy + 0.18, 0))
            p_right = yc + Vector((half_span * cy, half_span * sy + 0.18, 0))
            add_cyl(bm_spar, p_left, p_right, 0.048, 0.048, 6)
            add_cyl(bm_spar, p_left.lerp(p_right, 0.22), p_left.lerp(p_right, 0.78), 0.082, 0.082, 6)

            # Dramatic MTG wind-filled billowing crescent sail (single sheet -> Solidify!)
            nx, nz = 12, 7
            grid = []
            for ix in range(nx + 1):
                u = ix / nx
                su = math.sin(u * math.pi)
                # Slight arched foot (clews dip lower than center) + subtle wind ripple
                foot_arch = 1.0 - 0.16 * (su ** 1.3)
                row = []
                for iz in range(nz + 1):
                    v = iz / nz
                    sv = math.sin(v * math.pi)
                    bp = p_left.lerp(p_right, u)
                    fwd = billow * sv * (0.38 + 0.62 * su) + 0.06 * math.sin(u * math.pi * 5.0) * v
                    # Taper width slightly near bottom corners
                    pinch = (u - 0.5) * 0.12 * v * half_span
                    row.append(bm_sail.verts.new(bp + Vector((-sy * fwd - pinch * cy, cy * fwd - pinch * sy, -v * drop * foot_arch))))
                grid.append(row)
            for ix in range(nx):
                for iz in range(nz):
                    bm_sail.faces.new((grid[ix][iz], grid[ix + 1][iz], grid[ix + 1][iz + 1], grid[ix][iz + 1]))

        # Standing shrouds & ratlines
        shroud_top = p_bot.lerp(p_top, 0.58 if height > 9.5 else 0.72)
        t_st = max(-0.95, min(0.95, (my - (-6.2)) / (7.2 - (-6.2)) * 2.0 - 1.0))
        hx_ch, gz_ch = hull_profile(t_st, 0.96)
        for side in (-1.0, 1.0):
            top_p = shroud_top + Vector((side * 0.16, 0, 0))
            bots = [Vector((side * (hx_ch + 0.08), my + dy, gz_ch)) for dy in (-0.75, -0.25, 0.25, 0.75)]
            for b in bots:
                add_cyl(bm_rope, b, top_p, 0.018, 0.014, 3, cap=False)
            for r_step in range(1, 8):
                rf = r_step / 8.5
                add_cyl(bm_rope, bots[0].lerp(top_p, rf), bots[-1].lerp(top_p, rf), 0.011, 0.011, 3, cap=False)

    # Sweeping stays
    add_cyl(bm_rope, mast_tops[0] - Vector((0, 0, 1.4)), bs_tip, 0.024, 0.018, 3, cap=False)
    add_cyl(bm_rope, mast_tops[0] - Vector((0, 0, 3.6)), bs_mid, 0.024, 0.018, 3, cap=False)
    add_cyl(bm_rope, mast_tops[1] - Vector((0, 0, 1.1)), mast_tops[0] - Vector((0, 0, 3.2)), 0.024, 0.02, 3, cap=False)
    add_cyl(bm_rope, mast_tops[1] - Vector((0, 0, 4.4)), Vector((0, 2.95, 2.8)), 0.026, 0.022, 3, cap=False)
    add_cyl(bm_rope, mast_tops[2] - Vector((0, 0, 0.7)), mast_tops[1] - Vector((0, 0, 4.8)), 0.022, 0.018, 3, cap=False)
    add_cyl(bm_rope, mast_tops[2] - Vector((0, 0, 0.5)), Vector((0, -6.4, 4.9)), 0.022, 0.018, 3, cap=False)

    # Long dramatic streaming crimson swallowtail pennon at mainmast peak!
    pennon_origin = mast_tops[1] - Vector((0, 0, 0.18))
    pn = 10
    p_top, p_bot = [], []
    for i in range(pn + 1):
        u = i / pn
        px = -u * 3.4
        py = math.sin(u * math.tau * 1.15) * 0.28 * u
        half_h = 0.30 * (1.0 - 0.72 * u)
        p_top.append(bm_pennon.verts.new(pennon_origin + Vector((px, py, half_h))))
        p_bot.append(bm_pennon.verts.new(pennon_origin + Vector((px, py, -half_h))))
    for i in range(pn):
        bm_pennon.faces.new((p_top[i], p_top[i + 1], p_bot[i + 1], p_bot[i]))

    paint_mesh_object(bmesh_to_object(bm_spar, "ShipMasts"), lambda p, n: MAST_WOOD, part="ship", batch="bark", smooth=True, ao_strength=0.22)

    o_sail = add_solidify(bmesh_to_object(bm_sail, "ShipSails"), thickness=0.06, offset=0.0)
    def sail_col(p: Vector, n: Vector):
        # Bold crimson heraldic cross-band on main lower sail!
        if -1.6 < p.y < 1.2 and 4.0 < p.z < 7.2:
            if abs(p.x) < 0.38 or abs(p.z - 5.55) < 0.32:
                return shade_srgb(HERALD_RED, 0.88 + 0.20 * max(0, n.z * 0.5 + 0.5))
        return blend_srgb(SAIL_SHADE, SAIL_IVORY, 0.42 + 0.58 * max(0.0, n.z * 0.5 + 0.5))

    paint_mesh_object(o_sail, sail_col, part="ship", batch="velvet", smooth=True, ao_strength=0.25, cavity_strength=0.24)
    paint_mesh_object(bmesh_to_object(bm_rope, "ShipRigging"), lambda p, n: ROPE_DARK, part="ship", batch="matte", smooth=False, cavity_strength=0.0)

    o_pennon = add_solidify(bmesh_to_object(bm_pennon, "ShipPennon"), thickness=0.025, offset=0.0)
    paint_mesh_object(o_pennon, lambda p, n: shade_srgb(HERALD_RED, 0.85 + 0.25 * max(0, n.z)), part="pennon", batch="velvet", smooth=True)
    return tuple(pennon_origin)


def main():
    clear_scene()
    build_hull()
    build_superstructure_and_figurehead()
    pennon_origin = build_masts_sails_and_rigging()

    out_json = os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "ship.json")
    export_model(out_json, origin_by_part={"pennon": pennon_origin})
    return pennon_origin


if __name__ == "__main__":
    main()
