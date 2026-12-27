"""Wear an Alpine winter mask inside the red hood. Coordinates relative to the neck."""

from craft import (
    Clay,
    bark,
    brass,
    bronze,
    cos,
    dark,
    iron,
    ivory,
    mix,
    pi,
    rot,
    shade,
    sin,
    tau,
)

fleece = "272234"
tip = "f9e5ba"


def horn(g, side):
    # The raised edges spiral around a dark, grooved core. Carry the
    # pale streak on the back edge all the way into the hooked tip.
    def ridges(t, a):
        return max(
            0, cos(14 * tau * (t - 0.16 * t * t) + 0.77 * sin(3 * a + 3 * t))
        ) ** 1.45 * (1 - t**4)

    def pigment(t, a):
        chalk = mix("24162b", "955943", min(1, t * 1.47))
        hue = mix(chalk, tip, t**2.13)
        edge = 0.18 * cos(a - 1.06) + 0.12 * cos(5 * a + 8 * t) + 0.048 * cos(12 * a - 19 * t)
        return shade(hue, (0.885 + edge) * (1 - 0.661 * ridges(t, a)))

    broken = 0.175 if side == -1 else 0
    path = [
        (0.511 * side, 0.56, -0.5, 0.325),
        (0.895 * side, 0.773, -0.778, 0.38),
        (1.453 * side, 0.849, -0.815, 0.331),
        (1.926 * side, 1.211, -0.65, 0.277),
        (2.065 * side, 1.79, -0.192, 0.221),
        (1.883 * side, 2.232, 0.055, 0.158),
        (1.752 * side, 2.513 - broken, 0.027, 0.113),
        (1.79 * side, 2.793 - broken, -0.368, 0.066),
        ((1.966 - broken * 0.61) * side, 3.039 - broken, -0.884, 0.0),
    ]
    g.tube(
        path,
        0,
        pigment,
        14,
        ref=(0, 1, 0),
        curve=8,
        tip=True,
        profile=lambda t, a: 1 - 0.157 * ridges(t, a) - 0.037 * cos(5 * a + t * 6),
    )
    for mid, y, z, r, u in [
        (1.005, 0.799, -0.808, 0.397, 0.117),
        (1.511, 0.884, -0.808, 0.351, 0.041),
    ]:
        for d, width, metal in [
            (-u, 0.019, bronze),
            (0, u * 0.762, "ac5d33"),
            (u, 0.019, brass),
        ]:
            g.tube(
                [
                    ((mid + d + v) * side, y + 0.29 * (d + v), z, r - 0.135 * d)
                    for v in [-width, width]
                ],
                0,
                metal,
                16,
                ref=(0, 1, 0),
            )
    # Two battered binding pins on the darker horn.
    if side < 0:
        for j in range(2):
            g.tube(
                [
                    (-1.576 + j * 0.031, 1.067 + j * 0.031, -1.024, 0.032),
                    (-1.778 + j * 0.031, 1.113 + j * 0.031, -0.973, 0.022),
                ],
                0,
                brass,
                5,
            )


