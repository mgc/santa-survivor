"""The stove wall, its confectioner's cabinet and hand-held food. Local +Z faces the door mat."""

from craft import *

walnut, cherry, honey, cream = "673726", "a95429", "e19a52", "ffe6bb"
gilt, enamel, porcelain, cobalt = "ffce7a", "aa2626", "ffe3b4", "24508a"
flat = rot(pi / 2, "X")


def popsicle(b):
    # Grip origin lies in the mitten. Three layers of juice and a pale
    # frozen swirl share one rounded mould, with seeds under the glaze.
    b.box((0, 0.056, 0), (0.078, 0.39, 0.041), "efb873", 0.018)
    b.ball((0, -0.13, 0), (0.039, 0.034, 0.02), "efb873")

    def rounded(v):
        return math.copysign(abs(v) ** 0.56, v)

    prev = None
    for y, w, d, slope, color in [
        (0.197, 0.139, 0.059, 0, "8e1539"),
        (0.205, 0.159, 0.08, 0, "ac103a"),
        (0.226, 0.166, 0.087, 0, "ce1641"),
        (0.36, 0.166, 0.087, 0.28, "f32345"),
        (0.365, 0.166, 0.087, 0.28, "ff9f8b"),
        (0.442, 0.166, 0.087, 0.28, "ffe2c1"),
        (0.448, 0.166, 0.087, 0.28, "ed3158"),
        (0.581, 0.166, 0.087, 0, "ec1745"),
        (0.649, 0.155, 0.086, 0, "ff3156"),
        (0.71, 0.117, 0.076, 0, "ff5265"),
        (0.742, 0.063, 0.052, 0, "ff8479"),
        (0.749, 0.012, 0.012, 0, "ffad9d"),
    ]:
        ring = []
        for i in range(24):
            a = tau * i / 24
            x, z = w * rounded(cos(a)), -d * rounded(sin(a))
            ring.append(b.pt((x, y + slope * x, z), shade(color, 1 - 0.16 * cos(a) ** 2)))
        if prev:
            b.join(prev, ring)
        else:
            b.face(ring[::-1])
        prev = ring
    b.face(prev)
    for side in [-1, 1]:
        b.ball((-0.081, 0.567, side * 0.085), (0.018, 0.083, 0.009), "ffead8")
        for x, y in [(0.065, 0.31), (0.086, 0.619), (-0.073, 0.265), (0.026, 0.539)]:
            b.ball((x, y, side * 0.085), (0.014, 0.022, 0.006), "a4113d", 6, 4, rot(0.43, "Z"))


def ice_cream(b):
    # Waffled cone, with the point just below the mitten.
    b.tube([(0, -0.155, 0, 0.014), (0, 0.25, 0, 0.158), (0, 0.29, 0, 0.163)], 0, "d97b31", 20)
    for j in range(8):
        for s in (-1, 1):
            ridge = []
            for k in range(10):
                t = k / 9
                a = j * pi / 4 + s * t * 2.32
                r = 0.021 + 0.136 * t
                ridge.append((r * cos(a), -0.131 + 0.381 * t, r * sin(a), 0.002 + t * 0.006))
            b.tube(ridge, 0, "ffb957", 5)
    b.torus((0, 0.276, 0), 0.158, 0.018, "ffc066", 24, 6, flat)
    # Two intertwined ribbons follow the same taper, including the soft
    # curl of the last spoonful. The white rim reads well against red mitts.
    b.ball((0, 0.319, 0), (0.184, 0.093, 0.184), cream, 16, 8)
    for j, c in enumerate(("fd2148", "fff0ce")):
        ribbon = []
        for i in range(75):
            t = i / 74
            a = t * tau * 2.08 + j * pi
            r = 0.112 * (1 - t**1.6)
            w = (0.092 if j == 0 else 0.072) * (1 - 0.28 * t) * max(0.012, 1 - t**11)
            ribbon.append(
                (r * sin(a) - 0.088 * t**12, 0.333 + 0.386 * t + 0.094 * t**9, r * cos(a), w)
            )
        b.tube(ribbon, 0, c, 11)
    b.ball((-0.039, 0.709, 0), (0.055, 0.072, 0.054), "ff3458", 10, 6, rot(0.5, "Z"))


def hotdog(b):
    # The seam and the mustard run along the top of the toasted bun.
    for s in (-1, 1):
        b.tube(
            [
                (s * 0.072, -0.089, 0, 0.021, 0.032),
                (s * 0.095, -0.059, 0, 0.076, 0.11),
                (s * 0.086, 0.024, 0, 0.095, 0.142),
                (s * 0.083, 0.44, 0, 0.097, 0.148),
                (s * 0.085, 0.521, 0, 0.082, 0.124),
                (s * 0.061, 0.575, 0, 0.021, 0.034),
            ],
            0,
            lambda t, a: mix("d66b26", "ffce75", 0.5 - 0.49 * s * cos(a)),
            14,
            curve=3,
        )
        for j in range(5):
            y = 0.045 + j * 0.095 + s * 0.026
            b.ball(
                (s * (0.122 + 0.014 * sin(j * 2)), y, 0.128),
                (0.008, 0.017, 0.008),
                cream,
                6,
                4,
                rot(s * 0.53, "Z"),
            )
    b.tube(
        [
            (0, -0.169, 0.113, 0.01),
            (0, -0.142, 0.09, 0.066),
            (0, -0.083, 0.081, 0.081),
            (0, 0.236, 0.081, 0.087),
            (0, 0.566, 0.081, 0.081),
            (0, 0.623, 0.088, 0.067),
            (0, 0.658, 0.105, 0.015),
        ],
        0,
        "c83623",
        16,
        curve=4,
    )
    zig = []
    for i in range(45):
        t = i / 44
        x = 0.061 * sin(8.2 * pi * t)
        zig.append((x, -0.043 + 0.598 * t, 0.164 - 5.6 * x * x))
    b.tube(zig, 0.019, "ffcf23", 7)


