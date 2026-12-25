import os, sys

sys.path.insert(0, os.path.dirname(__file__))
from craft import *

clean()
M = Clay()
L = Clay()
A = Clay()


def boards(x, y, z, w, h, n, color=wood):
    M.box((x, y, z - 0.16), (w, h, 0.27), bark)
    for i in range(n):
        px = x + (i + 0.5) * w / n - w / 2
        M.box((px, y, z), (w / n - 0.005, h, 0.16), shade(color, rand(0.7, 1.28)), 0.018)
        for j in range(2):
            g = px + rand(-0.34, 0.34) * w / n
            t = rand(-0.38, 0.22) * h + y
            M.tube(
                [
                    (g, t, z + 0.081, 0.002),
                    (g + 0.013, t + 0.12 * h, z + 0.081, 0.009),
                    (g - 0.008, t + 0.2 * h, z + 0.081, 0.001),
                ],
                0,
                choice([bark, oak]),
                4,
            )


def post(x, z, h):
    M.box((x, h * 0.5, z), (0.39, h, 0.45), "623528", 0.045)
    for y, w, t, c in [
        (0.18, 0.55, 0.36, bark),
        (0.38, 0.48, 0.09, iron),
        (h - 0.22, 0.53, 0.41, wood),
        (h - 0.45, 0.47, 0.085, iron),
    ]:
        M.box((x, y, z), (w, t, w + 0.05), c, 0.025)
        for d in [-1, 1]:
            M.ball((x + d * w * 0.26, y, z + w * 0.5 + 0.03), 0.03, bronze, 6, 4)
    for i in [-1, 1]:
        # Curved, doubled knee braces.
        ps = [
            (x, 1.93, z, 0.112),
            (x + 0.24 * i, 2.68, z, 0.116),
            (x + 0.72 * i, 3.28, z, 0.14),
            (x + 1.4 * i, h - 0.08, z, 0.13),
        ]
        M.tube(ps, 0, oak, 8, ref=(0, 0, 1), curve=4)
        M.tube([(a, b, c + 0.117, r * 0.22) for a, b, c, r in ps], 0, bronze, 6, curve=4)


def lantern(x, y, z, s=1):
    L.tube(
        [(x, y - 0.18 * s, z, 0.105 * s), (x, y + 0.13 * s, z, 0.146 * s)],
        0,
        "ffe79d",
        6,
        smooth=False,
    )
    M.tube(
        [
            (x, y - 0.26 * s, z, 0.05 * s),
            (x, y - 0.2 * s, z, 0.17 * s),
            (x, y - 0.16 * s, z, 0.15 * s),
        ],
        0,
        bronze,
        8,
    )
    M.tube(
        [
            (x, y + 0.12 * s, z, 0.207 * s),
            (x, y + 0.16 * s, z, 0.2 * s),
            (x, y + 0.28 * s, z, 0.046 * s),
        ],
        0,
        bronze,
        8,
    )
    for a in range(4):
        i = sin(a * pi / 2 + 0.78)
        k = cos(a * pi / 2 + 0.78)
        M.tube(
            [
                (x + i * 0.12 * s, y - 0.17 * s, z + k * 0.12 * s),
                (x + i * 0.17 * s, y + 0.12 * s, z + k * 0.17 * s),
            ],
            0.019 * s,
            bark,
            5,
        )
    M.torus((x, y + 0.31 * s, z), 0.056 * s, 0.014 * s, brass, 10, 5)
    M.beam((x, y + 0.36 * s, z), (x, y + 0.36 * s, z - 0.49 * s), 0.06, 0.07, bark)


def window(x, y, z, w, h):
    M.box((x, y, z), (w + 0.22, h + 0.24, 0.22), bark)
    L.box((x, y, z + 0.117), (w, h, 0.048), fire)
    for i in (-1, 1):
        M.box((x + i * (w / 2 + 0.051), y, z + 0.14), (0.095, h + 0.15, 0.14), oak)
        M.box((x, y + i * (h / 2 + 0.055), z + 0.14), (w + 0.21, 0.114, 0.18), wood)
        for j in range(-3, 4):
            low = max(-h * 0.5, (-w * 0.5 - j * w * 0.525) * 1.5)
            high = min(h * 0.5, (w * 0.5 - j * w * 0.525) * 1.5)
            if low >= high:
                continue
            M.beam(
                (x + i * (j * w * 0.525 + low / 1.5), y + low, z + 0.162),
                (x + i * (j * w * 0.525 + high / 1.5), y + high, z + 0.162),
                0.037,
                0.04,
                wood,
                0.006,
            )
    M.box((x, y, z + 0.17), (0.067, h, 0.11), wood)
    M.box((x, y - h / 2 - 0.1, z + 0.19), (w + 0.36, 0.12, 0.31), oak)
    M.ball((x - 0.03, y - h / 2 - 0.021, z + 0.275), (w * 0.6, 0.07, 0.09), snow, 12, 5, noise=0.09)


