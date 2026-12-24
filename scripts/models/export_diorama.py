"""
Shared Blender -> Make a Move Diorama mesh exporter and preview renderer.

Coordinate convention:
  In Blender (Z-up):
    +X = right
    +Y = forward (character front / ship bow)
    +Z = up
  In Diorama (Y-up, characters face -Z):
    (dx, dy, dz) = (bx, bz, -by)
  This transform has determinant +1, preserving right-handedness and CCW winding.

Naming convention for exported mesh objects:
  Each mesh object in the scene must have custom properties:
    obj["part"]  = rig part name (e.g. "body", "head", "hull", "sails")
    obj["batch"] = diorama batch/finish (e.g. "matte", "metal", "velvet", "bark", "glow")
  Vertex colours are stored in a FLOAT_COLOR / BYTE_COLOR corner attribute named "Col"
  (in sRGB space; or material base colour if no vertex colour layer exists).
"""

import base64
import json
import math
import os
import struct
import bpy
import bmesh
from mathutils import Vector, Matrix


def clear_scene():
    """Clears scene objects and orphaned data without resetting Blender UI or addons."""
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for block in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def hex_to_srgb(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return (
        int(h[0:2], 16) / 255.0,
        int(h[2:4], 16) / 255.0,
        int(h[4:6], 16) / 255.0,
    )


def shade_srgb(rgb: tuple[float, float, float], factor: float) -> tuple[float, float, float]:
    return (
        max(0.0, min(1.0, rgb[0] * factor)),
        max(0.0, min(1.0, rgb[1] * factor)),
        max(0.0, min(1.0, rgb[2] * factor)),
    )


def blend_srgb(
    a: tuple[float, float, float],
    b: tuple[float, float, float],
    t: float,
) -> tuple[float, float, float]:
    t = max(0.0, min(1.0, t))
    return (
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
    )


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def linear_to_srgb(c: float) -> float:
    c = max(0.0, min(1.0, c))
    return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055


def make_material(name: str, srgb: tuple[float, float, float], metallic: float = 0.0, roughness: float = 0.7):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (
            srgb_to_linear(srgb[0]),
            srgb_to_linear(srgb[1]),
            srgb_to_linear(srgb[2]),
            1.0,
        )
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def apply_modifiers(obj: bpy.types.Object):
    """Applies all modifiers on `obj` cleanly in the active Blender session."""
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def add_subsurf(obj: bpy.types.Object, levels: int = 2):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    return obj


def add_weathering(obj: bpy.types.Object, strength: float = 0.06, size: float = 0.35):
    """Displaces the surface with cloud noise, so smoothed rock keeps knobs and hollows rather than reading as an egg."""
    texture = bpy.data.textures.new(f"weathering_{obj.name}", "CLOUDS")
    texture.noise_scale = size
    texture.noise_depth = 2
    mod = obj.modifiers.new("Weathering", "DISPLACE")
    mod.texture = texture
    mod.strength = strength
    mod.mid_level = 0.5
    return obj


def add_bevel(obj: bpy.types.Object, width: float = 0.008, segments: int = 2):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)
    return obj


def add_solidify(obj: bpy.types.Object, thickness: float = 0.016, offset: float = 0.0):
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = offset
    return obj


def make_curve_strand(
    name: str,
    points: list[tuple[float, float, float, float]],
    *,
    bevel_res: int = 3,
    res_u: int = 8,
) -> bpy.types.Object:
    """
    Creates a smooth tapered 3D curve strand (for hair locks, beard strands, horns, plumes, ropes)
    from [(x, y, z, radius), ...] and converts it to a clean mesh.
    """
    cdata = bpy.data.curves.new(name=name, type="CURVE")
    cdata.dimensions = "3D"
    cdata.resolution_u = res_u
    cdata.bevel_depth = 1.0
    cdata.bevel_resolution = bevel_res
    cdata.use_fill_caps = True

    spline = cdata.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for i, (x, y, z, r) in enumerate(points):
        spline.points[i].co = (x, y, z, 1.0)
        spline.points[i].radius = r
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(points))

    cobj = bpy.data.objects.new(name, cdata)
    bpy.context.collection.objects.link(cobj)
    bpy.context.view_layer.objects.active = cobj
    bpy.ops.object.select_all(action="DESELECT")
    cobj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    return bpy.context.active_object