def hand_jam(b):
    # A heaped spoonful slumping over the mitten. The crown folds to one
    # side, with a scalloped skirt that hangs lower between the knuckles.
    rows = path([
        (0.037, 0.11, 0), (0.066, 0.247, 0), (0.144, 0.347, 0),
        (0.232, 0.376, 0.012), (0.326, 0.339, 0.029), (0.415, 0.309, 0.027),
        (0.494, 0.232, -0.012), (0.575, 0.172, -0.054),
        (0.637, 0.112, -0.041), (0.666, 0.067, 0), (0.678, 0.01, 0.051),
    ], 3)

    def skin(row, a):
        y, r, x = rows[row]
        wave = 0.095 * sin(3 * a + 5 * y) + 0.067 * cos(5 * a - 3 * y)
        h = y + r * (0.11 * cos(3 * a + 2) - 0.08 * sin(4 * a + 9 * y))
        w = r * (1 + wave)
        return x + w * cos(a), h, -0.91 * w * sin(a)

    prev = None
    for j in range(len(rows)):
        ring = []
        for i in range(40):
            a = tau * i / 40
            pt = skin(j, a)
            light = min(1, max(0, pt[1] * 1.8 + 0.13 * sin(5 * a + j / 2)))
            ring.append(b.pt(pt, mix("98002e", "ff2355", light)))
        if prev:
            b.join(prev, ring)
        else:
            b.face(ring[::-1])
        prev = ring
    b.face(prev)
    # Thick drips narrow at the neck and swell again under their own weight.
    for x, z, length, w in [(0.315, 0.061, 0.416, 0.09), (-0.07, 0.276, 0.31, 0.078),
                            (-0.274, -0.083, 0.226, 0.095), (0.098, -0.26, 0.36, 0.067)]:
        b.tube(
            [(x * k, 0.246 - t * length, z * k, w * r)
             for t, k, r in [(0, 0.83, 1.21), (0.21, 1, 1.14), (0.41, 1, 0.83),
                             (0.64, 0.95, 0.50), (0.83, 0.94, 0.71),
                             (0.95, 0.94, 0.52), (1, 0.94, 0.04)]],
            0, lambda t, a: mix("dd0039", "fe1d51", t), 12, curve=3,
        )
    # Curved bands of reflected sky and a few flecks of preserved fruit.
    for a, row in [(-2.05, 18), (-0.71, 11), (1.78, 14), (2.62, 10)]:
        streak = [(*skin(row + j, a + j * 0.083), r)
                  for j, r in enumerate([0.008, 0.024, 0.032, 0.025, 0.006])]
        b.tube(streak, 0, "fff0e4", 7)
        b.ball(skin(row - 2, a), 0.015, "ffcca7", 7, 4)
    for i in range(16):
        b.ball(skin(7 + (i * 5) % 14, 2.4 * i), (0.018, 0.026, 0.017),
               "a80733" if i % 3 else "ff9465", 7, 4, rot(i, "Z"))


def wolf_meat(b):
    # A single thick cut with a cap of fat and visible marbling on both faces.
    b.box((0, 0.184, 0), (0.49, 0.371, 0.33), "aa2434", 0.084)
    b.box((0, 0.365, 0), (0.474, 0.11, 0.322), "ffe3ba", 0.048)
    for side in (-1, 1):
        b.box((0, 0.188, side * 0.145), (0.426, 0.276, 0.061), "ed4a4a", 0.043)
        for x in (-0.067, 0.093):
            b.tube(
                [
                    (x - 0.045, 0.061, side * 0.174),
                    (x - 0.012, 0.148, side * 0.174),
                    (x - 0.019, 0.199, side * 0.174),
                    (x + 0.058, 0.316, side * 0.174),
                ],
                0.012,
                "ffac87",
                6,
                curve=3,
            )
        b.ball((-0.151, 0.237, side * 0.175), (0.034, 0.042, 0.005), cream)


def bear_meat(b):
    # An oversized bone-in steak. Fat around the edge and a little paw
    # in the cut distinguish it from the rectangular wolf meat at a glance.
    for z, radius, c in [
        (-0.16, 0.79, "912030"), (-0.14, 0.97, "a82933"), (-0.1, 1, "7b1724"),
        (0.11, 1, "b52330"), (0.155, 0.97, "ffcf92"), (0.162, 0.9, "fff0cb"),
        (0.165, 0.86, "d33b44"), (0.178, 0.74, "ec484d"), (0.184, 0.35, "b81936"),
    ]:
        ring = []
        for j in range(36):
            a = tau * j / 36
            r = radius * (1 + 0.08 * cos(3 * a) + 0.05 * sin(4 * a))
            ring.append(b.pt((0.331 * r * cos(a), 0.23 + r * (0.245 - 0.062 * cos(a)) * sin(a), z), c))
        if z == -0.16:
            b.face(ring[::-1])
        else:
            b.join(prev, ring)
        prev = ring
    b.face(prev)
    b.ball((0.204, 0.235, 0), (0.065, 0.07, 0.211), cream, 12, 8)
    b.ball((0.204, 0.235, 0.199), (0.036, 0.043, 0.015), "f18b62")
    b.ball((-0.067, 0.181, 0.18), (0.09, 0.065, 0.014), "ffd0a2", 14, 7)
    for j in range(4):
        x = (j - 1.5) * 0.062
        b.ball((-0.067 + x, 0.33 - 5.4 * x * x, 0.181), (0.023, 0.038, 0.014),
               "ffe2b6", 9, 6, rot(-4 * x, "Z"))


