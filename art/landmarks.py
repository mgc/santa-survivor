"""The four winter trails, carved by hand in the units of game/terrain.ts."""
import os, sys

sys.path.insert(0, os.path.dirname(__file__))
from carving import *
from copper import copper_crown
from evergreen import sprig, sky_light, needle_paint
from water import water_atlas

clean()
granite = ["35425a", "535775", "696680", "333848", "5e6778", "51525e"]
birch = "e7dace"


def bark_color(t, a):
    return shade("744b37", .71 + .28 * sin(a * 6) + rand(-.11, .12) + t * .29)


def roots(M, x=0, z=0, r=1, steep=False, stump=False):
    for j in range(8):
        yaw = j * tau/8
        s, c = sin(yaw), cos(yaw)
        M.tube([
            (x+.19*s*r, (.357 if stump else 1.23)*r,z+.19*c*r,.134*r),
            (x+.48*s*r,(.238 if stump else .428)*r,z+.48*c*r,.159*r),
            (x+.784*s*r,(-.018 if steep else .102)*r,z+.784*c*r,.151*r),
            (x+1.226*s*r,(-.691 if steep else -.37)*r,z+1.226*c*r,.013*r),
        ], 0, bark_color,6)
        if j%2:
            M.ball((x+.642*s*r,(-.122 if steep else .061)*r,z+.642*c*r),
                   (.383*r,(.397 if steep else .214)*r,.348*r),snow,7,3,noise=.13)


# A branch bends under its snow load. The main stem, its two side
# branches and their fans of needles share the same bent centerline.
def limb(M, x, y, z, a, r, w, rise, seed, pine=False):
    starts = [(layer, len(layer.v)) for layer in (M, M.shadow)]
    rng = random.Random(713 + seed * 17)
    sweep = rng.uniform(-0.167, 0.154)
    lift = rng.uniform(-0.078, 0.176) + (0.144 if seed < 61 else 0.0)
    if pine:
        lift = rng.uniform(.014, .128)
    s, c = sin(a), cos(a)

    def pt(t, l, h=0):
        d = r * t
        side = w * l + sweep * d
        v = y + rise * max(0.0, 1 - t) ** 1.718 + lift * t**3 + h
        return V((x + d * s + side * c, v, z + d * c - side * s))

    wood = shade("594133", rng.uniform(0.6, 0.8))
    M.tube(
        [(*pt(0.014, 0), 0.058), (*pt(0.489, 0), 0.046), pt(0.862, 0, -0.05)],
        0,
        wood,
        3,
        ref=(c, 0, -s),
        cap=False,
        tip=True,
    )
    for j in [-1, 1, 0]:
        # The two side branches fork before the last third of the bough.
        length = rng.uniform(0.674, 0.925) if j else 1.0
        offset = j * rng.uniform(0.463, 0.712)
        base = rng.uniform(0.08, 0.241) if j else 0.027
        droop = rng.uniform(-0.269, -0.018)
        b = rng.uniform(-0.166, 0.164)

        def stem(t, shift=0, level=0):
            u = base + (length - base) * t
            l = offset * t * (1 + 0.35 * (1 - t)) + b * t * (1.0 - t) + shift
            return pt(u, l, t * t * droop + level)

        # A shaded ridge on the twig below each cushion.
        if j:
            p, q, e = stem(0), stem(0.46), stem(0.921)
            axis = V((c, 0.0, -s))
            n = len(M.v)
            for v in (p, q - 0.036 * axis, q + 0.036 * axis, e):
                M.pt(v, wood)
            M.face((n, n + 1, n + 2))
            M.face((n + 2, n + 1, n + 3))

        tint = rng.choice(["163246", "1b3846", "12313d", "1c3742", "183850"])
        if pine:
            tint = rng.choice(["204b4a", "344e47", "214457", "1b4947", "2c5350"])
        # Splay the sprays to the sides, then turn up the outer ends. A
        # second fan just under the cap hangs vertically below this one.
        count = 4 if not j or seed % 3 != 1 else 3
        for i in range(count):
            side = (j or 1) * (-1 if i == 1 or (not j and i == 3) else 1)
            t = [0.175, 0.336, 0.452, 0.574][i] + rng.uniform(-0.034, 0.043)
            tip = [0.598, 0.725, 0.94, 1.09][i] + rng.uniform(-0.08, 0.09)
            splay = side * [0.417, 0.259, 0.38, 0.187][i] * rng.uniform(0.753, 1.29)
            down = [-0.211, -0.289, -0.144, 0.032][i] + rng.uniform(-0.12, 0.11)
            origin = stem(t)
            end = stem(tip, splay, down)
            length2 = (end - origin).length
            spread = min(0.49 * w, 0.521 * length2) * rng.uniform(0.781, 1.13)
            roll = rng.uniform(-1.19, 1.192)
            sprig(M, origin, end, spread, roll, shade(tint, rng.uniform(0.829, 1.659)), rng)

        # Some sheltered outer shoots still carry last season's cones.
        if not j and seed % 5 == 1 and r > 1.45:
            cone = stem(0.762)
            M.tube(
                [
                    (*cone, 0.016),
                    (*(cone + V((0.011, -0.063, 0.0))), 0.049),
                    (*(cone + V((0.017, -0.14, 0.01))), 0.032),
                    cone + V((0.026, -0.182, 0.01)),
                ],
                0,
                lambda t, a: shade("82543a", 0.66 + 0.381 * sin(a + t * 3)),
                4,
                cap=False,
                tip=True,
            )

        if j and rng.random() < (0.076 if pine else 0.279):
            continue
        snow = rng.choice(["97aad5", "b9c8ea", "c9d7f8", "a6bae3", "adbde3"])
        load = rng.uniform(0.721, 1.16)
        extent = rng.uniform(0.681, 0.939)
        width = min(0.371, 0.437 * w) * rng.uniform(0.824, 1.171)
        if pine:
            width *= 1.33
            load *= 1.16
            extent = min(.98, extent + .074)
        height = load * rng.uniform(0.173, 0.241)
        lean = rng.uniform(-0.114, 0.078)
        # Keep the lip, shoulders and peak for a solid cast shadow.
        n = len(M.shadow.v)
        for v in (
            stem(0.016),
            stem(extent * 0.598, -width * 0.92 / w),
            stem(extent * 0.598, width * 0.93 / w),
            stem(extent, lean),
            stem(extent * 0.512, 0, height * 1.49),
        ):
            M.shadow.pt(v, snow)
        for p, q in ((0, 1), (1, 3), (3, 2), (2, 0)):
            M.shadow.face((n + p, n + q, n + 4))
        # Round the lower, heavy loads at eye level. A shorter third
        # ring turns the overhang down into the sprays. Higher, shorter
        # shoots retain a two-ring cap and the same simple sun wedge.
        low = y < 3.35 and r > 1.24
        sides = 4 if j else 5
        profiles = [(0.453, 1.075, 0.961), (0.859, 0.782, 1.0)]
        if low:
            if j:
                profiles = [(0.447, 1.087, 1.121), (0.864, 0.874, 0.98)]
            else:
                profiles = [(0.373, 1.05, 1.04), (0.726, 1.02, 1.19), (0.934, 0.623, 0.73)]
        v0 = M.pt(stem(0.004, 0.0, 0.099), shade(snow, 0.38))
        prev = None
        for fraction, u, k in profiles:
            t = fraction * extent
            lip = 0.54 * fraction**4 if low else 0
            center = stem(t, lean * t, (0.714 - lip) * height)
            along = (stem(t + 0.01) - stem(t - 0.01)).normalized()
            up = along.cross(V((c, 0.0, -s))).normalized()
            across = up.cross(along)
            ring = []
            for i in range(sides):
                theta = i * tau / sides + 0.19 + rng.uniform(-0.204, 0.21)
                edge = width * cos(theta) * u * rng.uniform(0.892, 1.17)
                dep = k * height * sin(theta) * rng.uniform(0.871, 1.19)
                v = center + edge * across + dep * up + along * r * rng.uniform(-0.053, 0.055)
                ring.append(M.pt(v, shade(snow, 0.734 + 0.237 * t + 0.326 * sin(theta))))
            if prev:
                M.join(prev, ring)
            else:
                for i in range(sides):
                    M.face((v0, ring[(i + 1) % sides], ring[i]))
            prev = ring
        end = M.pt(stem(extent, lean, -0.021 if low else 0.043), shade(snow, 0.773))
        for i in range(sides):
            M.face((prev[i], prev[(i + 1) % sides], end))
        if low and not j:
            # A final tuft of needles pushes out of the loaded tip. Give
            # it a small second shoot out of plane for the side view.
            for sign in (-1, 1):
                p = stem(extent * 0.72, lean + sign * 0.04, -0.043)
                q = stem(extent + 0.111, lean + sign * 0.172, -0.116 + sign * 0.082)
                sprig(M, p, q, 0.144, sign * 0.819, shade(tint, 1.82), rng)

    # The branch, its powder, hanging cones and the simplified shadow
    # all pivot at the same height on the trunk. Project onto its axis
    # so a wide fan bends with the wood supporting it. Clay stores -Z.
    for layer, first in starts:
        if not hasattr(layer, "wind"):
            layer.wind = {}
        for index in range(first, len(layer.v)):
            px, nz, _ = layer.v[index]
            reach = max(0, (px - x) * s - (nz + z) * c)
            flex = min(1, (reach / r) ** 1.6 * (r / 2.29) ** .78)
            layer.wind[index] = (.5 + s * .5, .5 + c * .5, flex, y + rise)


