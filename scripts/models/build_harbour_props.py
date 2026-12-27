"""
Sculpts MTG-inspired gothic harbour architecture & dockside props in Blender:
  - beaconTower: a lighthouse on its rock, a stair winding up it to an iron-roofed fire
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
from mathutils import Matrix, Vector, noise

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

from masonry import hewn, lay, merlons, rounded, slabs, stone_tone
from sculpt import Figure, add_ellipsoid, add_ring, add_sweep, add_tube, shape, sweep, turn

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


def build_beacon_tower(fig: Figure):
    """A lighthouse on a wave-cut rock: a stair winding up it, the keeper's lit windows, and a fire burning under an iron cupola."""
    part = "beaconTower"
    crag = [((0, 0, -0.2), (5.2, 4.6, 2.9), 3), ((-3.3, 1.4, -0.7), (2.7, 2.5, 2.2), 5), ((3.4, -1.0, -0.8), (3.0, 2.6, 2.0), 9), ((0.9, 3.2, -0.9), (2.8, 2.2, 1.7), 13), ((-1.6, -3.4, -0.9), (2.6, 2.0, 1.5), 17), ((5.9, 1.6, -0.8), (1.3, 1.2, 1.3), 19)]

    def wet(p: Vector, n: Vector):
        dry = blend_srgb(STONE_GOTH, STONE_LIGHT, max(0.0, n.z) * 0.8)
        tide = min(1.0, max(0.0, (p.z + 0.15 * noise.noise(p) - 0.15) / 0.9))
        return shade_srgb(blend_srgb(hex_to_srgb("#1a211d"), dry, tide), 1 + 0.3 * noise.noise(p * 1.3))

    fig.add([hewn(f"crag{seed}", Vector(at), size, seed=seed, detail=4, rough=0.16) for at, size, seed in crag], wet, "shale", part, edge=0.5)
    tower = rounded(lambda z: 1.72 - 0.058 * (z - 2.0) + 0.32 * max(0.0, 1 - (z - 2.0) / 1.6) ** 2)
    windows = [(1.57, 0.2, 5.4, 6.4), (-1.57, 0.2, 7.4, 8.4), (0.2, 0.2, 6.4, 7.4), (3.3, 0.2, 8.4, 9.4), (1.57, 0.2, 9.4, 10.3)]
    lay(fig, "tower", tower, 1.9, 11.2, colour=STONE_LIGHT, part=part, course=0.52, length=0.95, gaps=windows, seed=7, green=0.35)
    frames, panes = [], []
    for a, half, low, high in windows:
        way = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-way.y, way.x, 0))
        z = (low + high) / 2
        c = tower(a, z)
        panes.append(shape(f"pane{a}{low}", lambda bm: add_box(bm, c - way * 0.03, (0.04, 0.42, 0.86), turn(0, 0, a))))
        frames.append(sweep(f"frame{a}{low}", [(*(c + way * 0.05 + side * x + Vector((0, 0, h))), 0.06) for x, h in ((-0.27, -0.46), (-0.27, 0.2), (0, 0.52), (0.27, 0.2), (0.27, -0.46))], segs=6, steps=3))
        frames.append(shape(f"sill{a}{low}", lambda bm: add_box(bm, c + way * 0.08 + Vector((0, 0, -0.5)), (0.24, 0.78, 0.12), turn(0, 0, a))))
        frames.append(shape(f"bars{a}{low}", lambda bm: (add_box(bm, c + way * 0.01, (0.03, 0.035, 0.86), turn(0, 0, a)), add_box(bm, c + way * 0.01, (0.03, 0.42, 0.035), turn(0, 0, a)))))
    fig.add(frames, stone_tone(STONE_LIGHT, 0.95), "stone", part)
    fig.add(panes, FIRE_AMBER, "glow", part, edge=0.0)
    # The stair, winding up from the landing to the keeper's door.
    steps = []
    for k in range(17):
        a = -1.1 + k * 0.135
        z = 1.75 + k * 0.17
        r = tower(a, z).xy.length + 0.32
        steps.append((Vector((math.cos(a) * r, math.sin(a) * r, z)), (0.8, 0.36, 0.2), (0, 0, a)))
    slabs(fig, "step", steps, STONE_LIGHT, part)
    crown = rounded(lambda z: 1.75)
    slabs(fig, "corbel", [(Vector((math.cos(a) * 1.34, math.sin(a) * 1.34, 11.05)), (0.62, 0.2, 0.42), (0, 0, a)) for a in [k / 14 * math.tau for k in range(14)]], STONE_LIGHT, part, bevel=0.06)
    lay(fig, "gallery", crown, 11.25, 11.95, colour=STONE_LIGHT, part=part, course=0.35, length=0.8, seed=11, green=0.2)
    slabs(fig, "merlon", merlons(rounded(lambda z: 1.62), 11.9, (0.3, 0.62, 0.55), 10), STONE_LIGHT, part)
    iron = []
    for k in range(8):
        a = k / 8 * math.tau
        c, s = math.cos(a), math.sin(a)
        iron.append(sweep(f"rib{k}", [(c * r, s * r, z, w) for r, z, w in ((1.0, 11.9, 0.06), (1.0, 14.3, 0.05), (1.02, 14.9, 0.05), (0.7, 15.6, 0.04), (0.06, 16.3, 0.03))], segs=6, steps=3))
    iron.append(shape("rings", lambda bm: (add_ring(bm, Vector((0, 0, 14.75)), 1.04, 0.07, 28), add_ring(bm, Vector((0, 0, 12.7)), 1.02, 0.04, 28), add_ellipsoid(bm, Vector((0, 0, 16.4)), (0.13, 0.13, 0.13)), add_tube(bm, Vector((0, 0, 16.4)), Vector((0, 0, 17.6)), 0.035, 0.01), add_box(bm, Vector((0.22, 0, 17.2)), (0.5, 0.02, 0.16)))))
    fig.add(iron, IRON, "metal", part)
    fig.add(shape("cupola", lambda bm: add_sweep(bm, [(0, 0, 14.75, 1.22), (0, 0, 15.1, 1.08), (0, 0, 15.6, 0.66), (0, 0, 16.0, 0.26), (0, 0, 16.4, 0.05)], segs=24, steps=4)), lambda p, n: shade_srgb(hex_to_srgb("#4a5f58"), 1 + 0.45 * noise.noise(p * 2.2)), "metal", part)
    fig.add(shape("basket", lambda bm: add_sweep(bm, [(0, 0, 12.2, 0.2), (0, 0, 12.5, 0.5), (0, 0, 12.9, 0.72)], segs=18, steps=3)), IRON, "metal", part)
    fig.add(sweep("fire", [(0, 0, 12.8, 0.62), (0.03, 0, 13.3, 0.6), (-0.04, 0.02, 13.8, 0.4), (0.05, 0, 14.3, 0.16), (0, 0, 14.6, 0.02)], segs=14, steps=4, section=lambda a, t: 1 + 0.2 * math.sin(a * 5 + t * 7)), lambda p, n: blend_srgb(FIRE_CORE, FIRE_AMBER, min(1.0, max(0.0, (p.z - 13.0) / 1.4))), "glow", part, edge=0.0)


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
    fig = Figure("harbourProps")
    build_beacon_tower(fig)
    lamp_pivot = build_gothic_lamp()
    build_dock_cargo_and_bollard()
    fig.origins = {"lampBody": Vector(lamp_pivot)}
    fig.pack(budget=11000, reach=0.7, apart=True)


if __name__ == "__main__":
    main()