def cocktail(b):
    # A footed coupe, cranberry punch and a frosted aurora rim.
    lathe(b, 0, 0, [(-0.15, 0.133), (-0.138, 0.148), (-0.112, 0.134),
                    (-0.075, 0.052), (0.135, 0.041), (0.196, 0.093)], "7bd8e6", 18)
    b.torus((0, -0.12, 0), 0.134, 0.013, gilt, 24, 6, flat)
    b.ball((0, 0.127, 0), (0.075, 0.053, 0.075), gilt)
    rows = [(0.144, 0.047), (0.19, 0.122), (0.278, 0.203),
            (0.364, 0.247), (0.436, 0.266)]
    colors = ["680738", "c21d52", "ff3663", "ff8077", "ffd39d"]
    lathe(b, 0, 0, rows, lambda t, a: shade(colors[round(t * 4)], 0.94 + 0.08 * cos(8 * a)),
          24, smooth=False)
    for h, r, color in [(0.184, 0.121, "9ad9fc"), (0.404, 0.257, "43e7d7"),
                        (0.434, 0.264, "edffff")]:
        b.torus((0, h, 0), r, 0.016, color, 28, 7, flat)
    for i in range(8):
        a = tau * i / 8
        b.tube([(r * cos(a), h, r * sin(a)) for h, r in rows[1:]], 0.009, "fffee7", 6)
    # Blue ice, two berries and a striped straw rise above the rim.
    for i in range(3):
        a = 2.09 * i
        b.box((0.121 * cos(a), 0.46, 0.107 * sin(a)), (0.138, 0.117, 0.133),
              ("bcffff", "5cead6", "8ddeff")[i], 0.017, rot(a) @ rot(-0.44, "Z"))
    for x, y, z in [(0.226, 0.493, 0.053), (0.162, 0.546, -0.036)]:
        b.ball((x, y, z), (0.081, 0.08, 0.083), "d7063a", 12, 8)
        b.ball((x + 0.032, y + 0.051, z + 0.048), (0.018, 0.019, 0.018), "fff8df", 7, 5)
    b.ball((0.253, 0.602, -0.033), (0.106, 0.047, 0.022), "48d692", 10, 6, rot(0.65, "Z"))
    b.tube([(-0.108 - i * 0.017, 0.42 + i * 0.039, -0.048) for i in range(10)],
           0.026, lambda t, a: "efffff" if round(t * 9) % 2 else "e7173b", 9)


def bearrito(b):
    # A hand-rolled tortilla, open at the top. The outer flap spirals
    # diagonally over the filling with a darker toasted lip on the seam.
    def wrap(a, y, pad=0):
        r = 0.208 + 0.035 * y + pad + 0.005 * cos(5 * a + 4 * y)
        return (r * sin(a), y, r * 0.92 * cos(a))

    for j in range(8):
        ring = []
        for i in range(49):
            a = tau * i / 40 - 1.1
            t = i / 48
            top = 0.655 + 0.041 * sin(2 * a + 0.76) - 0.15 * t**6
            y = [-0.046, 0.071, 0.18, 0.285, 0.39, top - 0.034, top, top - 0.005][j]
            c = ["a85118", "d98b38", "ffca74", "ffe2a3", "ffcf80", "ffebbb", "f7bd65", "ad612b"][j]
            ring.append(b.pt(wrap(a, y, 0.018 * t - 0.021 * (j == 7)), shade(c, 1 + 0.052 * sin(i * 7 + j))))
        if j:
            b.join(prev, ring, closed=False)
        prev = ring
    b.tube([wrap(1.18 - t * 1.96, 0.108 + 0.417 * t, 0.018) for t in (0, .25, .5, .75, 1)],
           0.011, "bd682a", 7, curve=4)
    for i in range(43):
        a = i * 2.4
        y = 0.2 + 0.353 * ((i * 17) % 43) / 43
        r = 0.013 + 0.009 * (1 + cos(i * 4.23))
        b.ball(wrap(a, y, 0.016), (r * 1.37, r * 0.72, 0.009),
               "b8571f" if i % 3 == 0 else "df8f38", 8, 5, rot(a) @ rot(0.43 * i, "Z"))
    # Crimped foil and a red paper sleeve around the mitten grip.
    b.tube([(0, y, 0, r, r * 0.94) for y, r in [
        (-0.203, 0.119), (-0.186, 0.171), (-0.115, 0.206), (0.09, 0.226),
        (0.142, 0.24), (0.158, 0.224),
    ]], 0, lambda t, a: mix("8094ae", "fbf6ed", 0.48 + 0.47 * sin(9 * a + 11 * t)),
        28, smooth=False, profile=lambda t, a: 1 + 0.026 * cos(7 * a - t * 12))
    lathe(b, 0, 0, [(-0.081, 0.218), (0.082, 0.234)], "cb2134", 28)
    for h, r in [(-0.063, 0.22), (0.062, 0.234)]:
        b.torus((0, h, 0), r, 0.009, "ffdc85", 32, 6, flat)
    # Red berries, charred meat cubes, lettuce frills and kernels of corn.
    b.ball((0, 0.577, 0), (0.216, 0.117, 0.196), "703021", 22, 10)
    for i in range(12):
        a = i * tau / 12
        y = 0.638 + 0.046 * sin(2 * a + 0.76)
        b.ball((0.17 * sin(a), y, 0.153 * cos(a)), (0.085, 0.11, 0.032),
               "90bc30" if i % 2 else "4a9b36", 9, 6, rot(a) @ rot(0.65, "Z"), noise=0.12)
        b.ball((0.153 * sin(a), y + 0.041, 0.135 * cos(a)), (0.03, 0.046, 0.026), "ffbb23", 8, 5)
    for x, y, z in [(-0.092, .71, .054), (.039, .738, -.033), (.099, .662, .104), (-.071, .664, -.103)]:
        b.box((x, y, z), (.137, .104, .123), "a64825", 0.028, rot(y * 12) @ rot(x * 5, "Z"))
    for x, y, z in [(.003, .72, .108), (.135, .715, -.052), (-.106, .743, -.048), (.015, .708, -.141)]:
        b.ball((x, y, z), .057, "ce0d30", 12, 7)
        b.ball((x - .013, y + .046, z + .027), .013, "ffbe9a", 7, 4)