def crown(M, scale, first):
    x = z = 0
    M.sprigs = {}
    rng = random.Random(84217)
    for level in range(7):
        n = 8 - level // 2
        for j in range(n):
            r = scale * (2.253 - 0.261 * level) * rng.uniform(0.722, 1.146)
            y = (first + level * 0.873 + rng.uniform(-0.266, 0.263)) * scale
            slope = scale * (1.278 - 0.021 * level)
            angle = (j + rng.uniform(-0.184, 0.181)) * tau / n + level * 1.42
            limb(M, x, y, z, angle, r * 0.991, r * 3.95 / n, slope, j + 61 * level)

    # An upright leader and a collar of shorter shoots. The last
    # bough sits just below the tuft of needles at the very top.
    top = (first + 6.502) * scale
    M.tube(
        [
            (x, top - 1.02 * scale, z, 0.141 * scale),
            (x, top + 0.009 * scale, z, 0.103 * scale),
            (x, top + 0.289 * scale, z),
        ],
        0,
        ice,
        6,
        tip=True,
    )
    for i in range(17):
        angle = 2.4 * i
        radial = (0.055 + i * 0.023) * scale
        low = top - (0.123 + i * 0.023) * scale
        rise = (0.557 - i * 0.031) * scale
        start = (x, low, z)
        end = (x + radial * sin(angle), low + rise, z + radial * cos(angle))
        sprig(M, start, end, 0.151 * scale, rng.uniform(-1.25, 1.25), "25405d", rng)


def evergreen(M, name):
    sky_light(M)
    for layer in (M, M.shadow):
        mesh = layer.build(name + ("Shadow" if layer is M.shadow else "")).data
        if layer is M:
            needle_paint(M, mesh)
        # The gate and collectible boughs have fixed supports. On free
        # trees, interpolate along the same vertical span as the trunk.
        span = {"BlueSpruce": (1.474, 7.749), "WhitePine": (1.55, 8.2),
                "FlagFir": (1.38, 6.546),
                "MarkedPine": (2.777, 12.362)}.get(name)
        # Two temporary UV sets become one normalized four-byte _WIND
        # in pack.mjs. Blender inverts the second component on export.
        axis = mesh.uv_layers.new(name="Axis")
        bend = mesh.uv_layers.new(name="Flex")
        for loop in mesh.loops:
            i = loop.vertex_index
            u, v, flex, y = layer.wind.get(i, (.5, .5, 0, layer.v[i][2]))
            sway = max(0, min(1, (y - span[0]) / (span[1] - span[0]))) if span else 0
            axis.data[loop.index].uv = (u, 1 - v)
            bend.data[loop.index].uv = (flex, 1 - sway)


M = Clay()
bole = [(0, -0.272, 0, 0.446), (0, 1.474, 0, 0.274), (0, 7.749, 0, 0.083)]
M.tube(bole, 0, lambda t, a: shade(bark_color(t, a), 0.801), 9)
roots(M, r=0.826)
M.shadow = Clay()
M.shadow.tube(bole, 0, bark_color, 10)
crown(M, 1, 1.678)
evergreen(M, "BlueSpruce")


# Clinging growth follows the sloping contour. A thin blanket of powder
# droops in the spaces between the longer tips of winter moss.
def lichen(M, x,y,z,w,a=0, powder=True):
    mat=rot(a,"Z")
    for j in range(8):
        f=j/7
        r=w*rand(.063,.183)
        u=V((x,y,z))+mat@V(((f-.5)*w,rand(-.063,.084)*w,.029*w))
        M.ball(u,(r,rand(1.21,1.76)*r,rand(.59,.974)*r),
               lambda t,k:mix(choice(["1f3529","28382c","393728"]),
                               choice(["927c28","707a32","608434"]),t),
               5,3,mat,.144)
    if powder:
        v=V((x,y,z))+mat@V((0,.124*w,0))
        M.ball(v,(.553*w,.139*w,.218*w),lambda t,q:shade(snow,.71+.33*t),8,4,mat,.151)


def furrow(M, points, number):
    # Taper each bark strip independently; widen at the buttress and
    # expose the lighter, split edges of old wood at the top.
    for j in range(number):
        a=tau*j/number
        wood_tone=choice(["532923","71412b","472534","6a4233","855136"])
        seam=[]
        for i,(x,y,z,w) in enumerate(points):
            b=a+.132*sin(.972*i+j)+rand(-.036,.05)
            r=w*rand(.947,.989)
            seam.append((x+r*sin(b),y,z+r*cos(b),rand(.096,.167)*w,rand(.039,.093)*w))
        M.tube(seam,0,lambda t,k:shade(wood_tone,.787+.377*t+.497*max(0,cos(k))),
               5,ref=(cos(a),0,-sin(a)),curve=2)
        for i in range(1,len(points)-1,2):
            x,y,z,r,h=seam[i]
            u,v,q,w,t=seam[i+1]
            M.tube([(x,y,z,.013),(x*.661+u*.339+h*sin(a),y*.673+v*.327,
                    z*.661+q*.339+h*cos(a),r*.39),(u,v,q,.007)],0,
                   choice([bark,wood,oak]),4)


# Compact evergreens beside the wayfinding posts. The narrower skirts
# start close to the snow and leave the sign boards visible above them.
M = Clay()
bole = [(0, -0.397, 0, 0.442), (0, 1.38, 0, 0.311), (0, 6.546, 0, 0.081)]
M.tube(bole, 0, bark_color, 8)
roots(M, r=0.837)
M.shadow = Clay()
M.shadow.tube(bole, 0, bark, 5)
start = [(tree, len(tree.v)) for tree in [M, M.shadow]]
crown(M, 0.891, 1.174)
for tree, first in start:
    for i in range(first, len(tree.v)):
        x, z, y = tree.v[i]
        width = 0.772 - 0.156 * min(1, max(0, y - 1.433))
        tree.v[i] = (x * width, z * width, y)
evergreen(M, "FlagFir")


# Timber pines stand clear up to the first living bough. Use only the
# natural grain of the trunk, including at close axe-swinging distance.
bole = [
    (0, -0.477, 0, 0.773),
    (0, 1.131, 0, 0.578),
    (0, 2.777, 0, 0.485),
    (0, 12.362, 0, 0.058),
]
M = Clay()
roots(M, r=1.22, steep=True)
M.tube(bole, 0, bark_color, 15)
for j in range(12):
    a = tau * j / 12
    s, c = sin(a), cos(a)
    M.tube(
        [
            (0.681 * s, 0.015, 0.681 * c, 0.044),
            (0.561 * s, 1.217, 0.561 * c, 0.033),
            (0.521 * s, 1.938, 0.494 * c, 0.043),
            (0.433 * s, 3.547, 0.428 * c, 0.013),
        ],
        0,
        choice([wood, bark]),
        5,
    )
furrow(M, bole[:3] + [(0, 4.716, 0, 0.401), (0, 6.245, 0, 0.293)], 11)
for j in range(8):
    a = j * 2.421
    v = 0.862 if j % 2 else 0.741
    x, z = v * cos(a), v * sin(a)
    M.ball((x, -0.231, z), (0.396, 0.276, 0.412), "a0acd2", 6, 4, noise=0.122)
    M.ball((x, -0.181, z), (0.381, 0.357, 0.434), snow, 6, 4, noise=0.144)
for j in range(6):
    a = j * 2.381
    M.ball(
        (0.956 * cos(a), -0.313, 0.956 * sin(a)), (0.349, 0.376, 0.336), snow, 7, 4, noise=0.144
    )
M.shadow = Clay()
M.shadow.tube(bole, 0, bark_color, 8)
crown(M, 1.112, 5.016)
evergreen(M, "MarkedPine")

M=Clay()
roots(M,steep=True,stump=True)
M.tube([(0,-.531,0,.711),(0,.491,0,.568)],0,bark_color,13)
M.tube([(0,.48,0),(0,.528,0)],.489,"e69d53",13)
for r in [.074,.197,.251,.365,.412]:
    M.torus((.027,.529,-.013),r,.012,"884820",15,4,rot(pi/2,"X"))
for i in range(7):
    # Leave a few fresh splinters on the cut surface.
    a,r=rand(0,tau),rand(.31,.418)
    M.box((r*cos(a),.536,r*sin(a)),(.094,.023,.021),ivory,.005,rot(rand(0,6)))
M.build("CutStump")

