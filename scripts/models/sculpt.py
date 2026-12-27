"""
The sculptor's tools the characters and creatures share: limbs, straps and
locks of hair swept along a path; plates and lames of armour; cloth that hangs
in folds; soft shapes melted into one skin; and a `Figure` that paints each
piece, bakes the shade where pieces meet, and packs the lot for the app.
"""

import math
import os
from collections.abc import Callable, Sequence

import bpy
import bmesh
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

from export_diorama import (
    add_bevel,
    add_solidify,
    apply_modifiers,
    blend_srgb,
    bmesh_to_object,
    clear_scene,
    export_model,
    paint_mesh_object,
    shade_srgb,
)

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
SIDES = (-1.0, 1.0)

Colour = tuple[float, float, float]
Paint = Colour | Callable[[Vector, Vector], Colour]


def ramp(low: float, high: float, value: float) -> float:
    """0 below `low` to 1 above `high`, eased; either way round."""
    t = max(0.0, min(1.0, (value - low) / (high - low)))
    return t * t * (3 - 2 * t)


def turn(x: float = 0.0, y: float = 0.0, z: float = 0.0) -> Matrix:
    """A turn about x, then y, then z."""
    return Matrix.Rotation(z, 4, "Z") @ Matrix.Rotation(y, 4, "Y") @ Matrix.Rotation(x, 4, "X")


# --- Simple shapes, added to a bmesh ----------------------------------------


def _placed(bm, verts, centre: Vector, size: Sequence[float], rot: Matrix | None):
    matrix = Matrix.Translation(centre) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((*size, 1.0))
    bmesh.ops.transform(bm, matrix=matrix, verts=verts)


def add_ellipsoid(bm, centre: Vector, radii: Sequence[float], segs: int = 16, rings: int = 10, rot: Matrix | None = None):
    _placed(bm, bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)["verts"], centre, radii, rot)


def add_box(bm, centre: Vector, size: Sequence[float], rot: Matrix | None = None):
    _placed(bm, bmesh.ops.create_cube(bm, size=1.0)["verts"], centre, size, rot)


def add_tube(bm, start: Vector, end: Vector, r0: float, r1: float, segs: int = 10):
    along = end - start
    if along.length < 1e-4:
        return
    way = along.normalized()
    side = (Vector((0, 0, 1)) if abs(way.z) < 0.9 else Vector((1, 0, 0))).cross(way).normalized()
    other = way.cross(side).normalized()
    rings = [
        [bm.verts.new(at + (side * math.cos(i / segs * math.tau) + other * math.sin(i / segs * math.tau)) * r) for i in range(segs)]
        for at, r in ((start, r0), (end, r1))
    ]
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[1])


def add_ring(bm, centre: Vector, radius: float, thick: float, segs: int = 18, tube: int = 6, rot: Matrix | None = None, squash: float = 1.0):
    """A torus lying flat, `squash`ed front to back."""
    rot = rot or Matrix.Identity(4)
    rings = []
    for i in range(segs):
        a = i / segs * math.tau
        ring = []
        for j in range(tube):
            b = j / tube * math.tau
            r = radius + thick * math.cos(b)
            ring.append(bm.verts.new(centre + rot @ Vector((r * math.cos(a), r * math.sin(a) * squash, thick * math.sin(b)))))
        rings.append(ring)
    for i in range(segs):
        for j in range(tube):
            one, other = rings[i], rings[(i + 1) % segs]
            bm.faces.new((one[j], other[j], other[(j + 1) % tube], one[(j + 1) % tube]))


# --- Whole pieces -----------------------------------------------------------


def shape(name: str, build: Callable) -> bpy.types.Object:
    """An object made of whatever `build` adds to a bmesh."""
    bm = bmesh.new()
    build(bm)
    return bmesh_to_object(bm, name)


def join(objs: list[bpy.types.Object], name: str) -> bpy.types.Object:
    for obj in objs:
        apply_modifiers(obj)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


def bevelled(obj: bpy.types.Object, width: float = 0.006, segments: int = 1) -> bpy.types.Object:
    return add_bevel(obj, width, segments)


def melt(name: str, build: Callable, voxel: float, faces: int, smooth: int = 7) -> bpy.types.Object:
    """A `shape` of overlapping parts, `melted`."""
    return melted(shape(name, build), voxel, faces, smooth)


