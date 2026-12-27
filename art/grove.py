import os, sys

sys.path.insert(0, os.path.dirname(__file__))
from carving import *
from math import hypot
from evergreen import sprig, canopy_bvh, sky_light, needle_paint

clean()


# Each loop pair carries a one-based bulb number and the light arriving
# from it. A different part of the string is live at each delivery.
def bough_light(mesh, tree):
    import json

    with open(os.path.join(work, "bulbs.json"), encoding="utf-8") as file:
        lights = [V((x, -z, y)) for x, y, z in json.load(file)]
    assert 0 < len(lights) <= 255
    hood = np.asarray(lights)
    packed = np.zeros((len(mesh.vertices), 4), dtype=np.float32)
    rays = 0
    for i, vertex in enumerate(mesh.vertices):
        # Cull by range before tracing. Bias the ray away from the source
        # vertex. The far endpoint is the glass surface, not its centre.
        p = vertex.co
        offsets = hood - p
        d2 = np.einsum("ij,ij->i", offsets, offsets)
        lit = []
        for k in np.flatnonzero(d2 < 1.44):
            delta = lights[k] - p
            distance = delta.length
            delta.normalize()
            incidence = max(0.0, vertex.normal.dot(delta))
            energy = (0.24 + 0.76 * incidence) * (1 - d2[k] / 1.44) ** 2 / (1 + 6.5 * d2[k])
            if energy < 0.006:
                continue
            if distance > 0.096:
                rays += 1
                if tree.ray_cast(p + delta * 0.012, delta, distance - 0.096)[0] is not None:
                    continue
            lit.append((energy, k + 1))
        # Two dominant visible sources capture the overlap along the cord.
        for j, (strength, number) in enumerate(sorted(lit, reverse=True)[:2]):
            packed[i, 2 * j : 2 * j + 2] = (number / 255.0, 1 - strength)
    # Blender flips the vertical UV axis on glTF export. Carry the pairs
    # as secondary UVs, including a zero-weight sentinel for an unlit point.
    packed[:, 1::2][packed[:, ::2] == 0.0] = 1.0
    for k in range(2):
        channel = mesh.uv_layers.new(name="Glass" + str(k))
        for loop in mesh.loops:
            channel.data[loop.index].uv = packed[loop.vertex_index, 2 * k : 2 * k + 2]
    print("Tree lighting", rays, "rays", np.count_nonzero(packed[:, 0]), "lit vertices")