def place(b, start, origin, rotation):
    for k in range(start, len(b.v)):
        x, z, y = b.v[k]
        x, y, z = V(origin) + rotation @ V((x, y, -z))
        b.v[k] = (x, -z, y)


def lathe(b, x, z, rows, c, n=16, smooth=True):
    b.tube([(x, y, z, r) for y, r in rows], 0, c, n, smooth=smooth)


def flake(b, x, y, z, size, c=gilt):
    for i in range(6):
        a = i * pi / 3

        def pt(h, u):
            return (x + size * (sin(a) * h + cos(a) * u), y + size * (cos(a) * h - sin(a) * u), z)

        b.tube([pt(0, 0), pt(1, 0)], 0.069 * size, c, 5)
        for s in (-1, 1):
            b.tube([pt(0.53, 0), pt(0.81, s * 0.32)], 0.052 * size, c, 5)


def sprig(b, x, y, z, s=1, c=gilt):
    # Tapering painted leaves on the drawer faces and stoneware.
    def p(u, v):
        return x + s * u, y + abs(s) * v, z

    b.tube([p(0, -0.027), p(0.115, 0.015), p(0.195, 0.008)], 0.008 * abs(s), c, 5, curve=3)
    for u, v, h, k in [
        (0, -0.025, 0.07, 0.052),
        (0.086, 0.009, 0.135, 0.069),
        (0.094, 0.011, 0.181, -0.041),
        (0.15, 0.012, 0.229, 0.035),
    ]:
        b.tube(
            [
                (*p(u, v), 0.004 * abs(s)),
                (*p((u + 3 * h) / 4, (v + 3 * k) / 4), 0.016 * abs(s)),
                (*p(h, k), 0.007 * abs(s)),
            ],
            0,
            c,
            6,
        )


def bowl(b, x, y, z, r, c=porcelain, handle=False):
    start = len(b.v)
    lathe(
        b,
        0,
        0,
        [
            (r * h, r * w)
            for h, w in [
                (0, 0.48),
                (0.12, 0.5),
                (0.27, 0.76),
                (0.56, 0.92),
                (0.83, 0.99),
                (0.86, 0.9),
                (0.62, 0.833),
                (0.32, 0.66),
                (0.18, 0.39),
            ]
        ],
        c,
        24,
    )
    b.torus(
        (0, 0.84 * r, 0), r * 0.968, 0.047 * r, bronze if c == porcelain else brass, 24, 5, flat
    )
    if handle:
        b.torus((-1.02 * r, 0.57 * r, 0), 0.29 * r, 0.067 * r, c, 14, 7)
    if c == porcelain:
        for s in [-1, 1]:
            sprig(b, 0, 0.448 * r, 0.845 * r, s * r * 2.12, cobalt)
        b.ball((0, 0.56 * r, 0.91 * r), (0.063 * r, 0.174 * r, 0.056 * r), cobalt)
    place(b, start, (x, y, z), rot(-0.084 if handle else 0, "Z"))


def striped_cloth(b, x, y):
    # The overhang goes down the face of the top drawer. Keeping the hem
    # on the same curve as the linen lets the stripes follow the folds.
    def cloth(u, v):
        t = pi / 2 * min(1, max(0, (v - 0.56) / 0.12))
        return (
            x + u * 0.192 + 0.04 * v * v,
            y + 0.008 * cos(9 * u) + 0.06 * (cos(t) - 1) - max(v - 0.68, 0),
            min(v, 0.56) + 0.085 * sin(t) + 0.01 * v * cos(11 * u),
        )

    rows = []
    for k in range(26):
        v = k / 25
        rows.append([(cloth(j / 15, v), cream) for j in range(-15, 16)])
    b.grid(rows, flip=True)
    for u in [-0.68, -0.49, 0.49, 0.68]:
        b.tube([cloth(u, k / 25) for k in range(26)], 0.011, enamel, 6)
    for v in [0.925, 0.953]:
        b.tube([cloth(j / 15, v) for j in range(-15, 16)], 0.008, enamel, 6)