# A disused logging path passes under two bent trunks. Their upper limbs
# have grown into one another, with a smaller living arch underneath.
M=Clay()
spruce = Clay()
spruce.shadow = Clay()
spruce.sprigs = {}
for sign in [-1,1]:
    with turn([M,spruce,spruce.shadow],3.46*sign,0,0):
        roots(M,r=1.856)
        points=[
            (0,-.476,0,1.06),(.132*sign,.57,.013,.916),(.282*sign,1.524,-.051,.826),
            (.147*sign,2.646,-.098,.758),(-.487*sign,3.802,-.061,.663),
            (-.636*sign,4.544,.013,.534),(-1.116*sign,5.378,.071,.54),
            (-2.61*sign,6.166,.116*sign,.396),(-3.496*sign,6.739,.224*sign,.32),
            (-4.082*sign,7.498,.314*sign,.185),(-4.638*sign,7.845,.193*sign,.047)
        ]
        M.tube(points,0,bark_color,14,curve=3)
        furrow(M,points,17)
        # Splintered, knotty lower cord.
        M.tube([(-.111*sign,3.056,.004,.299),(-1.03*sign,4.927,.362,.391),
                (-1.866*sign,5.399,.17,.251),(-2.637*sign,5.926,-.127,.208),
                (-3.577*sign,6.129,-.18,.132),(-4.581*sign,6.013,-.379,.045)],0,
               bark_color,7,curve=3)
        M.tube([(x+sign*w*.355,y+.879*w,z,w*.931,w*.461) for x,y,z,w in points[4:]],
               0,lambda t,q:shade(snow,.839+.203*sin(q)),9,ref=(0,0,1),curve=3)
        for x,y,z,w in points[1:-1]:
            for side in [-1,1]:
                a=-sign*rand(.483,1.112)
                lichen(M,x+sign*.318*w,y+.443*w,z+side*w*.817,w*1.431,a)
                if w>.464:
                    k=side*w
                    M.ball((x+.321*sign*w,y+.671*w,z+.662*k),
                           (.86*w,.33*w,.641*w),snow,9,5,rot(a,"Z"),.212)
        for j in range(6):
            a = (0.424 + 0.427 * j) * sign
            limb(
                spruce,
                0.416 * sign,
                rand(1.241, 2.951),
                0,
                a,
                rand(1.063, 2.007),
                0.627,
                1.241,
                random.randrange(65536),
            )
        for j in range(4):
            a = (0.444 + j * 0.656) * sign
            limb(
                spruce,
                -0.988 * sign,
                4.184 + rand(-0.181, 0.512),
                0,
                a,
                1.847,
                0.821,
                1.134,
                random.randrange(65536),
            )
        for j in range(4):
            a = (0.151 + j * 1.093) * sign
            limb(
                spruce,
                -3.711 * sign,
                6.812 + rand(-0.128, 0.611),
                0.15 * sign,
                a,
                1.128,
                0.43,
                0.611,
                random.randrange(65536),
            )
        for x,y,z,w in points[4:8]:
            for j in range(3):
                rise=rand(.177,.694)
                u=x+sign*w*(.376*j-.212)
                v=z-.951*w
                M.tube([(u,y+.399*w,v,.055),(u,y+.208*w,v,.051),(u,y-rise,v-.016,.002)],
                       0,lambda t,a:mix("529bbb","daf4ff",t),5)
        for j in range(5):
            a=.629+j*.572
            x,z=sin(a)*sign,cos(a)
            M.ball((x,.12,z),(.453,.393,.524),"3a4842",9,4,noise=.215)
            M.ball((x,.342,z),(.563,.298,.527),snow,9,4,noise=.153)
        for k in range(2):
            M.torus((.216*sign,1.228+.097*k,-.067),.873,.049,"a24929",16,5,
                    rot(.047*sign,"Z")@rot(pi/2,"X"))
M.build("SpruceGate")
evergreen(spruce,"ArchSprays")

# The bridge has masonry rings following the same parabola as bridgeRise().
M=Clay()
def curve(x):
    return 1.27*max(0,1-(x/5)**2)
def angle(x):
    return rot(math.atan(-2*1.27*x/25),"Z")
for i in range(-12,13):
    x=i*.4
    y=curve(x)
    h=.416+.832*(x/5)**2
    M.box((x,y-h*.5-.045,0),(.429,h,5.147),choice(granite),.027,angle(x))
    M.box((x,y-.04,0),(.445,.103,5.174),snow,.027,angle(x))
    for sign in [-1,1]:
        z=2.448*sign
        M.box((x,y-h+.112,z),(.422,.256,.479),choice(["7c7884","9e9481","70616a"]),.029,angle(x))
        for k in range(2):
            M.box((x,y+.144+.247*k,z),(.422,.238,.473),choice(granite),.032,angle(x))
        M.box((x,y+.618,z),(.436,.152,.554),choice(["797483","878277","716d7b"]),.024,angle(x))
        if i%4==2:
            M.ball((x+.146,y+.388,z+.231*sign),(.097,.21,.123),
                   choice(["486032","6d7036","7a782c"]),7,4,noise=.167)
        M.ball((x,y+.706+.032*sin(.817*i),z),(.369,rand(.103,.166),.362),snow,7,4,angle(x),.131)
        M.ball((x,y+.503,z+.26*sign),(.138,.094,.058),choice(["52612c","7d9036","4e5a32"]),
               6,4,noise=.16)
        if i%3==0:
            M.tube([(x,y-h+.014,z+.267*sign,.046),
                    (x,y-h-rand(.176,.423),z+.267*sign,.002)],0,ice,6)
        # Dark green joints follow both the inner and the outer face.
        # The projecting stone at each abutment rests against the bank.
        step=math.atan(-2*1.27*x/25)
        if i%3!=0:
            lichen(M,x,y+.489,z+.251*sign,rand(.221,.533),step,False)
        if i%4 in [1,2]:
            lichen(M,x+.076,y+.517,z-.237*sign,rand(.217,.347),step,False)
        if i%2:
            M.ball((x+.093,y+.674,z-.123*sign),(.274,.143,.291),snow,8,4,angle(x),.178)
        if i%3!=1:
            a=x+.071
            M.tube([(a-.071,y+.407,z+.243*sign,.007),(a,y+.246,z+.245*sign,.013),
                    (a-.064,y+.159,z+.244*sign,.006)],0,"332d3c",4)
        if abs(i)>9:
            M.box((x,y-h*.49,z+.082*sign),(.46,h+.516,.627),choice(granite),.047,angle(x))
            lichen(M,x,y-.149,z+.418*sign,.494,step)
        if i%4==1:
            for j in range(3):
                u=x+.112*j
                v=y-h+step*.111*j
                q=z+.191*sign
                h1=rand(.117,.421)
                M.tube([(u,v,q,.067),(u,v-.066,q,.041),(u,v-h1,q,.002)],0,
                       lambda t,a:mix("578fb1","deefff",t),5)

# Undisturbed snow gathers along the railings. The middle is compressed
# and scoured darker by runners.
rows=[]
for i in range(57):
    x=(i-28)*5/28
    row=[]
    for j in range(-14,15):
        z=j*2.277/14
        dist=abs(z)
        k=max(0,(dist-1.63)*1.41)
        h=curve(x)+.029+.137*k*k+rand(-.007,.007)
        col=.791+rand(-.131,.139)+k*.391
        if j in [-4,4]: col*=.788
        if dist>2.01: col*=.41
        if dist>2.21: col*=.371
        row.append(((x,h,z),shade(snow,col)))
    rows.append(row)
M.grid(rows)
# Roll the snow over the end stones into the compressed trail.
for sign in [-1,1]:
    rows=[]
    for i in range(6):
        row=[]
        x=(4.738+i*.169)*sign
        for j in range(-12,13):
            z=j*.179
            y=curve(x)+.018-.022*max(0,i-2)+rand(-.012,.017)
            if abs(j)>9: y+=(abs(j)-9)**2*.011
            row.append(((x,y,z),shade(snow,rand(.661,.949))))
        rows.append(row)
    M.grid(rows,flip=sign<0)
M.build("HollowBridge")

# Elliptical slabs sit down in the water. Uneven ledges keep the otherwise
# straight edges of the crossing from reading as a rectangular trough.
M=Clay()
M.ball((0,-.211,0),(1.112,.873,.926),lambda t,a:shade(choice(granite),.62+.65*t),10,6,noise=.121)
M.ball((.097,.546,.012),(.992,.374,.858),lambda t,a:shade(snow,.65+.44*t),10,6,noise=.096)
for _ in range(8):
    x,z=rand(-.521,.699),rand(-.689,.631)
    y=.469-.11*(x*x+z*z)
    M.ball((x,y,z),(.298,.191,.294),choice(["455d28","294634","677239"]),7,4,noise=.244)
    M.ball((x,y+.091,z),(.274,.113,.31),snow,6,3,noise=.131)
M.build("FrostBank")
M=Clay()
M.tube([(0,-.116,0,.841,.631),(.026,.014,.036,1.16,.842),
        (.017,.047,.026,1.057,.772)],0,lambda t,a:mix("6294cc","d4e4ff",t),10,smooth=False)
M.ball((-.053,.052,.025),(.833,.048,.557),snow,9,4,noise=.196)
M.build("PoolIce")

