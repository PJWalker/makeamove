"""
Sculpts MTG-inspired gothic harbour architecture & dockside props in Blender:
  - beaconTower: Craggy coastal sea-stack + gothic buttressed stone beacon tower + iron brazier
  - seaStack: Dramatic jagged coastal monolith spire for horizon depth
  - lampPost & lampBody: Ornate gothic wrought-iron streetlamp & swinging hexagonal lantern
  - barrelStack: Iron-banded oak cargo barrels & timber crate cluster
  - bollard: Cast-iron harbour mooring bollard with coiled rope

Exports to src/lobby/diorama/meshes/harbourProps.json.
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
    add_subsurf,
    add_weathering,
    add_bevel,
    blend_srgb,
    bmesh_to_object,
    clear_scene,
    export_model,
    hex_to_srgb,
    make_curve_strand,
    paint_mesh_object,
    shade_srgb,
)

BASALT_DARK = hex_to_srgb("#222630")
STONE_GOTH = hex_to_srgb("#464a56")
STONE_LIGHT = hex_to_srgb("#686c7a")
IRON = hex_to_srgb("#22242c")
WOOD_DARK = hex_to_srgb("#3e2a1e")
WOOD_MID = hex_to_srgb("#6a4a30")
ROPE_TAN = hex_to_srgb("#a88c60")
FIRE_AMBER = hex_to_srgb("#ffbe58")
FIRE_CORE = hex_to_srgb("#ffe694")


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


def add_box(bm, center: Vector, size: tuple[float, float, float], rot: Matrix | None = None):
    res = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(
        bm,
        matrix=Matrix.Translation(center) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0)),
        verts=res["verts"],
    )


def build_beacon_tower():
    """Craggy basalt sea-stack crowned by a gothic buttressed stone beacon tower & blazing iron brazier."""
    bm_rock = bmesh.new()
    # Multi-tiered craggy sea-stack rock base
    for rx, ry, rz, rad, h in [
        (0.0, 0.0, -0.5, 4.2, 4.2),
        (-2.2, 1.1, -0.6, 2.3, 3.0),
        (2.4, -0.8, -0.6, 2.5, 2.6),
        (0.6, 2.2, -0.7, 2.0, 2.2),
    ]:
        res = bmesh.ops.create_icosphere(bm_rock, subdivisions=2, radius=1.0)
        for v in res["verts"]:
            n = 1.0 + 0.24 * math.sin(v.co.x * 4.2 + rx) * math.cos(v.co.y * 3.8 + ry)
            z_scl = h * (0.65 if v.co.z > 0 else 0.45)
            v.co = Vector((rx + v.co.x * rad * n, ry + v.co.y * rad * n, rz + (v.co.z + 0.5) * z_scl))

    bm_stone = bmesh.new()
    bm_iron = bmesh.new()
    bm_glow = bmesh.new()

    # Tapered octagonal gothic tower shaft
    add_cyl(bm_stone, Vector((0, 0, 2.2)), Vector((0, 0, 11.4)), 1.65, 1.12, segs=8)
    # Flared stone corbel gallery crown
    add_cyl(bm_stone, Vector((0, 0, 11.2)), Vector((0, 0, 12.1)), 1.12, 1.58, segs=8)
    add_cyl(bm_stone, Vector((0, 0, 12.1)), Vector((0, 0, 12.6)), 1.58, 1.52, segs=8)
    # 4 gothic flying buttresses & pinnacle spires around the tower
    for i in range(4):
        a = i * math.pi * 0.5 + math.pi * 0.25
        ca, sa = math.cos(a), math.sin(a)
        rot = Matrix.Rotation(a, 4, "Z")
        add_box(bm_stone, Vector((ca * 1.65, sa * 1.65, 5.2)), (0.95, 0.42, 6.2), rot=rot)
        add_cyl(bm_stone, Vector((ca * 1.95, sa * 1.95, 8.2)), Vector((ca * 1.85, sa * 1.85, 9.6)), 0.28, 0.04, segs=4)
        # Crown merlons & iron beacon posts
        add_box(bm_stone, Vector((ca * 1.38, sa * 1.38, 12.9)), (0.42, 0.42, 0.65), rot=rot)
        add_cyl(bm_iron, Vector((ca * 0.92, sa * 0.92, 12.5)), Vector((ca * 0.72, sa * 0.72, 14.9)), 0.08, 0.06, segs=6)
    # Pointed gothic iron cupola roof over the beacon fire
    add_cyl(bm_iron, Vector((0, 0, 14.8)), Vector((0, 0, 16.5)), 1.05, 0.03, segs=8)
    # Iron brazier bowl & glowing fire beacon core
    add_cyl(bm_iron, Vector((0, 0, 12.5)), Vector((0, 0, 13.0)), 0.62, 0.88, segs=8)
    res_f = bmesh.ops.create_icosphere(bm_glow, subdivisions=2, radius=0.72)
    bmesh.ops.transform(bm_glow, matrix=Matrix.Translation((0, 0, 13.55)) @ Matrix.Diagonal((1.0, 1.0, 1.45, 1.0)), verts=res_f["verts"])
    # Warm gothic arrow-slit windows down the tower shaft
    for wz in (6.5, 9.2):
        for a in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
            add_box(bm_glow, Vector((math.cos(a) * 1.32, math.sin(a) * 1.32, wz)), (0.18, 0.22, 0.85), rot=Matrix.Rotation(a, 4, "Z"))

    paint_mesh_object(bmesh_to_object(bm_rock, "beacon_rock"), lambda p, n: blend_srgb(BASALT_DARK, STONE_GOTH, max(0, n.z * 0.6 + 0.2)), part="beaconTower", batch="basalt", smooth=False, ao_strength=0.32)
    paint_mesh_object(bmesh_to_object(bm_stone, "beacon_stone"), lambda p, n: blend_srgb(STONE_GOTH, STONE_LIGHT, max(0, (p.z - 2.0) / 11.0) * 0.55), part="beaconTower", batch="masonry", smooth=False, ao_strength=0.25)
    paint_mesh_object(bmesh_to_object(bm_iron, "beacon_iron"), lambda p, n: IRON, part="beaconTower", batch="metal", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_glow, "beacon_glow"), lambda p, n: FIRE_CORE if p.z > 12.5 else FIRE_AMBER, part="beaconTower", batch="glow", smooth=True, cavity_strength=0.0)


def build_sea_stack():
    """Dramatic jagged coastal monolith / sea-arch spire for MTG horizon silhouette."""
    bm = bmesh.new()
    for sx, sy, h, r_b, r_t in [
        (0.0, 0.0, 14.5, 3.6, 0.45),
        (-2.8, 0.9, 9.2, 2.4, 0.35),
        (3.1, -0.6, 6.8, 2.2, 0.40),
    ]:
        n_z = 6
        rings = []
        for iz in range(n_z + 1):
            t = iz / n_z
            r = r_b + (r_t - r_b) * (t ** 0.85)
            lean_x = sx + t * (1.2 if sx >= 0 else -0.9)
            ring = []
            for k in range(7):
                a = (k / 7.0) * math.tau + t * 0.35
                crag = 0.78 + 0.42 * abs(math.sin(a * 2.5 + iz * 1.3 + sx))
                ring.append(bm.verts.new(Vector((lean_x + math.cos(a) * r * crag, sy + math.sin(a) * r * crag, -0.8 + t * h))))
            rings.append(ring)
        for iz in range(n_z):
            for k in range(7):
                kn = (k + 1) % 7
                bm.faces.new((rings[iz][k], rings[iz][kn], rings[iz + 1][kn], rings[iz + 1][k]))
        bm.faces.new(rings[-1])

    stack = bmesh_to_object(bm, "sea_stack")
    add_subsurf(stack, 2)
    add_weathering(stack, strength=0.35, size=1.4)
    paint_mesh_object(
        stack,
        lambda p, n: blend_srgb(BASALT_DARK, STONE_GOTH, max(0, min(1, p.z / 14.0)) * 0.65),
        part="seaStack",
        batch="basalt",
        ao_strength=0.35,
    )


def build_gothic_lamp():
    """Ornate wrought-iron gothic dockside lamp post + separate swinging hexagonal lantern."""
    bm_post = bmesh.new()
    # Stepped octagonal iron base + fluted tall pole + finial
    add_cyl(bm_post, Vector((0, 0, 0.0)), Vector((0, 0, 0.42)), 0.16, 0.11, segs=8)
    add_cyl(bm_post, Vector((0, 0, 0.42)), Vector((0, 0, 3.28)), 0.075, 0.048, segs=8)
    add_cyl(bm_post, Vector((0, 0, 3.28)), Vector((0, 0, 3.55)), 0.07, 0.012, segs=6)
    paint_mesh_object(bmesh_to_object(bm_post, "lamp_pole"), lambda p, n: IRON, part="lampPost", batch="metal", smooth=True)

    # Graceful scrolled wrought-iron bracket arm extending toward -X (0.76m)
    arm = make_curve_strand(
        "lamp_arm",
        [
            (0.0, 0.0, 2.75, 0.032),
            (-0.28, 0.0, 3.16, 0.026),
            (-0.64, 0.0, 3.22, 0.022),
            (-0.76, 0.0, 2.98, 0.018),
        ],
        bevel_res=2,
        res_u=8,
    )
    scroll = make_curve_strand(
        "lamp_scroll",
        [
            (-0.04, 0.0, 2.48, 0.020),
            (-0.22, 0.0, 2.76, 0.018),
            (-0.42, 0.0, 2.98, 0.016),
            (-0.34, 0.0, 2.82, 0.014),
        ],
        bevel_res=2,
        res_u=7,
    )
    for o in (arm, scroll):
        paint_mesh_object(o, lambda p, n: IRON, part="lampPost", batch="metal", smooth=True)

    # Separate swinging hexagonal gothic lantern (origin at (-0.76, 0, 2.98))
    lp = Vector((-0.76, 0.0, 2.98))
    bm_liron = bmesh.new()
    bm_lglow = bmesh.new()
    add_cyl(bm_liron, lp, lp + Vector((0, 0, -0.22)), 0.014, 0.014, segs=5)
    add_cyl(bm_liron, lp + Vector((0, 0, -0.22)), lp + Vector((0, 0, -0.34)), 0.04, 0.17, segs=6)
    add_cyl(bm_lglow, lp + Vector((0, 0, -0.34)), lp + Vector((0, 0, -0.62)), 0.135, 0.105, segs=6)
    add_cyl(bm_liron, lp + Vector((0, 0, -0.62)), lp + Vector((0, 0, -0.74)), 0.12, 0.018, segs=6)
    # 6 vertical corner iron ribs around the glowing glass
    for i in range(6):
        a = (i / 6.0) * math.tau
        add_cyl(
            bm_liron,
            lp + Vector((math.cos(a) * 0.145, math.sin(a) * 0.145, -0.34)),
            lp + Vector((math.cos(a) * 0.115, math.sin(a) * 0.115, -0.62)),
            0.012,
            0.012,
            segs=4,
            cap=False,
        )

    paint_mesh_object(bmesh_to_object(bm_liron, "lamp_cage"), lambda p, n: IRON, part="lampBody", batch="metal", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_lglow, "lamp_glass"), lambda p, n: FIRE_AMBER, part="lampBody", batch="glow", smooth=True, cavity_strength=0.0)
    return tuple(lp)


def build_dock_cargo_and_bollard():
    """Iron-banded oak barrels + crate cluster, and cast-iron mooring bollard with rope."""
    # 1. Barrel + crate stack
    bm_wood = bmesh.new()
    bm_iron = bmesh.new()
    for bx, by, h, r in ((0.0, 0.0, 0.72, 0.24), (0.44, 0.16, 0.68, 0.22)):
        # Bulged oak barrel
        n_z = 5
        rings = []
        for iz in range(n_z + 1):
            v = iz / n_z
            bulge = 1.0 + 0.16 * math.sin(v * math.pi)
            rings.append([bm_wood.verts.new(Vector((bx + math.cos(k / 12 * math.tau) * r * bulge, by + math.sin(k / 12 * math.tau) * r * bulge, v * h))) for k in range(12)])
        for iz in range(n_z):
            for k in range(12):
                kn = (k + 1) % 12
                bm_wood.faces.new((rings[iz][k], rings[iz][kn], rings[iz + 1][kn], rings[iz + 1][k]))
        bm_wood.faces.new(list(reversed(rings[0])))
        bm_wood.faces.new(rings[-1])
        # Iron hoops
        for hz in (0.14 * h, 0.84 * h):
            add_cyl(bm_iron, Vector((bx, by, hz)), Vector((bx, by, hz + 0.045)), r * 1.10, r * 1.10, segs=12, cap=False)
    # Weathered timber crate beside barrels
    add_box(bm_wood, Vector((-0.36, -0.18, 0.28)), (0.54, 0.54, 0.56), rot=Matrix.Rotation(0.28, 4, "Z"))
    paint_mesh_object(add_bevel(bmesh_to_object(bm_wood, "cargo_wood"), width=0.008, segments=1), lambda p, n: shade_srgb(WOOD_MID, 0.88 + 0.18 * math.sin(p.z * 16.0)), part="barrelStack", batch="bark", smooth=True, ao_strength=0.25)
    paint_mesh_object(bmesh_to_object(bm_iron, "cargo_iron"), lambda p, n: IRON, part="barrelStack", batch="metal", smooth=True)

    # 2. Cast-iron mooring bollard with wrapped rope coils
    bm_bol = bmesh.new()
    bm_rope = bmesh.new()
    add_cyl(bm_bol, Vector((0, 0, 0.0)), Vector((0, 0, 0.10)), 0.26, 0.24, segs=10)
    add_cyl(bm_bol, Vector((0, 0, 0.10)), Vector((0, 0, 0.58)), 0.16, 0.14, segs=10)
    add_cyl(bm_bol, Vector((0, 0, 0.56)), Vector((0, 0, 0.68)), 0.21, 0.19, segs=10)
    for rz in (0.20, 0.27, 0.34):
        add_cyl(bm_rope, Vector((0, 0, rz)), Vector((0, 0, rz + 0.055)), 0.19, 0.19, segs=12, cap=False)
    paint_mesh_object(bmesh_to_object(bm_bol, "bollard_iron"), lambda p, n: IRON, part="bollard", batch="metal", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_rope, "bollard_rope"), lambda p, n: ROPE_TAN, part="bollard", batch="matte", smooth=True)


def main():
    clear_scene()
    build_beacon_tower()
    build_sea_stack()
    lamp_pivot = build_gothic_lamp()
    build_dock_cargo_and_bollard()

    out_json = os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "harbourProps.json")
    export_model(out_json, origin_by_part={"lampBody": lamp_pivot})


if __name__ == "__main__":
    main()
