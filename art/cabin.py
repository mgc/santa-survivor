"""The loft over the sleeping cabin. Y up, metres, feet towards +Z."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
from craft import *

clean()
walnut, cherry, honey = "623021", "974529", "d68c46"
ink, cream, wool, flax = "291525", "ffe9bc", "bababa", "dfb484"


def stroke(b, points, c, r=0.01, n=7, steps=3):
    b.tube(points, r, c, n=n, curve=steps)


def place(b, start, origin, rotation):
    for k in range(start, len(b.v)):
        x, z, y = b.v[k]
        x, y, z = V(origin) + rotation @ V((x, y, -z))
        b.v[k] = (x, -z, y)


def lathe(b, x, z, rows, c, n=16, smooth=True):
    b.tube([(x, y, z, r) for y, r in rows], 0, c, n, smooth=smooth)


# Vertex alpha selects the crew palette channel. Keep the lighter streaks
# in the hair, cheek blush and folds relative to each seat's base colors.
skin, blush = "ffc18b", "ea705b"
hair, highlight, low = "b3a8a8", "f1e4dc", "835e68"


class Sleeper(Clay):
    def pt(self, p, c):
        k = super().pt(p, c)
        key = getattr(c, "key", c)
        if key == wool:
            family = 1
        elif key in (skin, blush, "ffab73", "bf5036", "ffb37e", "bb5633"):
            family = 2
        elif key in (hair, highlight, low):
            family = 3
        else:
            family = 0
        self.c[k] = (*self.c[k][:3], family / 3)
        return k


def elf(b, braided):
    # The chin narrows below soft cheeks. Paint the blush directly on the face.
    def face(t, a):
        x, y = cos(t * pi - pi / 2) * cos(a), sin(t * pi - pi / 2)
        rouge = exp(-((abs(x) - 0.63) ** 2 * 14 + (y + 0.23) ** 2 * 30))
        return mix(skin, blush, 0.82 * rouge)

    b.ball((0, -0.012, 0), (0.266, 0.259, 0.224), face, 52, 34)

    def front(x, y, d=0.002):
        return (x, y, 0.224 * sqrt(max(0.01, 1 - (x / 0.266) ** 2 - ((y + 0.012) / 0.259) ** 2)) + d)

    b.ball((0, -0.062, 0.218), (0.036, 0.026, 0.027), "ffab73", 16, 10)
    for side in (-1, 1):
        # Closed lids follow the cheeks. The ends taper into two short lashes.
        def line(points, c, d=0.003):
            stroke(b, [(*front(side * x, y, d), r) for x, y, r in points], c)

        line(
            [
                (0.042, -0.03, 0.001),
                (0.084, -0.054, 0.009),
                (0.132, -0.053, 0.011),
                (0.169, -0.03, 0.007),
                (0.183, -0.018, 0.001),
            ],
            "401420",
        )
        for i in range(2):
            line(
                [
                    (0.147 + i * 0.012, -0.043 + i * 0.009, 0.006),
                    (0.166 + i * 0.01, -0.044 + i * 0.01, 0.004),
                    (0.18 + i * 0.009, -0.04 + i * 0.012, 0.0006),
                ],
                "401420",
            )
        line(
            [
                (0.044, 0.028, 0.001),
                (0.073, 0.042, 0.009),
                (0.111, 0.046, 0.01),
                (0.155, 0.029, 0.001),
            ],
            low,
        )
        for x, y in [(0.126, -0.084), (0.156, -0.07), (0.146, -0.095)]:
            b.ball(front(x * side, y, 0), 0.004, "bb5633", 6, 4)

        # Curled outer edge and inset concha, narrowing into a single tip.
        def ear(x, y, z):
            return (side * (0.2 + (x - 0.2) * 0.86), y, z)

        b.tube(
            [
                (*ear(0.201, -0.022, 0), 0.042, 0.038),
                (*ear(0.285, -0.015, 0.005), 0.078, 0.037),
                (*ear(0.399, 0.041, -0.01), 0.052, 0.023),
                (*ear(0.565, 0.124, -0.035), 0.002, 0.002),
            ],
            0,
            lambda t, a: mix(blush, skin, 0.22 + 0.72 * t),
            14,
            ref=(0, 1, 0),
            curve=5,
        )
        stroke(
            b,
            [
                (*ear(0.25, -0.046, 0.041), 0.012),
                (*ear(0.306, 0.003, 0.04), 0.027),
                (*ear(0.38, 0.039, 0.019), 0.02),
                (*ear(0.533, 0.113, -0.03), 0.0005),
            ],
            "bf5036",
        )
        stroke(
            b,
            [
                (*ear(0.235, -0.038, 0.044), 0.018),
                (*ear(0.291, 0.039, 0.042), 0.02),
                (*ear(0.395, 0.077, 0.016), 0.014),
                (*ear(0.562, 0.125, -0.033), 0.001),
            ],
            skin,
        )
    stroke(
        b,
        [
            (*front(x, -0.151 + 0.019 * (x / 0.069) ** 2), 0.001 + 0.005 * cos(x / 0.069 * pi / 2))
            for x in [-0.069, -0.048, -0.02, 0, 0.02, 0.048, 0.069]
        ],
        "842638",
    )

    # Combed locks tuck behind the ears, leaving the pillow visible below.
    def lock(pts, col):
        b.tube(pts, 0, col, 12, curve=5, ref=(0, 0, 1))
        stroke(
            b,
            [(x, y, z + r * 0.95, max(0.001, r * 0.1)) for x, y, z, r, w in pts],
            highlight,
            0.003,
            5,
        )

    for side in (-1, 1):
        for j in range(3):
            x = side * (0.215 + j * 0.018)
            lock(
                [
                    (side * 0.147, 0.18, 0.084, 0.049, 0.055),
                    (x, 0.073, 0.12 - j * 0.047, 0.036, 0.06),
                    (x * 0.98, -0.019, 0.106 - j * 0.044, 0.029, 0.032),
                    (x * 0.93, -0.089 - j * 0.022, 0.089 - j * 0.047, 0.001, 0.001),
                ],
                hair if j < 2 else low,
            )
    lock(
        [
            (0.067, 0.167, 0.12, 0.042, 0.045),
            (-0.059, 0.135, 0.19, 0.042, 0.05),
            (-0.197, 0.084, 0.14, 0.04, 0.054),
            (-0.242, -0.028, 0.108, 0.001, 0.001),
        ],
        hair,
    )
    lock(
        [
            (0.066, 0.191, 0.119, 0.039, 0.035),
            (0.012, 0.135, 0.192, 0.032, 0.045),
            (-0.079, 0.095, 0.202, 0.031, 0.029),
            (-0.168, 0.067, 0.188, 0.001, 0.001),
        ],
        highlight,
    )
    lock(
        [
            (0.039, 0.169, 0.156, 0.032, 0.049),
            (0.131, 0.119, 0.18, 0.038, 0.049),
            (0.204, 0.065, 0.131, 0.031, 0.043),
            (0.238, 0.006, 0.106, 0.001, 0.001),
        ],
        hair,
    )
    if braided:
        for strand in range(3):
            pts = []
            for j in range(29):
                t = j / 28
                a = t * 3.8 * pi + strand * tau / 3
                pts.append(
                    (
                        -0.249 - 0.35 * t + 0.035 * cos(a),
                        -0.074 - 0.39 * t,
                        0.107 + 0.542 * t * t + 0.028 * sin(a),
                        0.041 - 0.018 * t,
                    )
                )
            b.tube(pts, 0, [hair, highlight, hair][strand], 8)
        b.ball((-0.604, -0.46, 0.648), (0.054, 0.04, 0.054), wool)
        stroke(
            b,
            [
                (-0.604, -0.47, 0.649, 0.032),
                (-0.615, -0.541, 0.71, 0.052),
                (-0.634, -0.612, 0.706, 0.002),
            ],
            hair,
        )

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
        [(0.083, 0.278), (0.09, 0.296), (0.108, 0.306), (0.172, 0.304), (0.187, 0.29), (0.19, 0.27)],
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
    place(b, brim, (0, 0.054, -0.029), rot(0.125, "Z") @ rot(0.1, "X"))
    place(b, 0, (-0.015, 1.416, 0.269), rot(-0.257, "Y") @ rot(-0.24, "X") @ rot(-0.125, "Z"))


def bedding(b):
    b.box((0, 0.65, 1.04), (1.5, 0.31, 2.04), flax, 0.145)
    # Flanged linen pillow, with a depression under the cap.
    pillow = len(b.v)

    def cushion(u, v):
        x = 0.714 * u * (1 - 0.08 * v * v)
        y = 0.414 * v * (1 - 0.09 * u * u)
        f = (max(0, 1 - u * u) * max(0, 1 - v * v)) ** 0.42
        z = 0.254 * f - 0.122 * exp(-6 * (u * u + v * v)) + 0.015 * cos(22 * u + 3 * v) * v**4
        return (x, y, z)

    b.grid([[(cushion(i / 22, j / 14), cream) for i in range(-22, 23)] for j in range(-14, 15)])
    for s in [-1, 1]:
        b.tube([cushion(i / 22, s) for i in range(-22, 23)], 0.016, flax, 7)
        b.tube([cushion(s, i / 14) for i in range(-14, 15)], 0.016, flax, 7)
    place(b, pillow, (0, 1.187, 0.053), rot(-0.36, "X"))

    # Draped duvet. The embroidery on each square follows the actual folds.
    def quilt(u, t, stitch=0):
        a = u * 1.52
        x = 0.76 * sin(a)
        z = 0.5 + 1.68 * t - 0.103 * u * u + 0.033 * sin(u * 6 + t * 3)
        y = 0.75 + (0.32 + 0.165 * exp(-(((t - 0.15) * 3.2) ** 2))) * cos(a) ** 0.63
        y -= 0.232 * t**8 + 0.116 * u**8
        y += (
            0.018 * sin(12 * u + 3 * t)
            + 0.012 * cos(19 * u - 6 * t)
            + 0.016 * cos(36 * u + 9 * t) * u * u
        )
        return x + stitch * sin(a), y + stitch * cos(a), z

    b.grid([[(quilt(i / 38, j / 42), wool) for i in range(-38, 39)] for j in range(43)], flip=True)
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
                edge.append((quilt(u + sign * r * d.y, t - sign * r * d.x * 0.71, 0.006), cream))
        b.grid([left, right])

    for t in [0.122, 0.57, 0.675, 0.89]:
        stitch([(j / 62, t) for j in range(-62, 63)])
    for j in range(-6, 7):
        u = j * 0.15
        for s in [-1, 1]:
            stitch([(u + i * 0.0125, 0.625 + s * 0.044 * (1 - abs(i / 6))) for i in range(-6, 7)])
    for u in [-0.72, -0.36, 0, 0.36, 0.72]:
        for j in range(6):
            a = j * pi / 3

            def branch(r, w=0):
                return (u + r * sin(a) + w * cos(a), 0.345 + 0.94 * (r * cos(a) - w * sin(a)))

            stitch([branch(k * 0.024) for k in range(7)], 0.013)
            for s in [-1, 1]:
                for k in [0.049, 0.092]:
                    stitch([branch(k), branch(k + 0.035, 0.034 * s)], 0.01)
    for s in [-1, 1]:
        x, y, z = quilt(s * 0.245, 0)
        b.ball((x, y + 0.047, z - 0.03), (0.094, 0.064, 0.089), "ffb37e", 14, 8)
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
                "ffc18b",
            )


def bed(b):
    for s in [-1, 1]:
        b.box((s * 0.745, 0.492, 1.03), (0.089, 0.24, 2.2), cherry)
        b.box((s * 0.745, 0.6, 1.03), (0.11, 0.046, 2.2), honey)
    for foot, z, h in [(False, -0.119, 2.19), (True, 2.124, 0.873)]:

        def rim(x):
            return h - (0.143 if foot else 0.33) * (0.5 - 0.5 * cos(x * pi / 0.751))

        for s in [-1, 1]:
            x = s * 0.765
            y = rim(x)
            b.box((x, y * 0.5, z), (0.153, y, 0.164), cherry)
            for k in [y - 0.057, y - 0.27, 0.093]:
                b.box((x, k, z), (0.165, 0.047, 0.18), honey, 0.008)
            if foot:
                lathe(
                    b,
                    x,
                    z,
                    [
                        (y, 0.092),
                        (y + 0.033, 0.09),
                        (y + 0.069, 0.066),
                        (y + 0.128, 0.11),
                        (y + 0.211, 0.087),
                        (y + 0.284, 0.012),
                    ],
                    cherry,
                    8,
                    False,
                )
                lathe(
                    b,
                    x,
                    z,
                    [(y + 0.102, 0.102), (y + 0.124, 0.112), (y + 0.14, 0.107)],
                    honey,
                    8,
                    False,
                )
            else:
                pts = []
                for j in range(34):
                    a = j * 0.177
                    r = 0.197 - 0.0046 * j
                    pts.append(
                        (s * (0.624 + r * cos(a)), y + 0.21 + r * sin(a), z, 0.068 - j * 0.0012)
                    )
                stroke(
                    b,
                    [(x, y - 0.118, z, 0.073), (s * 0.811, y + 0.102, z, 0.07)] + pts,
                    cherry,
                    0.07,
                    10,
                    2,
                )
        bottom = 0.296 if foot else 0.51
        for j in range(-4, 5):
            x = j * 0.164
            height = rim(x) - bottom
            b.box(
                (x, bottom + height * 0.5, z),
                (0.164, height, 0.1),
                shade(walnut, rand(0.85, 1.3)),
                0.007,
            )
        for delta, r, c in [(0, 0.067, cherry), (0.036, 0.013, honey), (-0.072, 0.012, honey)]:
            b.tube([(i * 0.025, rim(i * 0.025) + delta, z + 0.02) for i in range(-30, 31)], r, c, 10)
        b.box((0, bottom, z), (1.52, 0.103, 0.143), cherry)
        y = h - 0.252
        for j in range(8):
            a = j * pi / 4
            X, Y = sin(a), cos(a)
            b.tube([(0, y, z + 0.054), (0.135 * X, y + 0.135 * Y, z + 0.054)], 0.012, honey)
            for s in [-1, 1]:
                b.tube(
                    [
                        (0.069 * X, y + 0.069 * Y, z + 0.054),
                        (0.101 * X + 0.032 * Y * s, y + 0.101 * Y - 0.032 * X * s, z + 0.054),
                    ],
                    0.009,
                    honey,
                )
        for s in [-1, 1]:
            stroke(
                b,
                [
                    (s * x, y + dy, z + 0.054, r)
                    for x, dy, r in [
                        (0.063, -0.122, 0.006),
                        (0.237, 0.036, 0.015),
                        (0.381, 0.048, 0.016),
                        (0.437, -0.018, 0.014),
                        (0.386, -0.049, 0.013),
                        (0.37, -0.019, 0.007),
                    ]
                ],
                honey,
            )
            for j in range(3):
                b.ball(
                    (s * (0.188 + 0.056 * j), y + 0.069 + 0.02 * j, z + 0.052),
                    (0.016, 0.052, 0.009),
                    honey,
                    7,
                    5,
                    rot(-s * (0.27 + 0.28 * j), "Z"),
                )


def loft(b):
    for i in range(30):
        b.box((0, -0.062, i * 0.372 - 2.3), (12, 0.12, 0.371), shade(walnut, rand(0.67, 1.06)), 0.008)
    # Lancet window with paired cusps cut into the rafters.
    z = -2.26

    def arch(x):
        return 2.01 + 2.49 * sqrt(max(0, 1 - (abs(x) / 2.53) ** 1.53))

    for i in range(-21, 22):
        x = i * 0.265
        h = arch(x) if abs(x) < 2.54 else 0
        if not h:
            b.box((x, 3.05, z), (0.264, 6.1, 0.126), shade(walnut, rand(0.7, 1.23)))
        else:
            b.box((x, 0.314, z), (0.264, 0.628, 0.126), walnut)
            b.box((x, (h + 6.1) / 2, z), (0.264, 6.1 - h, 0.126), walnut)
    for s in [-1, 1]:
        for i in range(16):
            b.box((s * 5.28, 2.5, z + i * 0.38), (0.18, 5.1, 0.379), walnut)
        for x in [0.56, 1.53, 2.52]:
            top = arch(x)
            b.box((x * s, (0.64 + top) * 0.5, z), (0.14 if x > 2 else 0.066, top - 0.64, 0.17), walnut)
        edge = [(s * 2.53 * sin(i * pi / 80), arch(2.53 * sin(i * pi / 80)), z) for i in range(41)]
        edge.append((s * 2.53, 0.61, z))
        b.tube(edge, 0.136, cherry, 12)
        b.tube([(x, y, z + 0.119) for x, y, z in edge], 0.037, honey)
        for x, y, h in [(0, 2.35, 4.17), (1.53, 2.01, 3.48)]:
            for d in [-1, 1]:
                stroke(
                    b,
                    [
                        (x * s, y, z),
                        ((x + 0.14 * d) * s, y + 0.46, z),
                        ((x + 0.52 * d) * s, h - 0.28, z),
                        (
                            (x + (0.98 if x == 0 else 0.97 if d < 0 else 0.69) * d) * s,
                            h + (0.08 if x == 0 or d > 0 else -0.18),
                            z,
                        ),
                    ],
                    walnut,
                    0.052,
                    9,
                    7,
                )
        b.box((s * 2.77, 2.34, z + 0.044), (0.232, 4.7, 0.28), walnut)
        # Clad both slopes so even a portrait lens sees a continuous ceiling.
        for i in range(23):
            depth = z + 0.48 * i
            b.beam(
                (s * 5.55, 3.15, depth), (0, 5.95, depth), 0.132, 0.496, shade(walnut, rand(0.66, 1.0))
            )
        for depth in [z + 0.27, 1.91, 5.19, 7.61]:
            b.beam((s * 5.41, 2.94, depth), (0, 5.72, depth), 0.235, 0.29, walnut)
            b.box((s * 5, 1.6, depth), (0.31, 3.2, 0.36), cherry)
        b.beam((s * 5.16, 1.11, z + 0.11), (s * 2.81, 3.88, z + 0.11), 0.197, 0.222, cherry)
        b.beam((s * 2.81, 3.88, z + 0.11), (0, 5.45, z + 0.11), 0.24, 0.24, cherry)
        b.box((s * 4.53, 2.442, z + 0.14), (0.2, 4.88, 0.232), walnut)
    b.box((0, 2.54, z), (0.092, 3.89, 0.15), walnut)
    b.box((0, 1.674, z), (5.04, 0.072, 0.126), walnut)
    b.box((0, 0.6, z + 0.12), (5.57, 0.176, 0.46), cherry)
    b.box((0, 0.686, z + 0.12), (5.66, 0.05, 0.49), honey)
    for side in [-1, 1]:
        b.box((side * 4.14, 2.72, z - 0.142), (3.2, 5.44, 0.084), dark)
    b.box((0, 0.174, z + 0.11), (11, 0.348, 0.16), walnut)
    b.box((0, 3.886, -0.84), (10.4, 0.273, 0.3), walnut)
    b.box((0, 5.65, 3.05), (0.34, 0.31, 10.83), walnut)
    b.box((0, 5.3, z - 0.182), (11, 1.67, 0.184), dark)


def lantern(b):
    x, z = -2.806, 2.036
    b.box((x, 0.346, z), (0.646, 0.684, 0.65), walnut)
    b.box((x, 0.684, z), (0.716, 0.089, 0.712), cherry)
    for y in [0.176, 0.474]:
        b.box((x, y, z + 0.328), (0.57, 0.254, 0.055), cherry)
        b.ball((x, y, z + 0.382), 0.047, brass)
    lathe(b, x, z, [(0.725, 0.208), (0.783, 0.208), (0.819, 0.155), (0.846, 0.154)], iron, 8, False)
    lathe(b, x, z, [(1.226, 0.219), (1.248, 0.235), (1.338, 0.074), (1.398, 0.048)], iron, 8, False)
    for j in range(5):
        a = tau * j / 5 + pi
        X, Z = x + 0.168 * sin(a), z + 0.168 * cos(a)
        b.tube([(X, 0.812, Z), (X, 1.243, Z)], 0.017, iron, 6)
    b.torus((x, 1.422, z), 0.072, 0.013, brass)
    lathe(b, x, z, [(0.816, 0.095), (0.996, 0.095), (1.016, 0.092)], cream, 24)
    b.tube([(x, 1.01, z), (x, 1.065, z)], 0.009, coal)


def stove(b):
    x, z = 2.837, 1.844
    for s in [-1, 1]:
        b.box((x + s * 0.214, 0.16, z + 0.201), (0.103, 0.32, 0.11), iron, mat=rot(-s * 0.185, "Z"))
    lathe(
        b,
        x,
        z,
        [
            (0.206, 0.307),
            (0.281, 0.363),
            (0.323, 0.29),
            (0.954, 0.29),
            (1.097, 0.343),
            (1.21, 0.264),
            (1.318, 0.127),
            (10.85, 0.127),
        ],
        iron,
        24,
    )
    for y, r in [
        (0.28, 0.359),
        (0.405, 0.286),
        (0.943, 0.292),
        (1.09, 0.34),
        (1.4, 0.129),
        (1.54, 0.129),
        (2.244, 0.129),
        (3.17, 0.129),
    ]:
        b.torus((x, y, z), r, 0.023, bronze, 32, 7, rot(pi / 2, "X"))
    b.box((x, 0.677, z + 0.274), (0.446, 0.589, 0.115), bronze, 0.056)
    b.box((x, 0.677, z + 0.322), (0.406, 0.55, 0.069), iron, 0.053)
    for s in [-1, 1]:
        stroke(
            b,
            [
                (x, 0.442, z + 0.371),
                (x, 0.707, z + 0.371),
                (x + s * 0.053, 0.835, z + 0.371),
                (x + s * 0.173, 0.901, z + 0.371),
            ],
            iron,
            0.021,
        )
    b.box((x, 0.588, z + 0.371), (0.389, 0.031, 0.046), iron)
    b.ball((x - 0.234, 0.649, z + 0.35), 0.048, brass)


def garland(b):
    # Twin swags of fir, holly and brass sleigh bells on the tie beam.
    for s in [-1, 1]:

        def pos(t):
            return V((s * (0.47 + 1.87 * t), 3.91 - 0.328 * sin(pi * t), -0.54))

        b.tube([pos(i / 19) for i in range(20)], 0.031, pine, 6)
        for i in range(52):
            t = i / 51
            p = pos(t)
            for j in range(3):
                d = V(
                    (
                        s * (1 if i < 26 else -1) * rand(0.13, 0.24),
                        rand(-0.167, 0.114),
                        rand(-0.04, 0.107),
                    )
                )
                b.tube(
                    [(*p, 0.012), (*(p + d * 0.64), rand(0.022, 0.056)), (*(p + d), 0.001)],
                    0,
                    shade("31614a", rand(0.54, 1.55)),
                    5,
                )
        for i in range(6):
            p = pos(0.04 + 0.18 * i)
            for j in range(3):
                b.ball(p + V((0.05 * cos(j * 2), 0.05 * sin(j * 2), 0.101)), 0.044, "eb3920", 7, 5)
        for t in [0.348, 0.71]:
            x, y, z = pos(t)
            lathe(
                b,
                x,
                z + 0.046,
                [
                    (y - 0.245, 0.078),
                    (y - 0.222, 0.084),
                    (y - 0.191, 0.064),
                    (y - 0.123, 0.049),
                    (y - 0.097, 0.012),
                ],
                brass,
                10,
            )
            b.ball((x, y - 0.246, z + 0.046), 0.03, bronze)
    # Leather straps carry two knitted stockings.
    for i, x in enumerate([2.54, 3.04]):
        c = red if not i else "315480"
        y = 3.658 - i * 0.13
        b.tube([(x, 3.89, -0.66), (x - 0.085, y, -0.54)], 0.018, honey)
        b.tube(
            [
                (x, y, -0.532, 0.141),
                (x + 0.053, y - 0.304, -0.534, 0.113),
                (x + 0.07, y - 0.479, -0.53, 0.117),
                (x - 0.095, y - 0.568, -0.526, 0.112),
                (x - 0.213, y - 0.587, -0.517, 0.074),
                (x - 0.256, y - 0.594, -0.514, 0.008),
            ],
            0,
            c,
            10,
            curve=3,
        )
        b.box((x, y, -0.49), (0.322, 0.149, 0.25), cream, 0.065, rot(0.17, "Z"))
        for k in range(6):
            a = pi * k / 3
            b.tube(
                [
                    (x + 0.044, y - 0.29, -0.419),
                    (x + 0.044 + 0.084 * cos(a), y - 0.29 + 0.084 * sin(a), -0.419),
                ],
                0.009,
                flax,
                5,
            )


def keepsakes(b):
    # The books and candles sit just above the headboard.
    b.box((-3.754, 2.527, -1.484), (1.562, 0.106, 0.628), cherry)
    for j in range(4):
        x = -4.34 + 0.144 * j
        h = rand(0.34, 0.561)
        b.box((x, 2.589 + h / 2, -1.422), (0.139, h, 0.359), choice([red, "263852", walnut]))
        for y in [2.63, 2.68, 2.52 + h]:
            b.box((x, y, -1.239), (0.137, 0.016, 0.014), brass)
    for x, h in [(-3.659, 0.29), (-3.44, 0.424), (-3.21, 0.19)]:
        lathe(b, x, -1.405, [(2.57, 0.093), (2.6, 0.106), (2.664, 0.057), (2.691, 0.094)], bronze)
        lathe(b, x, -1.405, [(2.69, 0.066), (2.7 + h, 0.066)], cream)
        b.tube([(x, 2.7 + h, -1.405), (x, 2.746 + h, -1.405)], 0.008, coal)
    # Pairs of upturned toes by the posts.
    for s in [-1, 1]:
        for j in range(2):
            start = len(b.v)
            b.tube(
                [
                    (0, 0.322, 0, 0.084),
                    (0, 0.232, 0, 0.076),
                    (0, 0.094, 0.003, 0.094),
                    (0, 0.085, 0.109, 0.081),
                    (0, 0.079, 0.2, 0.052),
                    (0, 0.128, 0.257, 0.031),
                    (0, 0.169, 0.248, 0.003),
                ],
                0,
                "9a4923",
                10,
                curve=3,
            )
            lathe(b, 0, 0, [(0.313, 0.096), (0.343, 0.096)], honey, 12)
            lathe(b, 0, 0, [(0.341, 0.083), (0.345, 0.083)], dark, 12)
            lathe(b, 0, 0, [(0.136, 0.095), (0.164, 0.095)], walnut, 12)
            b.box((0, 0.144, 0.099), (0.054, 0.047, 0.022), brass, 0.01)
            place(
                b, start, (s * (1.84 + 0.216 * j), 0, 1.842 + 0.108 * j), rot(-s * (1.23 - 0.32 * j))
            )
    for i, (x, y, z, w, c) in enumerate(
        [
            (-1.14, 0.114, 1.294, 0.226, red),
            (-0.928, 0.086, 1.388, 0.17, "537263"),
            (-1.122, 0.31, 1.331, 0.149, flax),
        ]
    ):
        b.box((x, y, z), (w, w, w), c)
        b.box((x, y + w * 0.37, z), (w * 1.078, w * 0.24, w * 1.078), c, 0.007)
        b.box((x, y, z), (w * 0.18, w + 0.003, w * 1.09), brass, 0.002)
        for side in [-1, 1]:
            b.torus((x + side * 0.038, y + w * 0.59, z), 0.032, 0.007, brass, 10, 5)
    # Woven rug along the near floorboards.
    b.box((0, 0.006, 3.041), (5.24, 0.012, 1.44), "732133")
    for z in [2.36, 2.416, 2.613, 2.647]:
        b.box((0, 0.016, z), (5.2, 0.006, 0.02), flax)
    for j in range(-13, 14):
        x = 0.186 * j
        for s in [-1, 1]:
            b.tube(
                [(x - 0.088, 0.017, 2.512), (x, 0.017, 2.512 + s * 0.063), (x + 0.088, 0.017, 2.512)],
                0.01,
                flax,
                5,
            )


# Bake local contact, warm key and broad window visibility into _surface.
# Lighting stays dynamic in the game. Both beds share the oak and bedding.
def occlude(objects, *, bed=False, skip=()):
    from mathutils.bvhtree import BVHTree

    xyz, faces = [], []
    for o in objects:
        offset = len(xyz)
        xyz.extend(v.co for v in o.data.vertices)
        faces.extend([v + offset for v in f.vertices] for f in o.data.polygons)
    tree = BVHTree.FromPolygons(xyz, faces)
    rays = []
    for j in range(32):
        r = sqrt((j + 0.5) / 32)
        rays.append(V((r * cos(2.4 * j), r * sin(2.4 * j), sqrt(1 - r * r))))

    def lamp(x, y, z, size):
        center = V((x, y, z))
        if bed:
            center = rot(-0.512) @ (center - V((-3.057, 0, -0.34)))
        return [V((center.x, -center.z, center.y)) + size * V((r.x, 0, r.y)) for r in rays[::2]]

    # Lantern and diffuse reflection off the side wall. A wide key keeps
    # the shadows of the fringe soft on the little faces.
    key = lamp(-3.61, 2.16, 1.45, 0.72)
    glass = lamp(0, 3.0, -2.04, 1.61)
    for o in objects:
        if o.name in skip:
            continue
        data = o.data.attributes["_surface"].data
        for v in o.data.vertices:
            n = v.normal
            p = v.co + 0.001 * n
            orientation = n.to_track_quat("Z", "Y").to_matrix()
            seen = 0
            for ray in rays:
                d = tree.ray_cast(p, orientation @ ray, 0.36)[3]
                if d is not None:
                    seen += 1 - d / 0.36

            def visibility(lights):
                visible = 0
                for l in lights:
                    delta = l - p
                    if tree.ray_cast(p, delta, delta.length)[3] is None:
                        visible += 1
                return visible / len(lights)

            data[v.index].vector = (
                1 - 0.91 * seen / len(rays),
                visibility(key) if bed else 1,
                visibility(glass),
            )


room = Clay()
loft(room)
garland(room)
room.build("DreamGable")
room = Clay()
lantern(room)
stove(room)
keepsakes(room)
room.build("DreamLoft")
for b, name in [(bed, "DreamOak"), (bedding, "DreamQuilt")]:
    clay = Sleeper() if b == bedding else Clay()
    b(clay)
    clay.build(name)
for braided in [False, True]:
    b = Sleeper()
    elf(b, braided)
    b.build("DreamBraid" if braided else "DreamLocks")
if not os.getenv("FAST"):
    meshes = bpy.data.objects
    occlude([meshes["DreamLoft"], meshes["DreamGable"]])
    occlude([meshes["DreamBraid"], meshes["DreamQuilt"], meshes["DreamOak"]], bed=True)
    occlude([meshes["DreamLocks"], meshes["DreamQuilt"]], bed=True, skip=("DreamQuilt",))
export("cabin")