def hood():
    g = Clay()
    eyes = Clay()
    # A red cap and rolled edge let the ears and horns break the silhouette.
    g.tube(
        [
            (0, -0.306, 0.277, 1.015, 0.814),
            (0, 0.134, 0.089, 0.924, 0.836),
            (0, 0.742, -0.127, 0.787, 0.69),
            (0, 1.214, -0.376, 0.497, 0.513),
            (0, 1.481, -0.328, 0.313, 0.288),
            (0.149, 1.722, -0.327, 0.031, 0.028),
        ],
        0,
        lambda t, a: shade(mix("70182b", "c13c29", t), 0.88 + 0.13 * cos(a * 11)),
        22,
        curve=3,
    )
    g.ball((0, 0.185, -0.641), (0.862, 1.023, 0.667), fleece, 19, 14)
    # The cowl has one continuous folded rim across the forehead.
    edge = [
        (0.424, 1.061, -0.852, 0.211),
        (0.674, 0.712, -0.67, 0.295),
        (0.855, 0.239, -0.557, 0.29),
        (0.84, -0.421, -0.535, 0.259),
        (0.922, -0.653, -0.342, 0.151),
    ]
    rim = [(-x, y, z, r) for x, y, z, r in reversed(edge)] + [(0, 1.218, -0.926, 0.189)] + edge
    g.tube(
        rim, 0, lambda t, a: shade("9c2130", 0.931 + 0.077 * cos(5 * a + 3 * t)), 14, curve=4
    )
    for side in [-1, 1]:
        horn(g, side)
        # Ferrules, set with small studs on the forward edge.
        for y in [-0.13, 0, 0.13]:
            g.ball((0.966 * side, 0.743 + y, -1.179 + y * y), 0.034, brass, 7, 4)
        # Darker cut below each eye catches a narrow strip of fire.
        g.tube(
            [
                (0.15 * side, 0.167, -1.323, 0.013),
                (0.314 * side, 0.136, -1.321, 0.044),
                (0.474 * side, 0.214, -1.27, 0.03),
                (0.554 * side, 0.328, -1.212, 0.006),
            ],
            0,
            "6a3940",
            6,
            curve=2,
        )
        # Pointed goat ears with a gold loop on just one side.
        g.tube(
            [
                (0.611 * side, 0.187, -0.95, 0.196),
                (0.96 * side, 0.286, -0.963, 0.24),
                (1.255 * side, 0.33, -0.98, 0.153),
                (1.482 * side, 0.525, -0.939, 0.004),
            ],
            0,
            fleece,
            8,
            curve=4,
        )
        g.tube(
            [
                (0.805 * side, 0.206, -1.139, 0.049),
                (1.061 * side, 0.291, -1.151, 0.106),
                (1.401 * side, 0.459, -0.998, 0.006),
            ],
            0,
            "913b38",
            7,
            curve=3,
        )
        if side < 0:
            g.torus((-1.26, 0.084, -0.958), 0.132, 0.035, brass, 13, 5)
        # Recessed ember slit. The dark socket and projecting brow stay
        # readable from below, where most players see the mask.
        eye = rot(side * 0.432, "Z")
        g.ball((0.348 * side, 0.286, -1.231), (0.396, 0.216, 0.17), "0c0917", 16, 8, eye)
        g.tube(
            [
                (0.014 * side, 0.287, -1.366, 0.051),
                (0.178 * side, 0.394, -1.396, 0.14),
                (0.452 * side, 0.542, -1.252, 0.204),
                (0.68 * side, 0.727, -1.049, 0.155),
                (0.806 * side, 0.911, -0.913, 0),
            ],
            0,
            lambda t, a: shade(mix("382030", "241b2c", t), 1 + 0.28 * cos(3 * a + 2 * t)),
            9,
            curve=3,
            tip=True,
        )
        # Dark maroon streak under the brow and an ivory fleck above.
        for row in range(3):
            u = 0.052 * row
            g.tube(
                [
                    (0.136 * side, 0.389 + u, -1.509, 0.017),
                    (0.334 * side, 0.474 + u, -1.461, 0.044),
                    (0.602 * side, 0.641 + 1.42 * u, -1.253, 0.062),
                    ((0.855 + 0.123 * row) * side, 0.896 + u, -0.904, 0),
                ],
                0,
                lambda t, a: mix("402030", ["895143", "96837d", "483040"][row], t),
                6,
                curve=2,
                tip=True,
            )
        # Outer corners are higher than the inner corners. Upper lids
        # shade the pupils slightly. The slit cuts the core all the way.
        eyes.ball((0.348 * side, 0.261, -1.389), (0.238, 0.078, 0.061), "ff3309", 14, 6, eye)
        eyes.ball((0.295 * side, 0.24, -1.432), (0.106, 0.072, 0.035), "ffce5b", 11, 6, eye)
        eyes.ball((0.302 * side, 0.234, -1.459), (0.03, 0.061, 0.021), "5d0717", 8, 5)
        eyes.ball((0.281 * side, 0.247, -1.483), (0.016, 0.018, 0.009), "fff4ce", 6, 4)
        g.tube(
            [
                (0.136 * side, 0.126, -1.357, 0.016),
                (0.396 * side, 0.149, -1.364, 0.073),
                (0.626 * side, 0.325, -1.228, 0.069),
                (0.857 * side, 0.329, -1.135, 0.012),
            ],
            0,
            "382030",
            7,
            curve=2,
        )
        # Raised, ragged cheek ruffs in the same grain as the beard.
        for i in range(10):
            x, y = 0.548 + 0.027 * i, 0.172 - i * 0.116
            crest = 0.16 * sin(2 * i)
            g.tube(
                [
                    (x * side, y + 0.161, -1.036, 0.122),
                    ((x + 0.093) * side, y, -1.066, 0.197),
                    ((x + 0.267) * side, y - 0.247, -1.054, 0.137),
                    ((x + 0.43 + crest) * side, y - 0.549 + 0.18 * sin(i), -0.781, 0),
                ],
                0,
                lambda t, a: shade(
                    mix("271928", "b0a6a3", t**2.6), 1 + 0.164 * cos(4 * a - 4 * t)
                ),
                7,
                curve=2,
                tip=True,
            )

        # A pointed, windswept beard. Locks part to either side of
        # the moving mouth with finer silver strands along their edges.
        for i in range(15):
            x = 0.046 + 0.054 * i
            y = -0.452 - 0.163 * x
            fall = 2.372 - 1.424 * x + 0.173 * sin(i * 2.32 + side)
            strand = mix("958fa5", "ffefd7", 0.52 + 0.462 * sin(i * 3.731 + side))
            z = -1.288 + 0.212 * cos(2.14 * i)
            points = [
                (x * side, y + 0.117, -0.847, 0.118),
                ((x + 0.251) * side, y - 0.224, z + 0.167, 0.215),
                ((x + 0.264) * side, y - 0.406 * fall, z + 0.027, 0.185),
                ((x * 0.829 + 0.158) * side, y - 0.763 * fall, z - 0.091, 0.121),
                (
                    (x * 0.599 - 0.081) * side + 0.17 * sin(i * 2) + 0.1,
                    y - fall,
                    z - 0.116 + 0.117 * sin(2.7 * i),
                    0.0,
                ),
            ]
            g.tube(
                points,
                0,
                lambda t, a: shade(
                    mix("49374c", strand, min(1, 1.31 * t**1.18)),
                    1 + 0.21 * cos(3 * a + 9 * t) + 0.09 * cos(5 * a - 5 * t),
                ),
                8,
                curve=3,
                tip=True,
            )
            if i % 2 == 0:
                g.tube(
                    [
                        (px + 0.03 * side, py - 0.032, pz - 0.826 * r, r * 0.229)
                        for px, py, pz, r in points
                    ],
                    0,
                    lambda t, a: shade(mix("867585", "fff0ca", t), 0.9 + 0.17 * cos(a)),
                    5,
                    curve=2,
                    tip=True,
                )

    # Fill the fork with a shorter undercoat. Silver guard hairs stand
    # clear of the darker locks, cut to uneven lengths below the jaw.
    for i in range(11):
        u = (i - 5) / 5
        x = u * 0.432
        z = -1.361 - 0.086 * sin(i * 2.5)
        h = 1.476 + 0.377 * cos(i * 2.334) - 0.216 * abs(u)
        colour = mix("c2b7b1", "fff4d3", 0.5 + 0.41 * sin(i * 5.34))
        curl = 0.094 * sin(3 * i)
        points = [
            (x, -0.735, -1.056, 0.096),
            (x + curl, -0.982, z + 0.075, 0.147),
            (0.9 * x + 0.043, -0.879 - h * 0.49, z - 0.011, 0.109),
            (0.571 * x + 0.037 - curl, -0.97 - h * 0.84, z + 0.048, 0.069),
            (0.364 * x + 0.127, -1.021 - h, z + 0.114 + curl, 0.0),
        ]
        g.tube(
            points,
            0,
            lambda t, a: shade(
                mix("322535", colour, min(1, t * 1.379)),
                1 + 0.29 * cos(4 * a - 7 * t) + 0.142 * cos(3 * a + 2 * t),
            ),
            7,
            curve=3,
            tip=True,
        )
        g.tube(
            [(a + 0.017, b - 0.017, c - 0.902 * r, r * 0.207) for a, b, c, r in points],
            0,
            lambda t, a: shade(mix("9c8b85", ivory, t), 0.88 + 0.12 * cos(2 * a)),
            5,
            curve=2,
            tip=True,
        )
    # Deep, open maw. The lower teeth ride their own hinged jaw.
    g.ball((0, -0.385, -1.156), (0.647, 0.476, 0.29), "3d1e2e", 16, 9)
    g.ball((0, -0.364, -1.347), (0.553, 0.419, 0.166), "180c19", 19, 10)
    g.tube(
        [
            (0, 0.542, -1.251, 0.066),
            (0, 0.217, -1.388, 0.129),
            (0, 0.012, -1.543, 0.208),
            (0, -0.104, -1.649, 0.069),
        ],
        0,
        lambda t, a: shade("472635", 0.85 + 0.23 * cos(a * 4)),
        11,
        curve=4,
    )
    g.ball((0, -0.022, -1.606), (0.266, 0.125, 0.171), "2c1a26", 14, 8)
    for s in [-1, 1]:
        g.ball((0.155 * s, -0.054, -1.729), (0.069, 0.052, 0.046), "0c0a15", 9, 5)
        g.tube(
            [
                (0.101 * s, 0.015, -1.401, 0.123),
                (0.302 * s, -0.099, -1.413, 0.152),
                (0.513 * s, -0.13, -1.339, 0.123),
                (0.725 * s, -0.018, -1.169, 0.047),
                (0.874 * s, 0.036, -1.096, 0),
            ],
            0,
            "44243b",
            9,
            curve=3,
            tip=True,
        )
        # Longer upper fangs and staggered, smaller incisors.
        for i in range(3):
            x = 0.071 + i * 0.102
            g.tube(
                [
                    (x * s, -0.089 - 0.031 * i, -1.528, 0.073),
                    ((x + 0.021) * s, -0.26 - 0.043 * i, -1.575, 0.0),
                ],
                0,
                lambda t, a: mix("ad6642", ivory, t),
                8,
                tip=True,
            )
        g.tube(
            [
                (0.376 * s, -0.128, -1.473, 0.102),
                (0.403 * s, -0.263, -1.58, 0.083),
                (0.387 * s, -0.496, -1.627, 0.046),
                (0.318 * s, -0.675, -1.657, 0.0),
            ],
            0,
            lambda t, a: mix("c58960", tip, min(1.0, t * 2)),
            10,
            curve=3,
            tip=True,
        )
    g.build("YuleHood")
    eyes.build("YuleEyes")
    jaw = Clay()
    jaw.ball((0, -0.626, -1.256), (0.552, 0.228, 0.348), "3d1b26", 16, 8)
    jaw.ball((0, -0.559, -1.357), (0.52, 0.103, 0.264), "761d30", 13, 7)
    jaw.tube(
        [
            (-0.541, -0.353, -1.337, 0.063),
            (-0.391, -0.586, -1.455, 0.087),
            (0, -0.638, -1.537, 0.072),
            (0.391, -0.586, -1.455, 0.087),
            (0.541, -0.353, -1.337, 0.063),
        ],
        0,
        lambda t, a: shade("681e31", 0.97 + 0.279 * cos(a * 3)),
        8,
        curve=4,
    )
    for s in [-1, 1]:
        # Recurved tusks frame the throat. They pivot with the lower lip.
        jaw.tube(
            [
                (0.343 * s, -0.682, -1.442, 0.076),
                (0.546 * s, -0.532, -1.525, 0.104),
                (0.629 * s, -0.336, -1.548, 0.054),
                (0.592 * s, -0.141, -1.552, 0.0),
            ],
            0,
            lambda t, a: mix("a26143", tip, min(1, t * 1.91)),
            10,
            curve=3,
            tip=True,
        )
        if s < 0:
            # A single repaired tusk.
            jaw.tube([(-0.46, -0.615, -1.494), (-0.508, -0.568, -1.518)], 0.108, brass, 12)
        for i in range(2):
            x = 0.257 + i * 0.089
            jaw.tube(
                [
                    (x * s, -0.626, -1.505, 0.064),
                    ((x - 0.047) * s, -0.356 + i * 0.026, -1.553, 0),
                ],
                0,
                ivory,
                7,
                tip=True,
            )
        for i in range(4):
            x = 0.08 + 0.099 * i
            jaw.tube(
                [
                    (x * s, -0.696, -1.293, 0.142),
                    ((x + 0.073) * s, -0.871, -1.361, 0.161),
                    ((x + 0.096) * s, -1.19, -1.382, 0.098),
                    ((x + 0.146) * s, -1.73 + 0.151 * i, -1.296, 0),
                ],
                0,
                lambda t, a: shade(mix("382739", "cebfa6", t), 1 + 0.151 * cos(a * 3 + 6 * t)),
                7,
                curve=2,
                tip=True,
            )
    # Place the origin between the two hinges, in Blender's Z-up frame.
    jaw.v = [(x, y - 0.868, z + 0.191) for x, y, z in jaw.v]
    jaw.build("YuleJaw")


