import os, sys

sys.path.insert(0, os.path.dirname(__file__))
from carving import *

clean()


def fir(hero):
    F = Clay()
    F.tube(
        [
            (0, -0.16, 0, 0.77 if hero else 0.38),
            (0, 1.4, 0, 0.48 if hero else 0.24),
            (0.05, 7.91, 0.02, 0.075),
        ],
        0,
        lambda t, a: shade("614035", 0.62 + 0.32 * sin(a * 4) + t * 0.45),
        12,
    )
    if hero:
        for k in range(11):
            a = k * tau / 11
            F.tube(
                [
                    (0, 1.86, 0, 0.225),
                    (0.36 * sin(a), 0.7, 0.36 * cos(a), 0.285),
                    (1.28 * sin(a), 0.025, 1.28 * cos(a), 0.11),
                ],
                0,
                wood,
                6,
                curve=2,
            )
    # Overlapping fans of bent boughs. Rocking crests and the snow's ragged edge
    # are deliberately independent, so no two tiers read as stacked cones.
    tiers = 7 if hero else 8
    for k in range(tiers):
        count = 14 - k if hero else 8 - k // 2
        h = 1.76 + k * 0.91 if hero else 0.93 + k * 0.9
        reach = (3.69 - k * 0.46) if hero else 1.81 - k * 0.198
        for j in range(count):
            a = tau * (j + 0.28 * rand(-1, 1)) / count + k * 1.59
            r = reach * rand(0.88, 1.1)
            y = h + rand(-0.23, 0.21)
            slope = 1.59 - k * 0.077 if hero else 1.36 - k * 0.047
            w = r * pi / count * 1.5
            needles = choice(
                ["143633", "193e38", "254339", "234843", "112f36"]
                if hero
                else ["1a3543", "16333c", "203344"]
            )

            def point(t, side, dy):
                v = r * t
                dx = w * side
                return (
                    v * sin(a) + dx * cos(a),
                    y + slope * (1 - t) ** 1.22 + dy,
                    v * cos(a) - dx * sin(a),
                )

            # A curved spine with smaller alternating fingers hanging below.
            for l in [-2, -1, 0, 1, 2] if hero else [0]:
                t = rand(0.035, 0.16) + abs(l) * 0.08
                end = 1.0 - abs(l) * rand(0.057, 0.116)
                side = l * 0.345
                sc = rand(0.41, 0.67) if hero else 0.94
                b = w * sc
                top = rand(0.155, 0.305) if hero else 0.195
                height = rand(-0.16, 0.019) if hero else -0.27
                pts = [
                    (*point(t, side * 0.08, 0.01), b * 0.26, 0.12),
                    (*point(t * 0.55 + end * 0.45, side * 0.56, 0.04), b * 0.84, top),
                    (*point(t * 0.18 + end * 0.82, side * 0.81, 0.043), b * 0.69, top * 0.83),
                    (*point(end, side, height), 0.037, 0.033),
                ]
                F.tube(
                    pts,
                    0,
                    lambda t, a: shade(needles, 0.68 + t * 0.57 + 0.12 * cos(a * 2)),
                    6 if hero else 4,
                    ref=(cos(a), 0, -sin(a)),
                    curve=2 if hero else 1,
                )
                if hero or j % 4 != 0:
                    cap = choice(
                        [snow, "e1ebff", "d0defe", "f8f6ff"]
                        if hero
                        else ["879bd1", "617dab", "c8d7ef"]
                    )

                    def color(t, a):
                        return shade(cap, 0.67 + 0.29 * sin(a) + 0.105 * t)

                    s = [
                        (*point(t, side * 0.24, top * 0.83), b * 0.49, 0.081),
                        (
                            *point(t * 0.56 + end * 0.44, side * 0.51, top * 1.05),
                            b * 0.916,
                            top * 0.82,
                        ),
                        (
                            *point(t * 0.33 + end * 0.67, side * 0.82, 0.88 * top),
                            b * 0.728,
                            top * 0.71,
                        ),
                        (*point(end * 0.919, side, height * 0.54 + 0.145), b * 0.162, 0.072),
                    ]
                    F.tube(
                        s,
                        0,
                        color,
                        6 if hero else 4,
                        ref=(cos(a), 0, -sin(a)),
                        curve=2 if hero else 1,
                    )
            if hero:
                for b in range(8):
                    t = rand(0.56, 0.83)
                    off = rand(-0.56, 0.56)
                    side = off * 1.48
                    F.tube(
                        [
                            (*point(t - 0.28, off, 0.06), 0.18, 0.12),
                            (*point(t, off, -0.05), 0.165, 0.146),
                            (*point(min(0.999, t + 0.211), side, -0.298), 0.014, 0.018),
                        ],
                        0,
                        shade(needles, rand(0.76, 1.34)),
                        5,
                        ref=(cos(a), 0, -sin(a)),
                    )
    F.build("Yule" if hero else "Fir")


