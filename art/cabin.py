"""The loft over the sleeping cabin. Y up, metres, feet towards +Z."""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
from craft import *
from loft import loft, gable, bookshelf, four_poster, stocking
from kitchen import (
    place, lathe, popsicle, hotdog, ice_cream, hand_jam, wolf_meat,
    bear_meat, bearrito, cocktail,
)

clean()
thread = "ffcf78"
cream, wool, flax, hand = "ffe9bc", "bababa", "dfb484", "ffc18b"


def stroke(b, points, c, r=0.01, n=7, steps=3):
    b.tube(points, r, c, n=n, curve=steps)


# Vertex alpha selects wool or hands. The face comes from the character lab.
class Sleeper(Clay):
    def pt(self, p, c):
        k = super().pt(p, c)
        key = getattr(c, "key", c)
        family = 0.5 if key == wool else 1 if key == hand else 0.2 if key == thread else 0
        self.c[k] = (*self.c[k][:3], family)
        return k


def rest(b):
    place(b, 0, (-0.015, 1.461, 0.269), rot(0.075, "Y") @ rot(-0.19, "X") @ rot(-0.143, "Z"))


def head(data):
    b = Sleeper()
    positions, colors, indices = data["positions"], data["colors"], data["indices"]
    for i in range(0, len(positions), 3):
        x, y, z = positions[i : i + 3]
        pigment = tuple(colors[i : i + 3])
        # The reclined angle foreshortens the lab profile. Bring the nose
        # tip forward, leaving the bridge and the frames where they are.
        if z > 0.242:
            radius = math.hypot(x, y + 0.074)
            z += 0.014 * max(0, 1 - radius / 0.023) ** 1.4
        if abs(x) > 0.162 and y < -0.162 and z > 0:
            # Let the braids trail back along the pillow.
            z -= min(0.23, 0.92 * (-y - 0.162))
        elif y < -0.062:
            # Taper from the cheekbones to the chin, fading out towards
            # the ears. Keep the neck in the shadow of the jaw.
            jaw = min(1, (-y - 0.062) / 0.17)
            weight = max(0, min(1, (0.264 - math.hypot(x, z)) / 0.052))
            x *= 1 - 0.3 * weight * jaw**1.5
            z += 0.012 * weight * jaw**2
            shadow = jaw**2 * max(0, min(1, (0.13 - z) / 0.075))
            pigment = shade(pigment, 1 - 0.66 * shadow)
        b.pt((x, y, z), pigment)
    for i in range(0, len(indices), 3):
        b.face(indices[i : i + 3])
    rest(b)
    return b


def nightcap(b):
    # The nightcap hangs under its own weight. Vary the cross-section as it
    # folds at the crown and slides down the far side of the pillow.
    fold = [
        (0, 0.106, -0.016, 0.285, 0.265),
        (-0.018, 0.19, -0.043, 0.295, 0.26),
        (-0.107, 0.322, -0.09, 0.251, 0.252),
        (-0.268, 0.409, -0.127, 0.184, 0.178),
        (-0.454, 0.382, -0.141, 0.135, 0.136),
        (-0.569, 0.209, -0.072, 0.111, 0.101),
        (-0.598, 0.016, 0.008, 0.069, 0.063),
        (-0.562, -0.144, 0.149, 0.036, 0.034),
        (-0.511, -0.202, 0.245, 0.008, 0.009),
    ]
    b.tube(
        fold,
        0,
        lambda t, a: shade(wool, 1 + 0.09 * cos(7 * a + t * 9)),
        28,
        ref=(1, 0, 0),
        curve=5,
        profile=lambda t, a: 1
        + 0.083 * cos(6 * a + t * 9) * sin(pi * t)
        + 0.046 * sin(t * 43 + sin(a * 3) * 1.1),
    )
    b.ball((-0.511, -0.224, 0.245), (0.043, 0.05, 0.043), brass, 14, 9)
    brim = len(b.v)
    lathe(
        b,
        0,
        0,
        [
            (0.083, 0.278),
            (0.09, 0.296),
            (0.108, 0.306),
            (0.172, 0.304),
            (0.187, 0.29),
            (0.19, 0.27),
        ],
        wool,
        48,
    )
    for h in [0.105, 0.171]:
        b.torus((0, h, 0), 0.304, 0.005, flax, 56, 6, rot(pi / 2, "X"))
    for j in range(38):
        a = j * tau / 38
        b.tube(
            [
                (0.305 * sin(a + d), h, 0.305 * cos(a + d))
                for d, h in [(-0.048, 0.127), (0, 0.15), (0.048, 0.127)]
            ],
            0.004,
            flax,
            5,
        )
    place(b, brim, (0, 0.036, -0.029), rot(0.125, "Z") @ rot(0.1, "X"))
    rest(b)


