"""
Sculpts classic dark-fantasy painterly scene landmarks & props in Blender
(generic medieval/gothic/natural fantasy — no specific IP landmarks), designed
to frame scenes on the left/right thirds while leaving top-centre negative space.

Exports to src/lobby/diorama/meshes/sceneLandmarks.json:
  - gothicGatehouse: Twin ruined gothic watchtower piers with open-sky broken arch
  - gothicBrazier: Ornate wrought-iron clawed tripod brazier
  - forestWaystone: Mossy weathered standing stone monolith with faint rune glow
  - ruinedPillar: Broken gothic fluted stone column & arch stub
  - canyonSpire: Layered wind-carved terracotta sandstone needle spire
  - alpineShrine: Snow-capped weathered mountain shrine stone
  - crystalObelisk: Dark basalt carved obelisk veined with glowing crystal
  - obsidianPillar: Shattered gothic obsidian column with scorched gold bands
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

STONE_DARK = hex_to_srgb("#3e404c")
STONE_MID = hex_to_srgb("#626470")
STONE_LIGHT = hex_to_srgb("#888a96")
MOSS_GREEN = hex_to_srgb("#365838")
IRON = hex_to_srgb("#22242c")
GOLD = hex_to_srgb("#d4a03c")
BASALT = hex_to_srgb("#1e202c")
OBSIDIAN = hex_to_srgb("#181622")
SNOW = hex_to_srgb("#eef4fc")
SAND_DARK = hex_to_srgb("#883e26")
SAND_MID = hex_to_srgb("#ba623a")
SAND_LIGHT = hex_to_srgb("#d88e56")
RUNE_CYAN = hex_to_srgb("#72e4d8")
RUNE_CRYSTAL = hex_to_srgb("#88c8ff")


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


def build_gothic_gatehouse():
    """Twin ruined gothic gatehouse towers with broken open-centre arch (keeps top-centre sky clear!)."""
    bm = bmesh.new()
    for side in (-1.0, 1.0):
        tx = side * 3.1
        h = 9.2 if side == -1.0 else 7.6
        # Stepped plinth + tapered octagonal/square gothic tower
        add_box(bm, Vector((tx, 0, 0.8)), (2.5, 2.5, 1.6))
        add_box(bm, Vector((tx, 0, h * 0.5)), (2.1, 2.1, h))
        # Outer gothic buttress & spire pinnacle
        add_box(bm, Vector((tx + side * 1.15, 0, h * 0.34)), (0.85, 1.1, h * 0.68))
        add_cyl(bm, Vector((tx + side * 1.2, 0, h * 0.68)), Vector((tx + side * 1.15, 0, h * 0.68 + 1.9)), 0.42, 0.04, segs=4)
        # Flared machicolation crown & broken battlements
        add_box(bm, Vector((tx, 0, h + 0.35)), (2.45, 2.45, 0.72))
        for bx in (-0.85, 0.0, 0.85):
            if side == 1.0 and bx == 0.0:
                continue
            add_box(bm, Vector((tx + bx, -0.95, h + 0.95)), (0.52, 0.42, 0.62))
        # Broken arch springer jutting inward (leaving centre gap open to sky!)
        add_box(
            bm,
            Vector((tx - side * 1.25, 0, 5.4)),
            (1.45, 1.5, 0.95),
            rot=Matrix.Rotation(side * 0.38, 4, "Y"),
        )
    paint_mesh_object(
        add_bevel(bmesh_to_object(bm, "gothic_gate"), width=0.04, segments=1),
        lambda p, n: blend_srgb(STONE_DARK, STONE_LIGHT, max(0, min(1, p.z / 9.5)) * 0.72),
        part="gothicGatehouse",
        batch="masonry",
        smooth=False,
        ao_strength=0.30,
    )


def build_gothic_brazier():
    """Ornate wrought-iron clawed tripod brazier for bridge, castle, cave, and lair."""
    bm = bmesh.new()
    # Central fluted shaft + flanged fire bowl
    add_cyl(bm, Vector((0, 0, 0.12)), Vector((0, 0, 1.38)), 0.065, 0.048, segs=8)
    add_cyl(bm, Vector((0, 0, 1.36)), Vector((0, 0, 1.56)), 0.11, 0.30, segs=8)
    add_cyl(bm, Vector((0, 0, 1.56)), Vector((0, 0, 1.72)), 0.32, 0.28, segs=8)
    # 3 clawed iron tripod legs + basket spikes
    for i in range(3):
        a = (i / 3.0) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        add_cyl(bm, Vector((ca * 0.05, sa * 0.05, 0.42)), Vector((ca * 0.28, sa * 0.28, 0.02)), 0.04, 0.028, segs=6)
    for i in range(6):
        a = (i / 6.0) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        add_cyl(bm, Vector((ca * 0.29, sa * 0.29, 1.66)), Vector((ca * 0.34, sa * 0.34, 1.90)), 0.02, 0.006, segs=4)
    paint_mesh_object(bmesh_to_object(bm, "gothic_brazier"), lambda p, n: IRON, part="gothicBrazier", batch="metal", smooth=True, ao_strength=0.22)


def build_forest_waystone():
    """Mossy ancient carved standing monolith with glowing emerald-cyan rune inlay."""
    bm_stone = bmesh.new()
    bm_glow = bmesh.new()
    # Weathered stepped stone plinth + tall slightly leaning tapered monolith
    add_cyl(bm_stone, Vector((0, 0, 0.0)), Vector((0, 0, 0.45)), 1.05, 0.82, segs=7)
    n_z = 6
    rings = []
    for iz in range(n_z + 1):
        t = iz / n_z
        rx = 0.56 * (1.0 - 0.55 * (t ** 1.4))
        ry = 0.34 * (1.0 - 0.48 * (t ** 1.4))
        lean = t * 0.22
        rings.append([
            bm_stone.verts.new(Vector((lean + math.cos(a) * rx * (0.9 + 0.18 * math.sin(a * 3 + iz)), math.sin(a) * ry, 0.35 + t * 3.85)))
            for a in [k / 8.0 * math.tau for k in range(8)]
        ])
    for iz in range(n_z):
        for k in range(8):
            kn = (k + 1) % 8
            bm_stone.faces.new((rings[iz][k], rings[iz][kn], rings[iz + 1][kn], rings[iz + 1][k]))
    bm_stone.faces.new(rings[-1])

    # Carved glowing rune lines on front & back faces
    for side in (-1.0, 1.0):
        add_box(bm_glow, Vector((0.10, side * 0.28, 2.2)), (0.06, 0.05, 1.55))
        add_box(bm_glow, Vector((0.10, side * 0.28, 2.65)), (0.36, 0.05, 0.06), rot=Matrix.Rotation(0.45, 4, "Y"))
        add_box(bm_glow, Vector((0.10, side * 0.28, 2.05)), (0.34, 0.05, 0.06), rot=Matrix.Rotation(-0.45, 4, "Y"))

    waystone = bmesh_to_object(bm_stone, "waystone_body")
    add_subsurf(waystone, 1)
    paint_mesh_object(
        waystone,
        lambda p, n: blend_srgb(STONE_MID, MOSS_GREEN, max(0, n.z * 0.8 + (1.0 - p.z / 3.5) * 0.45) * 0.65),
        part="forestWaystone",
        batch="stone",
        ao_strength=0.30,
    )
    paint_mesh_object(bmesh_to_object(bm_glow, "waystone_rune"), lambda p, n: RUNE_CYAN, part="forestWaystone", batch="glow", smooth=False, cavity_strength=0.0)


def build_ruined_pillar():
    """Weathered broken gothic fluted column with flared capital & arch stub."""
    bm = bmesh.new()
    add_box(bm, Vector((0, 0, 0.32)), (1.15, 1.15, 0.64))
    add_cyl(bm, Vector((0, 0, 0.62)), Vector((0, 0, 4.4)), 0.44, 0.38, segs=10)
    add_cyl(bm, Vector((0, 0, 4.35)), Vector((0, 0, 4.82)), 0.38, 0.62, segs=8)
    add_box(bm, Vector((0.35, 0, 5.15)), (1.1, 0.72, 0.58), rot=Matrix.Rotation(0.28, 4, "Y"))
    paint_mesh_object(
        add_bevel(bmesh_to_object(bm, "ruined_pillar"), width=0.03, segments=1),
        lambda p, n: blend_srgb(STONE_DARK, STONE_LIGHT, max(0, min(1, p.z / 5.2)) * 0.7),
        part="ruinedPillar",
        batch="masonry",
        smooth=False,
        ao_strength=0.28,
    )


def build_canyon_spire():
    """Dramatic layered terracotta sandstone hoodoo/needle spire for desert framing."""
    bm = bmesh.new()
    n_z = 9
    rings = []
    for iz in range(n_z + 1):
        t = iz / n_z
        # Classic wind-eroded waist & flared caprock ledges
        ledge = 1.0 + 0.24 * math.sin(t * math.pi * 5.0)
        r = (2.1 * (1.0 - 0.76 * (t ** 0.9)) + 0.32) * ledge
        drift_x = math.sin(t * 2.4) * 0.45
        rings.append([
            bm.verts.new(Vector((drift_x + math.cos(a) * r * (0.85 + 0.28 * math.sin(a * 3 + iz)), math.sin(a) * r * 0.82, -0.5 + t * 13.5)))
            for a in [k / 9.0 * math.tau for k in range(9)]
        ])
    for iz in range(n_z):
        for k in range(9):
            kn = (k + 1) % 9
            bm.faces.new((rings[iz][k], rings[iz][kn], rings[iz + 1][kn], rings[iz + 1][k]))
    bm.faces.new(rings[-1])

    def strata_col(p: Vector, n: Vector):
        band = math.sin(p.z * 1.65) * 0.5 + 0.5
        return blend_srgb(SAND_DARK, SAND_LIGHT if band > 0.65 else SAND_MID, band)

    spire = bmesh_to_object(bm, "canyon_spire")
    add_subsurf(spire, 1)
    paint_mesh_object(spire, strata_col, part="canyonSpire", batch="stone", ao_strength=0.30)


def build_alpine_shrine():
    """Snow-capped weathered carved stone mountain shrine & iron lantern finial."""
    bm_stone = bmesh.new()
    bm_iron = bmesh.new()
    bm_glow = bmesh.new()
    add_box(bm_stone, Vector((0, 0, 0.32)), (1.35, 1.35, 0.64))
    add_box(bm_stone, Vector((0, 0, 1.25)), (0.95, 0.95, 1.3))
    # Pointed stone shrine roof with snow cap
    add_cyl(bm_stone, Vector((0, 0, 1.9)), Vector((0, 0, 2.75)), 0.82, 0.12, segs=4)
    add_cyl(bm_iron, Vector((0, 0, 2.70)), Vector((0, 0, 3.35)), 0.04, 0.015, segs=6)
    add_box(bm_glow, Vector((0, 0, 1.45)), (0.48, 0.98, 0.42))
    paint_mesh_object(
        bmesh_to_object(bm_stone, "alpine_shrine_stone"),
        lambda p, n: SNOW if n.z > 0.55 and p.z > 1.7 else blend_srgb(STONE_DARK, STONE_MID, max(0, p.z / 2.5)),
        part="alpineShrine",
        batch="stone",
        smooth=False,
        ao_strength=0.25,
    )
    paint_mesh_object(bmesh_to_object(bm_iron, "alpine_shrine_iron"), lambda p, n: IRON, part="alpineShrine", batch="metal", smooth=True)
    paint_mesh_object(bmesh_to_object(bm_glow, "alpine_shrine_glow"), lambda p, n: hex_to_srgb("#ffbe5c"), part="alpineShrine", batch="glow", smooth=False, cavity_strength=0.0)


def build_crystal_obelisk():
    """Dark basalt carved cavern monolith veined with glowing crystalline shards."""
    bm_rock = bmesh.new()
    bm_crys = bmesh.new()
    add_cyl(bm_rock, Vector((0, 0, 0.0)), Vector((0, 0, 4.6)), 0.68, 0.34, segs=6)
    add_cyl(bm_rock, Vector((0, 0, 4.6)), Vector((0, 0, 5.45)), 0.34, 0.02, segs=6)
    # Glowing crystal clusters erupting from the flanks
    for a, z0, h in ((0.4, 1.1, 1.3), (2.5, 2.1, 1.5), (4.6, 0.7, 1.1)):
        ca, sa = math.cos(a), math.sin(a)
        add_cyl(bm_crys, Vector((ca * 0.45, sa * 0.45, z0)), Vector((ca * 0.92, sa * 0.92, z0 + h)), 0.16, 0.02, segs=5)
    paint_mesh_object(bmesh_to_object(bm_rock, "obelisk_rock"), lambda p, n: blend_srgb(BASALT, STONE_DARK, max(0, p.z / 5.5) * 0.6), part="crystalObelisk", batch="basalt", smooth=False, ao_strength=0.30)
    paint_mesh_object(bmesh_to_object(bm_crys, "obelisk_crys"), lambda p, n: RUNE_CRYSTAL, part="crystalObelisk", batch="glow", smooth=False, cavity_strength=0.0)


def build_obsidian_pillar():
    """Shattered gothic obsidian lair column with scorched gold bands."""
    bm_obs = bmesh.new()
    bm_gold = bmesh.new()
    add_box(bm_obs, Vector((0, 0, 0.45)), (1.55, 1.55, 0.90))
    add_cyl(bm_obs, Vector((0, 0, 0.85)), Vector((0, 0, 6.2)), 0.62, 0.52, segs=8)
    # Jagged broken top shards
    for i in range(4):
        a = i * math.pi * 0.5 + 0.3
        add_cyl(bm_obs, Vector((math.cos(a) * 0.25, math.sin(a) * 0.25, 6.0)), Vector((math.cos(a) * 0.22, math.sin(a) * 0.22, 6.8 + (i % 2) * 0.85)), 0.28, 0.04, segs=5)
    for gz in (1.35, 3.85, 5.45):
        add_cyl(bm_gold, Vector((0, 0, gz)), Vector((0, 0, gz + 0.16)), 0.64, 0.64, segs=8, cap=False)
    paint_mesh_object(bmesh_to_object(bm_obs, "lair_obs"), lambda p, n: blend_srgb(OBSIDIAN, STONE_DARK, max(0, n.z * 0.5 + 0.3) * 0.5), part="obsidianPillar", batch="basalt", smooth=False, ao_strength=0.32)
    paint_mesh_object(bmesh_to_object(bm_gold, "lair_gold"), lambda p, n: GOLD, part="obsidianPillar", batch="metal", smooth=True)


def main():
    clear_scene()
    build_gothic_gatehouse()
    build_gothic_brazier()
    build_forest_waystone()
    build_ruined_pillar()
    build_canyon_spire()
    build_alpine_shrine()
    build_crystal_obelisk()
    build_obsidian_pillar()

    out_json = os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "sceneLandmarks.json")
    export_model(out_json)


if __name__ == "__main__":
    main()
