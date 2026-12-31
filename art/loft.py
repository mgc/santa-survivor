"""The sleeping loft. Author in metres, facing the window along -Z."""

from craft import *
from kitchen import flake, lathe, place

walnut, cherry, honey = "713723", "9b4a29", "d5914e"
cream, wool, flax = "ffecd2", "bababa", "e4b57a"
back = -5.478
ridge = 7.083
wall = 6.454
eaves = 3.354
nook = 2.169
leather = ["843c2b", "1e3545", "5d2b29", "753121", "245049", "683d27", "383858", "873635"]
glow = "fff5a0"
# The glass and wick are lit from within.
finish[glow] = (0.02, 0)


def casement(b, width, sill, peak, eave, mullion):
    """Local +Z faces into the room. Keep latticework slender in the close-up."""
    k = mullion
    for side in [-1, 1]:
        x = side * width
        for offset, radius, col in [(0, 1.9, walnut), (0.094, 1.35, cherry), (0.167, 0.35, honey)]:
            b.beam((x, sill, offset), (x, eave + 0.075, offset), k * radius, 0.103, col)
            b.beam((x + side * 0.054, eave, offset), (0, peak, offset), k * radius, 0.103, col)
        for y in (sill, eave):
            b.beam((x, y, 0), (0, (sill + eave) / 2, 0), k, 0.087, walnut)
        b.beam((x, (sill + eave) / 2, 0), (0, eave + 0.23 * (peak - eave), 0), k, 0.087, walnut)
        b.beam((x, (sill + eave) / 2, 0), (0, sill, 0), k, 0.087, walnut)
    b.box((0, (sill + peak) / 2, 0), (k * 1.16, peak - sill, 0.115), walnut)
    b.box((0, sill - 0.095, 0.126), (2 * width + 0.56, 0.192, 0.524), cherry)
    b.box((0, sill - 0.025, 0.143), (2 * width + 0.61, 0.054, 0.516), honey)
    b.ball((0, sill, -0.116), (width, 0.079, 0.145), snow, 26, 6, noise=0.068)


def gable(b):
    # Panelled gable, with an actual opening behind the glass.
    width, sill, peak, eave = 2.175, 0.365, 4.705, 3.364
    for i in range(-22, 23):
        x = i * 0.29
        h = ridge - abs(x) * (ridge - eaves) / wall + 0.25
        cut = peak - (peak - eave) * abs(x) / width if abs(i) < 8 else 0
        if cut:
            # Cut each board flush to the inclination of the window frame.
            b.box((x, sill * 0.5, back), (0.291, sill, 0.15), shade(walnut, rand(0.78, 1.1)))
        base = len(b.v)
        b.box((x, (h + cut) / 2, back), (0.291, h - cut, 0.15), shade(walnut, rand(0.65, 1.18)), 0.009)
        if cut:
            for j in range(base, len(b.v)):
                u, z, y = b.v[j]
                if y < cut + 0.15:
                    b.v[j] = (u, z, y - (abs(u) - abs(x)) * (peak - eave) / width)
    first = len(b.v)
    casement(b, width, sill, peak, eave, 0.069)
    place(b, first, (0, 0, back + 0.091), rot(0))
    # A dark rebate keeps the sky out of the gaps between boards.
    for side in (-1, 1):
        b.box((side * 4.38, 3.41, back - 0.104), (4.41, 6.822, 0.048), "351e19")
        b.beam((side * 2.714, 4.028, back - 0.104), (0, 5.69, back - 0.104),
               1.548, 0.048, "351e19")
    b.box((0, -1.241, back - 0.104), (13.19, 3.21, 0.048), "351e19")
    # The gable and the rafters are one piece. In a narrow dream view
    # their pitch follows the window, leaving the whole pane unobstructed.
    for s in (-1, 1):
        for j in range(56):
            z = back + 0.366 * j
            b.beam((s * (wall + 0.17), eaves - 0.03, z), (0, ridge + 0.08, z),
                   0.149, 0.37, shade(walnut, rand(0.51, 1.06)), 0.009)
        for z in (-5.24, -2.34, 0.46, 3.06, 5.91, 8.72, 11.41, 13.72):
            b.beam((s * wall, eaves - 0.17, z), (0, ridge - 0.142, z), 0.26, 0.326, cherry)
            b.beam((s * wall, eaves - 0.283, z + 0.102), (0, ridge - 0.255, z + 0.102),
                   0.07, 0.102, shade(cherry, 1.21))
    b.box((0, ridge - 0.185, 4.72), (0.363, 0.327, 20.6), walnut)
    holly(b)