def churn(b):
    # Oak staves, copper bands and a closed lid, with a hand crank on the right.
    start = len(b.v)
    rows = [(0, 0.302), (0.06, 0.319), (0.21, 0.346), (0.415, 0.338), (0.55, 0.29)]
    lathe(
        b, 0, 0, rows, lambda f, a: shade(cherry, 0.89 + 0.33 * cos(a * 18) + 0.11 * sin(a * 5)), 36
    )
    for j in range(18):
        a = j * tau / 18
        b.tube([(r * cos(a), y, r * sin(a)) for y, r in rows], 0.005, walnut, 5)
    for y, r in [(0.091, 0.342), (0.489, 0.33)]:
        lathe(
            b,
            0,
            0,
            [
                (y - 0.044, r - 0.004),
                (y - 0.03, r + 0.008),
                (y + 0.032, r + 0.008),
                (y + 0.044, r - 0.012),
            ],
            bronze,
            24,
        )
        for j in range(10):
            a = j * tau / 10
            b.ball(((r + 0.01) * cos(a), y, (r + 0.01) * sin(a)), 0.014, brass, 7, 4)
    lathe(
        b,
        0,
        0,
        [
            (0.518, 0.287),
            (0.55, 0.29),
            (0.577, 0.243),
            (0.617, 0.216),
            (0.666, 0.125),
            (0.672, 0.047),
        ],
        bronze,
        24,
    )
    b.torus((0, 0.57, 0), 0.272, 0.012, brass, 24, 6, flat)
    b.ball((0, 0.71, 0), (0.06, 0.046, 0.06), brass)
    b.tube([(0, 0.281, 0.323), (0, 0.281, 0.372)], 0.115, brass, 24)
    flake(b, 0, 0.281, 0.375, 0.094, walnut)
    b.tube([(0.25, 0.467, 0), (0.497, 0.467, 0)], 0.039, brass)
    wheel = rot(pi / 2, "Y")
    b.torus((0.394, 0.467, 0), 0.159, 0.025, brass, 22, 7, wheel)
    for j in range(5):
        a = j * tau / 5
        b.tube([(0.394, 0.467, 0), (0.394, 0.467 + 0.16 * cos(a), 0.16 * sin(a))], 0.011, bronze, 5)
    b.tube(
        [(0.47, 0.467, 0), (0.491, 0.323, 0.12), (0.51, 0.29, 0.149), (0.632, 0.29, 0.149)],
        0.022,
        brass,
    )
    b.tube(
        [(0.545, 0.29, 0.149, 0.031), (0.709, 0.29, 0.149, 0.043), (0.726, 0.29, 0.149, 0.032)],
        0,
        enamel,
        12,
    )
    place(b, start, (1.243, 1.162, 0.012), rot(-0.406))


def cabinet(b):
    ruby = "902321"
    for s in [-1, 1]:
        # Turned feet and flush brass pulls.
        for z in [-0.395, 0.443]:
            lathe(
                b,
                s * 2.012,
                z,
                [
                    (0, 0.088),
                    (0.028, 0.09),
                    (0.069, 0.134),
                    (0.113, 0.102),
                    (0.134, 0.116),
                    (0.179, 0.116),
                ],
                ruby,
            )
            b.torus((s * 2.012, 0.138, z), 0.116, 0.016, brass, 16, 5, flat)
        for x in [0.831, 2.045]:
            b.box((s * x, 0.57, 0.024), (0.117, 0.819, 1.026), ruby)
            b.box((s * x, 0.6, 0.548), (0.019, 0.714, 0.012), honey, 0.004)
        for y in [0.421, 0.782]:
            x = s * 1.433
            b.box((x, y, 0.032), (1.089, 0.351, 0.99), walnut)
            b.box((x, y, 0.513), (1.046, 0.314, 0.077), shade(enamel, rand(0.82, 1.1)))
            b.ball((x, y, 0.568), (0.112, 0.067, 0.057), bronze)
            b.box((x, y - 0.027, 0.607), (0.207, 0.041, 0.051), brass)
            for side in [-1, 1]:
                sprig(b, x + side * 0.157, y, 0.554, side * 1.13)
    b.box((0, 0.601, -0.48), (4.13, 0.806, 0.077), walnut)
    b.box((0, 0.196, 0), (4.295, 0.096, 1.117), ruby)
    b.box((0, 0.231, 0), (4.286, 0.02, 1.123), honey, 0.006)
    b.box((0, 0.958, 0), (4.312, 0.107, 1.126), ruby)

    # Scalloped fascia and a low open shelf for folded towels and bowls.
    def scallop(x):
        return 0.77 + 0.083 * sin(pi * abs(x) / 0.8)

    b.grid(
        [
            [
                ((x / 20, scallop(x / 20) + j * (0.976 - scallop(x / 20)), 0.554), ruby)
                for x in range(-16, 17)
            ]
            for j in [0, 1]
        ]
    )
    b.tube([(x / 20, scallop(x / 20), 0.554) for x in range(-16, 17)], 0.012, honey)
    flake(b, 0, 0.873, 0.559, 0.074)
    for s in [-1, 1]:
        for j in [0, 1]:
            sprig(b, s * (0.113 + 0.268 * j), 0.884, 0.558, s * 1.12)
    for k in range(2):
        bowl(b, -0.381, 0.245 + 0.09 * k, 0.16, 0.315 - 0.016 * k)
        y = 0.311 + 0.141 * k
        b.box((0.354, y, 0.16), (0.56, 0.141, 0.656), cream, 0.064)
        for x in [0.434, 0.474]:
            b.box((x, y, 0.487), (0.019, 0.113, 0.012), ruby, 0.005)
            b.box((x, y + 0.07, 0.16), (0.019, 0.008, 0.606), ruby, 0.003)
    b.box((0, 1.07, 0), (4.504, 0.179, 1.192), honey, 0.035)
    for z in [-0.2, 0.2]:
        b.box((0, 1.159, z), (4.419, 0.003, 0.01), cherry, 0.001)
    striped_cloth(b, 1.889, 1.185)
    churn(b)