def bells(g):
    # Open brass cowbells hanging from worn straps. Dark slit, bright rim.
    for x, top, z, r in [(-.594, 3.244, -.881, .202), (.635, 3.282, -.799, .156),
                         (.889, 3.226, -.632, .137)]:
        g.tube([(x, top + .125, z), (x, top - .247, z - .113)], .06, bark, 7)
        g.torus((x, top - .212, z - .131), r * .44, .03, bronze, 9, 6)
        y, z = top - .227, z - .16
        g.tube([(x, y, z, .44 * r), (x, y - r * .46, z, .743 * r),
                (x, y - r, z, .833 * r), (x, y - r * 1.54, z, r)],
               0, lambda t, a: mix(bronze, brass, t), 11, cap=False)
        g.torus((x, y - r * 1.51, z), r, .023, brass, 11, 6, rot(pi / 2, "X"))
        g.ball((x, y - r * 1.29, z), (r * .93, r * .115, r * .93), dark, 11, 5)
        g.ball((x, y - r * 1.551, z), r * .269, bronze, 7, 5)


def braid(g):
    # Trace the gold couching onto the untrimmed coat before adding the
    # belt. Each thread then follows the changing radius of the wool.
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    front = BVHTree.FromPolygons(g.v, g.f)
    def cloth(x, y):
        p = front.ray_cast(Vector((x, 2., y)), Vector((0, -1, 0)))[0]
        assert p is not None
        return (x, y, -p.y-.012)
    for s in [-1,1]:
        def sew(row, pigment, radius=.017):
            g.tube([cloth(x*s,y) for x,y in row], radius, pigment, 5, cap=False)
        # Split spruce branches climb towards the belt. The low gold
        # diamonds and darker backing stitch also read at chase distance.
        for k in range(3):
            x=.631-k*.035
            y=1.422+k*.48
            sew([(x-.163,y), (x,y+.156), (x+.175,y), (x,y-.157),
                 (x-.163,y)], 'db8244')
            sew([(x,y-.101), (x+.074,y), (x,y+.105), (x-.073,y),
                 (x,y-.101)], 'ffdc84',.015)
            sew([(x+.18,y), (x+.241,y+.117), (x+.24,y+.199)], 'f4a455')
            sew([(x+.172,y), (x+.238,y-.119), (x+.241,y-.185)], 'f4a455')
            if k!=2:
                sew([(x,y+.146),(x-.035,y+.33)], 'ffdc84',.013)
        for x in [.1,.397,.815]:
            sew([(x+.052*(3-y),y) for y in [1.135,1.371,1.902,2.413,2.933]],
                'ae5338',.012)