# Arrow boards fitted above a return lamp. The inset is painted with the
# local trail name on both sides at load time.
M=Clay()
poly=[(-.224,-.236),(1.519,-.236),(1.819,0),(1.496,.243),(-.223,.243)]
for z in [-.09,.09]:
    side=[M.pt((x,y,z),shade("75432b",.89+y)) for x,y in poly]
    if z<0:
        prev=side
        M.face(side[::-1],False)
    else:
        M.join(prev,side,False)
        M.face(side,False)
    for sign in [-1,1]:
        M.beam((-.207,.207*sign,z),(1.449,.207*sign,z),.035,.023,"ad6b37")
        M.tube([(1.447,.209*sign,z),(1.766,0,z)],.018,brass,4)
    for x in [-.131,1.472]:
        M.ball((x,0,z),.038,brass,6,4)
M.tube([(-.188,.277,0,.043),(.418,.261,0,.091),(.937,.283,0,.104),(1.48,.261,0,.045),
        (1.756,.071,0,.017)],0,snow,7)
M.build("ArrowBoard")


def blade(M,x,y,z,width,reach,h,angle,colour,low=False):
    dx,dz=cos(angle),sin(angle)
    rows=[]
    bend=rand(-.28,.238)*reach
    for f,rise,w,v in [(0,0,.757,.473),(.227,.541,1,.686),(.621,.953,.672,1),(1,.863 if low else 1.117,.034,1.37)]:
        t=f*reach
        v1=sin(f*pi)*bend
        p=x+t*dx+v1*dz
        q=z+t*dz-v1*dx
        rows.append([((p+l*width*w*dz,y+h*rise,q-l*width*w*dx),
                      shade(colour,v*(.846 if l<0 else 1.145))) for l in [-1,1]])
    M.grid(rows)


# Winter rushes. Bent blades separate and cross over the last intact
# cattails, which bend more noticeably under their small caps of snow.
M=Clay()
for i in range(4):
    x,z=rand(-.676,.729),rand(-.204,.214)
    h=rand(.587,1.141)
    u,v=rand(-.279,.262),rand(-.178,.179)
    M.tube([(x,-.14,z,.021),(x+u*.279,h*.48,z+v*.276,.016),
            (x+u,h,z+v,.012)],0,lambda t,a:mix("574031","bb883f",t),4)
    M.tube([(x+u*.648,h*.759,z+v*.649,.031),(x+u*.684,h*.786,z+v*.678,.049),
            (x+u*.976,h*.976,z+v*.976,.046),(x+u,h,z+v,.027)],0,
           lambda t,a:mix("512d25","874931",t),5)
    if i%2:
        M.ball((x+u,h,z+v),(.063,.029,.057),snow,5,3)
for j in range(22):
    x,z=rand(-.784,.817),rand(-.23,.231)
    blade(M,x,-.161,z,rand(.017,.044),rand(.142,.568),rand(.422,.866),rand(0,tau),
          choice(["946b32","c48f42","514832","68442a","887334"]),j%4==0)
M.build("Reeds")

M=Clay()
for j in range(2):
    x=(-.239 if j else .326)
    colors=[birch,"ede0cb","c5b9bd","ffedd1"]
    # A pair of low, splayed silver stems rather than the long straight
    # bole of a timber pine. Keep the orchard's overhead berry sprays.
    points=[(x,-.274,0,.203),(x*1.487,1.046,.071,.179),
            (x*2.372,2.414,-.153,.144),(x*2.551,4.517,.135,.097),
            (x*3.817,5.496,.194,.026)]
    M.tube(points,0,lambda t,a:choice(colors),9,curve=2)
    trunk=path(points,8)
    for k in range(1,len(trunk)-1):
        x1,y,z,w=trunk[k]
        a=rand(0,tau)
        c,s=cos(a),sin(a)
        if k%2:
            M.ball((x1+.84*w*s,y,z+.831*w*c),(.783*w,rand(.024,.054),w*.261),bark,6,4,rot(a))
            M.ball((x1+.876*w*s,y+.066,z+.845*w*c),(.911*w,.028,w*.319),
                   choice(["e4ddcd","d2bb9f","968a8e"]),6,3,rot(a))
            M.tube([(x1+w*s,y-.049,z+w*c,.041),
                    (x1+w*s+.109*c,y-.087,z+w*c-.107*s,.009)],0,"685558",4)
        if k<11 or k%3!=1:continue
        r=rand(1.126,2.65)*max(.25,1.38-k*.033)
        branches=[(x1,y,z,.097),(x1+r*.394*c,y+.523,z+r*.394*s,.073),
                  (x1+r*.751*c,y+.78,z+r*.751*s,.035),(x1+r*c,y+1.417,z+r*s,.008)]
        M.tube(branches,0,birch,6,curve=2)
        M.tube([(u,v+w,q,.86*w) for u,v,q,w in branches],0,snow,5)
        u,v,q,w=branches[2]
        for k1 in [-1,1]:
            M.tube([(u,v,q,.022),(u+.396*c,v+.415,q+.437*s+k1*.248,.011),
                    (u+.571*c,v+.93,q+.419*s+k1*.393,.003)],0,wood,4)
            if k1*j!=0:
                M.ball((u+.412*c,v+.52,q+.479*s+k1*.261),.079,red,6,4)
                for j1 in range(2):
                    x2=u+.392*c
                    y2=v+.412
                    z2=q+.437*s+k1*.227
                    M.tube([(x2,y2,z2,.017),
                            (x2+.381*s,y2+.26*j1+.064,z2-.24*c,.008)],0,"8f5039",4)
                    M.ball((x2+.34*s,y2+.244*j1+.059,z2-.212*c),.058,red,5,3)
M.build("BirchPair")

# Holly's bent old apple tree extends over the optional high cone.
M=Clay()
roots(M,r=1.179)
points=[(0,-.372,0,.832),(-.042,.936,.076,.619),(.348,2.287,-.124,.532),(.166,3.341,0,.452),
        (-.661,4.165,.224,.306),(-1.844,4.413,.424,.216),(-2.84,4.622,.253,.074)]
M.tube(points,0,bark_color,12,curve=4)
for j in range(12):
    a=tau*j/12
    M.tube([(x+w*sin(a),y,z+w*cos(a),w*.154) for x,y,z,w in points],
           0,choice([oak,bark,wood]),5,curve=3)
M.tube([(x,y+w*.838,z,w*.636) for x,y,z,w in points[3:]],0,snow,7,curve=4)
for i in range(19):
    x,y,z,w=choice(points[1:-1])
    a=rand(0,tau)
    x,z=x+.889*w*sin(a),z+.846*w*cos(a)
    M.ball((x,y,z),(.176,.219,.168),choice(["53672b","637c36","475125"]),
            6,4,noise=.187)
    M.ball((x,y+.129,z),(.148,.103,.13),snow,6,3,noise=.16)
for y,x in [(1.119,.354),(1.347,.474),(1.801,.582),(1.877,.841)]:
    M.ball((x,y,.531),(.214,.084,.181),"a76838",8,4)
    M.ball((x,y+.073,.531),(.191,.051,.158),"f5c477",8,4)
for i in range(7):
    a=i*.983+.6
    h=rand(2.51,3.59)
    x,z=cos(a),sin(a)
    p=[(.223,h,0,.206),(x*.889,h+1.16,z*.837,.168),(x*1.894,h+1.521,z*1.761,.123),
       (x*2.16,h+2.14,z*2.348,.083),(x*3.12,h+2.176,z*2.794,.016)]
    M.tube(p,0,bark_color,7,curve=3)
    M.tube([(a,b+w,c,w*.97) for a,b,c,w in p],0,snow,7,curve=3)
    for u,v,t,w in p[1:]:
        k=rand(-1.19,1.157)
        M.tube([(u,v,t,w*.68),(u+.267,v+.419,t+k*.563,.041),
                (u+.234,v+1.17,t+k,.01)],0,wood,5,curve=2)
        M.ball((u+.215,v+.291,t+k*.447),(.126,.139,.128),choice(["f13919","d92014"]),8,5)
        M.ball((u+.192,v+.412,t+k*.453),(.085,.047,.084),snow,7,3)
        for sign in [-1,1]:
            root=(u+.161,v+.474,t+k*.612)
            xx=u+sign*rand(.289,.589)
            yy=v+rand(.527,.729)
            zz=t+k*.71+sign*.151
            M.tube([(*root,.042),(xx-.133*sign,yy-.131,zz-.041,.029),
                    (xx,yy,zz,.022),(xx+.273*sign,yy+.361,zz+.116,.008)],0,
                   choice(["603224","915135","62372a"]),5)
            M.tube([(xx,yy,zz,.019),(xx+.061*sign,yy-.166,zz,.015)],0,oak,4)
            M.ball((xx+.061*sign,yy-.263,zz),(.127,.149,.133),
                   lambda f,a:mix("9b121d","f14327",f),8,5)
            M.ball((xx+.039*sign,yy-.198,zz+.097),(.029,.037,.026),"ffd58b",5,3)
            if sign<0:
                blade(M,xx,yy,zz,.081,.273,.116,k,"779038",True)
                M.tube([(*root,.053),(xx-.131*sign,yy-.043,zz-.053,.078),
                        (xx+.136*sign,yy+.161,zz+.053,.023)],0,snow,6)