def roof(x, z, h, w, peak, depth, long=False):
    def pos(t, d, extra=0):
        v = abs(t)
        # concave curve with ridgeline rising towards either gable
        lift = peak * ((1 - v) ** 2 * 0.68 + (1 - v) * 0.32)
        curl = 0.61 * (abs(2 * d / depth - 1) ** 4) * ((1 - v) ** 3 + 0.12)
        a = t * w
        if long:
            return (x - d, h + lift + curl + extra, z + a)
        return (x + a, h + lift + curl + extra, z - d)

    N = 18 if long else 10
    H = 10 if long else 8
    for i in [-1, 1]:
        for level, col in [(0, wood), (0.17, snow)]:
            rows = []
            for k in range(N + 1):
                d = depth * k / N
                row = []
                for j in range(H + 1):
                    t = i * j / H
                    v = rand(-0.035, 0.055) if level else 0
                    row.append((pos(t, d, level + v), shade(col, rand(0.83, 1.04))))
                rows.append(row)
            M.grid(rows, flip=(i < 0) != long if level else (i > 0) != long)
        for d in [0, depth]:
            ps = [pos(i * k / H, d, -0.058) for k in range(H + 1)]
            M.tube(ps, 0.176, oak, 8)
            M.tube([pos(i * k / H, d, 0.08) for k in range(H + 1)], 0.053, "b07747", 6)
            M.tube(
                [
                    pos(
                        i * k / H,
                        d,
                        0.18,
                    )
                    for k in range(H + 1)
                ],
                0.116,
                snow,
                8,
            )
            for k in range(H):
                M.ball(
                    pos(i * (k + 0.37) / H, d, 0.19),
                    (0.18, 0.13, 0.25) if long else (0.24, 0.13, 0.18),
                    snow,
                    7,
                    4,
                )
        M.tube([pos(i, depth * k / N, -0.055) for k in range(N + 1)], 0.158, wood, 8)
        for j in range(N * 3):
            d = depth * (j + 0.5) / (N * 3)
            s = rand(0.077, 0.225)
            M.ball(
                pos(i, d, 0.137),
                (0.27, s, 0.18) if long else (0.18, s, 0.27),
                choice([snow, snow, "dbe6ff"]),
                7,
                5,
                noise=0.13,
            )
            if j % 3 == 0:
                M.tube([pos(i * 0.97, d, -0.18), pos(i * 1.015, d, -0.22)], 0.086, bark, 6)
            if j % 5 == 1:
                M.tube(
                    [(*pos(i, d, 0.15), 0.055), (*pos(i, d, -rand(0.15, 0.34)), 0.002)], 0, ice, 5
                )
    for k in range(N):
        M.tube([pos(0, depth * k / N, 0.115), pos(0, depth * (k + 1) / N, 0.11)], 0.15, snow, 8)
    # Crossing carved tips sweeping above the snowline.
    for i in (-1, 1):
        M.tube(
            [
                (*pos(i * 0.29, 0, -0.12), 0.12),
                (*pos(i * 0.07, 0, 0.02), 0.125),
                (*pos(0, 0, 0.11), 0.13),
                (*pos(-i * 0.075, -0.07, 0.8), 0.084),
                (*pos(-i * 0.086, -0.13, 1), 0.008),
            ],
            0,
            oak,
            8,
            curve=3,
        )
    if not long:
        for k in range(-12, 13):
            t = 0.9 * k / 12
            top = pos(t, 0, -0.09)[1]
            ht = top - h + 0.34
            M.box(
                (x + t * w, h - 0.34 + ht / 2, z - 0.18),
                (w * 0.075, ht, 0.18),
                shade(wood, rand(0.67, 1.14)),
                0.012,
            )
        M.box((x, h - 0.13, z - 0.14), (w * 1.79, 0.2, 0.32), oak)