def paint_mesh_object(
    obj: bpy.types.Object,
    color_fn,
    *,
    part: str,
    batch: str = "matte",
    smooth: bool = True,
    ao_strength: float = 0.0,
    sharp_angle: float | None = None,
    cavity_strength: float = 0.22,
):
    """
    Assigns vertex colours (stored in sRGB in attribute 'Col') and tags part/batch.
    Applies any pending modifiers (Subsurf/Bevel/Solidify) first, then computes subtle
    vertex curvature/cavity darkening so sculpted folds and creases read crisply.
    """
    apply_modifiers(obj)
    obj["part"] = part
    obj["batch"] = batch
    mesh = obj.data

    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    else:
        for poly in mesh.polygons:
            poly.use_smooth = False

    if sharp_angle is not None and smooth:
        mod = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
        mod.split_angle = math.radians(sharp_angle)
        mod.use_edge_angle = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)

    mesh = obj.data

    # Compute per-vertex cavity/convexity (dot of vertex normal with vector to neighbor centroid)
    cavity = [0.0] * len(mesh.vertices)
    if cavity_strength > 0.0 and len(mesh.vertices) > 0:
        bm_tmp = bmesh.new()
        bm_tmp.from_mesh(mesh)
        bm_tmp.verts.ensure_lookup_table()
        for v in bm_tmp.verts:
            if not v.link_edges:
                continue
            avg = Vector((0, 0, 0))
            for e in v.link_edges:
                avg += e.other_vert(v).co
            avg /= len(v.link_edges)
            # Positive if concave crease (neighbors are in front of normal), negative if convex ridge
            diff = avg - v.co
            dlen = diff.length
            if dlen > 1e-6:
                cavity[v.index] = max(-1.0, min(1.0, diff.dot(v.normal) / dlen))
        bm_tmp.free()

    if "Col" in mesh.color_attributes:
        col_attr = mesh.color_attributes["Col"]
    else:
        col_attr = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")

    mat_world = obj.matrix_world
    rot_mat = mat_world.to_3x3()

    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            vidx = mesh.loops[loop_idx].vertex_index
            vert = mesh.vertices[vidx]
            wpos = mat_world @ vert.co
            wnorm = (rot_mat @ vert.normal).normalized()
            r, g, b = color_fn(wpos, wnorm)
            if ao_strength > 0.0:
                ao = 1.0 - ao_strength * max(0.0, -wnorm.z) * 0.5
                r, g, b = r * ao, g * ao, b * ao
            if cavity_strength > 0.0:
                # Darken concave creases, subtly brighten convex ridges
                cv = cavity[vidx]
                factor = 1.0 - cv * cavity_strength * 0.65
                r, g, b = r * factor, g * factor, b * factor
            col_attr.data[loop_idx].color = (
                max(0.0, min(1.0, r)),
                max(0.0, min(1.0, g)),
                max(0.0, min(1.0, b)),
                1.0,
            )

    mat = bpy.data.materials.new(f"vcol_{obj.name}")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    gamma = nt.nodes.new("ShaderNodeGamma")
    gamma.inputs["Gamma"].default_value = 2.2
    nt.links.new(vcol.outputs["Color"], gamma.inputs["Color"])
    if batch == "glow":
        bsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)
        nt.links.new(gamma.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 2.5
    else:
        nt.links.new(gamma.outputs["Color"], bsdf.inputs["Base Color"])
        if batch == "metal":
            bsdf.inputs["Metallic"].default_value = 0.72
            bsdf.inputs["Roughness"].default_value = 0.32
        elif batch == "velvet":
            bsdf.inputs["Roughness"].default_value = 0.92
        else:
            bsdf.inputs["Roughness"].default_value = 0.72
    mesh.materials.clear()
    mesh.materials.append(mat)
    return obj


def bmesh_to_object(bm: bmesh.types.BMesh, name: str) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def _to_diorama(v: Vector) -> tuple[float, float, float]:
    return (v.x, v.z, -v.y)


def export_model(out_json_path: str, *, origin_by_part: dict[str, tuple[float, float, float]] | None = None):
    """
    Exports all tagged mesh objects in the current Blender scene to a PackedModel JSON file.
    `origin_by_part`: optional dict of part_name -> (bx, by, bz) in Blender space, subtracted
    from vertices so each rig part is authored in world space but exported relative to its pivot!
    """
    origin_by_part = origin_by_part or {}
    depsgraph = bpy.context.evaluated_depsgraph_get()

    # Group triangles by (part, batch)
    groups: dict[tuple[str, str], list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[int, int, int]]]] = {}

    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or "part" not in obj:
            continue
        part = str(obj["part"])
        batch = str(obj.get("batch", "matte"))
        pivot = Vector(origin_by_part.get(part, (0.0, 0.0, 0.0)))

        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()

        mat_world = obj.matrix_world
        norm_mat = mat_world.to_3x3().inverted_safe().transposed()
        col_attr = mesh.color_attributes.get("Col")

        key = (part, batch)
        bucket = groups.setdefault(key, [])

        for tri in mesh.loop_triangles:
            for loop_idx in tri.loops:
                loop = mesh.loops[loop_idx]
                vert = mesh.vertices[loop.vertex_index]
                wpos = (mat_world @ vert.co) - pivot
                # Use loop normal (respects smooth/flat shading & edge split)
                if tri.use_smooth:
                    wnorm = (norm_mat @ loop.normal).normalized()
                else:
                    wnorm = (norm_mat @ tri.normal).normalized()

                if col_attr:
                    c = col_attr.data[loop_idx].color
                    rgb = (
                        int(max(0, min(255, round(c[0] * 255)))),
                        int(max(0, min(255, round(c[1] * 255)))),
                        int(max(0, min(255, round(c[2] * 255)))),
                    )
                else:
                    rgb = (200, 200, 200)

                bucket.append((_to_diorama(wpos), _to_diorama(wnorm), rgb))

        eval_obj.to_mesh_clear()

    parts_out: dict[str, list[dict]] = {}
    total_verts = 0
    total_tris = 0

    for (part, batch), corners in sorted(groups.items()):
        if not corners:
            continue
        # Deduplicate vertices that share quantized position, normal, and colour
        xs = [c[0][0] for c in corners]
        ys = [c[0][1] for c in corners]
        zs = [c[0][2] for c in corners]
        min_v = (min(xs), min(ys), min(zs))
        span_v = (
            max(1e-5, max(xs) - min_v[0]),
            max(1e-5, max(ys) - min_v[1]),
            max(1e-5, max(zs) - min_v[2]),
        )

        vert_map: dict[tuple, int] = {}
        unique_pos: list[tuple[int, int, int]] = []
        unique_norm: list[tuple[int, int, int]] = []
        unique_col: list[tuple[int, int, int]] = []
        indices: list[int] = []

        for pos, norm, col in corners:
            qx = int(max(0, min(65535, round((pos[0] - min_v[0]) / span_v[0] * 65535))))
            qy = int(max(0, min(65535, round((pos[1] - min_v[1]) / span_v[1] * 65535))))
            qz = int(max(0, min(65535, round((pos[2] - min_v[2]) / span_v[2] * 65535))))
            nx = int(max(-127, min(127, round(norm[0] * 127))))
            ny = int(max(-127, min(127, round(norm[1] * 127))))
            nz = int(max(-127, min(127, round(norm[2] * 127))))
            vkey = (qx, qy, qz, nx, ny, nz, col[0], col[1], col[2])
            idx = vert_map.get(vkey)
            if idx is None:
                idx = len(unique_pos)
                vert_map[vkey] = idx
                unique_pos.append((qx, qy, qz))
                unique_norm.append((nx, ny, nz))
                unique_col.append(col)
            indices.append(idx)

        assert len(unique_pos) <= 65535, f"Submesh {part}/{batch} exceeds Uint16 vertex limit ({len(unique_pos)})"

        buf = bytearray()
        for qx, qy, qz in unique_pos:
            buf += struct.pack("<HHH", qx, qy, qz)
        for nx, ny, nz in unique_norm:
            buf += struct.pack("<bbb", nx, ny, nz)
        for r, g, b in unique_col:
            buf += struct.pack("<BBB", r, g, b)
        for idx in indices:
            buf += struct.pack("<H", idx)

        total_verts += len(unique_pos)
        total_tris += len(indices) // 3

        parts_out.setdefault(part, []).append(
            {
                "batch": batch,
                "min": [round(min_v[0], 5), round(min_v[1], 5), round(min_v[2], 5)],
                "span": [round(span_v[0], 5), round(span_v[1], 5), round(span_v[2], 5)],
                "verts": len(unique_pos),
                "indices": len(indices),
                "data": base64.b64encode(bytes(buf)).decode("ascii"),
            }
        )

    os.makedirs(os.path.dirname(out_json_path), exist_ok=True)
    with open(out_json_path, "w", encoding="utf-8") as f:
        json.dump({"parts": parts_out}, f, separators=(",", ":"))

    size_kb = os.path.getsize(out_json_path) / 1024.0
    print(f"Exported {out_json_path}: {total_verts} verts, {total_tris} tris, {size_kb:.1f} KB")


