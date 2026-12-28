"""Small sculpting tools for Santa Survivor. Author in Y-up, looking towards -Z.
Every layer becomes one indexed, vertex-painted mesh, including movable pivots.
"""

import bpy, os, math, random, sys
from math import sin, cos, pi, tau, sqrt, exp
from mathutils import Vector as V, Matrix
import numpy as np
from functools import lru_cache
from random import uniform as rand, choice

ROOT = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
work = os.path.join(ROOT, ".work")
snow = "e8eeff"
ice = "adbee5"
wood = "70402c"
oak = "905234"
bark = "452631"
dark = "241a26"
bronze = "b3622d"
brass = "f3b452"
iron = "3b3542"
coal = "151927"
pine = "16383c"
ivory = "ffdf9e"
fire = "ffb832"
red = "c13929"


@lru_cache(None)
def rgb(c):
    if isinstance(c, tuple):
        return c
    return tuple((int(c[i : i + 2], 16) / 255.0) ** 2.2 for i in (0, 2, 4))


# Keep surface identity through bevel shading and mottled vertex paint.
# Smooth blends between two materials borrow the dominant pigment.
class Pigment(tuple):
    def __new__(cls, rgb, key):
        p = tuple.__new__(cls, rgb)
        p.key = getattr(key, "key", key)
        return p


finish = {
    brass: (.29, 1.), bronze: (.39, .92), iron: (.46, .85),
    "cf823c": (.36, .92), "b8782c": (.33, .94),
    snow: (.74, 0.), ice: (.33, 0.), wood: (.59, 0.),
    oak: (.55, 0.), bark: (.69, 0.), "633323": (.48, 0.),
}


def shade(c, f):
    return Pigment((max(0, min(1, x * f)) for x in rgb(c)), c)


def mix(a, b, t):
    return Pigment((x * (1 - t) + y * t for x, y in zip(rgb(a), rgb(b))), a if t < .5 else b)


def path(points, n=3):
    # Cardinal spline. Extra components (widths, thicknesses) follow the curve.
    p = np.array(points, dtype=float)
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
        for k in range(n):
            t = k / n
            out.append(
                tuple(
                    0.5
                    * (
                        (2 * b)
                        + (-a + c) * t
                        + (2 * a - 5 * b + 4 * c - d) * t * t
                        + (-a + 3 * b - 3 * c + d) * t * t * t
                    )
                )
            )
    return out + [points[-1]]


def rot(angle, axis="Y"):
    return Matrix.Rotation(angle, 3, axis)