# Base, wings and open bay
boards(0, 1.85, -3.22, 15, 3.9, 45)
M.box((0, 0.06, -2.06), (7.32, 0.16, 3.06), bark)
for k in range(19):
    M.box(((k - 9) * 0.374, 0.142, -2.08), (0.367, 0.088, 3.16), shade(oak, rand(0.55, 1.02)))
for sign in [-1, 1]:
    x = sign * 5.49
    M.box((x, 1.75, -4.03), (4, 3.58, 6.53), wood)
    boards(x, 1.77, -0.76, 3.96, 3.69, 14)
    for j in range(19):
        M.box(
            (sign * 7.49, 1.78, -1.05 - j * 0.34), (0.24, 3.68, 0.337), shade(oak, rand(0.62, 0.98))
        )
        M.box(
            (sign * 3.47, 1.78, -1.05 - j * 0.34),
            (0.24, 3.68, 0.337),
            shade(wood, rand(0.65, 0.98)),
        )
    for offset in [-1.82, 1.82]:
        post(x + offset, -0.48, 3.56)
        lantern(x + offset, 2.14, -0.058, 1.32)
    roof(x, 0.58, 3.43, 2.42, 1.83, 8.24)
    window(x - 0.92, 1.72, -0.55, 0.88, 1.14)
    if sign < 0:
        window(x + 0.75, 1.72, -0.55, 1.03, 1.14)
    else:
        boards(x + 0.61, 1.21, -0.55, 1.46, 2.41, 6, "603127")
        M.tube(
            [
                (x + 0.61 + 0.83 * cos(k * pi / 16), 2.18 + 0.68 * sin(k * pi / 16), -0.29)
                for k in range(17)
            ],
            0.103,
            oak,
            8,
        )
        for d in [-0.82, 0.82]:
            M.box((x + 0.61 + d, 1.16, -0.32), (0.17, 2.27, 0.22), wood)
        for y in [0.42, 1.85]:
            M.box((x + 0.25, y, -0.32), (0.71, 0.081, 0.09), iron)
        M.torus((x + 1, 1.13, -0.3), 0.09, 0.025, brass)
        M.box((x + 0.57, 0.084, -0.21), (2.04, 0.195, 0.69), wood)
    # Festive wreath
    M.torus((x, 3.82, 0.66), 0.46, 0.126, pine, 26)
    for k in range(32):
        a = k * tau / 32
        M.ball(
            (x + 0.458 * cos(a), 3.82 + 0.458 * sin(a), 0.735),
            (0.118, 0.163, 0.108),
            choice(["244631", "335434", "213d27"]),
            6,
            4,
            rot(a + 0.53, "Z"),
        )
        if k % 2 == 0:
            M.ball(
                (x + 0.46 * cos(a), 3.82 + 0.46 * sin(a), 0.859),
                0.081,
                choice([red, red, brass]),
                7,
                4,
            )
    M.box((x, 3.41, 0.846), (0.36, 0.163, 0.12), red)
    for d in [-1, 1]:
        M.beam((x, 3.41, 0.83), (x + d * 0.16, 3.12, 0.81), 0.104, 0.07, red)

# Main roof with tall dormer and swept eaves
M.box((0, 4.46, -5.16), (11.44, 1.47, 4.18), wood)
M.box((0, 3.69, -0.7), (8.66, 0.37, 0.57), oak, 0.048)
M.box((0, 3.47, -0.59), (8.46, 0.095, 0.44), bark)
roof(4.45, -5.18, 3.85, 5.34, 3.39, 9.18, True)
roof(-1.06, -1.63, 4.94, 1.84, 1.76, 3.52)
window(-1.06, 5.52, -1.72, 0.97, 1.18)
roof(2.61, -1.36, 4.64, 1.86, 2.88, 4.45)
window(2.61, 5.57, -1.44, 1.04, 1.55)
for side in (-1, 1):
    M.tube([(2.61, 6.92, -1.16, 0.047), (2.61 + side * 0.58, 6.34, -1.16, 0.047)], 0, oak, 6)
# Side gable planks
for sign, xx in [(1, 4.23), (-1, -4.51)]:
    for k in range(-12, 13):
        f = abs(k / 13)
        height = (1 - f) ** 2 * 2.63 + (1 - f) * 1.17
        M.box(
            (xx, 3.78 + height * 0.5, -5.18 + k * 0.424),
            (0.28, height + 0.45, 0.42),
            shade(oak, rand(0.6, 1.06)),
        )