fir(True)
fir(False)
# Distant firs. Tattered snow line and alternately lit facets survive at a few pixels.
P = Clay()
P.tube([(0, 0, 0, 0.14), (0, 7.76, 0, 0.03)], 0, "263043", 5)
for j in range(6):
    a = j * 1.26
    r = 1.74 - 0.231 * j
    y = j * 1.14 + 1
    apex = P.pt((0, y + 1.94 - j * 0.047, 0), "708db9")
    for k in range(9):
        v = tau * k / 9 + a
        pt = lambda q, t, h: (t * r * cos(v + q), y + h, t * r * sin(v + q))
        i = P.pt(pt(0, 0.57, 0.43), "162b4d")
        u = P.pt(pt(0.34, rand(0.94, 1.19), rand(-0.38, -0.03)), "0b233c")
        l = P.pt(pt(tau / 9, 0.57, 0.43), "19314f")
        m = P.pt(pt(0.31, 0.83, 0.37), choice(["829aca", "4b668d", "314f71"]))
        P.face((apex, i, m, l), False)
        P.face((i, u, l, m), False)
P.build("Copse")

# Carved waystones with contrasting vertical tree rune.
R = Clay()
R.tube(
    [
        (0, -0.11, 0, 0.95, 0.74),
        (-0.02, 0.35, -0.06, 1.04, 0.79),
        (0.12, 1.61, 0.04, 0.71, 0.59),
        (0.21, 2.36, 0, 0.37, 0.35),
        (0.33, 2.5, -0.04, 0.22, 0.23),
    ],
    0,
    lambda f, a: shade("53536a", rand(0.64, 1.34) + f * 0.33),
    8,
    smooth=False,
)
R.ball((0.25, 2.43, 0), (0.49, 0.24, 0.416), snow, 9, 5, rot(0.16, "Z"), noise=0.11)
R.tube([(0.07, 0.59, 0.771), (0.07, 2.14, 0.47)], 0.042, ivory, 6)
for y in [1.16, 1.53, 1.93]:
    for side in [-1, 1]:
        R.tube(
            [(0.07, y, 0.892 - 0.19 * y), (0.07 + side * 0.337, y - 0.345, 0.902 - 0.18 * y)],
            0.041,
            ivory,
            6,
        )
R.build("Rune")
R = Clay()
R.ball((0, 0.12, 0), (0.92, 0.57, 0.78), "463f54", 10, 6, noise=0.19)
R.ball((-0.047, 0.538, -0.07), (0.845, 0.36, 0.72), snow, 11, 6, noise=0.133)
R.build("Snowstone")

# Split-rail fences and suspended oil lamps.
F = Clay()
F.box((0, 0.57, 0), (0.225, 1.29, 0.219), wood, 0.026, rot(0.062, "Z"))
F.ball((-0.03, 1.242, 0), (0.18, 0.115, 0.172), snow, 8, 5, noise=0.13)
F.build("Post")
F = Clay()
for h in [0.35, 0.803]:
    F.box((0, h, -0.016), (2.1, 0.138, 0.121), shade(oak, 0.83), 0.018)
    F.tube(
        [
            (-1.09, h + 0.053, 0, 0.05),
            (-0.6, h + 0.071, 0, 0.091),
            (0.44, h + 0.061, 0, 0.073),
            (1.086, h + 0.069, 0, 0.052),
        ],
        0,
        ice,
        6,
    )
F.build("Rail")
F = Clay()
F.box((0, 1.012, 0), (0.263, 2.322, 0.269), wood, 0.029)
F.beam((0, 1.59, 0), (0.743, 1.68, 0), 0.129, 0.14, oak)
F.beam((0, 1.21, 0), (0.463, 1.61, 0), 0.09, 0.072, bark)
F.ball((0, 2.141, 0), (0.193, 0.128, 0.196), snow, 9, 6, noise=0.094)
F.tube([(0, 1.67, 0, 0.091), (0.52, 1.764, 0, 0.112), (0.753, 1.73, 0, 0.053)], 0, snow, 8)
for t in [0.63, 1.59]:
    F.box((0, t, 0), (0.295, 0.09, 0.304), iron)
    F.ball((0, t, 0.158), 0.032, bronze, 6, 4)
for x in [.213,.388]:
    F.tube([(x,1.625,-.042),(x,1.646,.014),(x,1.569,.089),(x,1.469,.098)],
           .017,bronze,6)
    F.ball((x,1.468,.099),.022,brass,6,4)
F.torus((0.615, 1.531, 0), 0.061, 0.016, bronze, 9, 4)
for h in [0.97, 1.385]:
    F.box((0.615, h, 0), (0.314, 0.063, 0.313), bronze)
for x in [-0.123, 0.123]:
    for z in [-0.123, 0.123]:
        F.box((0.615 + x, 1.18, z), (0.026, 0.36, 0.023), wood)
