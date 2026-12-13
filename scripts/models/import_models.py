"""
Imports third-party glTF/GLB models (e.g. CC-BY Sketchfab downloads) into a
Make a Move Diorama mesh pack, so they draw like the hand-built ones: each
model is joined into one mesh, decimated to a triangle budget, its base-colour
texture baked into per-vertex colours (sRGB, attribute "Col"), scaled to a
target height, stood on the origin and exported with export_diorama.

Usage (with Blender, or Python with the `bpy` wheel from PyPI):
  python scripts/models/import_models.py <manifest.json> [downloads dir, default .downloads/] [--list]

Downloads stay out of the repository (.downloads/ is ignored); only the packed
meshes and CREDITS.md are committed. The manifest (scripts/models/imported/<pack>.json) names the pack it writes
and lists its models:
  {
    "out": "src/lobby/diorama/meshes/importedLandmarks.json",
    "models": [
      {"part": "ruinedTower", "sketchfab": "<uid>", "batch": "stone",
       "faces": 2500, "height": 9.0, "objects": ["Tower_1"],
       "source": {"title": "...", "author": "...", "url": "...", "licence": "CC-BY-4.0"}}
    ]
  }
Each model comes from "sketchfab" (a uid fetch_sketchfab.py downloads) or a
"file" in the downloads directory. `objects` optionally keeps only mesh objects whose names contain one of the
given strings (to take one piece of a kit). `source` is what CREDITS.md
records; the import refuses a model without it.
"""

import json
import os
import sys

import bpy  # noqa: I001 (bpy must load before bmesh)
import bmesh
import numpy as np
from mathutils import Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from export_diorama import clear_scene, export_model, linear_to_srgb  # noqa: E402

ALLOWED_LICENCES = {"CC0-1.0", "CC-BY-4.0", "CC-BY-3.0"}


def _base_colour_source(material):
    """The material's base-colour image (if any) and its constant colour, in sRGB."""
    if material is None or not material.use_nodes:
        return None, (0.8, 0.8, 0.8)
    bsdf = next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return None, (0.8, 0.8, 0.8)
    socket = bsdf.inputs["Base Color"]
    if not socket.links:
        return None, tuple(linear_to_srgb(c) for c in socket.default_value[:3])
    # Walk back through any mix/multiply nodes to the first image texture.
    stack = [link.from_node for link in socket.links]
    seen = set()
    while stack:
        node = stack.pop()
        if node.name in seen:
            continue
        seen.add(node.name)
        if node.type == "TEX_IMAGE" and node.image is not None:
            return node.image, (1.0, 1.0, 1.0)
        for sock in node.inputs:
            stack.extend(link.from_node for link in sock.links)
    return None, (0.8, 0.8, 0.8)


class _Sampler:
    """Nearest-texel lookup into a Blender image, returning sRGB."""

    def __init__(self, image):
        width, height = image.size
        pixels = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        self.texels = pixels.reshape(height, width, 4)[:, :, :3]
        self.width, self.height = width, height
        # Float images hold linear values; byte images hold their encoded (sRGB) values.
        self.linear = image.is_float

    def __call__(self, u, v):
        x = int((u % 1.0) * self.width) % self.width
        y = int((v % 1.0) * self.height) % self.height
        rgb = self.texels[y, x]
        if self.linear:
            return tuple(linear_to_srgb(float(c)) for c in rgb)
        return tuple(float(c) for c in rgb)


def _bake_vertex_colours(obj):
    """Stores each vertex's average base colour (texture x factor, sRGB) in the 'Col' corner attribute."""
    mesh = obj.data
    uv = mesh.uv_layers.active
    samplers = {}
    factors = {}
    for index, material in enumerate(mesh.materials):
        image, factor = _base_colour_source(material)
        factors[index] = factor
        if image is not None and image.size[0] > 0:
            samplers[index] = _Sampler(image)
    vertex_colour = mesh.color_attributes.get("Color") or mesh.color_attributes.get("Col")

    sums = np.zeros((len(mesh.vertices), 3))
    counts = np.zeros(len(mesh.vertices))
    for poly in mesh.polygons:
        sampler = samplers.get(poly.material_index)
        factor = factors.get(poly.material_index, (0.8, 0.8, 0.8))
        for loop_index in poly.loop_indices:
            rgb = factor
            if sampler is not None and uv is not None:
                u, v = uv.data[loop_index].uv
                texel = sampler(u, v)
                rgb = tuple(t * f for t, f in zip(texel, factor))
            if vertex_colour is not None and vertex_colour.domain == "CORNER":
                tint = vertex_colour.data[loop_index].color
                rgb = tuple(c * t for c, t in zip(rgb, tint[:3]))
            vertex = mesh.loops[loop_index].vertex_index
            sums[vertex] += rgb
            counts[vertex] += 1
    averages = sums / np.maximum(counts, 1)[:, None]

    col = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
    for loop in mesh.loops:
        r, g, b = averages[loop.vertex_index]
        col.data[loop.index].color = (float(r), float(g), float(b), 1.0)