class Clay:
    def __init__(self):
        self.v = []
        self.f = []
        self.c = []
        self.s = []
        self.finish = []

    def pt(self, p, c):
        self.v.append((p[0], -p[2], p[1]))
        self.c.append((*rgb(c), 1.0))
        self.finish.append((1., *finish.get(getattr(c, "key", c), (.81, 0.))))
        return len(self.v) - 1

    def face(self, f, smooth=True):
        self.f.append(f)
        self.s.append(smooth)

    def join(self, a, b, smooth=True, closed=True, flip=False):
        for i in range(len(a) if closed else len(a) - 1):
            j = (i + 1) % len(a)
            f = (a[i], a[j], b[j], b[i])
            self.face(f[::-1] if flip else f, smooth)

    def tube(self, pts, r, c, n=8, ref=None, smooth=True, curve=1, cap=True, profile=None, tip=False):
        if curve > 1:
            pts = path(pts, curve)
        prev = None
        ax = None
        for i, p in enumerate(pts):
            if tip and i == len(pts) - 1:
                # A closed point shares one vertex at the apex. Do not leave
                # a small, open ring or a fan of degenerate faces there.
                end = self.pt(p, c(1., 0.) if callable(c) else c)
                for j in range(n):
                    self.face((prev[j], prev[(j+1) % n], end), smooth)
                return
            tangent = (
                V(pts[min(i + 1, len(pts) - 1)][:3]) - V(pts[max(0, i - 1)][:3])
            ).normalized()
            if ax is None:
                ax = V(ref or ((1, 0, 0) if abs(tangent.x) < 0.9 else (0, 0, 1)))
            bx = tangent.cross(ax).normalized()
            ax = bx.cross(tangent).normalized()
            f = i / (len(pts) - 1)
            w = max(0.0001, p[3] if len(p) > 3 else r)
            h = max(0.0001, p[4] if len(p) > 4 else w)
            ring = []
            for j in range(n):
                a = tau * j / n
                col = c(f, a) if callable(c) else c
                scale = profile(f, a) if profile else 1
                ring.append(self.pt(V(p[:3]) + ax * (w * cos(a) * scale) + bx * (h * sin(a) * scale), col))
            if prev:
                self.join(prev, ring, smooth)
            elif cap:
                self.face(ring[::-1], False)
            prev = ring
        if cap:
            self.face(prev, False)

    def ball(self, p, r, c, n=10, m=6, mat=None, noise=0):
        if type(r) in (float, int):
            r = (r, r, r)
        rings = []
        for i in range(1, m):
            a = pi * (i / m - 0.5)
            ring = []
            for j in range(n):
                b = tau * j / n
                off = V((r[0] * cos(a) * cos(b), r[1] * sin(a), -r[2] * cos(a) * sin(b)))
                if mat:
                    off = mat @ off
                f = rand(1 - noise, 1 + noise) if noise else 1
                col = c(i / m, b) if callable(c) else c
                ring.append(self.pt(V(p) + off * f, shade(col, f)))
            if rings:
                self.join(rings[-1], ring)
            rings.append(ring)
        for i in (0, 1):
            v = V((0, r[1] * (i * 2 - 1), 0))
            k = self.pt(V(p) + (mat @ v if mat else v), c(i, 0) if callable(c) else c)
            a = rings[0 if i == 0 else -1]
            for j in range(n):
                face = (a[j - 1], a[j], k)
                self.face(face if i else face[::-1])

    def box(self, p, size, c, bev=0.02, mat=None):
        # Beveled boards with compressed dark edge planes.
        w, h, d = (x * 0.5 for x in size)
        r = min(w * 0.43, h * 0.43, d * 0.43, bev)
        old = None
        for i, (y, b) in enumerate([(-h, r), (-h + r, 0), (h - r, 0), (h, r)]):
            s = r if not b else r * 0.39
            a = w - b
            l = d - b
            pts = [
                (a, l - s),
                (a, -l + s),
                (a - s, -l),
                (-a + s, -l),
                (-a, -l + s),
                (-a, l - s),
                (-a + s, l),
                (a - s, l),
            ]
            ring = []
            for x, z in pts:
                v = V((x, y, z))
                col = c(i, x, z) if callable(c) else c
                ring.append(
                    self.pt(V(p) + (mat @ v if mat else v), shade(col, [0.67, 0.92, 1, 1.22][i]))
                )
            if old:
                self.join(old, ring, False)
            else:
                self.face(ring[::-1], False)
            old = ring
        self.face(old, False)

    def beam(self, a, b, w, d, c, bev=0.015):
        delta = V(b) - V(a)
        m = delta.to_track_quat("Y", "Z").to_matrix()
        self.box((V(a) + V(b)) * 0.5, (w, delta.length, d), c, bev, m)

    def torus(self, p, major, minor, c, n=24, m=6, mat=None):
        rings = []
        for j in range(n):
            a = tau * j / n
            ring = []
            for k in range(m):
                b = tau * k / m
                r = major + minor * cos(b)
                v = V((r * cos(a), r * sin(a), minor * sin(b)))
                ring.append(self.pt(V(p) + (mat @ v if mat else v), c))
            if rings:
                self.join(rings[-1], ring, flip=True)
            rings.append(ring)
        self.join(rings[-1], rings[0], flip=True)

    def grid(self, rows, flip=False, smooth=True):
        old = None
        for row in rows:
            cur = [self.pt(p, c) for p, c in row]
            if old:
                self.join(old, cur, smooth, False, flip)
            old = cur

    def build(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.v, [], self.f)
        mesh.update()
        mesh.polygons.foreach_set("use_smooth", self.s)
        attr = mesh.color_attributes.new(name="Paint", type="FLOAT_COLOR", domain="POINT")
        attr.data.foreach_set("color", np.asarray(self.c, dtype=np.float32).ravel())
        mesh.color_attributes.active_color = attr
        surface = mesh.attributes.new(name="_surface", type="FLOAT_VECTOR", domain="POINT")
        surface.data.foreach_set("vector", np.asarray(self.finish, dtype=np.float32).ravel())
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        print(name, len(self.v), "points", len(self.f), "faces")
        return obj


