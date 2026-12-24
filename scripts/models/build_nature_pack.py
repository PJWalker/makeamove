"""
Sculpts organic painterly dark-fantasy nature & geological hero assets in Blender
to replace procedural sphere/cone/box primitives across forest, mountain, canyon,
cave, cavern, and bridge scenes.

Exports to src/lobby/diorama/meshes/naturePack.json:
  - gnarledOakTrunk: Twisted ancient oak trunk with flared root buttresses & forked limbs
  - gnarledOakCanopy: Layered painterly sculpted foliage bough clusters (neutral tintable)
  - alpinePineTrunk: Windswept leaning conifer trunk
  - alpinePineBoughs: Asymmetric drooping sculpted pine needle fronds (neutral tintable)
  - alpinePineSnow: Sculpted wind-drifted snow caps matching alpinePineBoughs
  - gnarledDeadTree: Lightning-split skeletal dead snag with twisting branches
  - sandstoneArch: Colossal wind-carved stratified natural sandstone arch for canyon
  - heroBoulder: Chiseled layered boulder with crisp cleavage planes (neutral tintable)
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
    blend_srgb,
    bmesh_to_object,
    clear_scene,
    export_model,
    hex_to_srgb,
    make_curve_strand,
    paint_mesh_object,
    shade_srgb,
)

BARK_DARK = hex_to_srgb("#2e1e14")
BARK_MID = hex_to_srgb("#4c3424")
BARK_LIGHT = hex_to_srgb("#6a4b34")
SNOW_LIT = hex_to_srgb("#f2f6ff")
SNOW_SHADE = hex_to_srgb("#a6b8dc")
SAND_DARK = hex_to_srgb("#6c2e1c")
SAND_MID = hex_to_srgb("#a85230")
SAND_LIGHT = hex_to_srgb("#d8884e")
SAND_CAP = hex_to_srgb("#e4a668")


def add_sculpted_clump(bm, center, radii, seed=1.0, segs=12, rings=8):
    """Creates an organic flattened painterly foliage/rock mass with asymmetric lobes."""
    verts = []
    for r in range(rings + 1):
        v = r / rings
        theta = v * math.pi
        st = math.sin(theta)
        ct = math.cos(theta)
        row = []
        for s in range(segs):
            phi = (s / segs) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            # Multi-harmonic organic lobing so foliage never looks spherical.
            lobe = (
                1.0
                + 0.22 * math.sin(phi * 3.0 + seed * 1.7) * st
                + 0.14 * math.cos(phi * 5.0 - seed * 2.3 + ct * 2.0) * st
                + 0.10 * math.sin(theta * 4.0 + phi * 2.0 + seed)
            )
            # Flatten underside slightly for dramatic painterly canopy shading.
            z_mod = ct * (0.62 if ct < 0 else 1.08)
            x = center.x + cp * st * radii[0] * lobe
            y = center.y + sp * st * radii[1] * lobe
            z = center.z + z_mod * radii[2] * (0.9 + 0.12 * lobe)
            row.append(bm.verts.new((x, y, z)))
        verts.append(row)
    for r in range(rings):
        for s in range(segs):
            ns = (s + 1) % segs
            v00, v01 = verts[r][s], verts[r][ns]
            v11, v10 = verts[r + 1][ns], verts[r + 1][s]
            try:
                bm.faces.new((v00, v10, v11, v01))
            except ValueError:
                pass


def build_gnarled_oak():
    """Ancient gnarled oak (~7 m tall) with twisting roots, curving boughs, and layered painterly canopy."""
    objs = []
    # Main sinuous gnarled trunk.
    objs.append(
        make_curve_strand(
            "oak_trunk",
            [
                (0.0, 0.0, -0.4, 0.56),
                (0.08, -0.05, 0.9, 0.40),
                (-0.06, 0.08, 2.2, 0.34),
                (0.10, -0.04, 3.6, 0.26),
                (-0.04, 0.06, 4.7, 0.14),
            ],
            bevel_res=3,
            res_u=8,
        )
    )
    # 5 flared twisting root buttresses gripping the earth.
    for i in range(5):
        ang = (i / 5.0) * math.tau + 0.25
        ca, sa = math.cos(ang), math.sin(ang)
        objs.append(
            make_curve_strand(
                f"oak_root_{i}",
                [
                    (ca * 0.20, sa * 0.20, 1.05, 0.24),
                    (ca * 0.62, sa * 0.62, 0.32, 0.18),
                    (ca * 1.18, sa * 1.18, -0.06, 0.10),
                    (ca * 1.55, sa * 1.55, -0.32, 0.04),
                ],
                bevel_res=2,
                res_u=6,
            )
        )
    # 5 sweeping primary limbs reaching into the crown.
    limb_specs = [
        (0.2, 3.1, 2.4, 5.2, 0.18),
        (1.45, 3.4, 2.2, 5.6, 0.16),
        (2.65, 3.0, 2.6, 5.0, 0.19),
        (3.95, 3.5, 2.1, 5.8, 0.15),
        (5.15, 3.2, 2.3, 5.3, 0.17),
    ]
    canopy_centers = [
        (Vector((0.0, 0.0, 6.25)), (1.95, 1.80, 1.05), 1.1),
        (Vector((0.4, 0.3, 5.75)), (1.65, 1.45, 0.85), 2.3),
        (Vector((-0.5, -0.2, 5.65)), (1.60, 1.50, 0.82), 3.7),
    ]
    for i, (ang, z0, reach, z1, r0) in enumerate(limb_specs):
        ca, sa = math.cos(ang), math.sin(ang)
        objs.append(
            make_curve_strand(
                f"oak_limb_{i}",
                [
                    (ca * 0.15, sa * 0.15, z0, r0),
                    (ca * reach * 0.48, sa * reach * 0.48, (z0 + z1) * 0.52, r0 * 0.72),
                    (ca * reach * 0.92, sa * reach * 0.92, z1, r0 * 0.32),
                ],
                bevel_res=2,
                res_u=6,
            )
        )
        # Secondary fork.
        ang2 = ang + (0.42 if i % 2 == 0 else -0.42)
        c2, s2 = math.cos(ang2), math.sin(ang2)
        objs.append(
            make_curve_strand(
                f"oak_fork_{i}",
                [
                    (ca * reach * 0.45, sa * reach * 0.45, (z0 + z1) * 0.50, r0 * 0.55),
                    (c2 * reach * 0.85, s2 * reach * 0.85, z1 + 0.45, r0 * 0.22),
                ],
                bevel_res=2,
                res_u=5,
            )
        )
        # Layered foliage bough cushions resting on each limb.
        canopy_centers.append((Vector((ca * reach * 0.88, sa * reach * 0.88, z1 + 0.35)), (1.45, 1.32, 0.78), 4.5 + i * 1.9))
        canopy_centers.append((Vector((c2 * reach * 0.80, s2 * reach * 0.80, z1 + 0.75)), (1.20, 1.15, 0.68), 11.2 + i * 2.1))

    for obj in objs:
        paint_mesh_object(
            obj,
            lambda p, n: blend_srgb(BARK_DARK, BARK_LIGHT, min(1.0, max(0.0, (p.z + 0.2) / 5.2 + n.z * 0.15))),
            part="gnarledOakTrunk",
            batch="bark",
            smooth=True,
            ao_strength=0.35,
            cavity_strength=0.35,
        )

    bm_leaf = bmesh.new()
    for c, rad, seed in canopy_centers:
        add_sculpted_clump(bm_leaf, c, rad, seed=seed, segs=12, rings=7)
    leaf_obj = bmesh_to_object(bm_leaf, "gnarledOakCanopy")
    # Neutral value-graded foliage (dark undersides, sunlit upper ridges) so placeTinted can colour any season!
    paint_mesh_object(
        leaf_obj,
        lambda p, n: (
            shade_srgb(
                (0.92, 0.94, 0.90),
                0.42 + 0.58 * min(1.0, max(0.0, (p.z - 4.2) / 2.8 * 0.55 + (n.z * 0.5 + 0.5) * 0.45)),
            )
        ),
        part="gnarledOakCanopy",
        batch="foliage",
        smooth=True,
        ao_strength=0.32,
        cavity_strength=0.36,
    )


def build_alpine_pine():
    """Windswept dark-fantasy alpine pine (~8 m tall) with drooping sculpted fronds & snow cap variant."""
    trunk = make_curve_strand(
        "pine_trunk",
        [
            (0.0, 0.0, -0.4, 0.30),
            (0.06, -0.02, 2.2, 0.20),
            (0.14, 0.03, 5.0, 0.11),
            (0.20, 0.05, 7.6, 0.03),
        ],
        bevel_res=2,
        res_u=7,
    )
    paint_mesh_object(
        trunk,
        lambda p, n: blend_srgb(BARK_DARK, BARK_MID, min(1.0, max(0.0, p.z / 6.0))),
        part="alpinePineTrunk",
        batch="bark",
        smooth=True,
        ao_strength=0.3,
        cavity_strength=0.25,
    )

    bm_bough = bmesh.new()
    bm_snow = bmesh.new()
    tiers = 8
    for tier in range(tiers):
        t = tier / (tiers - 1)
        z_base = 1.45 + t * 5.95
        cx = 0.04 + t * 0.16
        cy = -0.01 + t * 0.06
        bough_count = 6 if tier < 5 else 4
        radius = (2.15 * (1.0 - t * 0.78)) + 0.22
        for b in range(bough_count):
            ang = (b / bough_count) * math.tau + tier * 0.72
            ca, sa = math.cos(ang), math.sin(ang)
            # Sweeping drooping frond sculpted as a tapered arched diamond/ridge ribbon.
            length = radius * (0.88 + 0.24 * math.sin(tier * 2.1 + b * 1.7))
            width = length * 0.44
            droop = length * (0.28 + 0.10 * (1.0 - t))
            ring_verts = []
            snow_verts = []
            for seg in range(5):
                u = seg / 4.0
                r_dist = u * length
                # Arch up slightly then droop dramatically at the tips!
                z_off = math.sin(u * math.pi * 0.65) * 0.18 * (1.0 - t) - (u ** 1.7) * droop
                w = width * math.sin(max(0.08, u * 0.92) * math.pi) * (1.0 - u * 0.35)
                thick = (0.16 * (1.0 - u * 0.72)) * (1.0 - t * 0.35)
                px = cx + ca * r_dist
                py = cy + sa * r_dist
                pz = z_base + z_off
                # Perpendicular horizontal vector
                nx, ny = -sa, ca
                top = bm_bough.verts.new((px, py, pz + thick))
                left = bm_bough.verts.new((px + nx * w, py + ny * w, pz - thick * 0.4))
                bot = bm_bough.verts.new((px, py, pz - thick * 0.9))
                right = bm_bough.verts.new((px - nx * w, py - ny * w, pz - thick * 0.4))
                ring_verts.append((top, left, bot, right))

                # Matching sculpted snow mantle resting over the upper spine of the bough.
                sw = w * 0.84
                st = thick + 0.075 * (1.0 - u * 0.5)
                s_top = bm_snow.verts.new((px, py, pz + st + 0.04))
                s_left = bm_snow.verts.new((px + nx * sw, py + ny * sw, pz + 0.01))
                s_bot = bm_snow.verts.new((px, py, pz + thick * 0.15))
                s_right = bm_snow.verts.new((px - nx * sw, py - ny * sw, pz + 0.01))
                snow_verts.append((s_top, s_left, s_bot, s_right))

            for seg in range(4):
                r0, r1 = ring_verts[seg], ring_verts[seg + 1]
                s0, s1 = snow_verts[seg], snow_verts[seg + 1]
                for k in range(4):
                    nk = (k + 1) % 4
                    try:
                        bm_bough.faces.new((r0[k], r1[k], r1[nk], r0[nk]))
                        bm_snow.faces.new((s0[k], s1[k], s1[nk], s0[nk]))
                    except ValueError:
                        pass
            # Cap frond tip
            tip_c = bm_bough.verts.new((cx + ca * (length + 0.18), cy + sa * (length + 0.18), z_base - droop - 0.06))
            for k in range(4):
                nk = (k + 1) % 4
                try:
                    bm_bough.faces.new((ring_verts[-1][k], tip_c, ring_verts[-1][nk]))
                except ValueError:
                    pass

    # Crown spire tuft.
    add_sculpted_clump(bm_bough, Vector((0.20, 0.05, 7.65)), (0.34, 0.34, 0.72), seed=7.1, segs=8, rings=5)
    add_sculpted_clump(bm_snow, Vector((0.20, 0.05, 7.82)), (0.28, 0.28, 0.50), seed=7.1, segs=8, rings=5)

    bough_obj = bmesh_to_object(bm_bough, "alpinePineBoughs")
    paint_mesh_object(
        bough_obj,
        lambda p, n: shade_srgb(
            (0.88, 0.94, 0.92),
            0.38 + 0.62 * min(1.0, max(0.0, (p.z - 1.2) / 6.8 * 0.45 + (n.z * 0.5 + 0.5) * 0.55)),
        ),
        part="alpinePineBoughs",
        batch="foliage",
        smooth=False,
        ao_strength=0.35,
        cavity_strength=0.35,
    )

    snow_obj = bmesh_to_object(bm_snow, "alpinePineSnow")
    paint_mesh_object(
        snow_obj,
        lambda p, n: blend_srgb(SNOW_SHADE, SNOW_LIT, min(1.0, max(0.0, n.z * 0.65 + 0.45))),
        part="alpinePineSnow",
        batch="snow",
        smooth=True,
        ao_strength=0.2,
        cavity_strength=0.22,
    )


def build_gnarled_dead_tree():
    """Twisted lightning-split skeletal snag (~5.5 m tall) for haunting dark-fantasy silhouettes."""
    objs = [
        make_curve_strand(
            "dead_trunk",
            [
                (0.0, 0.0, -0.35, 0.34),
                (0.12, -0.06, 1.1, 0.24),
                (-0.08, 0.10, 2.4, 0.18),
                (0.18, 0.04, 3.8, 0.11),
                (0.45, -0.10, 5.1, 0.02),
            ],
            bevel_res=2,
            res_u=7,
        )
    ]
    branches = [
        [(0.06, -0.02, 1.8, 0.14), (0.65, 0.35, 2.6, 0.08), (1.35, 0.55, 3.5, 0.02)],
        [(-0.04, 0.08, 2.3, 0.13), (-0.75, -0.25, 3.2, 0.07), (-1.45, -0.45, 4.3, 0.018)],
        [(0.10, 0.05, 3.0, 0.10), (-0.35, 0.68, 4.1, 0.05), (-0.70, 1.15, 4.9, 0.015)],
        [(0.18, 0.04, 3.7, 0.09), (0.85, -0.45, 4.5, 0.04), (1.28, -0.78, 5.2, 0.012)],
    ]
    for i, pts in enumerate(branches):
        objs.append(make_curve_strand(f"dead_br_{i}", pts, bevel_res=2, res_u=6))
    for i in range(4):
        ang = i * 1.57 + 0.3
        objs.append(
            make_curve_strand(
                f"dead_root_{i}",
                [
                    (math.cos(ang) * 0.14, math.sin(ang) * 0.14, 0.65, 0.15),
                    (math.cos(ang) * 0.68, math.sin(ang) * 0.68, 0.10, 0.09),
                    (math.cos(ang) * 1.05, math.sin(ang) * 1.05, -0.28, 0.03),
                ],
                bevel_res=2,
                res_u=5,
            )
        )
    for obj in objs:
        paint_mesh_object(
            obj,
            lambda p, n: blend_srgb(hex_to_srgb("#28201e"), hex_to_srgb("#5c4e46"), min(1.0, max(0.0, p.z / 4.8))),
            part="gnarledDeadTree",
            batch="bark",
            smooth=True,
            ao_strength=0.35,
            cavity_strength=0.35,
        )


def build_sandstone_arch():
    """Colossal wind-carved natural sandstone arch (~24 m span, ~8.2 m crown, deeply grounded)."""
    bm = bmesh.new()
    segs_along = 32
    segs_around = 14
    rings = []
    for i in range(segs_along + 1):
        u = i / segs_along
        # Extend slightly below ground (-0.18 .. 1.18) so both abutments bury deep into the canyon walls!
        ang = -0.22 + u * (math.pi + 0.44)
        span_x = 12.2
        rise_z = 8.1
        cx = math.cos(ang) * span_x
        cz = math.sin(ang) * rise_z
        # Slight organic S-twist in Y so it looks carved by wind, not extruded flat.
        cy = math.sin(u * math.pi * 2.0) * 0.95
        # Tangent along arch
        tx = -math.sin(ang) * span_x
        tz = math.cos(ang) * rise_z
        t_vec = Vector((tx, 0.0, tz)).normalized()
        n_rad = Vector((-t_vec.z, 0.0, t_vec.x)).normalized()
        n_lat = Vector((0.0, 1.0, 0.0))

        # Thick dramatic abutments at the bases, slender wind-eroded crown at top!
        arch_mid = math.sin(max(0.0, min(1.0, u)) * math.pi)
        rad_thick = 2.65 - arch_mid * 1.45
        lat_thick = 2.95 - arch_mid * 1.25

        ring = []
        for j in range(segs_around):
            phi = (j / segs_around) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            # Stratified wind-eroded ribs + flat weathered mesa top!
            strata_step = 0.14 * math.sin((cz + cp * rad_thick) * 2.4)
            erode = (
                1.0
                + 0.16 * math.sin(u * 13.0 + phi * 2.0)
                + 0.09 * math.cos(u * 23.0 - phi * 3.0)
            )
            # Flatten the upper outer crest slightly like layered sandstone.
            r_mod = rad_thick * (0.78 if cp > 0.35 else 1.08) * erode
            l_mod = lat_thick * (1.0 + strata_step) * erode
            pos = Vector((cx, cy, cz)) + n_rad * (cp * r_mod) + n_lat * (sp * l_mod)
            ring.append(bm.verts.new(pos))
        rings.append(ring)

    for i in range(segs_along):
        for j in range(segs_around):
            nj = (j + 1) % segs_around
            try:
                bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][nj], rings[i][nj]))
            except ValueError:
                pass

    obj = bmesh_to_object(bm, "sandstoneArch")

    def paint_arch(p, n):
        band = 0.5 + 0.5 * math.sin(p.z * 1.55 + p.x * 0.12 + math.sin(p.y * 0.8) * 0.6)
        base = blend_srgb(SAND_DARK, SAND_MID, band)
        if p.z > 5.0:
            base = blend_srgb(base, SAND_LIGHT, min(1.0, (p.z - 5.0) / 3.5))
        if n.z > 0.45:
            base = blend_srgb(base, SAND_CAP, min(0.85, (n.z - 0.45) * 1.5))
        return base

    add_subsurf(obj, 1)
    paint_mesh_object(
        obj,
        paint_arch,
        part="sandstoneArch",
        batch="stone",
        ao_strength=0.40,
        cavity_strength=0.45,
    )


def build_hero_boulder():
    """Chiseled, stratified dark-fantasy hero boulder (~1.0 m radius, neutral tintable)."""
    bm = bmesh.new()
    add_sculpted_clump(bm, Vector((0.0, 0.0, 0.42)), (1.15, 0.92, 0.78), seed=4.2, segs=10, rings=7)
    # Strata ledges and a sheared side, smoothed over so it reads as weathered stone.
    for v in bm.verts:
        p = v.co
        # Horizontal strata ledge
        p.z += 0.08 * math.sin(p.z * 5.2 + p.x * 1.4)
        # Shear one side for dramatic angular silhouette
        if p.x > 0.35:
            p.x = 0.35 + (p.x - 0.35) * 0.72
        if p.z < 0.0:
            p.z *= 0.45
    obj = bmesh_to_object(bm, "heroBoulder")
    add_subsurf(obj, 2)
    add_weathering(obj, strength=0.09, size=0.3)
    paint_mesh_object(
        obj,
        lambda p, n: shade_srgb(
            (0.88, 0.88, 0.90),
            0.46 + 0.54 * min(1.0, max(0.0, n.z * 0.55 + 0.45)),
        ),
        part="heroBoulder",
        batch="stone",
        ao_strength=0.36,
        cavity_strength=0.42,
    )


def main():
    clear_scene()
    build_gnarled_oak()
    build_alpine_pine()
    build_gnarled_dead_tree()
    build_sandstone_arch()
    build_hero_boulder()
    out_path = os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", "naturePack.json")
    export_model(out_path)


if __name__ == "__main__":
    main()