def kitchen(b):
    cabinet(b)
    # A single rack runs under the shelf. The scallop and star are empty molds.
    b.box((-0.254, 2.392, -0.443), (3.236, 0.088, 0.622), honey)
    for x in [-1.627, 1.116]:
        b.box((x, 2.225, -0.639), (0.147, 0.291, 0.178), cherry)
        b.beam((x, 2.103, -0.66), (x, 2.362, -0.245), 0.093, 0.113, cherry)
        b.tube([(x, 2.18, -0.654), (x, 2.18, -0.442)], 0.052, bronze)
    b.tube([(-1.637, 2.18, -0.451), (1.13, 2.18, -0.451)], 0.021, brass)
    for i, x in enumerate((-1.38, -0.848, -0.345, 0.043, 0.443)):
        b.torus((x, 2.18, -0.451), 0.038, 0.009, brass, 12, 5, rot(pi / 2))
        b.torus((x, 2.095, -0.42), 0.047, 0.011, brass, 12, 5)
        z = -0.418
        if i < 2:
            y = 1.847
            profile = lambda f, a: 1 + (0.074 * cos(a * 12) if i == 0 else 0.237 * cos(a * 6))
            b.tube(
                [
                    (x, y, z - 0.012, 0.191),
                    (x, y, z + 0.022, 0.195),
                    (x, y, z + 0.094, 0.146),
                    (x, y, z + 0.116, 0.072),
                    (x, y, z + 0.108, 0.032),
                ],
                0,
                lambda t, a: shade(bronze, 0.97 + 0.49 * cos(a * (12 if i == 0 else 6))),
                48 if i == 0 else 12,
                profile=profile,
                smooth=i == 0,
            )
            b.ball((x, y, z + 0.11), 0.038, brass)
        elif i == 3:
            b.tube([(x, 2.056, z), (x, 1.886, z)], 0.03, bronze)
            for j in range(6):
                a = pi * j / 6
                b.tube(
                    [
                        (x + r * cos(a), y, z + r * sin(a))
                        for r, y in [
                            (0, 1.908),
                            (0.084, 1.699),
                            (0.063, 1.584),
                            (0, 1.555),
                            (-0.063, 1.584),
                            (-0.084, 1.699),
                            (0, 1.908),
                        ]
                    ],
                    0.006,
                    cream,
                    5,
                    curve=3,
                )
        else:
            metal = "c0afa0" if i == 2 else bronze
            b.tube([(x, 2.066, z), (x, 1.694, z)], 0.016, metal)
            b.tube([(x, 2.054, z), (x, 1.829, z)], 0.034, cherry if i == 2 else bronze, 10)
            b.tube(
                [
                    (x, 1.626, z - 0.066, 0.039),
                    (x, 1.626, z - 0.026, 0.092),
                    (x, 1.626, z + 0.012, 0.105),
                    (x, 1.626, z + 0.015, 0.088),
                    (x, 1.626, z - 0.017, 0.079),
                    (x, 1.626, z - 0.049, 0.034),
                ],
                0,
                metal,
                18,
            )
    for i in range(3):
        bowl(b, -1.258 + 0.018 * i, 2.436 + i * 0.104, -0.383, 0.168, handle=True)
    bowl(b, -0.492, 2.436, -0.397, 0.31, bronze)
    lathe(
        b,
        0.776,
        -0.403,
        [(2.436, 0.202), (2.46, 0.247), (2.671, 0.261), (2.67, 0.239), (2.478, 0.218)],
        enamel,
        24,
    )
    b.torus((0.776, 2.673, -0.403), 0.254, 0.016, cream, 24, 6, flat)
    b.tube(
        [(1.015, 2.613, -0.403), (1.119, 2.683, -0.403), (1.372, 2.762, -0.403)],
        0.024,
        enamel,
        9,
        curve=4,
    )
    # Tulip pendant. The glass and star cutouts are lit in the room shader.
    x, z = 0.067, 0.075
    lathe(b, x, z, [(3.49, 0.041), (3.542, 0.132), (3.6, 0.132)], bronze)
    for i in range(4):
        b.torus((x, 3.486 - 0.069 * i, z), 0.044, 0.011, brass, 14, 6, rot(i * pi / 2))
    lathe(
        b,
        x,
        z,
        [(3.002, 0.417), (3.093, 0.366), (3.188, 0.241), (3.244, 0.11), (3.297, 0.066)],
        bronze,
        24,
    )
    b.torus((x, 3.002, z), 0.416, 0.018, brass, 32, 5, flat)
    b.torus((x, 3.232, z), 0.161, 0.012, brass, 24, 5, flat)
    b.ball((x, 3.026, z), 0.13, ivory, 18, 10)
    for j in range(8):
        start = len(b.v)
        flake(b, 0, 0, 0, 0.064, ivory)
        place(
            b,
            start,
            (x + 0.364 * sin(j * pi / 4), 3.116, z + 0.364 * cos(j * pi / 4)),
            rot(j * pi / 4) @ rot(-0.823, "X"),
        )