for x in [-2.8, 2.8]:
    M.box((x, 3.7, -0.36), (0.29, 0.53, 0.29), wood)
    M.tube([(x, 3.62, -0.28), (x, 2.98, -0.28)], 0.023, iron)
    lantern(x, 2.8, -0.27, 0.87)
# Stone chimney with bands and clay cap
for j in range(10):
    for k in range(2):
        t = 0.258 if k else -0.258
        M.box(
            (-1.99 + (t if j % 2 else 0), 5.95 + 0.345 * j, -4.61 + (0 if j % 2 else t)),
            (0.498 if j % 2 else 1.03, 0.339, 1.03 if j % 2 else 0.498),
            choice(["634e4c", "5c4c50", "4e4046", "866054"]),
            0.026,
        )
for y, w, h, c in [
    (8.74, 1.19, 0.105, iron),
    (9.18, 1.3, 0.22, iron),
    (9.31, 1.19, 0.07, bronze),
    (9.39, 1.32, 0.134, snow),
]:
    M.box((-1.99, y, -4.61), (w, h, w), c, 0.04)
M.box((-1.99, 9.46, -4.61), (0.87, 0.09, 0.87), coal)

# Shelving and tools inside the working bay
for y in [0.54, 1.29, 1.99, 2.79]:
    M.box((2.23, y, -2.59), (2.01, 0.11, 0.83), oak)
    for i in range(6):
        x = 1.48 + i * 0.31
        t = rand(0.19, 0.5)
        M.tube(
            [(x, y + 0.068, -2.44), (x, y + t, -2.44)], 0.116, choice([wood, oak, bronze, iron]), 9
        )
        M.tube([(x, y + t - 0.05, -2.44), (x, y + t, -2.44)], 0.128, brass, 9)
# Copper-banded casks against the side walls, with little caps of snow
for x, z, r, h in [
    (-6.78, -0.11, 0.36, 1.13),
    (-6.16, 0.11, 0.28, 0.69),
    (-4.07, -0.02, 0.304, 0.92),
    (3.96, -0.1, 0.31, 0.876),
    (4.54, -0.04, 0.268, 0.71),
    (7.12, -0.01, 0.369, 1.07),
]:
    M.tube(
        [(x, 0, z, r * 0.86), (x, h * 0.5, z, r), (x, h, z, r * 0.86)],
        0,
        lambda t, a: shade(oak, rand(0.59, 1.33)),
        14,
        smooth=False,
    )
    for level in [0.14, 0.78, 0.97]:
        M.torus(
            (x, level * h, z),
            r * (0.88 + 0.12 * sin(level * pi)),
            0.032,
            iron,
            16,
            5,
            rot(pi / 2, "X"),
        )
    M.ball((x, h + 0.021, z), (r * 0.98, 0.099, r * 0.98), snow, 12, 5, noise=0.123)
# Aurora engine (glass, turning parts and moving toy separate)
g = -1.95
for y, r, h, c in [
    (0.59, 1.12, 0.96, iron),
    (1.17, 1.185, 0.38, wood),
    (1.405, 1.095, 0.13, bronze),
    (1.53, 1.028, 0.13, brass),
    (2.99, 1.03, 0.16, bronze),
    (3.13, 1.105, 0.135, brass),
    (3.25, 0.9, 0.16, bronze),
]:
    M.tube([(0, y - h / 2, g, r * 0.97), (0, y + h / 2, g, r)], 0, c, 24)
    if c == bronze:
        for j in range(22):
            M.ball(
                ((r + 0.015) * sin(tau * j / 22), y, g + (r + 0.015) * cos(tau * j / 22)),
                0.041,
                brass,
                6,
                4,
            )
M.ball((0, 3.26, g), (0.82, 0.28, 0.82), bronze, 18, 6)
for x in [-0.79, 0.79]:
    M.tube([(x, 1.46, g + 0.45), (x, 3.07, g + 0.45)], 0.046, brass)
    M.tube(
        [
            (x, 2.34, g, 0.107),
            (x * 1.6, 2.37, g, 0.114),
            (x * 1.8, 2.14, g, 0.109),
            (x * 1.8, 0.64, g, 0.119),
        ],
        0,
        bronze,
        10,
        curve=3,
    )
    M.box((x, 0.63, -1.09), (0.24, 1.24, 0.34), wood)