def shell(b):
    b.box((0, 0.142, back + 0.12), (12.96, 0.284, 0.156), cherry)
    for i in range(-19, 20):
        x = i * 0.336
        b.box((x, -0.051, 4.7), (0.337, 0.101, 20.5), shade("914325", rand(0.69, 1.21)), 0.007)
    for s in (-1, 1):
        # Continue the roof and boards past the lens for all aspect ratios.
        for j in range(56):
            z = back + 0.366 * j
            if s < 0 or abs(z - nook) > 1.05:
                b.box((s * wall, eaves / 2, z), (0.136, eaves, 0.368), shade(walnut, rand(0.67, 1.2)))
                b.box((s * (wall - 0.25), 3.078, z), (0.502, 0.46, 0.369), cherry)
        b.box((s * (wall - 0.351), 1.528, back + 0.24), (0.317, 3.08, 0.357), cherry)


def carpet(b):
    # Deep indigo wool, a double edge, and two knotted ends.
    width, length, middle = 3.84, 10.1, 1.25
    b.box((0, 0.011, middle), (width, 0.028, length), "263d66", 0.01)
    for z in (-2.75, -0.75, 1.25, 3.25, 5.25):
        first = len(b.v)
        flake(b, 0, 0, 0, 0.44, "7786a1")
        place(b, first, (0, 0.024, z), rot(-pi / 2, "X"))
    for s in (-1, 1):
        for inset, color in [(0.162, "ce9c60"), (0.06, "a87f55")]:
            b.box((s * (width / 2 - inset), 0.026, middle), (0.026, 0.004, length - 0.03), color)
        z = middle + s * length / 2
        for j in range(5):
            b.box((0, 0.026, z - s * (0.022 + j * 0.034)),
                  (width - 0.03, 0.005, 0.017), "a48961" if j % 2 else "d1ac76")
        for i in range(-56, 57):
            x = i * 0.034
            b.tube([(x, 0.023, z), (x, 0.025, z + s * 0.037),
                    (x + rand(-0.017, 0.017), 0.011, z + s * rand(0.094, 0.132))],
                   0.013, shade(cream, rand(0.56, 1.0)), 5)


def four_poster(b):
    # Origin under the pillow. The narrow feet leave the runner completely clear.
    for side in (-1, 1):
        x = side * 0.778
        b.box((x, 0.382, 1.027), (0.096, 0.196, 2.349), cherry)
        b.box((x, 0.486, 1.027), (0.113, 0.041, 2.347), honey)
        b.box((x, 0.296, 1.027), (0.096, 0.037, 2.347), walnut)
        for z in (-0.155, 2.205):
            lathe(b, x, z, [(0.008, 0.065), (0.04, 0.071), (0.137, 0.06),
                            (0.162, 0.083), (0.46, 0.079), (0.52, 0.065),
                            (0.584, 0.074), (0.692, 0.046), (1.303, 0.043),
                            (1.394, 0.068), (1.453, 0.041)], cherry, 12)
            for h, r in [(0.158, 0.085), (0.512, 0.084), (0.562, 0.077), (1.354, 0.061), (1.411, 0.07)]:
                lathe(b, x, z, [(h - 0.017, r * 0.91), (h, r), (h + 0.018, r * 0.91)], honey, 12)
            b.ball((x, 1.488, z), 0.079, brass, 14, 9)
    for z in (-0.155, 2.205):
        b.box((0, 0.375, z), (1.56, 0.199, 0.094), cherry)
        b.box((0, 0.484, z), (1.56, 0.045, 0.107), honey)
    b.box((0, 0.412, 1.024), (1.48, 0.143, 2.26), walnut)
    b.box((0, 0.758, -0.148), (1.545, 0.662, 0.098), walnut)
    b.box((0, 1.091, -0.148), (1.545, 0.058, 0.121), cherry)


def stocking(b):
    # Same wool selection as the bedspread. Outside heel goes under the brass peg.
    b.ball((0, 0, 0), 0.058, brass, 12, 8)
    b.tube([(0, 0, -0.012), (0, -0.157, 0.056)], 0.02, honey)
    b.tube([(0, -0.141, 0.06, 0.144, 0.086), (0.029, -0.307, 0.059, 0.119, 0.084),
            (0.056, -0.493, 0.055, 0.118, 0.086), (-0.038, -0.591, 0.058, 0.117, 0.08),
            (-0.172, -0.629, 0.056, 0.081, 0.06), (-0.218, -0.638, 0.055, 0.006, 0.006)],
           0, wool, 12, ref=(1, 0, 0), curve=4)
    b.box((0, -0.14, 0.063), (0.322, 0.133, 0.197), cream, 0.058, rot(0.16, "Z"))
    flake(b, 0.028, -0.351, 0.144, 0.087, flax)