def fir(hero):
    F = Clay()
    if hero:
        F.sprigs = {}
        F.shadow = Clay()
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
    # A shared tip coordinate lets the camera cut away complete sprigs
    # with their snow intact, without bending or slicing through needles.
    tips = [(0.5, 0.5)] * len(F.v)

    def mark_tip(x, y, z):
        scale = reach / (10 * hypot(x, z))
        tips.extend([(0.5 + x * scale, 0.5 + z * scale)] * (len(F.v) - len(tips)))

    # Overlapping fans of bent boughs. Rocking crests and the snow's ragged edge
    # are deliberately independent, so no two tiers read as stacked cones.
    tiers = 7 if hero else 8
    for k in range(tiers):
        count = 14 - k if hero else 8 - k // 2
        h = 2.71 + k * 0.752 if hero else 0.93 + k * 0.9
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
                    y + slope * max(0.0, 1 - t) ** 1.22 + dy,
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
                    [(x, y, z, u * 0.41, v * 0.56) for x, y, z, u, v in pts] if hero else pts,
                    0,
                    lambda t, a: shade(needles, 0.68 + t * 0.57 + 0.12 * cos(a * 2)),
                    4,
                    ref=(cos(a), 0, -sin(a)),
                    curve=1,
                    cap=not hero,
                    tip=hero,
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
                        [(x, y, z, u * 0.835, v * 0.927) for x, y, z, u, v in s] if hero else s,
                        0,
                        color,
                        6 if hero else 4,
                        ref=(cos(a), 0, -sin(a)),
                        curve=2 if hero else 1,
                        cap=not hero,
                        tip=hero,
                    )
                if hero:
                    # Each bare finger now supports a plume of shorter
                    # shoots. Their centerlines stay inside the existing
                    # loop of lights, with a feathery fringe just beyond it.
                    twig = random.Random(9329 + k * 1000 + j * 11 + l)
                    # Attachment, reach, side spread and droop along this finger.
                    shoots = [
                        (0.234, 0.652, 0.341, -0.21),
                        (0.357, 0.818, 0.292, -0.279),
                        (0.432, 0.932, 0.287, -0.221),
                        (0.589, 0.967, 0.336, -0.128),
                        (0.688, 1.047, 0.17, -0.094),
                        (0.713, 1.092, 0.063, -0.023),
                    ]
                    for index, (start, length, lateral, drop) in enumerate(shoots):
                        alt = -1 if index % 2 else 1
                        u = t + (end - t) * (start + twig.uniform(-0.042, 0.042))
                        v = min(1.084, end * (length + twig.uniform(-0.048, 0.046)))
                        attach = side * (0.09 + 0.87 * (u - t) / (end - t))
                        offset = side * (0.61 + 0.41 * v) + alt * lateral * twig.uniform(
                            0.752, 1.27
                        )
                        base = V(point(u, attach, 0.018))
                        outside = V(
                            point(v, offset, height + drop + twig.uniform(-0.119, 0.139))
                        )
                        width = min(0.319 * w, 0.409 * (outside - base).length) * twig.uniform(
                            0.76, 1.188
                        )
                        coat = shade(needles, twig.uniform(0.736, 1.56))
                        sprig(F, base, outside, width, twig.uniform(-1.21, 1.23), coat, twig)
                    # The outside forks bend back up through the snow.
                    for direction in [-1, 1]:
                        base = point(
                            t + (end - t) * twig.uniform(0.50, 0.77), side * 0.77, -0.045
                        )
                        fork = point(
                            min(1.096, end * twig.uniform(1.056, 1.127)),
                            side + direction * twig.uniform(0.116, 0.24),
                            height + twig.uniform(0.031, 0.216),
                        )
                        span = min(w * 0.29, (V(fork) - V(base)).length * 0.454)
                        sprig(
                            F,
                            base,
                            fork,
                            span,
                            direction * twig.uniform(0.47, 1.51),
                            shade(needles, twig.uniform(0.82, 1.39)),
                            twig,
                        )
                    mark_tip(*point(end, side, height))
            if hero:
                for b in range(8):
                    t = rand(0.56, 0.83)
                    off = rand(-0.56, 0.56)
                    side = off * 1.48
                    leafy = shade(needles, rand(0.76, 1.34))
                    twig = random.Random(1937 + k * 1900 + j * 13 + b)
                    for direction in [-1, 1]:
                        base = point(t - 0.273, off, 0.044)
                        end = point(
                            min(1.019, t + 0.164),
                            side + direction * 0.085,
                            -twig.uniform(0.276, 0.517),
                        )
                        sprig(
                            F,
                            base,
                            end,
                            min(0.331, w * 0.39),
                            direction * twig.uniform(0.29, 1.286),
                            leafy,
                            twig,
                        )
                    mark_tip(*point(t, side, 0))
    if hero:
        sky_light(F)
    mesh = F.build("Yule" if hero else "Fir").data
    if hero:
        needle_paint(F, mesh)
        uv = mesh.uv_layers.new(name="BoughTip")
        for loop in mesh.loops:
            uv.data[loop.index].uv = tips[loop.vertex_index]
        bough_light(mesh, canopy_bvh(F))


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
# Rolled brass rims, a vent under the finial and copper corner braces.
# Keep these in the same instance as the post and snow hood. The glass
# is the separate luminous insert used by every trail marker.
F.torus((.615,1.534,0),.056,.014,bronze,10,4)
for h, sign in [(.972,-1),(1.382,1)]:
    F.box((.615,h,0),(.318,.056,.314),bronze,.012)
    F.box((.615,h+.026*sign,0),(.333,.018,.329),brass,.006)
for x in [-.124,.124]:
    for z in [-.12,.12]:
        F.box((.615+x,1.18,z),(.025,.364,.025),bronze,.004)
        F.tube([(.615+x,1.262,z),(.615+x*.39,1.356,z)],.009,brass,4)
        F.tube([(.615+x,1.262,z),(.615+x,1.356,z*.39)],.009,brass,4)