# Holly Hollow. Bark ribs twist around the leaning apple tree, splitting
# into little mossy shelves at the old pruning wounds.
furrow(M,points,14)
for i,(x,y,z,w) in enumerate(points[1:-1]):
    for sign in [-1,1]:
        vx=x+sin(i*1.272)*w*.541
        vz=z+w*.921*sign
        lichen(M,vx,y+.156,vz,.677*w+.241,i*.491)
        lichen(M,x-.311*w,y+.657*w,z+.868*sign*w,.367*w+.172,i*.414+.07,False)
for j in range(9):
    a=j*2.41
    x,z=.972*cos(a),.996*sin(a)
    M.ball((x,.119,z),(.417,.341,.373),"405131",7,4,noise=.189)
    M.ball((x-.069,.271,z),(.463,.261,.441),snow,8,4,noise=.171)
for f in range(12):
    u=f/11
    x,y,z=.14-2.831*u,3.862+.912*u+.184*sin(u*3.29),.049+.461*sin(u*2.51)
    lichen(M,x,y,z+.213,.542,-.568+.526*u)
for x,y,z in [(-.418,1.641,.403),(-.376,1.22,.461),(-.434,1.423,.516),(-.604,.731,.369)]:
    w=rand(.162,.246)
    M.ball((x,y,z),(w,.073,.194),"9f632e",8,4,noise=.134)
    M.ball((x,y+.054,z),(w*.883,.051,.159),"e1b571",8,4,noise=.163)
for j in range(15):
    a=j*2.391
    d=rand(.138,.669)
    x,z=-2.139+d*cos(a),.347+d*sin(a)
    y=rand(3.512,4.027)
    M.tube([(-2.138,4.492,.348,.021),(.441*x-1.191,4.198,.429*z+.2,.017),
            (x,y,z,.011)],0,"627131",5)
    for k in [-1,1]:
        M.ball((x+k*.053,y+.071,z),(.099,.278,.091),
               choice(["43632e","68792e","95a23e"]),7,4,
               rot(a)@rot(.56*k,"Z"))
    M.ball((x,y-.086,z),(.071,.079,.072),"fff0c1",7,4)
M.build("HollyTree")

# Split Crown quarry. The scaffold rises around a hand-cranked drum.
M=Clay()
for x in [-1.127,1.127]:
    for z in [-.933,.933]:
        M.box((x,-.391,z),(.542,2.072,.561),wood,.039)
        M.box((x,.521,z),(.588,.081,.597),iron)
for i in range(10):
    M.box((0,.617,-1.246+i*.277),(3.447,.172,.269),shade(oak,rand(.71,1.142)),.016)
for x in [-1.098,1.098]:
    M.beam((x,.379,-1.454),(x,.379,1.47),.257,.306,bark,.022)
    for sign in [-1,1]:
        M.beam((x,-.238,-.962*sign),(x,.526,.143*sign),.153,.136,oak,.026)
        M.ball((x,.749,1.227*sign),(.451,.118,.137),snow,8,4,noise=.148)
for k in range(3):
    M.box((0,.463-k*.29,1.647+k*.273),(1.691,.219,.423),oak,.023)
    M.box((0,.583-k*.29,1.647+k*.273),(1.622,.049,.356),snow,.017)
for x in [-.727,.727]:
    M.beam((x,.416,1.321),(x,-.523,2.427),.209,.193,wood,.016)
for x in [-.677,.677]:
    M.beam((x,.661,-.732),(x,5.535,-.932),.374,.387,wood,.043)
    M.beam((x,.751,.749),(x,3.982,-.861),.264,.229,oak,.03)
    M.beam((x,1.366,-.877),(x,5.367,3.438),.331,.237,oak,.029)
    M.beam((x,1.384,-.891),(x,2.27,1.194),.221,.274,wood,.017)
    M.tube([(x,1.538,-.754),(x,5.548,3.391)],.094,snow,8)
    for z in [-.66,1.22,2.251,3.187]:
        y=1.537+(z+.66)*.904
        M.box((x,y,z),(.35,.197,.372),iron,.023,rot(.827,"X"))
    M.tube([(x,5.277,-.912),(x,5.61,3.167)],.047,"ae8254",6)
for y,z in [(5.266,-.877),(5.128,3.173),(1.537,-.621)]:
    M.tube([(-.991,y,z),(.991,y,z)],.117,iron,9)
    for sign in [-1,1]:
        M.tube([(sign*.851,y,z),(sign*1.027,y,z)],.171,bronze,9)
for x in [-.441,.441]:
    M.tube([(x-.084,5.318,3.219),(x+.084,5.318,3.219)],.42,wood,16)
    M.torus((x,5.318,3.219),.43,.029,iron,20,6,rot(pi/2))
M.tube([(-.77,2.234,.69),(.77,2.234,.69)],.418,wood,16)
for j in range(15):
    M.torus((-.49+.071*j,2.234,.69),.44,.044,"b8854c",18,5,rot(pi/2))
M.tube([(0,2.519,.823),(0,5.682,3.144),(0,5.545,3.583),(0,3.324,3.581)],.069,"bc8756",8)
M.tube([(0,3.404,3.583),(0,3.169,3.583)],.141,bronze,9)
M.tube([(0,3.191,3.583,.107),(-.19,3.006,3.594,.092),(-.21,2.812,3.578,.076),
        (.042,2.682,3.579,.097),(.211,2.856,3.581,.014)],0,iron,8,curve=3)
M.box((.861,2.23,.69),(.151,1.428,.147),bronze,.018)
M.tube([(.83,1.592,.69),(1.295,1.592,.69)],.083,wood,7)
# The steel bolts, rope stays, counterweights and a forked pennant
# all turn with the deck. The hoist faces out over the quarry.
beacon=Clay()
for sign in [-1,1]:
    x=.926*sign
    for j in range(2):
        M.torus((x,2.234,.69),.668+.031*j,.061,wood if j else iron,
                20,5,rot(pi/2))
    for j in range(6):
        a=j*tau/6+.118
        M.tube([(x,2.234,.69),(x,2.234+.658*cos(a),.69+.658*sin(a))],.046,oak,5)
        M.ball((x+sign*.027,2.234+.667*cos(a),.69+.667*sin(a)),.044,brass,6,4)
    M.tube([(.681*sign,2.234,.69),(1.132*sign,2.234,.69)],.136,bronze,8)
    for j in range(3):
        M.torus((sign*.677,5.046+j*.083,-.897),.272,.055,"af7753",12,5,rot(pi/2,"X"))
        M.torus((sign*.679,5.227+j*.085,3.312),.226,.055,"af7753",12,5,rot(.772,"X"))
    M.tube([(sign*.671,5.586,-.81),(sign*.674,5.892,2.969),
            (sign*.673,5.777,3.365)],.042,"be9366",6)
    for y,z in [(1.483,-.824),(2.229,.771),(4.031,-.78),(5.227,-.9),(5.189,3.185)]:
        M.ball((sign*.86,y,z),.086,"ba794c",6,4)
    M.beam((sign*.676,4.855,-.931),(sign*.719,5.21,1.243),.191,.183,wood,.017)
    M.beam((sign*.667,4.078,1.903),(sign*.661,5.321,1.206),.131,.137,oak,.013)
    M.tube([(x*1.156,.751,-1.235,.078),(x*1.342,.744,.438,.166),
            (x*1.157,.774,1.167,.092)],0,snow,6)
    for i in range(5):
        u=1.501*sign
        v=-.931+.489*i
        M.ball((u,.751,v),(.211,.066,.29),snow,7,4,noise=.17)
M.beam((-.981,5.49,-.921),(.98,5.49,-.921),.19,.24,wood,.024)
M.tube([(-1.071,5.588,-.917),(.971,5.588,-.93)],.123,snow,7)
M.tube([(-.84,5.494,-.93),(-.88,6.887,-.973)],.048,oak,6)
M.ball((-.879,6.897,-.972),.084,brass,7,4)
for j in [-1,1]:
    strand=[]
    for i in range(9):
        t=i/8
        x=-.881-.811*t
        y=6.721-.312*t+.098*sin(t*5)
        z=-.978+.198*t+.11*sin(t*6)
        strand.append([((x,y-.113*j,z),"c42b19"),
                       ((x,y-.353*j-.149*max(0,2*t-1)*j,z),"a61214")])
    M.grid(strand)
M.tube([(-.36,5.352,-.87),(-1.51,5.34,-.923),(-1.55,4.945,-.929)],.043,iron,6)
lamp(M,beacon,-1.55,4.459,-.929,1.527)
beacon.build("CraneBeacon")
for i in range(3):
    p=1.276,.773+.181*i,-.882
    M.torus(p,.238,.07,"996137",15,5,rot(pi/2,"X"))
M.build("QuarryCrane")