def book(b, w, h, c):
    # Only the spine, the two covers and the top pages show on a shelf.
    # Shape the leather and the two gilt bands from the same cross-section.
    profile = [(-0.5, -0.102), (-0.5, 0.095), (-0.37, 0.126), (0, 0.134),
               (0.37, 0.126), (0.5, 0.095), (0.5, -0.102)]
    b.grid([[((u * w, y, z), shade(c, 1.18 - 0.76 * abs(u))) for u, z in profile]
            for y in (0, h)], smooth=False)
    b.grid([[((x * w, h - 0.004, z), "a2784e") for x in (-0.5, 0.5)]
            for z in (0.105, -0.102)], smooth=False)
    for row in (0.15, 0.85):
        b.grid([[((u * w, h * row + v, z + 0.003), "af7440") for u, z in profile[1:-1]]
                for v in (-0.008, 0.008)])
    if rand(0, 1) < 0.56:
        b.grid([[((u * w, h * 0.65 + v, 0.137), shade(honey, 0.49)) for u in (-0.35, 0.35)]
                for v in (-0.038, 0.038)])


def books(b, lo, hi, y, z):
    while lo + 0.105 < hi:
        w = rand(0.093, min(hi - lo, 0.164))
        n = len(b.v)
        h = rand(0.388, 0.571)
        book(b, w, h, choice(leather))
        angle = -0.134 if hi - lo < 0.253 and lo + w + 0.074 < hi else 0
        place(b, n, (lo + w / 2, y, z + rand(-0.034, 0.01)), rot(angle, "Z"))
        lo += w + 0.005 + (0.078 if angle else 0)


def lantern(b, x, y, z, hanging=False):
    start = len(b.v)
    gold = "cf823c"
    lathe(b, 0, 0, [(0, 0.179), (0.037, 0.191), (0.091, 0.148)], bronze, 6, False)
    lathe(b, 0, 0, [(0.08, 0.123), (0.413, 0.151)], glow, 6, False)
    for j in range(6):
        a = tau * j / 6
        b.tube([(0.141 * cos(a), 0.079, 0.141 * sin(a)),
                (0.173 * cos(a), 0.429, 0.173 * sin(a))], 0.014, bronze, 6)
    lathe(b, 0, 0, [(0.414, 0.194), (0.441, 0.213), (0.557, 0.063), (0.59, 0.046)], bronze, 6, False)
    for h, r in [(0.428, 0.218), (0.052, 0.195)]:
        lathe(b, 0, 0, [(h, r), (h + 0.017, r)], gold, 6, False)
    b.torus((0, 0.654, 0), 0.073, 0.014, gold, 14, 5)
    if hanging:
        for i in range(7):
            b.torus((0, 0.743 + i * 0.079, 0), 0.057, 0.013, bronze, 12, 5, rot(i * 1.48))
    k = 1.25 if hanging else 0.825
    place(b, start, (x, y, z), rot(0.19) * k)


def bookcases(b):
    # The two short lantern bays are left clear of books.
    for s in (-1, 1):
        start = len(b.v)
        for j in range(4 if s > 0 else 6):
            center = s * (-3.84 + j * 1.417)
            for level in range(3):
                h = 0.874 + level * 0.667
                b.box((center, h, 0), (1.42, 0.084, 0.366), cherry)
                b.box((center, h, 0.19), (1.417, 0.045, 0.038), honey)
                if level == 1 and j == 2:
                    books(b, center - 0.626, center - 0.237, h + 0.044, 0.02)
                    books(b, center + 0.268, center + 0.647, h + 0.044, 0.02)
                    lantern(b, center, h + 0.046, 0.075)
                else:
                    books(b, center - 0.65, center + 0.65, h + 0.044, 0.016)
            b.box((center - s * 0.707, 1.435, 0), (0.11, 2.849, 0.397), walnut)
        b.box((center + s * 0.707, 1.435, 0), (0.11, 2.849, 0.397), walnut)
        # Local spines face +Z. Rotate each case to face the aisle.
        place(b, start, (s * (wall - 0.231), 0, 0), rot(-s * pi / 2))