for y in [1.36, 1.43]:
    M.box((0, y, -1.06), (2.72, 0.096, 0.94), bronze)
M.box((0, 0.816, -0.89), (1.38, 1.07, 0.62), iron)
M.box((0, 0.85, -0.542), (1.2, 0.96, 0.105), bronze)
M.box((0, 0.85, -0.481), (1.02, 0.754, 0.098), coal)
L.box((0, 0.85, -0.43), (0.91, 0.65, 0.035), "ff9621")
for s in [-1, 1]:
    M.beam((s * 0.615, 0.774, -0.481), (s * 0.615, 1.22, -0.48), 0.135, 0.131, brass)
    M.beam((s * 0.615, 1.22, -0.48), (0, 1.53, -0.48), 0.136, 0.133, brass)
    M.beam((s * 0.603, 0.66, -0.53), (s * 0.603, 0.37, 0.56), 0.135, 0.21, bronze)
    M.box((s * 0.605, 0.205, 0.439), (0.163, 0.415, 0.169), wood)
for i in range(9):
    M.box(
        (0, 0.52 - i * 0.029, -0.46 + i * 0.12),
        (1.15, 0.1, 0.12),
        choice([oak, wood]),
        0.01,
        rot(0.24, "X"),
    )
M.torus((0, 1.592, -0.59), 0.233, 0.043, brass)
M.tube([(0, 1.596, -0.683), (0, 1.596, -0.567)], 0.218, bronze, 16)
for i in range(3):
    a = i * pi / 3
    M.tube(
        [
            (-0.156 * sin(a), 1.59 - 0.156 * cos(a), -0.532),
            (0.156 * sin(a), 1.59 + 0.156 * cos(a), -0.532),
        ],
        0.019,
        brass,
        5,
    )


def gear(n, name):
    G = Clay()
    G.torus((0, 0, 0), 0.84, 0.107, bronze, 36, 8)
    G.torus((0, 0, 0.065), 0.846, 0.04, brass, 36, 6)
    for i in range(n):
        a = i * tau / n
        G.box(
            (0.96 * cos(a), 0.96 * sin(a), 0),
            (0.224, 0.163, 0.201),
            choice([bronze, "cf823c"]),
            0.023,
            rot(a, "Z"),
        )
    for i in range(8):
        a = i * pi / 4
        G.box((0.422 * cos(a), 0.422 * sin(a), 0), (0.81, 0.076, 0.109), bronze, 0.018, rot(a, "Z"))
    for z, r, h, c in [
        (0, 0.269, 0.33, bronze),
        (0.19, 0.199, 0.076, brass),
        (0.262, 0.141, 0.096, iron),
        (0.325, 0.066, 0.044, brass),
    ]:
        G.tube([(0, 0, z - h / 2), (0, 0, z + h / 2)], r, c, 18)
    G.build(name)


# The long walls come into view on the walk from the berry patch.
# Turn matching casements outwards, including the emissive panes.
for side in (-1, 1):
    for center in (-2.36, -5.57):
        first = len(M.v), len(L.v)
        window(0, 1.69, 0, 1.45, 1.36)
        for layer, start in zip((M, L), first):
            for j in range(start, len(layer.v)):
                x, minus_z, y = layer.v[j]
                layer.v[j] = (side * (7.605 - minus_z), side * x - center, y)
    for y, width in ((0.18, 0.34), (3.18, 0.25), (3.37, 0.12)):
        M.box((side * 7.6, y, -4.01), (0.23, width, 6.67), bark if y < 1 else oak, 0.027)
    for z in (-0.85, -3.92, -7.15):
        px = side * 7.58
        M.box((px, 1.73, z), (0.34, 3.48, 0.35), wood, 0.036)
        for y in (0.45, 2.79):
            M.box((px, y, z), (0.37, 0.086, 0.388), iron, 0.012)
            M.ball((px + side * 0.189, y, z), 0.045, bronze, 7, 4)
        for direction in (-1, 1):
            if -7.3 < z + direction < -0.66:
                M.beam((px, 2.45, z), (px, 3.24, z + direction * 0.91), 0.19, 0.18, oak, 0.021)


gear(18, "Wheel")
M.build("Workshop")
L.build("Windows")
bake(bpy.data.objects["Workshop"])
export("mill")