# Striated columnar rock. The lip follows its irregular upper edge, so snow
# never separates when the cliff is stretched along a steep hillside.
def basalt(M, rings, n, slope, cap, lip=1.03):
    faces = []
    for i in range(n):
        a = i*tau/n+rand(-.111,.108)
        faces.append((cos(a)*rand(.962,1.099),-sin(a)*rand(.926,1.094),choice(granite)))
    last = []
    for y,w,dx,dz,jitter,value in rings:
        points = [(dx+x*w+rand(-.057,.058), y+slope*x+rand(-jitter,jitter), dz+z*w+rand(-.056,.053))
                  for x,z,c in faces]
        ring = [M.pt(p, shade(c,value*rand(.69,1.19))) for (_,_,c),p in zip(faces,points)]
        if last: M.join(last,ring,False)
        last=ring
    M.face(last,False)
    last=[]
    for k,h,value in [(lip-.134,-.057,.413),(lip,.021,.704),(lip*.878,cap*.616,.997),
                      (lip*.653,cap*.921,1.115)]:
        ring = [M.pt((x*k,y+h,z*k),shade(snow,value*rand(.87,1.079))) for x,y,z in points]
        if last: M.join(last,ring)
        last=ring
    M.face(last)


M=Clay()
basalt(M,[
    (-.846,1.036,.019,-.017,.184,.374),
    (.662,1.118,.024,-.117,.263,.646),
    (1.421,1.058,-.04,.079,.065,.927),
    (1.541,.991,-.018,.062,.038,.607),
    (2.561,.968,.067,.008,.218,.927),
    (2.917,.931,.047,-.038,.063,1.126),
    (2.986,.873,.054,-.022,.033,1.209),
],8,-.086,.133)
# A few smaller intersecting planes pick up the warm rim.
for i in range(3):
    a=i*2.38
    x,z=sin(a),cos(a)
    M.tube([(x*.816,-.149,z*.816,.214),(x*.981,.621,z*.981,.174),
            (x*.839,1.693,z*.839,.266),(x*.919,2.606,z*.919,.169),
            (x*.769,2.908,z*.769,.059)],0,
           lambda t,a:shade(choice(granite),rand(.296,.693)+t*.463),5,smooth=False)
M.build("Basalt")
M=Clay()
basalt(M,[
    (-.514,.983,-.046,.021,.114,.528),
    (.269,1.022,.037,.028,.094,.831),
    (.757,.844,.133,-.113,.066,1.047),
    (.859,.713,.162,-.159,.026,1.121),
],7,-.103,.182,1.117)
M.build("Shale")

# Strips of harder slate crop out from the main wall. The fluted
# cut surfaces and hanging lips collect sloping snow. Only the three
# harvestable ledges have hanging ice, placed separately in trails.ts.
M=Clay()
for i in range(5):
    x=-.744+i*.373
    z=rand(-.242,.147)
    height=rand(.611,.961)
    if i==1: height=1.046
    k=rand(.247,.342)
    color=choice(["343a52","4c4d66","393d57","586278"])
    M.tube([(x+.094,-.531,z,k*1.126,.517),
            (x+.177,height*.16,z+.076,k*1.172,.513),
            (x+.044,height*.28,z+.113,k*1.062,.468),
            (x+.133,height*.614,z+.117,k,.473),
            (x+.019,height*.963,z,k*.93,.41),
            (x,height,z-.027,k*.883,.417)],0,
           lambda t,a:shade(color,rand(.37,.894)+t*.419),
           6,ref=(1,0,0),smooth=False)
    M.tube([(x,height-.016,z-.013,k*.953,.414),
            (x,height+.017,z-.014,k*1.127,.447),
            (x+.046,height+.051,z-.006,k*.862,.363)],0,
           lambda t,a:shade(snow,.473+.579*t),7,ref=(1,0,0))
    if i%2:
        # Skip the three old icefall heights without rerolling the slate.
        random.getrandbits(3 * 2 * 32)
M.build("CliffRibs")

# Preserve the random draws for the former cliff fringe (placement and
# vertex tint) so the remaining landmarks keep their original shapes.
random.getrandbits(9 * (3 + 3 * 6) * 2 * 32)

copper_crown()
# Reserve the old vein's random stream so rebuilding the crown never
# reshuffles the runestones, forage, mountains or trees downstream.
random.getrandbits(892 * 32)

# Gneiss tablets. The central plane stays clear for the inlaid glyphs,
# with thinner splinters cleaving from the sides of the main slab.
M=Clay()
rings=[]
for y,w,d,dx in [(-.419,.94,.71,-.053),(.274,.925,.686,0),(.489,.921,.677,.021),
                 (1.461,.738,.61,.061),(1.874,.654,.556,.075),
                 (2.243,.495,.464,.198),(2.548,.193,.32,.412),(2.621,.081,.185,.491)]:
    ring=[]
    for j,(x,z) in enumerate([(-.831,1),(-.962,.744),(-1,.258),(-.941,-.376),(-.798,-.86),
                              (-.253,-1),(.617,-.971),(.896,-.689),(1,-.39),(.962,.182),
                              (.794,.714),(.692,1)]):
        u=dx+w*x
        v=y if z==1 else y+rand(-.071,.071)
        q=d*z if z==1 else d*z+rand(-.041,.038)
        color=choice(granite) if z!=1 else "434152"
        ring.append(M.pt((u,v,q),shade(color,rand(.718,1.143)*(.568+.197*y))))
    if rings: M.join(rings[-1],ring,False)
    rings.append(ring)
M.face(rings[-1],False)
for sign in [-1,1]:
    for j in range(5):
        x=sign*(.794-.029*j)
        z=.522-.213*j
        h=rand(1.361,2.092)
        M.tube([(x,-.141,z,.256),(x+.027,h*.367,z-.017,.166),
                (x*.91,h*.56,z,.142),(x*.74+.057,h,z*.913,.022)],0,
               lambda t,a:shade(choice(granite),.43+t*.454),5,smooth=False)
    M.tube([(.642*sign,.063,.676,.052),(.539*sign,.881,.638,.031),
            (.451*sign+.032,1.476,.598,.029),(.372*sign+.09,1.912,.521,.008)],0,
           "34303b",5,smooth=False)
# A thick scoured snow lip marks the highest edge.
M.tube([(-.372,1.856,.017,.116,.019),(-.263,2.204,0,.421,.068),
        (.113,2.495,0,.457,.089),(.492,2.663,0,.276,.087),
        (.581,2.641,0,.078,.027)],0,lambda t,a:shade(snow,1+.286*sin(a)),
       8,ref=(0,0,1),curve=3)
for j in range(6):
    f=j/5
    M.ball((-.272+.716*f,2.213+.439*f,.344-.092*f),(.129,.089,.137),snow,
           6,4,rot(.546,"Z"),.182)
for j in range(7):
    a=j*2.401
    x,z=cos(a)*.827,sin(a)*.646
    M.tube([(x,-.176,z,.317),(x,.061,z,.289),(x+.044,.206,z,.183)],0,
           lambda t,a:shade(choice(granite),.377+.511*t),5,smooth=False)
    M.ball((x,.221,z),(.287,.127,.269),snow,7,4,noise=.184)
for x,y in [(-.641,.349),(.602,.301),(-.572,.519),(.471,1.147)]:
    lichen(M,x,y,.627,.271,.213)
M.build("Menhir")

def rune(M,points):
    pts=[]
    for x,y in points:
        z=.737-.077*y-.121*max(0,y-1.638)
        pts.append((x,y,z+.023))
    M.tube(pts,.021,ivory,6)
    for x,y,z in [pts[0],pts[-1]]:
        M.ball((x,y,z),(.027,.044,.026),ivory,6,4)

for i in range(3):
    M=Clay()
    if i==0:
        rune(M,[(0,.37),(0,1.83)])
        rune(M,[(0,1.82),(.354,1.351),(0,.914),(-.322,1.351),(0,1.82)])
    if i==1:
        rune(M,[(.092,.654),(.092,2.065)])
        for y in [1.296,1.676,2.034]:
            rune(M,[(-.266,y-.338),(.092,y),(.425,y-.337)])
        rune(M,[(.092,.525),(-.022,.373),(.092,.226),(.217,.375),(.092,.525)])
    if i==2:
        rune(M,[(.054,.431),(.113,1.483),(.092,1.997)])
        rune(M,[(-.326,1.624),(.113,1.124),(.449,1.49)])
        rune(M,[(-.317,1.071),(.113,.785),(.414,.997)])
    M.build("RuneInlay"+str(i))

# Compact forage props. Trees and ore leave their visible depleted base.
# Forest finds remain readable at a sled's pace: forked sticks, piles of
# rounded slate, layered pine cones, and a few clear splinters of blue ice.
M=Clay()
for j in range(4):
    with turn([M],rand(-.307,.157),rand(-.197,.246),rand(-.916,.841),.069+j*.046):
        M.tube([(-.637,-.039,0,.054),(-.334,.026,.031,.072),
                (-.073,.131,.071,.068),(.067,.136,.024,.061),(.483,.033,-.087,.056)],
               0,lambda t,a:mix("6e3221","ae6739",.529+.438*cos(a)),7)
        M.tube([(.067,.136,.024,.052),(.192,.218,.161,.037),
                (.211,.327,.248,.016)],0,wood,6)
        M.tube([(-.157,.091,.061,.036),(-.269,.194,-.073,.02),
                (-.286,.227,-.104,.007)],0,"8a5033",5)
        M.tube([(.477,.036,-.086),(.497,.032,-.092)],.05,"e6b171",7)
        M.tube([(-.63,-.039,0),(-.644,-.04,0)],.046,"f5b469",7)
        M.tube([(-.164,.113,.077,.006),(-.003,.187,.057,.013),
                (.213,.151,-.036,.003)],0,"e18c42",4)