def bedding(b, asleep=True):
    b.box((0, 0.65, 1.04), (1.414, 0.31, 2.014), flax, 0.145)
    # Flanged linen pillow, with a depression under the cap.
    pillow = len(b.v)

    def cushion(u, v, underside=False):
        x = 0.667 * u * (1 - 0.08 * v * v)
        y = 0.368 * v * (1 - 0.09 * u * u)
        f = (max(0, 1 - u * u) * max(0, 1 - v * v)) ** 0.42
        # Ease the linen back across the top, clear of the longest ears.
        z = (0.254 - 0.119 * max(0, v)) * f
        z += 0.015 * cos(22 * u + 3 * v) * v**4 - (0.122 if asleep else 0) * exp(
            -6 * (u * u + v * v)
        )
        return (x, y, -0.17 * f if underside else z)

    for lower in [False, True]:
        b.grid([[(cushion(i / 15, j / 10, lower), cream) for i in range(-15, 16)]
                for j in range(-10, 11)], flip=lower)
    for s in [-1, 1]:
        b.tube([cushion(i / 22, s) for i in range(-22, 23)], 0.016, flax, 7)
        b.tube([cushion(s, i / 14) for i in range(-14, 15)], 0.016, flax, 7)
    if asleep:
        place(b, pillow, (0, 1.015, 0.151), rot(-0.95, "X"))
    else:
        place(b, pillow, (0, 0.87, 0.272), rot(-1.39, "X"))

    # Draped duvet. The embroidery on each square follows the actual folds.
    cover = len(b.v)

    def quilt(u, t, stitch=0):
        a = u * 1.563
        x = (0.763 - 0.041 * t**12) * sin(a)
        z = (0.573 if asleep else 0.497) * (1 - t) + 2.17 * t
        z += (0.033 - 0.018 * t) * sin(u * 6 + t * 3) - (0.069 - 0.041 * t) * u * u
        y = (
            0.526
            + (
                (0.536 if asleep else 0.484)
                + (0.139 if asleep else 0.064) * exp(-(((t - 0.15) * 3.2) ** 2))
                - 0.427 * t**14
            )
            * max(0, cos(a)) ** 0.528
        )
        # A small dip at the collar keeps the embroidered edge below the chin.
        y -= 0.014 * exp(-((u * 4) ** 2 + (t * 10) ** 2))
        y += (
            0.018 * sin(12 * u + 3 * t)
            + 0.012 * cos(19 * u - 6 * t)
            + 0.016 * cos(36 * u + 9 * t) * u * u
        )
        return x + stitch * sin(a), y + stitch * cos(a), z

    b.grid([[(quilt(i / 28, j / 36), wool) for i in range(-28, 29)] for j in range(37)], flip=True)
    # Tuck the dropped end under the mattress, even from the aisle.
    end = [quilt(i / 28, 1) for i in range(-28, 29)]
    b.grid([[(p, wool) for p in end],
            [((x, 0.524, z - 0.018), wool) for x, y, z in end],
            [((x, 0.496, z - 0.149), wool) for x, y, z in end]], flip=True)
    for j in [0, 0.056, 0.073]:
        b.tube(
            [(*quilt(i / 36, j, 0.002), 0.066 if not j else 0.009) for i in range(-36, 37)],
            0,
            cream if not j else flax,
            12,
        )
    b.grid(
        [[(quilt(i / 38, j * 0.018, 0.02), cream) for i in range(-38, 39)] for j in range(4)],
        flip=True,
    )

    def stitch(pts, r=0.007):
        # Sew the width of the thread into the surface, including the edges
        # of the diamonds where several folds meet.
        left, right = [], []
        for i, (u, t) in enumerate(pts):
            a = V(pts[max(0, i - 1)])
            d = (V(pts[min(len(pts) - 1, i + 1)]) - a).normalized()
            for edge, sign in [(left, -1), (right, 1)]:
                edge.append((quilt(u + sign * r * d.y, t - sign * r * d.x * 0.71, 0.006), thread))
        b.grid([left, right])

    for t in [0.48, 0.502, 0.868, 0.89]:
        stitch([(j / 62, t) for j in range(-62, 63)])
    for j in range(-6, 7):
        u = j * 0.15
        for s in [-1, 1]:
            stitch([(u + i * 0.0125, 0.425 + s * 0.041 * (1 - abs(i / 6))) for i in range(-6, 7)])
    for u in [-0.72, -0.36, 0, 0.36, 0.72]:
        for j in range(6):
            a = j * pi / 3

            def branch(r, w=0):
                return (u + r * sin(a) + w * cos(a), 0.687 + 0.94 * (r * cos(a) - w * sin(a)))

            stitch([branch(k * 0.024) for k in range(7)], 0.013)
            for s in [-1, 1]:
                for k in [0.049, 0.092]:
                    stitch([branch(k), branch(k + 0.035, 0.034 * s)], 0.01)
    if not asleep:
        return
    for s in [-1, 1]:
        x, y, z = quilt(s * 0.356, 0)
        b.ball((x, y + 0.047, z - 0.03), (0.094, 0.064, 0.089), hand, 14, 8)
        for j in range(4):
            dx = (j - 1.5) * 0.039
            h = 0.018 * abs(j - 1)
            stroke(
                b,
                [
                    (x + dx, y + 0.098 - h, z - 0.03, 0.024),
                    (x + dx, y + 0.093 - h, z + 0.037, 0.023),
                    (x + dx, y + 0.052 - h, z + 0.072, 0.021),
                    (x + dx, y + 0.033 - h, z + 0.073, 0.003),
                ],
                hand,
            )

    # The pillow and mattress share this mesh but never rise. Keep the
    # hands and stitched trim together with the cloth under them.
    b.breath = np.zeros(len(b.v), dtype=np.float32)
    for i in range(cover, len(b.v)):
        _, depth, height = b.v[i]  # Blender Z up, feet toward -Y
        chest = exp(-((depth + 0.82) / 0.59) ** 2)
        b.breath[i] = chest * min(1, max(0, (height - 0.76) / 0.32))