def stocking(b, x, y, z, c):
    start = len(b.v)
    b.torus((0, 0.054, 0), 0.048, 0.012, honey, 12, 5)
    b.tube(
        [
            (0, 0, 0, 0.124, 0.065),
            (0, -0.212, 0, 0.117, 0.077),
            (0.016, -0.36, 0, 0.124, 0.076),
            (-0.061, -0.439, 0, 0.12, 0.072),
            (-0.167, -0.478, 0, 0.089, 0.066),
            (-0.226, -0.486, 0, 0.016, 0.013),
        ],
        0,
        c,
        14,
        curve=3,
    )
    b.box((0, -0.018, 0), (0.326, 0.129, 0.179), cream, 0.032)
    for j in range(-5, 6):
        b.ball((0.026 * j, -0.02, 0.086), (0.018, 0.059, 0.012), "ffda9e", 7, 4)
    b.ball((-0.18, -0.473, 0), (0.079, 0.082, 0.075), honey)
    b.ball((0.083, -0.389, 0), (0.061, 0.071, 0.055), honey)
    flake(b, 0.009, -0.218, 0.077, 0.093)
    b.tube(
        [(-0.107, -0.337, 0.054), (-0.007, -0.401, 0.073), (0.035, -0.468, 0.055)],
        0.011,
        ivory,
        6,
        curve=3,
    )
    place(b, start, (x, y, z), rot(0.294, "Z"))


def side_door(b):
    start = len(b.v)

    def arch(x):
        return 2.136 + 0.809 * sqrt(max(0, 1 - (x / 0.814) ** 2))

    for i in range(-4, 5):
        x = i * 0.18
        h = arch(x)
        b.box((x, h * 0.5, 0), (0.178, h, 0.082), shade(cherry, rand(0.81, 1.28)), 0.011)
    for s in [-1, 1]:
        b.tube(
            [(s * 0.81, 0, 0.011)]
            + [
                (s * 0.81 * cos(i * pi / 44), 2.136 + 0.81 * sin(i * pi / 44), 0.011)
                for i in range(23)
            ],
            0.094,
            honey,
            10,
        )
    for y in [0.401, 2.065]:
        b.box((-0.443, y, 0.058), (0.811, 0.134, 0.062), iron)
        for x in [-0.719, -0.464, -0.127]:
            b.ball((x, y, 0.091), 0.029, bronze)
    b.box((0.552, 1.137, 0.057), (0.213, 0.274, 0.082), iron, 0.036, rot(0.785, "Z"))
    b.ball((0.552, 1.15, 0.137), 0.064, brass)
    b.torus((0.552, 1.045, 0.166), 0.115, 0.024, bronze)
    place(b, start, (4.599, 0, 1.75), rot(-pi / 2))


def timber_frame(b):
    # Boards run to the edge of the lens even on ultrawide or portrait screens.
    for i in range(-14, 15):
        b.box(
            (i * 0.344, -0.081, 2.97),
            (0.343, 0.162, 9.85),
            shade("8a5137", rand(0.71, 1.16)),
            0.009,
        )
        for z in [-0.154, 2.239]:
            for s in [-1, 1]:
                b.ball((i * 0.344 + s * 0.11, 0.001, z), (0.013, 0.002, 0.013), walnut, 5, 3)
        b.box(
            (i * 0.344, 4.379, -1.709), (0.343, 8.82, 0.156), shade("663122", rand(0.62, 1)), 0.012
        )
    for s in [-1, 1]:
        for j in range(35):
            z = -1.692 + j * 0.293
            x = s * 4.764
            c = shade(walnut, rand(0.74, 1.22))
            if s == -1 and 6 <= j < 13:
                b.box((x, 0.408, z), (0.18, 0.816, 0.292), c)
                b.box((x, 5.674, z), (0.18, 4.84, 0.292), c)
            else:
                b.box((x, 4, z), (0.18, 8, 0.292), c)
        b.box((s * 4.606, 0.093, 3.093), (0.134, 0.186, 9.261), cherry)
        b.box((s * 4.604, 3.689, 2.638), (0.257, 0.218, 8.625), cherry)
        for z in [-1.469, 2.88, 5.73]:
            b.box((s * 4.571, 3.75, z), (0.249, 7.5, 0.246), cherry)
    for j in range(5):
        for s in [-1, 1]:
            y = -0.59 + j * 0.706
            b.beam(
                (-2.954, y, -1.572),
                (-2.954 + s * 1.483, y + 1.544, -1.572),
                0.215,
                0.116,
                shade(walnut, rand(0.87, 1.2)),
            )
    # Inlaid braces, joists and the header shared by the pipe and pendant.
    b.box((0, 3.684, -1.462), (9.33, 0.311, 0.272), cherry)
    for i in range(-4, 5):
        b.box((i * 1.09, 3.979, -1.133), (0.157, 0.297, 1.107), walnut)
    b.box((0, 4.176, -1.14), (9.529, 0.1, 1.136), bark)
    b.box((-1.339, 1.899, -1.488), (0.277, 3.789, 0.237), cherry)
    b.box((0, 3.648, -0.852), (9.34, 0.203, 0.209), cherry)
    for x, s in [(-4.56, 1), (-1.33, 1), (4.56, -1), (-1.33, -1)]:
        b.beam((x, 2.54, -1.421), (x + 1.02 * s, 3.603, -1.421), 0.213, 0.203, cherry)
        b.tube(
            [
                (x + s * 0.075, 2.306, -1.42),
                (x + s * 0.146, 2.704, -1.42),
                (x + s * 0.47, 3.05, -1.42),
                (x + s * 0.81, 3.379, -1.42),
                (x + s * 1.2, 3.573, -1.42),
            ],
            0.096,
            cherry,
            8,
            curve=4,
        )
        curl = []
        for j in range(19):
            a = j * 0.29
            r = 0.142 - j * 0.006
            curl.append(
                (x + s * (0.167 + r * sin(a)), 2.72 - r * cos(a), -1.313, 0.015 - j * 0.00026)
            )
        b.tube(curl, 0.012, honey, 6)
        for j in range(2):
            begin = len(b.v)
            sprig(b, 0, 0, 0, 1.69, honey)
            place(
                b,
                begin,
                (x + s * (0.148 + 0.308 * j), 2.734 + 0.311 * j, -1.315),
                rot(pi / 4 if s == 1 else 3 * pi / 4, "Z"),
            )
    # Moonlit panes on the left-hand wall.
    for y in [0.812, 2.141, 3.247]:
        b.box(
            (-4.645, y, 0.943),
            (0.294 if y < 1 else 0.087, 0.118 if y < 1 else 0.062, 2.261),
            cherry,
        )
    for z in [-0.079, 0.951, 1.976]:
        w = 0.124 if z != 0.951 else 0.045
        b.box((-4.63, 2.03, z), (w, 2.526, w), cherry)
    # A dusting of frost on the snowy side of the sill.
    for i in range(15):
        b.ball((-4.733, 0.862, 0.014 + i * 0.133), (0.094, rand(0.049, 0.087), 0.184), snow, 8, 4)
    side_door(b)