def insignia(g):
    # Hammered eight-point badge with a garnet centre on the buckle.
    g.torus((0,3.234,-1.043),.169,.025,brass,18,5)
    for i in range(8):
        x=sin(i*pi/4)
        y=cos(i*pi/4)
        r=.144 if i%2 else .223
        g.tube([(0,3.234,-1.055,.035),(r*x,3.234+y*r,-1.04,.004)],0,brass,5)
    g.ball((0,3.234,-1.091),(.091,.089,.066),"e42b24",8,4)
    for s in [-1,1]:
        for x,y,z in [(.269,3.397,-.997),(.269,3.076,-.997),
                      (.74,3.34,-.655),(.824,3.178,-.577)]:
            g.ball((x*s,y,z),.032,brass,6,4)


def claws():
    # A right glove in its wrist frame, fingers down and cupped towards
    # -Z. The thumb belongs on +X. Mirror the entire arm for the left.
    g = Clay()

    def hide(t, a):
        return shade(mix("543039", "190f21", t), 0.91 + 0.18 * cos(4 * a + 3 * t))

    def nail(t, a):
        return shade(mix(iron, tip, min(1, t * 1.43)), 0.91 + 0.29 * cos(a * 3 + 0.66))

    g.ball((0, -0.361, 0.0), (0.389, 0.462, 0.238), hide, 13, 9)
    g.ball((0.147, -0.352, -0.085), (0.216, 0.272, 0.184), hide, 9, 6)
    g.tube(
        [
            (0.178, -0.184, 0.039, 0.128),
            (0.326, -0.357, -0.034, 0.148),
            (0.449, -0.49, -0.202, 0.109),
            (0.412, -0.589, -0.329, 0.071),
        ],
        0,
        hide,
        8,
        curve=3,
    )
    g.tube(
        [
            (0.434, -0.55, -0.268, 0.076),
            (0.416, -0.64, -0.383, 0.052),
            (0.26, -0.706, -0.491, 0.0),
        ],
        0,
        nail,
        7,
        curve=3,
        tip=True,
    )
    for i in range(4):
        x = (1.5 - i) * 0.182
        bend = [0.061, 0.0, 0.049, 0.159][i]
        z = 0.039 * abs(i - 1.5)
        # Four different knuckles. The shorter little finger curls first.
        g.tube(
            [
                (x, -0.411, z, 0.113),
                (1.116 * x, -0.671 + bend * 0.45, z + 0.019, 0.109),
                (1.189 * x, -0.921 + bend, z - 0.056, 0.083),
                (1.186 * x, -1.061 + bend, z - 0.141, 0.058),
            ],
            0,
            hide,
            8,
            curve=3,
        )
        g.tube(
            [
                (0.64 * x, -0.199, 0.213 - 0.021 * abs(i - 1.5)),
                (0.879 * x, -0.401, 0.226 - 0.039 * abs(i - 1.5)),
                (1.032 * x, -0.569 + bend * 0.27, 0.164 - 0.031 * abs(i - 1.5)),
                (1.13 * x, -0.695 + bend * 0.45, z + 0.117),
            ],
            0.016,
            "895043",
            5,
            curve=2,
        )
        if i == 2:
            g.tube([(1.161 * x, y, z - 0.01) for y in [-0.718, -0.784]], 0.109, brass, 10)
        g.tube(
            [
                (1.19 * x, -0.939 + bend, z - 0.054, 0.074),
                (1.235 * x, -1.117 + bend, z - 0.121, 0.074),
                (1.209 * x, -1.247 + bend, z - 0.284, 0.047),
                (1.063 * x, -1.223 + bend, z - 0.505 + 0.029 * abs(i - 1), 0.0),
            ],
            0,
            nail,
            8,
            curve=3,
            tip=True,
        )
    g.build("YuleGlove")