def stove(b):
    # Local +Z is the firebox door. The scene turns the whole assembly together.
    for s in [-1, 1]:
        for depth in [-0.158, 0.158]:
            b.box((s * 0.186, 0.136, depth), (0.092, 0.282, 0.092), iron, mat=rot(-s * 0.185, "Z"))
    lathe(
        b,
        0,
        0,
        [
            (0.206, 0.307),
            (0.281, 0.363),
            (0.323, 0.29),
            (0.954, 0.29),
            (1.097, 0.343),
            (1.182, 0.299),
        ],
        iron,
        24,
    )
    for y, r in [
        (0.28, 0.359),
        (0.405, 0.286),
        (0.943, 0.292),
        (1.09, 0.34),
    ]:
        b.torus((0, y, 0), r, 0.023, bronze, 32, 7, rot(pi / 2, "X"))
    # Offset the flue on the cast iron top.
    flue = -0.114, 0.052
    lathe(b, *flue, [(1.17, 0.168), (1.291, 0.127), (3.255, 0.127)], iron, 24)
    for h in [1.32, 1.54, 2.244, 3.17]:
        b.torus((flue[0], h, flue[1]), 0.129, 0.023, bronze, 32, 7, rot(pi / 2, "X"))
    b.box((0, 0.677, 0.274), (0.446, 0.589, 0.115), bronze, 0.056)
    b.box((0, 0.677, 0.322), (0.406, 0.55, 0.069), iron, 0.053)
    for s in [-1, 1]:
        stroke(
            b,
            [
                (0, 0.442, 0.371),
                (0, 0.707, 0.371),
                (s * 0.053, 0.835, 0.371),
                (s * 0.173, 0.901, 0.371),
            ],
            iron,
            0.021,
        )
    b.box((0, 0.588, 0.371), (0.389, 0.031, 0.046), iron)
    b.ball((-0.227, 0.66, 0.35), 0.041, brass)
    # The riveted bands used to be part of the surrounding kitchen.
    for x, y, z, r in [(0, 0.28, 0, 0.359), (0, 1.09, 0, 0.34),
                       (-0.114, 1.54, 0.052, 0.129), (-0.114, 2.244, 0.052, 0.129)]:
        lathe(b, x, z, [(y - 0.049, r + 0.004), (y + 0.042, r + 0.004)], iron, 24)
        for j in range(-4, 5):
            t = j * 0.46
            b.ball((x + (r + 0.017) * sin(t), y + 0.012, z + (r + 0.017) * cos(t)), 0.021, brass, 7, 4)