F.tube([(0.615, 1.366, 0, 0.263), (0.615, 1.52, 0, 0.043)], 0, bronze, 4, smooth=False)
F.build("Hook")
F = Clay()
F.box((0.615, 1.18, 0), (0.229, 0.36, 0.221), "ffdd7d")
F.build("Flame")
# Hewn, growth-ringed pine with one dark knot.
W = Clay()
W.tube(
    [(0, 0, -0.54, 0.19), (0, 0, 0.01, 0.207), (0, 0, 0.57, 0.185)],
    0,
    lambda t, a: shade("a95522", 0.8 + rand(-0.27, 0.26)),
    10,
    smooth=False,
)
for k in range(10):
    a = tau * k / 10
    W.tube(
        [
            (0.194 * sin(a), 0.194 * cos(a), -0.41, 0.003),
            (0.211 * sin(a + 0.04), 0.211 * cos(a + 0.04), 0, 0.011),
            (0.19 * sin(a), 0.19 * cos(a), 0.5, 0.003),
        ],
        0,
        "633329",
        4,
    )
for i in [-1, 1]:
    z = 0.574 * i
    W.tube([(0, 0, z - 0.004), (0, 0, z + 0.004)], 0.169, "ffaf51", 12)
    for r in [0.058, 0.119]:
        W.torus((0.011, 0.007, z + i * 0.008), r, 0.006, "a25227", 12, 4)
    W.tube([(0.11, 0.136, z + i * 0.007, 0.01), (0.064, 0.063, z + i * 0.009, 0.002)], 0, bark, 4)
W.build("Log")

# Yard logs carry a few tufts of snow, removed once lifted.
for i in range(3):
    W.ball((.014,.192,rand(-.379,.336)),(.11,.039,.182),snow,7,3,noise=.156)
W.build("SnowLog")
M=Clay()
for z in [-.398,.401]:
    M.box((0,.012,z),(1.828,.149,.217),bark,.017)
    for k in [-1,1]:
        M.box((.887*k,.124,z),(.137,.346,.224),wood,.018)
        M.ball((.887*k,.292,z),(.113,.059,.149),snow,7,3)
        M.ball((.887*k,.149,z+.121),.027,bronze,6,4)
for j in range(22):
    x,z=rand(-1.169,1.194),rand(-.809,.883)
    M.box((x,.031,z),(rand(.071,.177),.027,.054),choice(["be7136","f1b865","c87b4e"]),.014,rot(rand(-3,3)))
M.build("WoodCradle")

# Exactly six harvestable clusters can be removed in stages. The branch,
# green leaves and resting snow stay in place throughout the campaign.
twigs=Clay()
fruit=Clay()
for j in range(6):
    F=Clay()
    for k in range(3):
        a=j*tau/6+k*.41
        r=rand(.607,.995) if k else rand(.265,.533)
        x,z=cos(a)*r,sin(a)*r
        y=rand(.812,1.231) if k else rand(1.133,1.619)
        twigs.tube([(x*.072,-.137,z*.072,.067),(x*.271,.37*y,z*.311,.056),
                    (x*.788,.738*y,z*.637,.037),(x,y,z,.018)],0,wood,6)
        for h in range(2):
            f=.538+.163*h
            sign=1 if h else -1
            x1=x*f-.233*sin(a)*sign
            z1=z*f+.197*cos(a)*sign
            y1=y*f+.236
            twigs.tube([(x*(f-.132),y*(f-.121),z*(f-.156),.038),
                        (x1,y1-.206,z1,.024),(x1+.037,y1,z1,.011)],0,bark,5)
            sprout(twigs,x1,y1-.147,z1,a+1.071*sign,rand(.173,.346),
                   choice(["143d32","31582f","384f16","235334"]))
            if h==0:
                sprout(twigs,x1,y1-.147,z1,a-.616*sign,.246,"3d6b25")
                if k==1:
                    twigs.ball((x1,y1-.074,z1),(.158,.064,.144),snow,7,3,noise=.141)
            size=rand(.077,.11)
            F.ball((x1+.038,y1,z1),size,choice(["d5181b","c41d15","fb3a1b"]),8,5)
            F.ball((x1+.091,y1+.054,z1+.047),.016,"ffd791",5,3)
        if k%2:
            sprout(twigs,x,y,z,a,.284,"467322")
            twigs.ball((x+.069,y+.072,z),(.174,.083,.141),snow,7,4,noise=.116)
        else:
            F.ball((x,y,z),.103,"ea3019",8,5)
            F.ball((x-.052,y+.057,z+.056),.021,"ffbc85",5,3)
    F.build("Berries"+str(j))
    offset=len(fruit.v)
    fruit.v.extend(F.v)
    fruit.c.extend(F.c)
    fruit.s.extend(F.s)
    for face in F.f:fruit.f.append([i+offset for i in face])
twigs.build("Twigs")
fruit.build("Fruit")
F = Clay()
for k in range(12):
    x = rand(-0.18, 0.18)
    z = rand(-0.18, 0.18)
    F.tube(
        [
            (x * 0.17, -0.045, z * 0.11, 0.017),
            (x * 0.55, 0.174, z * 0.44, 0.011),
            (x, rand(0.202, 0.41), z, 0.001),
        ],
        0,
        choice(["d79955", "8f5737", "a96431"]),
        4,
    )
F.build("Tuft")
export("grove")