F.tube([(.615,1.397,0,.236),(.615,1.424,0,.255),(.615,1.503,0,.061)],
       0,lambda t,a:mix("6e3321","d18643",t),8,smooth=False)
F.tube([(.615,1.498,0,.052),(.615,1.532,0,.047)],0,brass,8)
F.tube([(.615,.935,0,.107),(.615,.866,0,.031)],0,bronze,8)
F.ball((.615,.861,0),.039,brass,6,4)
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

# Timber Run. The three ends share the same cross-section so a bird's toes
# follow the bark when the body turns. In roost-local coordinates the first
# knot of each limb sits inside its spruce. Keep these in roostTrees order.
for i, (tx, tz) in enumerate([(-2.679, 4.134), (1.4, 4.545), (4.044, 3.016)]):
    G = Clay()
    d = 1 if tx > 0 else -1
    points = [
        (tx, -.132, tz, .229),
        (tx*.85, -.446, tz*.784, .201),
        (tx*.579+d*.12, -.687, tz*.52, .161),
        (tx*.417-d*.088, -.814, tz*.266, .132),
        (d*.771, -.558, .271, .097),
        (d*.361, -.447, .008, .082),
        (d*.223, -.445, 0, .076),
        (-d*.261, -.445, 0, .076),
        (-d*.534, -.424, .071, .067),
        (-d*.787, -.267, .154, .018),
    ]
    G.tube(points, 0, lambda t, a: shade(mix("3c2332", "784235", t), .93+.29*cos(5*a+t)), 9, curve=2)
    G.tube([(x, y+r*.847, z, r*1.067, r*.721) for x, y, z, r in points[:6]],
           0, lambda t,a: shade(snow, .789+.193*sin(a)), 8, curve=2, ref=(d*.873, 0, -.53))
    # Raised veins follow the grain as the limb narrows. Their knots and
    # torn ends show through the gaps left by the snow.
    for j in range(8):
        seam = []
        for k, (x, y, z, r) in enumerate(points[:6]):
            a = j*tau/8+.114*sin(i+k+.8*j)
            seam.append((x+r*.955*cos(a)*tz/5, y+r*.916*sin(a),
                         z-r*.955*cos(a)*tx/5, r*(.074+.036*sin(3*j+k))))
        G.tube(seam, 0, ["623629","402130","8d4730"][j%3], 5, curve=2)
    for k in [2, 3, 4, 8]:
        x, y, z, r = points[k]
        sign = d if (i+k)%2 else -d
        cut = 1 if k<4 else .69
        dx, dz = (.551*cut*sign, -.563*cut) if sign==d else (.674*cut*sign, .304*cut)
        twist = .184+.104*sin(k*2+i)
        G.tube([(x, y, z, r*.716),
                (x+dx*.616, y+twist*.325, z+dz*.51, r*.421),
                (x+dx, y+twist, z+dz, .018)], 0, oak, 6)
        G.tube([(x+dx*.51, y+twist*.264, z+dz*.411, r*.27),
                (x+dx*.817, y+twist*1.287, z+dz*.351, .009)], 0, wood, 5)
        G.ball((x+dx*.427, y+twist*.242+r*.57, z+dz*.343), (.181, .072, .077),
               snow, 8, 4, rot(-.713*sign), .147)
        if k == 8:
            continue
        for j in range(6):
            f = j/6
            u, v = x+dx*(.316+.54*f), z+dz*(.316+.54*f)
            a = d*(2.07*j+.13)
            G.tube([(u, y+twist*.32, v, .017),
                    (u+.081*sin(a), y-.081, v+.072*cos(a), .068),
                    (u+.117*sin(a+.91), y-.208, v+.132*cos(a+.91), .006)],
                   0, "20504b", 5)
            G.tube([(u, y+twist*.34, v, .044),
                    (u+.114*sin(a), y-.057, v+.101*cos(a), .095),
                    (u+.25*sin(a), y-.178-.117*sin(j), v+.22*cos(a), .004)], 0,
                   choice(["164142","1d343e","274541","133045"]), 5, smooth=False)
        for j in range(2):
            x += .078*sign
            G.tube([(x, y-.066, z, .039), (x+.016, y-.24-rand(.024,.191), z, .002)],
                   0, ice, 5, smooth=False)
    G.tube([(-d*.244,-.384,0,.026),(-d*.437,-.367,.028,.065),
            (-d*.614,-.332,.093,.012)],0,snow,7)
    G.build("CrowRoost"+str(i))