# Local contact stays baked into each reusable piece. Sun, moon and lantern
# contributions are evaluated separately according to the time of day.
def occlude(objects, blockers=()):
    from mathutils.bvhtree import BVHTree

    xyz, faces = [], []
    for o in [*objects, *blockers]:
        offset = len(xyz)
        xyz.extend(v.co for v in o.data.vertices)
        # The same quilt can be assigned or spare. A removable gold thread
        # must not leave its silhouette on the plain blanket underneath.
        polygons = o.data.polygons
        if o.name == "DayQuilt":
            colors = o.data.color_attributes["Paint"].data
            polygons = [f for f in polygons if not 0.1 < colors[f.vertices[0]].color[3] < 0.3]
        faces.extend([v + offset for v in f.vertices] for f in polygons)
    tree = BVHTree.FromPolygons(xyz, faces)
    rays = []
    for j in range(32):
        r = sqrt((j + 0.5) / 32)
        rays.append(V((r * cos(2.4 * j), r * sin(2.4 * j), sqrt(1 - r * r))))
    for o in objects:
        data = o.data.attributes["_surface"].data
        for v in o.data.vertices:
            p = v.co + 0.001 * v.normal
            orientation = v.normal.to_track_quat("Z", "Y").to_matrix()
            seen = 0
            for ray in rays:
                d = tree.ray_cast(p, orientation @ ray, 0.36)[3]
                if d is not None:
                    seen += 1 - d / 0.36
            data[v.index].vector.x = 1 - 0.91 * seen / len(rays)


for build, name, clay in [
    (gable, "DreamGable", Clay()),
    (bookshelf, "DreamShelf", Clay()),
    (loft, "DreamLoft", Clay()),
    (four_poster, "DreamOak", Clay()),
    (stove, "DreamStove", Clay()),
    (stocking, "Stocking", Sleeper()),
    (bedding, "DreamQuilt", Sleeper()),
    (nightcap, "DreamCap", Sleeper()),
    (lambda b: bedding(b, False), "DayQuilt", Sleeper()),
    (popsicle, "BerryPop", Clay()),
    (ice_cream, "IceCream", Clay()),
    (hotdog, "Hotdog", Clay()),
    (hand_jam, "HandJam", Clay()),
    (wolf_meat, "WolfMeat", Clay()),
    (bear_meat, "BearMeat", Clay()),
    (bearrito, "Bearrito", Clay()),
    (cocktail, "WispCocktail", Clay()),
]:
    build(clay)
    mesh = clay.build(name).data
    if name == "DreamQuilt":
        breath = mesh.attributes.new(name="_breath", type="FLOAT", domain="POINT")
        breath.data.foreach_set("value", clay.breath)
with open(os.path.join(work, "sleepers.json")) as file:
    heads = [head(data).build(f"DreamHead{i}") for i, data in enumerate(json.load(file))]
if not os.getenv("FAST"):
    meshes = bpy.data.objects
    occlude([meshes["DreamGable"], meshes["DreamLoft"]])
    occlude([meshes["DreamShelf"]])
    occlude([meshes["Stocking"]])
    occlude([meshes["DreamStove"]])
    bedding_meshes = [meshes["DreamQuilt"], meshes["DreamOak"]]
    occlude([heads[0], *bedding_meshes])
    occlude([meshes["DreamCap"]], [heads[0], *bedding_meshes])
    occlude([meshes["DayQuilt"]], [meshes["DreamOak"]])
    for h in heads[1:]:
        occlude([h], bedding_meshes)
export("cabin")