def _join_meshes(imported, wanted):
    """Joins the imported meshes (those named in `wanted`, if given) into one, removing the rest."""
    meshes = [
        obj
        for obj in imported
        if obj.type == "MESH" and (not wanted or any(name in obj.name for name in wanted))
    ]
    if not meshes:
        raise SystemExit(f"No mesh objects match {wanted!r}")
    names = [obj.name for obj in imported]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    # Bake parent transforms (glTF imports hang meshes under empties) into the meshes.
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for name in names:
        other = bpy.data.objects.get(name)
        if other is not None and other != obj:
            bpy.data.objects.remove(other, do_unlink=True)
    return obj


def _triangles(obj):
    return sum(len(poly.vertices) - 2 for poly in obj.data.polygons)


def _decimate(obj, faces):
    before = _triangles(obj)
    if before <= faces:
        return
    # Weld seams first so the collapse doesn't tear the mesh apart at UV islands.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(obj.data)
    bm.free()
    modifier = obj.modifiers.new("Decimate", "DECIMATE")
    modifier.ratio = faces / _triangles(obj)
    modifier.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def _stand(obj, height):
    """Scales to `height` (Blender Z) and puts the model's footprint centre on the origin, its base at Z=0."""
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    low = Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
    high = Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
    scale = height / max(1e-6, high.z - low.z)
    centre = Vector(((low.x + high.x) / 2, (low.y + high.y) / 2, low.z))
    obj.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(-centre))
    obj.data.update()


def _source_file(entry, downloads):
    """The downloaded glTF for an entry: its "file", or what fetch_sketchfab.py saved for its uid."""
    if "file" in entry:
        return os.path.join(downloads, entry["file"])
    uid = entry["sketchfab"]
    glb = os.path.join(downloads, f"{uid}.glb")
    if os.path.exists(glb):
        return glb
    for root, _dirs, files in os.walk(os.path.join(downloads, uid)):
        for name in files:
            if name.endswith((".gltf", ".glb")):
                return os.path.join(root, name)
    raise SystemExit(f"{entry['part']}: {uid} isn't downloaded; run fetch_sketchfab.py first")


def import_model(entry, downloads):
    source = entry.get("source") or {}
    if source.get("licence") not in ALLOWED_LICENCES:
        raise SystemExit(f"{entry['part']}: licence {source.get('licence')!r} isn't one we can ship")
    for key in ("title", "author", "url"):
        if not source.get(key):
            raise SystemExit(f"{entry['part']}: source needs a {key} for the credits")

    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=_source_file(entry, downloads))
    imported = [obj for obj in bpy.data.objects if obj not in existing]
    obj = _join_meshes(imported, entry.get("objects"))
    _bake_vertex_colours(obj)
    _decimate(obj, int(entry["faces"]))
    _stand(obj, float(entry["height"]))
    for poly in obj.data.polygons:
        poly.use_smooth = entry.get("smooth", False)
    obj["part"] = entry["part"]
    obj["batch"] = entry.get("batch", "matte")
    obj.name = entry["part"]
    print(f"{entry['part']}: {_triangles(obj)} triangles")
    return obj


CREDITS_HEADER = """# Credits

Third-party models in the lobby backdrop scenes, converted to vertex-coloured
meshes by scripts/models/import_models.py. Generated from
scripts/models/imported/*.json; don't edit by hand.

"""


def write_credits():
    """Rewrites CREDITS.md from every import manifest, so each shipped model is credited."""
    manifests = os.path.join(SCRIPT_DIR, "imported")
    lines = []
    for name in sorted(os.listdir(manifests)):
        if not name.endswith(".json"):
            continue
        with open(os.path.join(manifests, name), encoding="utf-8") as handle:
            for entry in json.load(handle)["models"]:
                source = entry["source"]
                lines.append(
                    f"- [{source['title']}]({source['url']}) by {source['author']}, "
                    f"{source['licence']}. Decimated and recoloured."
                )
    with open(os.path.join(REPO_ROOT, "CREDITS.md"), "w", encoding="utf-8") as handle:
        handle.write(CREDITS_HEADER + "\n".join(sorted(set(lines))) + "\n")


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    paths = [arg for arg in args if not arg.startswith("--")]
    manifest_path = paths[0]
    downloads = paths[1] if len(paths) > 1 else os.path.join(REPO_ROOT, ".downloads")
    with open(manifest_path, encoding="utf-8") as handle:
        manifest = json.load(handle)

    clear_scene()
    if "--list" in args:
        # Prints each download's mesh objects, to choose a kit's pieces for "objects".
        for entry in manifest["models"]:
            existing = set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=_source_file(entry, downloads))
            for obj in bpy.data.objects:
                if obj not in existing and obj.type == "MESH":
                    size = obj.dimensions
                    print(f"{entry['part']}: {obj.name} {len(obj.data.polygons)} faces, {size.x:.2f} x {size.y:.2f} x {size.z:.2f}")
        return
    for entry in manifest["models"]:
        import_model(entry, downloads)
    export_model(os.path.join(REPO_ROOT, manifest["out"]))
    write_credits()


if __name__ == "__main__":
    main()