# Blue-black corvid, posed facing -Z. Each wing has its own wrist joint
# and fan of separated primary feathers. A darker underside keeps the
# silhouette readable when the primaries turn into the sky on an upstroke.
raven = "101024"
jet = "080915"
slate = "313963"
kingfisher = "255270"

def sheen(t,a):
    return shade(mix(raven, slate, .53+.376*cos(a*2.08+t*3.66)), .85+.222*cos(6*a+t))

G = Clay()
G.tube([(0,.163,-.23,.11,.127), (0,.053,-.166,.182,.197),
        (0,.007,-.028,.202,.213), (0,-.011,.13,.169,.156),
        (0,-.057,.285,.115,.088), (0,-.079,.364,.069,.026)],
       0,sheen,14,ref=(1,0,0),curve=2)
# Layered breast hackles and a sweep of glossy mantle feathers.
for j in range(11):
    a = (j-5)*.286
    x, z = .162*sin(a), -.123-.176*cos(a)
    G.tube([(x*.76,.132,z*.94,.031),
            (x,.019,z,.046),
            (x*.859,-.103-.029*cos(3*j),z+.072,.003)],
           0,lambda t,b:shade(choice([raven,"1e2847","131834"]),.89+.238*sin(b)),6)
for s in [-1,1]:
    G.tube([(.094*s,.087,.011,.059),(.124*s,.128,.131,.061),
            (.077*s,.033,.318,.008)],0,kingfisher,6)
G.build("CrowBody")

# Head pivot at the bend of the neck. Warm irises and highlights are on
# a separate unlit layer, as with the wolves' eye glints.
G, L = Clay(), Clay()
G.tube([(0,-.102,.043,.116,.118), (0,-.032,.012,.183,.178),
        (0,.055,.008,.178,.169),(0,.139,.016,.14,.122),(0,.176,.012,.046,.038)],
       0,lambda t,a:shade(mix(jet,"263d65",t),.79+.262*cos(a*4+t)),14,ref=(1,0,0),curve=2)
for s in [-1,1]:
    for j in range(3):
        G.tube([(.13*s,.037-j*.028,.019,.034),(.163*s,-j*.044,.064,.042),
                (.146*s,-j*.052,.164-j*.013,.004)],0,shade(slate,.91-.17*j),6)
    # The swept brow forms a sharp V above the eyes.
    G.tube([(.034*s,.038,-.168,.011),(.117*s,.077,-.144,.039),
            (.178*s,.103,-.054,.029),(.174*s,.094,.063,.006)],0,
           lambda t,a:shade("1b2041",1+.43*sin(a)),8,curve=2)
    G.ball((.119*s,.021,-.112),.058,jet,10,6)
    L.ball((.137*s,.021,-.136),.039,"f29829",10,6)
    L.ball((.147*s,.021,-.149),.028,"0c1024",9,6)
    L.ball((.151*s,.035,-.171),.011,"ffedba",7,4)
# Convex, sharply hooked bill and dark culmen ridge.
G.tube([(0,-.026,-.094,.084,.049),(0,-.023,-.166,.092,.053),
        (0,-.026,-.251,.062,.039),(0,-.043,-.33,.038,.024),
        (0,-.084,-.383,.006,.009)],0,
       lambda t,a:mix("111325","454360",max(0,-sin(a))*.879),9,ref=(1,0,0),curve=2)
for s in [-1,1]:
    G.ball((.065*s,-.005,-.198),(.009,.007,.022),jet,7,4,rot(.354*s))
    G.tube([(.077*s,-.048,-.111,.022),(.081*s,-.062,-.194,.011),
            (.032*s,-.062,-.324,.002)],0,"0c0d1b",6)
