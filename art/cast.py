import os, sys

sys.path.insert(0, os.path.dirname(__file__))
from craft import *

clean()
# The origin is between the boot soles. Arm and leg pieces have their own
# joint origin, extending down -Y. Local -Z faces the work.
leather = "633323"
russet = "a85928"
glove = "914223"
pants = "322937"
skin = "ffb184"
blush = "dd7252"
trim = "fff1d3"


def robe(i):
    # Dyed wool, raised folds, lining, hair, tunic and skin per crew seat.
    cloth, bright, shadow, hair, shirt, skin = [
        ("ce241b", "f63721", "7f121a", "5c2921", "49373b", "ffb184"),
        ("16499d", "236bd2", "152d61", "e4a151", "303455", "ffb48a"),
        ("25743c", "54ad56", "103526", "572924", "30372b", "cc8056"),
        ("ed8319", "ffb527", "9d3815", "6c2413", "663321", "a9583d"),
        ("7939b4", "c268ea", "451069", "352342", "48315d", "f9a37e"),
        ("0c9395", "43f0db", "0a4751", "edc879", "144045", "c98056"),
        ("db327c", "ff83b3", "86124b", "2d1b24", "651f44", "985137"),
        ("86b526", "cfed4a", "425b17", "b84923", "374524", "ffc297"),
        ("209ed9", "81e1ff", "17547e", "553129", "254363", "d9885e"),
        ("292b37", "53576a", "11121f", "ebcda6", "322939", "b86744"),
    ][i]
    braided=i % 2
    H = Clay()
    # Narrow chin, broad temples and an upswept nose.
    H.tube(
        [
            (0, 1.19, -0.089, 0.072, 0.073),
            (0, 1.233, -0.062, 0.134, 0.137),
            (0, 1.339, -0.019, 0.204, 0.182),
            (0, 1.446, 0, 0.211, 0.195),
            (0, 1.52, 0, 0.19, 0.181),
            (0, 1.588, 0, 0.113, 0.114),
        ],
        0,
        skin,
        18,
    )
    for s in [-1, 1]:
        H.tube(
            [
                (0.16 * s, 1.32, 0.01, 0.065, 0.076),
                (0.242 * s, 1.365, 0.017, 0.066, 0.086),
                (0.369 * s, 1.426, 0.073, 0.041, 0.043),
                (0.474 * s, 1.508, 0.112, 0.003, 0.004),
            ],
            0,
            lambda t, a: mix(skin, "ff9e75", t),
            10,
            ref=(0, 0, 1),
            curve=2,
        )
        H.tube(
            [
                (0.208 * s, 1.342, -0.044, 0.016),
                (0.265 * s, 1.375, -0.04, 0.034),
                (0.413 * s, 1.468, 0.054, 0.002),
            ],
            0,
            "bb553e",
            8,
            curve=2,
        )
        # Eyes, lashes, brows
        x = 0.082 * s
        y = 1.375 - braided * 0.013
        H.ball((x, y, -0.189), (0.052, 0.042, 0.021), "fff3cd", 12, 8, rot(-s * 0.17))
        H.ball((x - s * 0.006, y, -0.211), (0.026, 0.033, 0.012), dark, 12, 7)
        H.ball(
            (x - s * 0.006, y - 0.004, -0.219), (0.016, 0.024, 0.007), ["562915", "295356", "313320", "25213a", "365b70", "5a301d", "522535", "324427", "2c4d73", "562617"][i], 8, 5
        )
        H.ball((x + 0.008, y + 0.011, -0.227), 0.008, "fff6d7", 6, 4)
        H.tube(
            [
                (s * 0.031, y + 0.013, -0.217, 0.004),
                (s * 0.078, y + 0.04, -0.201, 0.009),
                (s * 0.14, y + 0.028, -0.178, 0.004),
            ],
            0,
            dark,
            6,
            curve=3,
        )
        H.tube(
            [
                (s * 0.036, y + 0.057, -0.213, 0.008),
                (s * 0.093, y + 0.078 + braided * 0.016, -0.194, 0.016),
                (s * 0.143, y + 0.065, -0.163, 0.003),
            ],
            0,
            hair if not braided else leather,
            6,
            curve=3,
        )
        H.ball((s * 0.126, 1.323, -0.163), (0.035, 0.014, 0.008), "f39069", 8, 4, rot(-s * 0.38))
        for k in range(3):
            H.ball(
                (s * (0.113 + 0.011 * k), 1.322 + 0.009 * (k % 2), -0.176 + 0.004 * k),
                0.0038,
                leather,
                5,
                3,
            )
        H.tube(
            [
                (s * 0.14, 1.51, -0.118, 0.057),
                (s * 0.179, 1.431, -0.091, 0.047),
                (s * 0.181, 1.337, -0.094, 0.01),
            ],
            0,
            hair,
            9,
            curve=2,
        )
    H.ball((0, 1.33, -0.207), (0.033, 0.026, 0.039), "fb9966", 10, 6)
    H.tube(
        [
            (-0.069, 1.286, -0.19, 0.004),
            (0, 1.266, -0.21, 0.008),
            (0.076, 1.292 + braided * 0.01, -0.19, 0.004),
        ],
        0,
        "652533",
        6,
        curve=3,
    )
    H.ball((0, 1.404, 0.07), (0.219, 0.177, 0.168), hair, 16, 9)
    for k in range(9):
        a = k * pi / 8
        H.tube(
            [
                (0.19 * cos(a), 1.463, 0.19 * sin(a), 0.068),
                (0.214 * cos(a), 1.323, 0.205 * sin(a), 0.047),
                (0.247 * cos(a), 1.265 + 0.022 * cos(5 * a), 0.25 * sin(a), 0.007),
            ],
            0,
            shade(hair, rand(0.81, 1.27)),
            8,
            curve=2,
        )
    for k in range(4):
        x = -0.126 + k * 0.07
        H.tube(
            [
                (x, 1.54, -0.145, 0.06),
                (x - 0.056, 1.49, -0.181, 0.044),
                (x - 0.114, 1.415 + 0.025 * k, -0.196, 0.006),
            ],
            0,
            hair,
            8,
            curve=2,
        )
    if braided:
        for side in [-1, 1]:
            for j in range(8):
                t = j / 8
                H.ball(
                    (
                        side * (0.184 + 0.04 * sin(t * 3.2) + 0.021 * (-1) ** j),
                        1.308 - t * 0.387,
                        -0.061 - t * 0.178,
                    ),
                    (0.041, 0.058, 0.043),
                    shade(hair, rand(0.75, 1.22)),
                    9,
                    5,
                    rot((-1) ** j * 0.46, "Z"),
                )
            H.ball((0.191 * side, 0.887, -0.24), (0.03, 0.057, 0.034), brass, 7, 5)
    if i in [2,5,8]:
        for side in [-1,1]:
            H.torus((side*.09,1.367,-.226),.079,.008,"b8782c" if i==2 else iron,22,5)
            H.beam((side*.16,1.37,-.226),(side*.21,1.395,.005),.011,.011,bronze)
        H.beam((-.015,1.38,-.228),(.015,1.38,-.228),.012,.012,brass)
    H.build("Head" + str(i))
    C = Clay()
    # Slouch cap. The last third is a tapering crooked point.
    pts = [
        (0, 1.421, 0.029, 0.235, 0.228),
        (0, 1.526, 0.012, 0.253, 0.25),
        (-0.022, 1.651, 0.025, 0.224, 0.218),
        (-0.122, 1.736, 0.062, 0.156, 0.154),
        (-0.271, 1.751, 0.135, 0.112, 0.115),
        (-0.412, 1.685, 0.223, 0.093, 0.089),
        (-0.523, 1.541, 0.312, 0.073, 0.069),
        (-0.606, 1.316, 0.387, 0.047, 0.053),
        (-0.714, 1.150, 0.427, 0.023, 0.023),
        (-0.873, 1.062, 0.453, 0.002, 0.002),
    ]

    # Wool bunches around the crown, turning into longer, shallower
    # folds as it falls. The stroke and the raised edge follow each other.
    def pleat(t, a):
        return sin(6 * a + 13 * t + 0.7 * sin(28 * t + a)) + 0.6 * sin(3 * a - t * 21)

    def crown(t, a):
        return 1 + (0.021 + 0.028 * (1 - t)**3) * pleat(t, a) + 0.022 * sin(t * 72 + 1.9 * sin(3 * a))

    def capcolor(t, a):
        return shade(
            mix(cloth, bright, 0.48), 1.014 + 0.127 * pleat(t, a) + 0.118 * sin(t * 72 + 1.9 * sin(3 * a))
        )

    C.tube(pts, 0, capcolor, 24, ref=(1, 0, 0), curve=5, profile=crown)
    C.tube(
        [
            (0, 1.446, 0.015, 0.236, 0.236),
            (0, 1.476, 0.015, 0.248, 0.237),
            (0, 1.517, 0.013, 0.239, 0.229),
        ],
        0,
        shadow,
        20,
    )
    # Rolled knitted brim with two gilt cords.
    # All these vertices follow the same bend in the eye and shadow passes.
    C.tube([(0, 1.439, .017, .237, .239), (0, 1.455, .017, .263, .261),
            (0, 1.511, .017, .264, .265), (0, 1.528, .017, .246, .244)],
           0, lambda t, a: shade(mix(shadow, cloth, .29), .89+.16*sin(a*16)), 32)
    for y in (1.456, 1.51):
        C.torus((0, y, .017), .264, .007, "ffc779", 36, 4, rot(pi/2, "X"))
    for k in range(18):
        a = k*tau/18
        C.ball((.265*sin(a), 1.484, .017+.265*cos(a)), (.013,.017,.013), brass, 5, 3)
    if i in [3,4]:
        C.torus((0,1.49,.015),.245,.007,ivory,28,4,rot(pi/2,"X"))
        for j in range(5):
            a=j*tau/5
            C.tube([(.198,1.498,-.161),(.198+.066*cos(a),1.498+.061*sin(a),-.174)],.014,brass,6)
        C.ball((.198,1.498,-.18),.026,ivory,8,5)
    C.build("Cap" + str(i))
    U = Clay()
    U.tube(
        [
            (0, 0.56, 0, 0.237, 0.216),
            (0, 0.637, 0, 0.232, 0.184),
            (0, 0.84, 0, 0.16, 0.133),
            (0, 1.072, 0, 0.191, 0.151),
            (0, 1.116, 0, 0.19, 0.134),
            (0, 1.165, 0, 0.105, 0.102),
        ],
        0,
        shirt,
        16,
    )
    U.tube([(0, 0.579, 0, 0.239, 0.219), (0, 0.606, 0, 0.242, 0.211)], 0, oak, 16)
    U.tube([(0, 0.766, 0, 0.199, 0.158), (0, 0.846, 0, 0.185, 0.15)], 0, leather, 18)
    U.box((0, 0.81, -0.151), (0.119, 0.094, 0.037), brass)
    U.box((0, 0.81, -0.18), (0.071, 0.059, 0.013), leather)
    U.box((-0.181, 0.744, -0.095), (0.141, 0.176, 0.093), leather)
    U.box((-0.18, 0.779, -0.15), (0.145, 0.08, 0.048), russet)
    U.ball((-0.18, 0.745, -0.184), 0.018, brass)
    for y in [0.934, 1.01]:
        U.ball((0, y, -0.143), 0.021, brass)
    U.ball((0, 1.136, 0.04), (0.282, 0.109, 0.234), cloth, 17, 8, rot(0.104, "Z"))
    U.ball((0, 1.205, 0.021), (0.239, 0.101, 0.216), shadow, 18, 7, rot(-0.11, "Z"))
    U.tube(
        [
            (0, 1.18, 0, 0.173, 0.193),
            (0, 1.225, 0.02, 0.241, 0.216),
            (0, 1.281, 0.038, 0.224, 0.193),
        ],
        0,
        "453239" if not braided else "2b3657",
        17,
    )
    U.ball((0.123, 1.122, -0.173), 0.04, brass, 8, 5)
    U.build("Coat" + str(i))
    # Scalloped, fluted cloak. Stitching follows the cloth's own coordinates.
    D = Clay()

    def cape(t, u, hem=0):
        return (
            u * (0.224 + 0.203 * t) - 0.079 * t * t,
            1.164
            - 0.861 * t
            + 0.103 * t * u * u
            + 0.051 * t**3 * sin(u * 9.5 + 0.74)
            + 0.014 * cos(5 * u + t * 4),
            0.158
            + 0.321 * t
            + 0.067 * sin(t * 2)
            - (0.123 - 0.042 * t) * u * u
            + (0.024 + 0.029 * t) * cos(11 * u + 2 * t)
            + hem,
        )

    def dyecolor(t, u):
        v = 0.46 + 0.232 * sin(u * 11 + 1.92 * t) + 0.125 * cos(4 * u + 1.4 * t)
        return shade(mix(shadow, bright, v), 1.12 + 0.17 * t + 0.042 * rand(-1, 1))

    D.grid(
        [
            [(cape(j / 20, k / 20), dyecolor(j / 20, k / 20)) for k in range(-20, 21)]
            for j in range(21)
        ],
        flip=True,
    )

    def stitch(a, b, r=0.006, c=trim, n=5):
        D.tube(
            [
                cape(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, 0.011)
                for j in range(n + 1)
            ],
            r,
            c,
            5,
        )

    # Keep the long hem dense where it crosses every fold. The vertical
    # seams follow a gentle arc and the short embroidery spans one fold.
    for t in [0.968, 0.811]:
        stitch((t, -1), (t, 1), 0.012 if t > 0.9 else 0.0052, "ffe0a9", 52)
    for s in [-1, 1]:
        stitch((0.04, 0.968 * s), (0.971, 0.968 * s), 0.006, "efad76", 13)
    for k in range(7):
        u = (k - 3) * 0.261
        for j in range(3):
            a = j * pi / 3
            stitch(
                (0.89 - 0.065 * cos(a), u - 0.115 * sin(a)),
                (0.89 + 0.065 * cos(a), u + 0.115 * sin(a)),
                0.0092,
                trim,
                3,
            )
        if k < 6:
            D.ball(cape(0.89, u + 0.128, 0.012), 0.011, ivory, 5, 3)
    # Raised eight-point compass rose. Use the cloth's fluted coordinates
    # so the radial stitches stay on the folds as the cape changes shape.
    for k in range(8):
        a = k*pi/4
        long = k % 2 == 0
        def petal(r, w=0):
            return (.49 + .218*(r*cos(a)-w*sin(a)), .466*(r*sin(a)+w*cos(a)))
        for sign in (-1, 1):
            stitch(petal(.12), petal(.42, .114*sign), .007, "ffd385", 3)
            stitch(petal(.42, .114*sign), petal(1 if long else .73), .007, trim, 3)
        if long:
            D.ball(cape(*petal(1.12), .011), .014, brass, 6, 4)
    D.ball(cape(.49, 0, .013), .024, brass, 8, 5)
    D.build("Cape" + str(i))