def render_preview(out_png_path: str, cam_pos: tuple[float, float, float], target: tuple[float, float, float], *, res=(640, 480), lens=45.0):
    """Renders a quick preview image from Blender using Workbench/EEVEE for visual verification."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.resolution_percentage = 100
    scene.render.filepath = out_png_path

    # Clean dark-slate world background
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.08, 0.1, 0.14, 1.0)
        bg.inputs["Strength"].default_value = 0.7

    # Key + rim + fill lights
    def add_sun(name, rot_deg, energy, color):
        ldata = bpy.data.lights.new(name, type="SUN")
        ldata.energy = energy
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        bpy.context.collection.objects.link(lobj)

    add_sun("Key", (55, 0, -35), 3.0, (1.0, 0.94, 0.85))
    add_sun("Rim", (45, 0, 145), 1.6, (0.65, 0.82, 1.0))

    cdata = bpy.data.cameras.new("PreviewCam")
    cdata.lens = lens
    cobj = bpy.data.objects.new("PreviewCam", cdata)
    cobj.location = Vector(cam_pos)
    direction = Vector(target) - cobj.location
    cobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(cobj)
    scene.camera = cobj

    os.makedirs(os.path.dirname(out_png_path), exist_ok=True)
    bpy.ops.render.render(write_still=True)

    # Clean up temporary camera & lights so they don't interfere with subsequent renders
    bpy.data.objects.remove(cobj, do_unlink=True)
    for name in ("Key", "Rim"):
        o = bpy.data.objects.get(name)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)