def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(624)
    np.random.seed(624)


def bake(obj, sources=None, samples=8):
    # Cycles' vertex AO pass adds contact shading to fixed details without
    # baking the moving sun. All components of a turning part share its pivot.
    if os.getenv("FAST"):
        return
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.device = "CPU"
    scene.render.bake.target = "VERTEX_COLORS"
    scene.world = bpy.data.worlds.new("Day")
    scene.world.color = (0.8, 0.87, 1)
    for ob in scene.objects:
        ob.hide_render = ob != obj
    mesh = obj.data
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    a = mesh.color_attributes.active_color
    base = np.empty(len(a.data) * 4, dtype=np.float32)
    a.data.foreach_get("color", base)
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    ao = np.empty_like(base)
    a.data.foreach_get("color", ao)
    factor = np.clip(ao[::4], 0, 1)
    print("AO", obj.name, float(factor.min()), float(factor.mean()), float(factor.max()))
    surface = mesh.attributes["_surface"]
    params = np.empty(len(surface.data) * 3, dtype=np.float32)
    surface.data.foreach_get("vector", params)
    params[::3] = factor
    surface.data.foreach_set("vector", params)
    base.reshape(-1, 4)[:, :3] *= 0.48 + 0.54 * factor[:, None]
    # Warm bounce in the timber bay is constant, independent of the sun.
    # Bake indirect diffuse only. The flame and glass still light nearby
    # characters and snow in real time.
    lamps = []
    scene.world.color = (0, 0, 0)
    for x, z, y, power in sources if sources is not None else [
        (-3.6, 0.06, 2.14, 65),
        (3.6, 0.06, 2.14, 65),
        (0, 0.44, 1.37, 82),
        (-2.8, -0.59, 2.86, 68),
        (2.8, -0.59, 2.86, 68),
    ]:
        bulb = bpy.data.lights.new("Lamp", "POINT")
        bulb.color = (1, 0.43, 0.095)
        bulb.energy = power
        bulb.shadow_soft_size = 0.25
        lamp = bpy.data.objects.new("Lamp", bulb)
        lamp.location = (x, -z, y)
        scene.collection.objects.link(lamp)
        lamps.append(lamp)
    scene.cycles.samples = 24
    scene.cycles.max_bounces = 3
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"}, target="VERTEX_COLORS")
    a.data.foreach_get("color", ao)
    bounce = np.clip(ao.reshape(-1, 4)[:, :3], 0, 0.4)
    print("Indirect", obj.name, bounce.mean(axis=0))
    pigment = base.reshape(-1, 4)[:, :3]
    pigment[:] = np.clip(pigment + bounce * (0.18 + pigment) * 2, 0, 1)
    for lamp in lamps:
        bpy.data.objects.remove(lamp, do_unlink=True)
    a.data.foreach_set("color", base)
    for ob in scene.objects:
        ob.hide_render = False


def export(name):
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(work, name + ".glb"),
        export_format="GLB",
        export_materials="NONE",
        export_attributes=name in ("mill", "cast", "outpost", "kit", "beasts", "cabin", "horse"),
        export_vertex_color="ACTIVE",
        export_normals=True,
        export_yup=True,
    )