for i in range(10):
    robe(i)
# Articulated parts
for name, pts, c in [
    (
        "Sleeve",
        [(0, 0.04, 0, 0.063), (0, -0.026, 0, 0.083), (0, -0.195, 0, 0.064), (0, -0.26, 0, 0.07)],
        "5c4950",
    ),
    ("Forearm", [(0, 0.038, 0, 0.056), (0, -0.121, 0, 0.063), (0, -0.259, 0, 0.05)], "886054"),
    ("Thigh", [(0, 0.052, 0, 0.081), (0, -0.148, 0, 0.076), (0, -0.32, 0, 0.054)], pants),
    ("Shin", [(0, 0.043, 0, 0.063), (0, -0.207, 0, 0.053), (0, -0.306, 0, 0.048)], "412f34"),
]:
    K = Clay()
    K.tube(pts, 0, c, 12)
    if name == "Forearm":
        K.tube([(0, -0.192, 0, 0.063), (0, -0.22, 0, 0.068), (0, -0.261, 0, 0.064)], 0, leather, 10)
        K.tube([(0, -0.223, 0, 0.069), (0, -0.232, 0, 0.071)], 0, brass, 10)
    if name == "Shin":
        K.tube([(0, -0.095, 0, 0.064), (0, -0.283, 0, 0.074)], 0, leather, 11)
        K.tube([(0, -0.079, 0, 0.085), (0, -0.145, 0, 0.077)], 0, russet, 12)
        K.tube([(0, -0.09, 0, 0.087), (0, -0.103, 0, 0.086)], 0, bronze, 12)
    K.build(name)