def bookshelf(b):
    # Mounted on the back wall, centred above the chest. The wick and
    # its light share the shelf's origin, independent of the window.
    b.box((0, 0, 0.339), (1.553, 0.092, 0.472), cherry)
    b.box((0, 0.022, 0.568), (1.553, 0.041, 0.036), honey)
    for x in (-0.578, 0.578):
        b.beam((x, -0.312, 0.092), (x, -0.039, 0.424), 0.082, 0.097, walnut)
    books(b, -0.698, 0.018, 0.054, 0.298)
    lathe(b, 0.55, 0.358, [(0.042, 0.138), (0.094, 0.172), (0.12, 0.147)], brass)
    lathe(b, 0.55, 0.358, [(0.095, 0.078), (0.318, 0.074), (0.328, 0.051)], cream)
    lathe(b, 0.55, 0.358, [(0.329, 0.009), (0.378, 0.007)], coal, 6)


def storybook(b):
    # Curved paper, a leather binding and a ribbon bookmark.
    for s in (-1, 1):
        b.box((s * 0.156, 0.026, 0), (0.344, 0.046, 0.481), "712932", 0.009, rot(0.17 * s, "Z"))
        b.box((s * 0.159, 0.065, 0), (0.309, 0.057, 0.451), flax, 0.015, rot(0.17 * s, "Z"))
        b.grid([[((s * u * 0.313, 0.075 + 0.048 * sin(u * 2.42) + u * 0.021, v), cream)
                 for u in (j / 10 for j in range(11))] for v in (-0.218, 0.218)], flip=s > 0)
        for j in range(6):
            b.tube([(s * u * 0.313, 0.079 + 0.048 * sin(u * 2.42) + u * 0.021, -0.131 + j * 0.05)
                    for u in (0.22, 0.41, 0.61, 0.81)], 0.006, "ba825b", 4)
    b.box((0, 0.079, 0.063), (0.029, 0.014, 0.597), red)


def nightstands(b):
    # Small walnut drawers with brass pulls and turned legs. Leave the
    # inside edge of the left nightstand for the playable recorder.
    z = back + 0.727
    for s in (-1, 1):
        x = s * 1.582
        for u in (-1, 1):
            for v in (-1, 1):
                lathe(b, x + u * 0.35, z + v * 0.271,
                      [(0, 0.047), (0.03, 0.065), (0.105, 0.041),
                       (0.199, 0.055), (0.31, 0.047)], walnut, 9)
        b.box((x, 0.401, z), (0.794, 0.476, 0.635), walnut)
        b.box((x, 0.166, z), (0.833, 0.052, 0.67), cherry)
        for y in (0.298, 0.519):
            b.box((x, y, z + 0.322), (0.711, 0.193, 0.054), cherry)
            b.box((x, y, z + 0.343), (0.596, 0.139, 0.029), walnut)
            b.ball((x, y, z + 0.386), (0.039, 0.039, 0.047), brass)
        b.box((x, 0.651, z), (0.868, 0.042, 0.729), honey)
        b.box((x, 0.693, z), (0.913, 0.075, 0.772), cherry)

    start = len(b.v)
    storybook(b)
    place(b, start, (-1.731, 0.796, z + 0.017), (rot(-0.19) @ rot(0.283, "X")) * 0.835)
    x = 1.701
    lathe(b, x, z, [(0.732, 0.139), (0.748, 0.157), (0.817, 0.191),
                    (0.824, 0.186), (0.771, 0.099), (0.772, 0.062)], brass, 20)
    b.torus((x - 0.172, 0.841, z), 0.064, 0.014, brass, 18, 7)
    lathe(b, x, z, [(0.773, 0.081), (1.046, 0.079), (1.055, 0.066),
                    (1.041, 0.028)], cream, 20)
    for a, length in [(0, 0.073), (0.42, 0.029), (-0.773, 0.112)]:
        u, v = x + 0.077 * sin(a), z + 0.077 * cos(a)
        b.tube([(u, 1.04, v, 0.017), (u, 1.04 - length, v, 0.012)], 0, cream, 7)
        b.ball((u, 1.04 - length, v), 0.013, cream, 9, 5)
    lathe(b, x, z, [(1.04, 0.01), (1.095, 0.008)], coal, 6)