M.build("GroundSticks")
M=Clay()
for i in range(7):
    a=i*2.39
    r=rand(.176,.307)
    y=r*.516
    x=.356*cos(a)
    z=.343*sin(a)
    c=choice(["766c69","4e5672","8a7776","534e64"])
    M.ball((x,y,z),(r,r*.946,r*.774),lambda t,a:shade(c,.39+1.041*t),
           7,4,noise=.131)
    M.tube([(x-.619*r,y+.56*r,z-.371*r,.008),(x-.278*r,y+.814*r,z-.162*r,.021),
            (x+.347*r,y+.816*r,z+.216*r,.012)],0,"baa79e",4)
M.ball((0,.349,.052),(.261,.208,.227),lambda t,a:mix("453945","aa9784",t),
       7,5,noise=.113)
M.build("GroundStones")
# Long, pendant cones with overlapping copper scales. Keep the stem
# attached at the +3.6 m tip of ConeBough even on the single low fruit.
def pinecone(M, x, z, scale):
    M.tube([(0, .732, 0, .041), (x * .68, .701, z * .74, .033),
            (x, .557, z, .029)], 0, "835132", 6)
    with turn([M], x, z, x * 3, .59):
        M.tube([(0, 0, 0, .052*scale), (0, -.206*scale, 0, .143*scale),
                (0, -.43*scale, 0, .157*scale), (0, -.759*scale, 0, .038*scale)],
               0, "6d331d", 7)
        for row in range(6):
            h = -.026 - .109 * row
            size = [.64, .87, 1, 1, .82, .55][row]
            for i in range(6):
                with turn([M], 0, 0, (i + row * .5) * tau / 6):
                    s = size * scale
                    color = ["c46828", "e39548", "da7531"][(i+row)%3]
                    M.tube([(0, h*scale, .085*s, .049*s, .033*s),
                            (0, (h-.121)*scale, .171*s, .113*s, .056*s),
                            (0, (h-.194)*scale, .204*s, .061*s, .031*s),
                            (0, (h-.226)*scale, .197*s)], 0,
                           lambda t, a: shade(color, .35 + 1.23*t + .24*cos(a)),
                           5, ref=(1,0,0), tip=True, cap=False)
        M.ball((0, -.067*scale, 0), (.138*scale, .085*scale, .148*scale),
               snow, 8, 4, noise=.162)


M = Clay()
pinecone(M, 0, 0, 1)
M.build("SoloCone")
M = Clay()
pinecone(M, -.337, -.053, .851)
pinecone(M, .321, -.092, .731)
pinecone(M, .019, .211, 1.12)
M.build("Cones")
# Keep the old ground clusters' random draws out of the following scenery.
random.getrandbits(7 * (2 + 12) * 2 * 32)

# A single six-sided shard for branches, ledges and carried bundles.
# A flared root freezes into the support. The long, uneven facets
# taper to one point, with the pivot at the break.
M=Clay()
M.tube([(0,.067,0,.076),(-.004,-.018,0,.119),(.004,-.112,.004,.104),
        (.002,-.218,.003,.099),(.014,-.413,-.002,.073),
        (.015,-.684,-.01,.042),(.018,-.913,-.014,.014),(.019,-1,-.019)],
       0,lambda t,a:shade(mix("4a809f","9bcded",t),1+.16*cos(3*a+t)),
       6,profile=lambda t,a:1+.093*sin(4*a+6*t),tip=True)
M.build("Icicle")

# Fractured basalt projecting from the cliff. Bury the rear of the
# shelf in the wall, leaving a scalloped roll of snow over the edge.
M=Clay()
for i,(x,w,z,y) in enumerate([(-.83,.47,-.09,.076),(-.13,.64,0,.121),(.657,.594,-.057,.042)]):
    M.tube([(x-.09,y-.31,-1.92,w*1.36,.64),(x+.085,y-.19,-.92,w*1.16,.488),
            (x-.04,y-.038,z-.16,w,.229),(x,y+.044,z+.045,w*.79,.128)],
           0,lambda t,a:shade(granite[i],.72+.36*cos(3*a)+.34*t),7,ref=(1,0,0),smooth=False)
    M.ball((x,y+.243,z-.69),(w*1.14,.21,.922),lambda t,a:mix("899bc5",snow,t),9,5)
for i in range(11):
    x=(i-5)*.202
    M.ball((x,.141+.031*sin(3*i),-.04+.021*cos(i)),(.229,.139,.218),
           lambda t,a:mix("96bce2",snow,t),7,4)
M.build("IceLedge")

M=Clay()
for j in range(6):
    a=j*2.39
    x,z=cos(a),sin(a)
    M.tube([(0,-.084,0,.041),(x*.338,.331,z*.338,.026),(x*.421,.692,z*.421,.007)],0,wood,4)
    for k in range(2):
        sprout(M,x*.379,.441-k*.112,z*.391,a+(-1)**k,.211,"405831")
        if j%2:M.ball((x*.44,.661-k*.123,z*.44),.041,"bd4921",5,3)
    if j%2==0: M.ball((x*.39,.576,z*.391),(.111,.088,.093),snow,6,3,noise=.109)
M.build("HollySprig")
M=Clay()
M.ball((0,.086,0),(.99,.582,.861),"5c5462",6,3,noise=.139)
M.ball((0,.487,0),(.9,.339,.814),snow,6,3,noise=.107)
M.build("Pebble")
M=Clay()
for k in range(6):
    x,z=rand(-.15,.15),rand(-.16,.16)
    M.face([M.pt((x-.024,-.023,z),"895737"),M.pt((x+.024,-.023,z),"895737"),
            M.pt((x*1.85,rand(.198,.416),z*2.3),"f1b25f")],False)
M.build("Straw")

# The two eroded horns across the saddle are cut from a single ridge.
# The light strikes a long snow shoulder interrupted by slate blades.
M=Clay()
def horn(ox,oz,h,lean,w,turn_angle):
    with turn([M], ox,oz,turn_angle):
        n=25
        sides=[]
        for j in range(n):
            a=tau*j/n+rand(-.077,.077)
            length=(.83 if j%3 else 1)*rand(.886,1.142)
            sides.append((cos(a)*length,-.743*sin(a)*length,rand(-.094,.075),
                          choice(["394160","3e4b65","425168","484962","596078"])))
        base=[]
        for f,r,shift,slope,light in [
            (-.274,2.19,-.714,.013,.353),(.184,1.621,-.516,.097,.551),
            (.324,1.24,-.27,.117,.661),(.39,.973,-.176,.08,.751),
            (.51,.746,-.117,.118,.878),(.62,.604,-.071,.124,.97),
            (.83,.485,.389,.111,1.116),(.877,.384,.471,.094,1.12),(.983,.052,.976,.01,1.28)
        ]:
            points=[]
            for x,z,v,c in sides:
                u=(x*r+rand(-.035,.043))*w+lean*shift
                y=h*(f+slope*x+v*min(1,r*1.9))
                q=(z*r+rand(-.048,.041))*w
                stone=shade(c,light*rand(.871,1.06))
                if f in [.184,.39,.62,.877,.983]:
                    dust=min(1,max(0,1.72*r-1.536*x+rand(-.54,.84)))
                    stone=mix(stone,shade(snow,light*.946),dust)
                points.append(M.pt((u,y,q),stone))
            if base:
                M.join(base,points,False)
            base=points
        tip=M.pt((lean*1.14,h,.043*w),"ffe9c7")
        for j in range(n):
            M.face([base[j-1],base[j],tip],False)
        # Graduated snowpack on the windward edge and short streaks
        # of exposed pillar tops. Keep the leeward face almost vertical.
        M.tube([(-.487*w,.576*h,0,.116*w,.104*w),
                (-.291*w,.763*h,.034*w,.218*w,.121*w),
                (-.038*w,.862*h,.006*w,.318*w,.127*w),
                (.568*lean,.957*h,.018*w,.147*w,.147*w),
                (1.14*lean,h,.043*w,.017*w,.011*w)],0,
               lambda t,a:mix("a4bbec","ffe6bc",max(0,.56+sin(a)*.47)),
               8,ref=(0,0,1),smooth=False)
        for j in range(24):
            a=j*2.39
            x,z=cos(a)*w,sin(a)*w*.777
            r=rand(.071,.208)*w
            t=rand(.537,.84)
            u,v=.45*x+.381*lean,.467*z
            y=h*(t+.052*cos(a))
            M.tube([(1.218*x-lean*.471,.016*h,1.179*z,r*2.64),
                    (1.038*x-lean*.39,.261*h,.967*z,r*1.916),
                    (.717*x-lean*.231,.389*h,.736*z,r*1.398),
                    (.633*x,.521*h,.632*z,r*.941),
                    (u-.039*w,y-.046*h,v,r*.82),(u,y,v,r*.157)],0,
                    lambda t,a:mix(choice(granite),"dbe5ff",max(.034,(t-.778)*4.166)),
                    5,smooth=False)
            if j%2:
                M.tube([(1.451*x-lean*.732,.171*h,z*1.216,1.78*r,.606*r),
                        (1.032*x-lean*.376,.363*h,.941*z,1.274*r,.41*r),
                        (.654*x,.54*h,.707*z,.457*r,.18*r), (u,y,v,.087*r,.089*r)],0,
                        lambda t,a:shade(snow,.55+.319*t+rand(-.108,.116)),6,smooth=False)