K = Clay()
K.ball((0, 0, -0.021), (0.069, 0.081, 0.092), glove)
K.ball((-0.055, 0.033, -0.039), (0.038, 0.044, 0.051), russet)
K.build("Mitten")
K = Clay()
K.ball((0, -0.023, -0.055), (0.087, 0.071, 0.165), leather, 12, 7)
K.ball((0, -0.073, -0.054), (0.088, 0.029, 0.17), dark, 12, 5)
K.tube(
    [
        (0, -0.023, -0.12, 0.08, 0.07),
        (0, -0.019, -0.196, 0.054, 0.057),
        (0, 0.039, -0.263, 0.04, 0.04),
        (0, 0.113, -0.258, 0.026, 0.023),
        (0, 0.134, -0.223, 0.004, 0.005),
    ],
    0,
    russet,
    10,
    ref=(1, 0, 0),
    curve=3,
)
K.tube([(0, -0.032, 0, 0.085), (0, 0.021, 0, 0.085)], 0, russet, 12)
K.build("Boot")

# A little beechwood car. Length runs along X so the wheels read in the carry pose.
C = Clay()
paint = "ec2819"
C.box((0, 0.142, 0), (0.717, 0.111, 0.303), "541e1c", 0.037)
C.box((0, 0.228, 0), (0.754, 0.186, 0.331), paint, 0.066)
C.box((0.029, 0.338, 0), (0.49, 0.241, 0.287), paint, 0.071)
C.box((0.026, 0.453, 0), (0.372, 0.056, 0.286), "f83922", 0.023)
for i in [-1, 1]:
    C.box((i * 0.375, 0.174, 0), (0.067, 0.057, 0.331), bronze)
    C.box((i * 0.214 + 0.03, 0.356, 0), (0.073, 0.141, 0.243), "312833", 0.027)
    for j in [-1, 1]:
        C.box((i * 0.102 + 0.03, 0.361, j * 0.144), (0.161, 0.128, 0.021), "302733", 0.014)
        C.beam(
            (i * 0.102 + 0.006, 0.413, j * 0.157),
            (i * 0.102 - 0.014, 0.373, j * 0.157),
            0.013,
            0.008,
            "ffd988",
        )
        C.ball((-0.37, 0.237, 0.109 * j), (0.021, 0.043, 0.041), "ffdf70")
        for z, r, d, c in [
            (0.168, 0.124, 0.076, "391e1d"),
            (0.206, 0.096, 0.018, "693c27"),
            (0.223, 0.037, 0.018, brass),
        ]:
            C.tube(
                [(i * 0.226, 0.125, j * (z - d / 2)), (i * 0.226, 0.125, j * (z + d / 2))], r, c, 16
            )
        C.torus((i * 0.226, 0.125, 0.214 * j), 0.094, 0.008, "a76938", 17, 5)
        C.tube(
            [
                (i * 0.226 + 0.137 * cos(k * pi / 12), 0.124 + 0.138 * sin(k * pi / 12), 0.166 * j)
                for k in range(13)
            ],
            0.024,
            "be2016",
            7,
        )