def hearth(b):
    timber_frame(b)
    # Brass rivets on the stove bands. Fit the ironwork around the
    # shared DreamStove without altering the silhouette above the fire.
    start = len(b.v)
    for x, y, z, r in [
        (0, 0.28, 0, 0.359),
        (0, 1.09, 0, 0.34),
        (-0.114, 1.54, 0.052, 0.129),
        (-0.114, 2.244, 0.052, 0.129),
    ]:
        b.tube([(x, y - 0.049, z, r + 0.004), (x, y + 0.042, z, r + 0.004)], 0, iron, 24)
        for j in range(-4, 5):
            t = j * 0.46
            b.ball(
                (x + (r + 0.017) * sin(t), y + 0.012, z + (r + 0.017) * cos(t)), 0.021, brass, 7, 4
            )
    place(b, start, (-1.224, 0.18, -0.856), rot(0.095) @ Matrix.Diagonal(V((1.196,) * 3)))
    for i in range(3):
        for j in range(3):
            b.box(
                (-1.25 + (i - 1) * 0.354, 0.092, -0.864 + (j - 1) * 0.347),
                (0.351, 0.184, 0.346),
                shade("977962", rand(0.71, 1.18)),
                0.049,
            )

    # A drooping fir bough with paired stockings above the blue bed.
    def swag(t):
        return V((-4.36 + 2.648 * t, 3.613 - 0.311 * sin(pi * t), -1.217))

    b.tube([swag(i / 24) for i in range(25)], 0.031, pine, 6)
    for i in range(58):
        p = swag(i / 57)
        for side in [-1, 1]:
            d = V(
                (
                    (1 if i < 29 else -1) * rand(0.128, 0.234),
                    side * rand(0.047, 0.165),
                    rand(-0.046, 0.074),
                )
            )
            b.tube(
                [(*p, 0.014), (*(p + 0.57 * d), 0.041), (*(p + d), 0.001)],
                0,
                shade("426848", rand(0.59, 1.35)),
                5,
            )
    for k in range(7):
        p = swag(0.05 + 0.145 * k)
        b.ball(p + V((0, 0, 0.08)), 0.038, brass, 8, 5)
    stocking(b, -3.098, 3.19, -1.134, "bb2626")
    stocking(b, -2.544, 3.122, -1.126, cobalt)
    # Woven runner across the exit, with a shadow under its turned edge.
    b.box((0.127, 0.008, 3.64), (6.455, 0.017, 1.866), "922536")
    for s in [-1, 1]:
        for d, w in [(0.093, 0.031), (0.169, 0.022), (0.312, 0.039)]:
            b.box((0.127, 0.018, 3.64 + s * (0.931 - d)), (6.33, 0.003, w), honey, 0.001)
        for j in range(29):
            b.box(
                (0.127 + s * 3.26, 0.011, 2.742 + j * 0.064),
                (0.127 + rand(-0.03, 0.025), 0.015, 0.039),
                cream,
                0.006,
            )
    for j in range(-5, 6):
        x = 0.127 + 0.56 * j
        start = len(b.v)
        if j % 2 == 0:
            flake(b, 0, 0, 0.003, 0.223, gilt)
        else:
            for s in [-1, 1]:
                for t in [-1, 1]:
                    b.tube([(0, 0.173 * s, 0.004), (0.163 * t, 0, 0.004)], 0.016, honey, 5)
        place(b, start, (x, 0.022, 3.64), rot(-pi / 2, "X"))