G.build("CrowHead")
L.build("CrowEyes")
G = Clay()
G.tube([(0,-.004,0,.079,.026),(0,-.019,-.094,.068,.035),
        (0,-.019,-.168,.038,.022),(0,-.005,-.221,.005,.007)],
       0,"1c1e33",9,ref=(1,0,0),curve=2)
G.tube([(0,.008,.006,.066,.019),(0,.014,-.082,.05,.016),
        (0,.005,-.163,.012,.006)],0,"c9383d",8,ref=(1,0,0))
G.tube([(0,.012,.008,.026),(0,.028,-.064,.017),(0,.018,-.122,.005)],0,"ff884f",6)
G.build("CrowJaw")

# Folded hocks and curled opposing claws. The bark is 0.076 m in radius,
# its center .445 m below the bird's origin. Toes straddle the bare patch.
G = Clay()
for s in [-1,1]:
    x = .097*s
    G.tube([(x,.036,0,.048),(x,-.073,.056,.037),
            (x,-.126,.074,.024),(x,-.217,-.013,.018)],0,"272a40",7)
    G.tube([(x,-.103,.062),(x,-.182,.022)],.021,"595570",7)
    G.ball((x,-.219,-.009),.027,"444155",8,4)
    for j in [-1,0,1,2]:
        sign = -1 if j!=2 else 1
        spread = j*.041 if j!=2 else .012*s
        G.tube([(x,-.214,-.009,.017),(x+spread*.674,-.226,sign*.036,.015),
                (x+spread,-.263,sign*.074,.012),(x+spread,-.31,sign*.081,.004)],0,
               lambda t,a:mix("5a5361","171422",t),6,curve=2)
G.build("CrowClaws")

G = Clay()
for j in range(-4,5):
    x = j*.035
    end = .455-.041*abs(j)**1.23
    G.tube([(x*.38,.01,0,.022,.009), (x*.68,-.025,.14,.049,.022),
            (x,-.031,end*.897,.038,.013),(x*1.02,-.047,end,.012,.007)],0,
           shade(["182043","201b39","151730"][j%3],1.09),6,ref=(1,0,0))
G.build("CrowTail")

def feather(g,x,z,u,v,y,w,paint):
    # Broad rounded vane with a narrower glint along the central shaft.
    def at(t):
        return x+(u-x)*t, y+.039*sin(pi*t)-.034*t, z+(v-z)*t
    g.tube([(*at(0),.018,w*.52),(*at(.333),.021,w),
            (*at(.734),.016,w*.817),(*at(.933),.011,w*.496),(*at(1),.005,w*.116)],
           0,lambda t,a:shade(mix(paint,jet,.52*t*t),.923+.189*cos(a)),6,ref=(0,1,0))
    g.tube([(*at(.17),.008),(*at(.44),.015),(*at(.794),.001)],
           0,shade(paint,1.71),4)

G = Clay()
G.tube([(-.041,0,0,.062,.107),(.066,.029,.023,.084,.134),
        (.201,.019,.065,.066,.111),(.331,.012,.007,.034,.068)],
       0,sheen,10,ref=(0,1,0),curve=2)
for j in range(6):
    f=j/5
    feather(G,.031+f*.271,.052,.063+f*.344,.292+.056*sin(f*pi),
            -.028-.021*f,.061,["14213e","24234a","193054"][j%3])
    feather(G,.033+f*.19,-.028,.106+f*.269,.156+.048*sin(f*pi),
            -.031-.004*f,.055,["25436b","2a345f","1f3858"][j%3])
G.build("CrowWing")
G = Clay()
for j in range(9):
    t=j/8
    # Longest three fingers are visibly separated in silhouette.
    u=.634+.071*sin(pi*t*1.52)-.406*t**1.65
    v=-.101+.528*t-.052*t*t
    feather(G,-.022+.043*sin(5*t),-.027+.155*t,u,v,.034-.056*t,.054,
            ["1c2852","19253f","312957"][j%3])
for j in range(6):
    t=j/5
    feather(G,-.054,-.046+t*.152,.293-.142*t,-.048+.264*t,.031-.046*t,.052,
            ["274565","232543","22365b"][j%3])
G.build("CrowFan")

export("grove")