def cuffs(g):
    # Braid sits just above the shearling, mirrored with the arm.
    def stitch(t,j):
        a=g.v[6*18+j%18]
        b=g.v[7*18+j%18]
        x,z,y=(v*(1-t)+w*t for v,w in zip(a,b))
        return (x,y,-z)
    for t,r,col in [(.328,.015,bronze),(.572,.036,brass),(.798,.022,bronze)]:
        g.tube([stitch(t,j) for j in range(19)],r,col,5,cap=False)


def temper(obj):
    # Light trapped in the brows and muzzle. The emitters are rigidly
    # attached to this moving part, so visibility can be traced once.
    import numpy as np
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    mesh=obj.data
    bvh=BVHTree.FromPolygons([v.co for v in mesh.vertices],
                             [p.vertices[:] for p in mesh.polygons])
    eye=[Vector((s*x,z,y)) for s in [-1,1]
         for x,y,z in [(.204,.192,1.481),(.312,.253,1.507),(.461,.314,1.456)]]
    pigment=mesh.color_attributes.active_color
    colors=np.empty(len(mesh.vertices)*4,dtype=np.float32)
    pigment.data.foreach_get("color",colors)
    rgb=colors.reshape((-1,4))[:,:3]
    count=0
    rays=0
    for i,v in enumerate(mesh.vertices):
        heat=0.
        for source in eye:
            d=source-v.co
            distance=d.length
            if distance>.85 or distance<.01:
                continue
            d.normalize()
            incident=max(0.,d.dot(v.normal))
            strength=(.19+.81*incident)*(1.-(distance/.85)**2)**2/(1.+21.*distance**2)
            if strength<.002:
                continue
            rays+=1
            if bvh.ray_cast(v.co+.005*d,d,distance-.009)[0] is None:
                heat+=strength
        if heat>0:
            rgb[i]=np.minimum(1.,rgb[i]+np.array([.91,.134,.017])*heat)
            count+=1
    pigment.data.foreach_set("color",colors)
    print("Firelight",rays,"rays",count,"vertices")