C.build("Roadster")


# Bent ash frame, woven rawhide and a red toe binding. Both boots use
# this one mesh, with the same ankle pivot as the leather footwear.
S = Clay()
for side in [-1, 1]:
    def rim(x, z, y=-.106):
        return (x * side, y, z)
    path = [rim(0, -.387, -.025), rim(.083, -.358, -.058),
            rim(.124, -.271, -.095), rim(.137, -.131), rim(.132, .019),
            rim(.109, .183), rim(.061, .295), rim(.019, .357), rim(.018, .405, -.093)]
    S.tube(path, .019, lambda t, a: mix("97501f", "f6b34e", .5 + .5*cos(a)), 6,
           ref=(0, 1, 0), curve=2)
    for j in range(3):
        # Crossed strips stretch between the rails behind the heel.
        start = rim(.126 - .016*j, .052 + j*.054, -.112)
        end = rim(-.109 + .028*j, .158 + j*.061, -.107)
        S.tube([start, end], .01, "e7af70", 4)
    S.tube([rim(.096,-.347,-.063), rim(-.137,-.164)], .009, ivory, 4)
    S.tube([rim(.126,-.285,-.093),rim(-.127,-.077)], .009, "df9350", 4)
    S.tube([rim(.052,-.373,-.042),rim(.082,-.358,-.057)], .024, red, 6)
    S.tube([rim(.118,.125),rim(.106,.181)], .023, red, 6)
    S.ball(rim(.107, .035, -.083), .018, brass, 6, 4)
for z in [-.169,.052]:
    S.tube([(-.132,-.111,z),(.132,-.111,z)], .017, leather, 6)
S.tube([(-.109,-.104,-.122),(-.087,-.022,-.124),(0,.042,-.127),
        (.087,-.022,-.124),(.109,-.104,-.122)], .021, "c72b1f", 6, curve=2)
S.box((0,.061,-.125), (.052,.013,.044), brass)
S.box((0,-.103,.357),(.083,.046,.049),"c93126",.009)
S.box((0,-.103,.393),(.077,.046,.024),brass,.008)
S.build("Snowshoe")
export("cast")