horn(-8.4,-1.7,24.1,4.953,10.771,.031)
horn(6.89,2.23,25.8,5.031,9.437,-.156)
M.build("SplitPeaks")

# Drifts, scree and low ground cover on the four trails. Use the same
# blue slate and warm ochre family from the high ridges to the fen.
M=Clay()
n=13
rim=[]
for j in range(n):
    a=j*tau/n+rand(-.071,.068)
    k=rand(.793,1.082)
    rim.append((k*cos(a),-k*sin(a)*.805,rand(-.136,.121),choice(granite)))
prev=[]
for h,w,v in [(-.497,1.011,.237),(.154,1.033,.786),(.348,.834,1.061),(.464,.611,1.15)]:
    ring=[]
    for x,z,y,c in rim:
        ring.append(M.pt((w*x+.116*h,h+y,w*z),shade(c,v*rand(.731,1.217))))
    if prev: M.join(prev,ring,False)
    prev=ring
M.face(prev,False)
prev=[]
for h,w,v in [(.217,.859,.343),(.311,.923,.714),(.532,.819,.959),(.647,.449,1.103)]:
    ring=[]
    for x,z,y,c in rim:
        jitter=rand(-.073,.057)
        ring.append(M.pt((w*x+.058,h+y*.441+jitter+w*w*y,w*z),
                         shade(snow,v*rand(.874,1.098))))
    if prev: M.join(prev,ring)
    prev=ring
M.face(prev)
for i in range(3):
    a=i*2.07+.58
    q=choice(["34353f","4f4a55","5c6368"])
    M.tube([(.934*cos(a),-.235,.713*sin(a),.331),
            (.871*cos(a),.118,.741*sin(a),.293),
            (.816*cos(a),.279,.684*sin(a),.164)],0,q,5,smooth=False)
    M.ball((.871*cos(a),.281,.711*sin(a)),(.29,.138,.241),
           lambda t,q:shade(snow,.582+t*.533),6,4,noise=.179)
M.build("DriftRock")

# One shard per instance so that each can sit into a steep slope.
M=Clay()
M.tube([(0,-.857,0,1.039,.84),(0,.392,0,1,.76),(.179,.943,0,.526,.427)],0,
       lambda t,a:shade(choice(granite),.317+t*.918),5,smooth=False)
M.ball((0,.872,0),(.728,.331,.587),ice,6,3,noise=.123)
M.build("Scree")

M=Clay()
for j in range(17):
    a=rand(0,tau)
    x,z=rand(-.21,.171),rand(-.179,.227)
    blade(M,x,-.099,z,rand(.016,.034),rand(.121,.431),rand(.183,.642),a,
          choice(["c98b45","edb958","8c512b","ba7a3e","856442"]),j%3==0)
M.build("GrassFan")

M=Clay()
for j in range(6):
    a=tau*j/6
    s,c=sin(a),cos(a)
    h=rand(.261,.636)
    M.tube([(0,-.166,0,.027),(.138*s,.22,.138*c,.024),(.296*s,h,.296*c,.008)],
           0,wood,4)
    for k in range(4):
        t=.142+k*.054
        blade(M,s*t,(t-.132)*h*3.941+.071,c*t,.091+.012*k,
              rand(.207,.348),rand(.073,.19),pi/2-a+(-1)**k*.76,
              choice(["546429","284636","769233","5a7e32"]),True)
    if j%3==1:
        M.ball((.287*s,.874*h,.287*c),(.179,.091,.163),snow,7,3,noise=.164)
M.build("SnowFern")

M=Clay()
for j in range(6):
    a=j*2.412
    x,z=.384*cos(a),.348*sin(a)
    h=rand(.465,.938)
    M.tube([(.038*x,-.107,.038*z,.031),(.526*x,h*.512,.518*z,.021),
            (x,h,z,.012)],0,"704236",4)
    M.ball((x,h,z),(.057,.073,.061),choice(["be2d1d","e0481d"]),6,4)
    M.ball((x-.026,h+.041,z+.024),.014,"ffd97c",5,3)
    if j%2:
        M.tube([(.526*x,h*.512,.518*z,.019),
                (.925*x+.122,h*.697,.868*z,.012)],0,"553733",4)
        M.ball((.925*x+.122,h*.697,.868*z),.048,"b73118",5,3)
    blade(M,.43*x,.37*h,.47*z,.053,.178,.082,a+.863,"889442",True)
M.build("Rowan")

# A laden branch on a white pine. Anchor at
# the trunk, with a hanging stem at +3.6 m. The cones are separate meshes
# because the crew can empty each bough independently.
M=Clay()
M.shadow = Clay()
M.shadow.tube(
    [(0, 1.58, -0.11, 0.172), (0.087, 1.24, 2.11, 0.197), (0.021, 0.811, 3.681, 0.044)],
    0,
    bark,
    4,
    cap=False,
)
M.sprigs = {}
M.tube(
    [
        (0, 1.52, -0.11, 0.188),
        (-0.078, 1.36, 1.05, 0.159),
        (0.119, 1.16, 2.11, 0.134),
        (0.063, 0.85, 2.99, 0.083),
        (0, 0.731, 3.613, 0.048),
        (-0.158, 0.597, 3.942, 0.011),
    ],
    0,
    bark_color,
    8,
    curve=3,
)
for j in range(4):
    for sign in [-1, 1]:
        limb(
            M,
            0,
            1.027 - j * 0.139,
            0.743 + j * 0.692,
            sign * (0.856 - 0.076 * j),
            1.397 - j * 0.174,
            0.577 - 0.043 * j,
            0.336,
            seed=117 + 7 * j + sign,
            pine=True,
        )
M.tube(
    [
        (0, 1.636, 0, 0.195),
        (-0.078, 1.502, 1.05, 0.271),
        (0.119, 1.228, 2.11, 0.277),
        (0.063, 0.991, 2.99, 0.161),
        (0.013, 0.817, 3.596, 0.098),
        (-0.111, 0.746, 3.797, 0.009),
    ],
    0,
    lambda t, a: shade(snow, 0.81 + 0.15 * sin(a) + 0.06 * t),
    8,
    curve=3,
)
evergreen(M, "ConeBough")

for name in ["QuarryCrane","SpruceGate","HollyTree","HollowBridge"]:
    bake(bpy.data.objects[name],[])

water_atlas(work)

# Retain each landmark's outline and vertex paint on the far hillside.
# Collapse the fine foreground relief only after baking the shared shading.
for key,ratio in [("HollyTree",.187),("HollowBridge",.196),("SpruceGate",.207),
                  ("BirchPair",.238),("QuarryCrane",.216)]:
    model=bpy.data.objects[key]
    distant=model.copy()
    distant.data=model.data.copy()
    distant.name=key+"Far"
    distant.data.name=distant.name
    bpy.context.collection.objects.link(distant)
    bpy.context.view_layer.objects.active=distant
    mod=distant.modifiers.new("Distant","DECIMATE")
    mod.ratio=ratio
    mod.use_collapse_triangulate=True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    distant.data.validate()
    distant.data.update()

# Eastern white pine. Straight bole, exposed lower trunk and horizontal
# whorls of soft blue-green needles. Keep the leader over the roots.
M = Clay()
M.shadow = Clay()
M.sprigs = {}
spine = [(0, -.31, 0, .492), (0, 1.55, 0, .317), (0, 3.41, 0, .268),
         (0, 4.43, 0, .225), (0, 5.57, 0, .186), (0, 6.53, 0, .148),
         (0, 7.33, 0, .099), (0, 7.85, 0, .066), (0, 8.2, 0, .038)]
M.tube(spine, 0, bark_color, 11, curve=3)
M.shadow.tube(spine, 0, bark_color, 7)
roots(M, r=.89)
rng = random.Random(81563)
for level, (radius, count) in enumerate([(3.42, 6), (3.11, 6), (2.75, 5),
                                          (2.17, 5), (1.47, 4), (.893, 4)]):
    x, y, z, _ = spine[2 + level]
    for j in range(count):
        yaw = j*tau/count + level*2.311 + rng.uniform(-.16, .16)
        length = radius * rng.uniform(.768, 1.043)
        rise = rng.uniform(.149, .491) if level < 5 else .041
        limb(M, x, y-rise+rng.uniform(-.11, .11), z, yaw, length,
             min(1.193, length * .471), rise, 240 + level*7 + j, pine=True)
for j in range(15):
    a = j * 2.4
    r = .056 + j * .039
    h = 8.151 - .036 * j
    sprig(M, (0, h, 0), (r*sin(a), h+.339-.016*j, r*cos(a)),
          .147, rng.uniform(-1.2, 1.2), "316555", rng)
evergreen(M, "WhitePine")

from timber import timber
timber(roots)
export("landmarks")