def pelt(g):
    # Locks of winter ermine hang from the shoulder and turn with the arm.
    # Put the heavy roots under the sleeve so the shoulder can twist.
    for i in range(16):
        a = i * tau / 16
        x, z = cos(a), sin(a)
        fall = 0.719 + 0.12 * cos(3 * a + 0.6) + 0.071 * sin(5 * a)
        cream = mix("edd8b0", "ffeac9", 0.55 + 0.42 * sin(i * 17))
        g.tube(
            [
                (0.098 + 0.366 * x, 0.115, 0.349 * z, 0.147),
                (0.114 + 0.502 * x, -0.119, 0.526 * z, 0.179),
                (0.135 + 0.513 * x, -0.39, 0.545 * z, 0.126),
                (0.165 + 0.488 * x - 0.061 * z, -fall, 0.502 * z + 0.062 * x - 0.031, 0.0),
            ],
            0,
            lambda t, b: shade(
                mix("777393", cream, min(1.0, t * 1.45)), 1 + 0.268 * cos(4 * b + 3 * t)
            ),
            7,
            curve=2,
            tip=True,
        )
    g.torus((0.147, -0.358, -0.664), 0.158, 0.031, bronze, 12, 5)
    g.ball((0.147, -0.358, -0.677), (0.134, 0.134, 0.047), brass, 10, 5)
    g.ball((0.147, -0.358, -0.711), (0.072, 0.083, 0.041), "e42b24", 7, 4)