def melted(obj: bpy.types.Object, voxel: float, faces: int, smooth: int = 7) -> bpy.types.Object:
    """Melts overlapping parts into one smooth skin of about `faces` triangles."""
    remesh = obj.modifiers.new("Melt", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = voxel
    soft = obj.modifiers.new("Smooth", "SMOOTH")
    soft.factor = 0.5
    soft.iterations = smooth
    apply_modifiers(obj)
    thin = obj.modifiers.new("Thin", "DECIMATE")
    thin.ratio = min(1.0, faces / max(1, sum(len(p.vertices) - 2 for p in obj.data.polygons)))
    return obj


def curve(points: Sequence[Sequence[float]], steps: int) -> list[tuple[float, ...]]:
    """A smooth curve through `points` (of any number of values), `steps` to each stretch."""
    out = []
    last = len(points) - 1
    for i in range(last):
        a, b, c, d = (points[max(0, min(last, i + k))] for k in (-1, 0, 1, 2))
        for step in range(steps):
            t = step / steps
            out.append(tuple(
                0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t**3)
                for p, q, r, s in zip(a, b, c, d)
            ))
    return [*out, tuple(points[last])]


def add_sweep(
    bm, path: Sequence[Sequence[float]], *, segs: int = 10, steps: int = 5, side: Vector = Vector((1, 0, 0)),
    section: Callable[[float, float], float] | None = None,
):
    """
    A tube along a smooth curve through `path`, whose points are (x, y, z,
    radius) or (x, y, z, radius towards `side`, radius across it). `section`
    scales the radius at an angle, and how far along.
    """
    points = curve([p if len(p) == 5 else (*p, p[3]) for p in path], steps)
    at = [Vector(p[:3]) for p in points]
    rings = []
    normal = side
    for i, p in enumerate(points):
        way = (at[min(i + 1, len(at) - 1)] - at[max(i - 1, 0)]).normalized()
        normal = (normal - way * normal.dot(way)).normalized()
        across = way.cross(normal)
        ring = []
        for j in range(segs):
            a = j / segs * math.tau
            grow = section(a, i / (len(points) - 1)) if section else 1.0
            ring.append(bm.verts.new(at[i] + (normal * math.cos(a) * max(p[3], 0.0008) + across * math.sin(a) * max(p[4], 0.0008)) * grow))
        rings.append(ring)
    for one, other in zip(rings, rings[1:]):
        for j in range(segs):
            k = (j + 1) % segs
            bm.faces.new((one[j], one[k], other[k], other[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


def sweep(name: str, path: Sequence[Sequence[float]], **options) -> bpy.types.Object:
    return shape(name, lambda bm: add_sweep(bm, path, **options))


def sheet(name: str, at: Callable[[float, float], Vector], across: int, down: int, thick: float = 0.012, closed: bool = False) -> bpy.types.Object:
    """Cloth or plate: a surface over u and v, each 0 to 1, given some thickness; `closed` if it meets itself across."""
    bm = bmesh.new()
    columns = across if closed else across + 1
    grid = [[bm.verts.new(at(i / across, j / down)) for i in range(columns)] for j in range(down + 1)]
    for j in range(down):
        for i in range(across):
            k = (i + 1) % columns
            bm.faces.new((grid[j][i], grid[j][k], grid[j + 1][k], grid[j + 1][i]))
    return add_solidify(bmesh_to_object(bm, name), thick, 0.0)


def hoop(profile: Sequence[Sequence[float]], turnings: tuple[float, float] = (-math.pi, math.pi), shaped: Callable[[float, float], float] | None = None, rot: Matrix | None = None, centre: Vector | None = None):
    """
    A surface for `sheet` that goes round the body: `profile` is a run of (z,
    radius across, radius front to back, how far forward), and 0 is straight
    ahead. `shaped` scales the radius at an angle and how far down.
    """
    smooth = curve(profile, 8)

    def at(u: float, v: float) -> Vector:
        a = turnings[0] + (turnings[1] - turnings[0]) * u
        along = v * (len(smooth) - 1)
        i = min(int(along), len(smooth) - 2)
        z, rx, ry, y = (p + (q - p) * (along - i) for p, q in zip(smooth[i], smooth[i + 1]))
        grow = shaped(a, v) if shaped else 1.0
        point = Vector((math.sin(a) * rx * grow, y + math.cos(a) * ry * grow, z))
        if rot:
            point = rot @ point
        return point + centre if centre else point

    return at


def rim(name: str, at: Callable[[float, float], Vector], thick: float, *, edges: str = "b", steps: int = 28, inset: float = 0.0) -> bpy.types.Object:
    """A rolled edge along a `sheet`'s top, bottom, left or right (of "tblr")."""
    objs = []
    for edge in edges:
        def on(t: float, edge=edge) -> Vector:
            return at(t, inset) if edge == "t" else at(t, 1 - inset) if edge == "b" else at(inset, t) if edge == "l" else at(1 - inset, t)

        count = steps if edge in "tb" else max(6, steps // 2)
        objs.append(sweep(f"{name}_{edge}", [(*on(i / count), thick) for i in range(count + 1)], segs=6, steps=1))
    return join(objs, name)


def folds(a: float, seed: float, pleats: float, sharp: float = 1.7) -> float:
    """How far cloth stands out at `a`: broad swells between tight creases, no two the same width; about -0.5 to 0.5."""
    wander = math.sin(a * pleats * 0.31 + seed * 2.1) * 0.9 + math.sin(a * pleats * 0.17 + seed) * 1.3
    wave = abs(math.sin((a * pleats + wander) * 0.5 + seed))
    return wave ** (1 / sharp) - 0.62


def lock(name: str, path: Sequence[Sequence[float]], width: float, *, flat: float = 0.5, segs: int = 7, steps: int = 5, side: Vector = Vector((1, 0, 0))) -> bpy.types.Object:
    """A lock of hair or fur through `path`: full in its middle, drawn to a point, grooved down its length."""
    last = len(path) - 1
    points = []
    for i, p in enumerate(path):
        t = i / last
        w = width * (0.62 + 1.1 * t - 1.68 * t * t) if len(p) == 3 else p[3]
        points.append((*p[:3], max(0.001, w), max(0.001, w * flat)))
    return sweep(name, points, segs=segs, steps=steps, side=side, section=lambda a, t: 1 + 0.13 * math.cos(a * 3))


# --- The figure -------------------------------------------------------------


class Figure:
    """A sculpture in the making: its pieces, each painted and of some finish and rig part."""

    def __init__(self, name: str, origins: dict[str, Vector] | None = None):
        clear_scene()
        self.name = name
        self.origins = origins or {}
        self.pieces: list[bpy.types.Object] = []
        self.paints: list[dict] = []

    def add(self, objs, colour: Paint, finish: str = "matte", part: str = "body", *, edge: float = 0.22, flat: float | None = None):
        """Adds pieces to be painted: hollows darkened and ridges worn pale by `edge`; creases over `flat` degrees kept hard."""
        paint = colour if callable(colour) else (lambda p, n: colour)
        for obj in objs if isinstance(objs, list) else [objs]:
            apply_modifiers(obj)
            self.pieces.append(obj)
            self.paints.append({"color_fn": paint, "part": part, "batch": finish, "cavity_strength": edge, "sharp_angle": flat})

    def pare(self, budget: int):
        """Thins the pieces to `budget` triangles in all, those with the most to spare the most."""
        counts = [sum(len(p.vertices) - 2 for p in obj.data.polygons) for obj in self.pieces]
        # Each keeps a share that falls as its count rises: find the scale that fits.
        keep = lambda count, k: count if count < 120 else max(120, min(count, k * count**0.8))
        low, high = 0.0, 20.0
        for _ in range(40):
            k = (low + high) / 2
            low, high = (k, high) if sum(keep(c, k) for c in counts) < budget else (low, k)
        for obj, count in zip(self.pieces, counts):
            if keep(count, low) < count * 0.97:
                thin = obj.modifiers.new("Pare", "DECIMATE")
                thin.ratio = keep(count, low) / count
                apply_modifiers(obj)

    def shade_hollows(self, reach: float, depth: float, *, apart: bool = False, rays: int = 22):
        """Darkens each corner by how closed in it is, warmly, as light bounces about in there; parts that stand `apart` don't shade each other."""
        if not apart:
            self._shade(self.pieces, reach, depth, rays)
            return
        for part in {obj["part"] for obj in self.pieces}:
            self._shade([obj for obj in self.pieces if obj["part"] == part], reach, depth, rays)

    @staticmethod
    def _shade(pieces: list[bpy.types.Object], reach: float, depth: float, rays: int):
        verts, faces = [], []
        for obj in pieces:
            start = len(verts)
            verts.extend(v.co.copy() for v in obj.data.vertices)
            faces.extend([start + i for i in p.vertices] for p in obj.data.polygons)
        tree = BVHTree.FromPolygons(verts, faces)
        ways = []
        for i in range(rays):
            z = math.sqrt((i + 0.5) / rays)
            a = i * 2.399963
            r = math.sqrt(1 - z * z)
            ways.append(Vector((r * math.cos(a), r * math.sin(a), z)))
        for obj in pieces:
            if obj["batch"] == "glow":
                continue
            mesh = obj.data
            open_to = []
            for vert in mesh.vertices:
                spin = vert.normal.to_track_quat("Z", "X")
                shut = 0.0
                for way in ways:
                    hit = tree.ray_cast(vert.co + vert.normal * 0.004, spin @ way, reach)[3]
                    if hit is not None:
                        shut += 1 - (hit / reach) ** 1.5
                open_to.append(1 - shut / rays)
            colours = mesh.color_attributes["Col"]
            for loop in mesh.loops:
                share = 1 - depth * (1 - open_to[loop.vertex_index])
                r, g, b, _ = colours.data[loop.index].color
                colours.data[loop.index].color = (r * share**0.86, g * share, b * share**1.04, 1)

    def pack(self, *, budget: int = 24000, reach: float = 0.2, depth: float = 0.72, apart: bool = False):
        self.pare(budget)
        for obj, paint in zip(self.pieces, self.paints):
            paint_mesh_object(obj, **paint)
        self.shade_hollows(reach, depth, apart=apart)
        export_model(
            os.path.join(REPO_ROOT, "src", "lobby", "diorama", "meshes", f"{self.name}.json"),
            origin_by_part={part: tuple(at) for part, at in self.origins.items()},
        )


def mottled(colour: Colour, amount: float = 0.12, size: float = 0.09) -> Callable[[Vector, Vector], Colour]:
    """A colour worn and faded unevenly."""
    return lambda p, n: shade_srgb(colour, 1 + amount * noise.noise(p / size))


def graded(low: Colour, high: Colour, bottom: float, top: float, amount: float = 0.08) -> Callable[[Vector, Vector], Colour]:
    """A colour deepening from `top` down to `bottom`, unevenly."""
    return lambda p, n: shade_srgb(blend_srgb(low, high, ramp(bottom, top, p.z)), 1 + amount * noise.noise(p / 0.11))


def facing(at: Callable[[float, float], Vector], u: float, v: float) -> Vector:
    """Which way a surface for `sheet` faces, there."""
    e = 0.004
    across = at(min(1.0, u + e), v) - at(max(0.0, u - e), v)
    down = at(u, min(1.0, v + e)) - at(u, max(0.0, v - e))
    return across.cross(down).normalized()


def star(name: str, at: Callable[[float, float], Vector], u: float, v: float, size: float, *, points: int = 5, lift: float = 0.008, spin: float = 0.0) -> bpy.types.Object:
    """A star sewn onto a surface, `size` metres from middle to tip and raised a little there."""
    centre, out = at(u, v), facing(at, u, v)
    if out.dot(Vector((centre.x, centre.y, 0))) < 0:
        out = -out
    up = (Vector((0, 0, 1)) - out * out.z).normalized()
    side = up.cross(out)

    def build(bm):
        ring = []
        for i in range(points * 2):
            a = spin + i / (points * 2) * math.tau
            r = size if i % 2 == 0 else size * 0.42
            ring.append(bm.verts.new(centre + out * lift + (up * math.cos(a) + side * math.sin(a)) * r))
        middle = bm.verts.new(centre + out * lift * 1.9)
        back = bm.verts.new(centre)
        for i in range(points * 2):
            j = (i + 1) % (points * 2)
            bm.faces.new((middle, ring[i], ring[j]))
            bm.faces.new((back, ring[j], ring[i]))

    return shape(name, build)


def braid(name: str, path: Sequence[Sequence[float]], width: float, *, plaits: float = 5.0, side: Vector = Vector((1, 0, 0))) -> bpy.types.Object:
    """A plait of three strands along `path`, thinning to its end."""
    spine = curve(path, 8)
    at = [Vector(p[:3]) for p in spine]
    count = len(at) - 1
    strands = []
    for k in range(3):
        points = []
        for i, p in enumerate(at):
            t = i / count
            way = (at[min(i + 1, count)] - at[max(i - 1, 0)]).normalized()
            x = (side - way * side.dot(way)).normalized()
            y = way.cross(x)
            a = t * plaits * math.tau + k * math.tau / 3
            w = width * (1 - 0.45 * t)
            points.append((*(p + x * math.sin(a) * w * 0.52 + y * math.sin(a * 2) * w * 0.26), w * 0.52 * (1 if t < 0.97 else 0.7)))
        strands.append(sweep(f"{name}{k}", points, segs=7, steps=1, section=lambda a, t: 1 + 0.12 * math.cos(a * 3)))
    return join(strands, name)