def reading_nook(b):
    start = len(b.v)
    casement(b, 0.858, 1.341, 2.962, 2.267, 0.062)
    b.box((0, 0.599, 0), (3.29, 1.19, 0.18), walnut)
    b.box((0, 3.298, 0.18), (3.29, 0.566, 0.688), walnut)
    for s in (-1, 1):
        b.beam((s * 1.054, 2.62, 0), (0, 3.477, 0), 0.727, 0.183, walnut)
        b.box((s * 1.223, 2.14, 0), (0.739, 2.005, 0.158), walnut)
        b.beam((s * 1.094, 2.286, 0.32), (0, 3.14, 0.32), 0.234, 0.693, cherry)
        b.beam((s * 1.079, 2.24, 0.642), (0, 3.102, 0.642), 0.073, 0.069, honey)
        b.box((s * 1.087, 1.159, 0.395), (0.152, 2.397, 0.564), walnut)
    b.box((0, 1.16, 0.279), (2.189, 0.16, 0.77), cherry)
    b.box((0, 1.297, 0.319), (2.001, 0.143, 0.594), "962735", 0.064)
    b.box((-0.726, 1.694, 0.318), (0.593, 0.706, 0.229), "af3337", 0.089, rot(-0.218, "X"))
    flake(b, -0.726, 1.699, 0.442, 0.202)
    first = len(b.v)
    storybook(b)
    place(b, first, (-0.009, 1.411, 0.465), rot(0.173) @ rot(0.188, "X"))
    for j in range(10):
        x = 0.391 + j * 0.054
        b.tube([(x, 1.368, 0.165), (x, 1.395, 0.615), (x, 1.351, 0.718), (x, 0.932, 0.753)],
               0.036, "923c34" if j % 4 else flax, 6, ref=(1, 0, 0))
        b.tube([(x, 0.943, 0.756), (x - 0.012, 0.814, 0.765)], 0.012, flax, 5)
    place(b, start, (wall + 0.218, 0, nook), rot(-pi / 2))
    lantern(b, wall - 0.582, 2.052, nook - 0.534, True)


def stove_hearth(b):
    # A tiled pad with room at the door for embers. Short courses of
    # staggered brick protect the boards behind the old cast-iron stove.
    x, z = 4.824, back + 1.05
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            b.box((x + i * 0.584, 0.084, z + j * 0.556), (0.58, 0.168, 0.552),
                  shade("997a65", rand(0.78, 1.12)), 0.041)
    b.box((x, 1.164, back + 0.142), (1.793, 2.328, 0.119), "412824")
    for j in range(10):
        y = 0.272 + j * 0.214
        for i in range(4 + j % 2):
            # Half bricks alternate ends.
            start = max(0, i - 0.5 * (j % 2))
            end = min(4, i + 1 - 0.5 * (j % 2))
            b.box((x + ((start + end) / 2 - 2) * 0.45, y, back + 0.207),
                  ((end - start) * 0.45 - 0.011, 0.204, 0.125),
                  shade("95412d", rand(0.64, 1.23)), 0.018)
    b.box((x, 2.348, back + 0.202), (1.88, 0.112, 0.314), "916958", 0.022)


def holly(b):
    for s in (-1, 1):
        def pos(t):
            return V((s * (1.466 + 4.142 * t), 6.073 - 2.412 * t - 0.715 * sin(pi * t), 0.655))

        for t in (0, 1):
            b.ball(pos(t), 0.074, brass, 10, 6)
        b.tube([pos(j / 39) for j in range(40)], 0.047, pine, 7)
        for j in range(62):
            t = j / 61
            p = pos(t)
            axis = (pos(t + 0.006) - p).normalized()
            cross = V((-axis.y, axis.x, 0))
            for sign in (-1, 0, 1):
                d = axis * rand(0.123, 0.245) * (1 if t < 0.685 else -1)
                d += cross * (rand(0.046, 0.146) * sign) + V((0, 0, rand(0, 0.093)))
                b.tube([(*p, 0.014), (*(p + d * 0.576), rand(0.032, 0.068)), (*(p + d), 0.001)],
                       0, shade("416e38", rand(0.51, 1.42)), 5)
        for t in (0.075, 0.238, 0.439, 0.615, 0.817, 0.973):
            x, y, z = pos(t)
            for j in range(3):
                b.ball((x + 0.073 * sin(j * tau / 3), y + 0.069 * cos(j * tau / 3), z + 0.112),
                       0.07, "e7301a", 10, 6)
        for t in (0.355, 0.726):
            x, y, z = pos(t)
            lathe(b, x, z, [(y - 0.32, 0.12), (y - 0.29, 0.129), (y - 0.24, 0.092),
                            (y - 0.131, 0.075), (y - 0.084, 0.034), (y, 0.023)], brass)
            b.ball((x, y - 0.327, z), 0.047, bronze)


def loft(b):
    shell(b)
    carpet(b)
    bookcases(b)
    nightstands(b)
    reading_nook(b)
    stove_hearth(b)