def stitch(g, first):
    # Follow the real vertices of the sack, including its random dents.
    def point(row, col):
        x,z,y = g.v[first+22*row+col%22]
        return (x,y,-z)
    for j in [0, 11, 16]:
        g.tube([point(i,j) for i in range(12)], .031, bark, 5)
        for i in range(1,11):
            def hole(k):
                a,b = point(i,j),point(i,k)
                return tuple(.632*x+.368*y for x,y in zip(a,b))
            g.tube([hole(j-1), point(i,j), hole(j+1)],.018,"ce9f6b",4,cap=False)


def border(g, mantle):
    # Catch the rim of the cape, including the ragged notches of the hem.
    def p(i,j):
        return mantle(i/24,-2.336+4.672*j/64)
    for i,colour,width in [(23,bronze,.019), (22,"e3964c",.014)]:
        g.tube([p(i,j) for j in range(65)],width,colour,5,cap=False)
    # The star stitched on the crew's capes reappears in tarnished gold.
    def row(points,colour,radius):
        g.tube([p(i,32+j) for j,i in points],radius,colour,5,cap=False)
    for s in [-1,1]:
        row([(0,5),(s,7),(s,8),(3*s,8),(2*s,9),(3*s,10),(5*s,11),
             (3*s,12),(2*s,13),(3*s,14),(s,14),(s,15),(0,17)],bronze,.026)
        row([(0,8),(s,10),(3*s,11),(s,12),(0,14)],"eba553",.018)
    row([(0,9),(0,13)],"e6b473",.022)
