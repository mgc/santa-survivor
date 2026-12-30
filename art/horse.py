"""Horse, the two-seat chestnut cob. Y up, muzzle towards -Z.
The shoulders, poll and dock are pivots. Limb pieces point down their
local Y axes and are posed from hoof contacts by src/horse-view.ts.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from craft import *
from mathutils.bvhtree import BVHTree

clean()
chestnut = 'af4625'
russet = '7d2e1c'
copper = 'ce6434'
soot = '40232a'
milk = 'ffe7ba'
flax = 'ffda8b'
straw = 'd28a40'
umber = '784123'
leather = '632e20'
welt = 'b56837'
forest = '185040'
trim = 'e4a242'
finish.update({chestnut: (.59, 0), russet: (.64, 0), leather: (.5, 0),
               trim: (.48, .24), '1a1019': (.16, 0), flax: (.53, 0)})


def coat(shadow, light):
    return lambda t, a: shade(mix(shadow, light, t), .96 + .04*cos(5*a+2*t) + .03*sin(11*a-5*t))


class Horse(Clay):
    def __init__(self):
        super().__init__()
        self.hair = {}

    def skin(self, start=0):
        self.hair.update(dict.fromkeys(range(start, len(self.v)), 1))


def lock(g, points, base=straw, bright=flax, tail=False):
    # Broad tapering ribbons, broken up by grooves and pale streaks.
    def hair(t, a):
        col = mix(base, bright, .27 + .52*sin(pi*t*.87))
        if tail:
            strand = a + .13*sin(6*t+a)
            return shade(col, .92 + .13*cos(8*strand) + .08*sin(17*strand + t))
        return shade(col, .95 + .19*cos(a*3 + 1.8*t) + .075*sin(a*5-3*t))
    start = len(g.v)
    sides = 56 if tail else 10
    g.tube(points, 0, hair, sides, ref=(1, 0, 0), curve=3, tip=True,
           profile=lambda t, a: 1 + .038*cos(8*a+sin(6*t+a)) if tail else 1 + .086*sin(3*a+2*t))
    # All vertices around each section move together. The last
    # section is a single point. Keep zero for tack and one for skin.
    rings = (len(g.v) - start - 1) // sides
    for i in range(start, len(g.v)):
        g.hair[i] = 2 + round(60 * ((i - start) // sides) / rings)


def build(g, name):
    obj = g.build('Horse' + name)
    if g.hair:
        # One six-bit root-to-tip coordinate and two bits for the comb.
        # art/pack.mjs stores this byte in the spare lane of _surface.
        section = {'Neck': 0, 'Head': 1, 'Tail': 2, 'Sock': 3}.get(name, 0)
        weights = np.zeros(len(g.v), dtype=np.float32)
        for i, w in g.hair.items():
            weights[i] = (w + (section * 64 if w > 1 else 0)) / 255
        attr = obj.data.attributes.new(name='_hair', type='FLOAT', domain='POINT')
        attr.data.foreach_set('value', weights)
    bake(obj, [], samples=20)


# Ribcage sections run from the point of the chest to the rounded croup.
# Share the same profile with the blanket to keep its piping off the coat.
sections = path([
    (-1.16, 1.28, .02, .04), (-1.12, 1.27, .21, .25),
    (-.98, 1.29, .362, .378), (-.75, 1.311, .44, .495),
    (-.5, 1.293, .475, .495), (-.24, 1.255, .502, .48),
    (.12, 1.25, .515, .461), (.41, 1.30, .474, .428),
    (.64, 1.353, .443, .419), (.86, 1.349, .449, .445),
    (1.105, 1.353, .396, .393), (1.284, 1.303, .254, .306),
    (1.35, 1.264, .025, .048)], 3)


def surface(z, a, lift=0):
    r = next(i for i, sec in enumerate(sections) if sec[0] >= z)
    l = max(r - 1, 0)
    t = (z - sections[l][0]) / max(1e-6, sections[r][0] - sections[l][0])
    y, w, h = [sections[l][k]*(1-t) + sections[r][k]*t for k in (1, 2, 3)]
    return ((w + lift)*sin(a), y + (h + lift)*cos(a), z)


g = Horse()
prev = None
for z, y, w, h in sections:
    ring = []
    for j in range(28):
        a = j*tau/28
        pigment = mix(russet, copper, .49 + .42*cos(a))
        ring.append(g.pt(surface(z, a), shade(pigment, 1 + .042*cos(5*a + z*8))))
    if prev:
        g.join(prev, ring, flip=True)
    else:
        g.face(ring, False)
    prev = ring
g.face(prev[::-1], False)
g.skin()

# Quilted spruce wool, ochre selvedge, a hand-sewn winter fir on each flank.
def pad(u, v, lift=.044):
    a = v * (1.96 - .065*cos(pi*u))
    z = -.596 + 1.45*u + .048*v*v
    x, y, z = surface(z, a, lift + .008*sin(u*28 + v*2))
    # The free corner lifts off the body above the moving hindquarter.
    corner = max(0., (u-.58)/.42)
    return (x+v*abs(v)*corner*.118, y+.044*corner*v*v, z)


for item, depth in [(soot, .022), (forest, .045)]:
    g.grid([[(pad(i/20, j/14, depth),
              shade(item, .94 + .05*cos(i*3+j) + .044*sin(j*3)))
             for j in range(-14, 15)] for i in range(21)], flip=True)
for side in (-1, 1):
    for u in [0, 1]:
        g.tube([pad(u, side*j/15) for j in range(16)], .027, trim, 7)
    g.tube([pad(i/25, side) for i in range(26)], .032, trim, 7)
    g.tube([pad(i/25, side*.965, .051) for i in range(26)], .008, flax, 5)
    for i in range(19):
        g.tube([pad((i+t)/19, .913*side, .055) for t in [.19, .75]], .005, trim, 4)
    for u in [.046, .955]:
        g.tube([pad(u, side*j/16, .055) for j in range(1, 16)], .008, flax, 5)
    # The mark sits behind the rear boot.
    def stitch(points):
        g.tube([pad(u, side*v, .058) for u, v in points], .016, milk, 7, curve=2)
    stitch([(.824, .437), (.824, .65), (.824, .875)])
    for i in range(3):
        v = .45 + .119*i
        d = .047 + .014*i
        stitch([(.824-d, v+.098), (.824, v), (.824+d, v+.098)])
    # A continuous leather girth with edge stitching and raised brass buckle.
    def girth(u, v):
        return surface(.006 + u*.058, v*side*pi, .079 if v < .64 else .043)
    g.grid([[(girth(i, j/30), shade(leather, 1 + .16*abs(i)))
             for j in range(31)] for i in [-1, 0, 1]], flip=side > 0)
    for i in [-1, 1]:
        g.tube([girth(i, j/30) for j in range(31)], .009, welt, 5)
    centre = V(girth(0, .49))
    g.box(centre, (.035, .166, .157), brass, .018)
    g.box(centre+V((side*.018, 0, 0)), (.02, .108, .105), leather, .01)
    g.box(centre+V((side*.034, 0, -.019)), (.027, .021, .078), brass)
    for j in range(3):
        g.ball(girth(0, .53 + .027*j), .011, dark, 6, 4)

# A single long leather seat with separate shallow hollows.
g.tube([(0, 1.821, -.548, .21, .056), (0, 1.835, -.486, .314, .077),
        (0, 1.783, -.315, .352, .066), (0, 1.782, -.11, .352, .072),
        (0, 1.801, .103, .369, .097), (0, 1.764, .326, .343, .067),
        (0, 1.78, .534, .352, .059), (0, 1.852, .734, .344, .078),
        (0, 1.867, .81, .26, .055)], 0, coat(leather, '874324'), 18, curve=3)
for side in [-1, 1]:
    g.tube([(side*x, y, z) for x, y, z in [(.299, 1.845, -.486), (.337, 1.79, -.315),
            (.35, 1.792, -.11), (.363, 1.815, .103), (.334, 1.781, .326),
            (.346, 1.792, .534), (.336, 1.863, .734), (.237, 1.887, .807)]],
           .016, welt, 6, curve=2)
build(g, 'Body')

# Base of the neck at (0,1.49,-.68). The poll rises .94 and reaches .68 forward.
g = Horse()
g.tube([(0, -.303, .003, .29, .28), (0, -.066, -.067, .382, .431),
        (0, .19, -.174, .355, .382), (0, .433, -.278, .303, .346),
        (0, .728, -.4, .262, .29), (0, .907, -.553, .25, .248),
        (0, .962, -.715, .197, .205)], 0, coat(russet, copper), 22, curve=3)
g.skin()
for side in [-1, 1]:
    g.tube([(side*.343, .25, -.083), (side*.396, .119, -.305),
            (side*.308, -.008, -.484), (side*.163, -.089, -.54),
            (0, -.126, -.559)], .038, leather, 9, curve=3)
    g.ball((side*.302, -.009, -.494), .039, brass, 9, 6)
# Long overlapping locks, swept down the cheek and back over the withers.
# Stagger the roots, length and tips so they part in uneven layers.
for side in [-1, 1]:
    for row in range(2):
        for j in range(7):
            t = (j+.25*row)/6.25
            y = 1.012 - .596*t
            z = -.549 + .601*t + .061*sin(t*pi)
            x = .143 + .16*t
            wisp = sin(3.7*j+1.9*row+.84*side)
            drape = .463 + .153*sin(pi*t) + .124*wisp - .222*row
            bias = .068*row + .031*wisp
            sweep = (.181+.098*cos(2.7*j)+.13*row)*(1-.48*t)
            lock(g, [(side*.07, y, z, .11, .076),
                     (side*(x+.026), y+.067+bias, z+.043, .089, .128),
                     (side*(x+.118+bias), y-.17*drape, z+.037+.023*wisp, .077, .102),
                     (side*(x+.163+bias), y-.54*drape, z-.028+.086*row, .068, .082),
                     (side*(x+.172+bias), y-.85*drape, z+sweep*.39, .047, .068),
                     (side*(x+.139+bias+.043*wisp), y-drape, z+sweep, 0, 0)],
                 'a55324' if not row else 'ce793a', flax if not row else 'ffe2a1')
for j in range(5):
    t = j/4
    lock(g, [(0, .886-.48*t, -.621+.47*t, .175, .118),
             (0, 1.113-.496*t, -.5+.53*t, .144, .125),
             (.064, 1.086-.584*t, -.29+.525*t, .097, .092),
             (.088, .991-.637*t, -.127+.477*t, 0, 0)])
build(g, 'Neck')

g = Horse()
g.torus((0, -.053, 0), .072, .018, brass, 12, 6, rot(pi/2))
g.tube([(0, -.097, 0, .037), (0, -.121, 0, .079), (0, -.177, 0, .11),
        (0, -.265, 0, .119), (0, -.298, 0, .153), (0, -.319, 0, .148)],
       0, brass, 18, curve=2)
g.tube([(0, -.321, 0), (0, -.33, 0)], .117, soot, 14)
g.torus((0, -.281, 0), .137, .011, bronze, 18, 5, rot(pi/2, 'X'))
g.ball((0, -.338, 0), .042, brass, 10, 6)
build(g, 'Bell')

# Follow the actual face surface from under the fringe down to the lip.
g = Horse()
g.tube([(0, .071, .146, .149, .146), (0, .043, .012, .24, .253),
        (0, -.016, -.122, .258, .292), (0, -.09, -.242, .237, .239),
        (0, -.202, -.362, .19, .191), (0, -.325, -.495, .164, .161),
        (0, -.416, -.596, .177, .15), (0, -.494, -.675, .141, .119)],
       0, lambda t, a: shade(mix('b84723', '742821', t), 1-.21*sin(a)), 24, curve=3)
g.skin()
g.ball((0, -.485, -.638), (.201, .184, .202), coat('49303a', '754137'), 20, 12)
g.ball((0, -.575, -.592), (.161, .112, .17), '563336', 15, 9)
face = BVHTree.FromPolygons(g.v, g.f)


def blaze(t, u):
    w = .112 - .057*sin(pi*t) + .004*sin(t*29)
    x = w*u + .009*sin(2*pi*t)
    origin = (x, .61+.482*t, .706-.597*t)
    p, normal, _, _ = face.ray_cast(origin, (0, -1, -.86))
    p += normal*.006
    return ((p.x, p.z, -p.y), shade('fff2d3', 1-.125*u*u))


first = len(g.v)
g.grid([[blaze(i/30, u/4) for u in range(-4,5)] for i in range(31)])
g.skin(first)
for d in [-1, 1]:
    first = len(g.v)
    g.ball((d*.096, -.103, -.042), (.16, .207, .239),
           coat(russet, chestnut), 14, 9, rot(-.24, 'X'))
    g.skin(first)
    # Warm brown iris, dark lid, ivory glint and a raised brow.
    def eye(x,y,z,shape,color):
        g.ball((d*x,y,z), shape, color, 14, 9, rot(.49*d) @ rot(-.19,'X'))
    eye(.19, -.035, -.287, (.037,.077,.112), '6c2414')
    eye(.197, -.035, -.292, (.034,.063,.09), dark)
    eye(.21, -.038, -.303, (.03,.054,.074), 'ffebcf')
    eye(.216, -.037, -.318, (.027,.055,.055), '8b461e')
    eye(.223, -.032, -.327, (.022,.046,.042), '1a1019')
    eye(.237, -.012, -.327, (.012,.014,.015), 'fff9db')
    g.tube([(d*.24,-.015,-.222,.004), (d*.228,.013,-.268,.016),
            (d*.209,.024,-.322,.014),(d*.171,-.01,-.362,.001)],
           0, '4b211b', 8, curve=3, tip=True)
    g.tube([(d*.239,.036,-.228,.004), (d*.221,.065,-.278,.018),
            (d*.189,.071,-.328,.014),(d*.159,.044,-.361,.001)],
           0, '742713', 8, curve=3, tip=True)
    g.ball((d*.126, -.447, -.765), (.044,.061,.025), '241827', 11, 6,
           rot(-d*.632) @ rot(d*.25, 'Z'))
    g.tube([(d*.16,-.59,-.582,.005), (d*.142,-.597,-.695,.012),
            (d*.09,-.623,-.766,.007), (0,-.637,-.78,.003)],
           0, dark, 7, curve=2)
    # Recessed cheek strap, brow band, noseband and the rein ring.
    g.tube([(d*.169,.211,.041), (d*.245,.079,-.04),
            (d*.273,-.143,-.113), (d*.22,-.31,-.314),
            (d*.188,-.442,-.503)], .03, leather, 8, curve=2)
    g.tube([(d*.255,.073,-.086), (d*.197,.129,-.246),
            (d*.104,.145,-.315),(0,.149,-.326)], .029, leather, 8, curve=2)
    g.tube([(d*.18,-.44,-.502), (d*.157,-.373,-.578),
            (d*.111,-.312,-.652),(0,-.294,-.694)], .029, leather, 8, curve=2)
    g.torus((d*.296,-.104,-.097), .053, .015, brass, 15, 6, rot(pi/2))
    g.torus((d*.2,-.465,-.507), .064, .015, brass, 17, 6, rot(pi/2))
    g.ball((d*.213, -.46, -.505), .027, brass)
    # Cream forelock sweeping left across the blaze.
    for j in range(3):
        i = j/2
        lock(g, [(d*.064,.176,.036,.098,.069),
                 (d*(.055+i*.037),.312,-.145,.122,.093),
                 (d*(.105+i*.058),.261,-.298,.095,.071),
                 (d*(.161+i*.092),.142,-.34+.099*i,.064,.051),
                 (d*(.124+i*.146),.027+.07*i,-.454+.206*i,0,0)],
             'cb783d', 'ffe9b5')
lock(g, [(.1,.227,-.076,.108,.094),(.044,.353,-.221,.102,.067),
         (-.05,.278,-.34,.119,.082),(-.112,.16,-.4,.055,.045),
         (-.047,.062,-.458,0,0)])
build(g,'Head')

g = Horse()
g.tube([(0,0,0,.086,.061),(.048,.138,-.017,.092,.07),
        (.079,.237,-.058,.062,.046),(.078,.309,-.091,0,0)],
       0, coat(chestnut, '71301f'), 11, curve=3, tip=True)
g.skin()
g.tube([(.04,.06,-.061,.023,.014),(.049,.149,-.086,.049,.017),
        (.071,.214,-.113,.029,.016),(.076,.274,-.117,0,0)],
       0, '572725', 8, curve=2, tip=True)
build(g, 'Ear')

g = Horse()
# A single taper from the dock to a loose, side-swept tip. Cut shallow
# channels along it so the glints follow the same arc even at a gallop.
lock(g, [(0, .012, -.079, .105, .113),
         (0, .012, .092, .141, .133),
         (.019, -.083, .248, .178, .159),
         (.041, -.273, .38, .223, .18),
         (-.009, -.533, .434, .242, .186),
         (-.073, -.842, .554, .252, .165),
         (-.088, -1.072, .663, .224, .146),
         (-.024, -1.229, .724, .17, .113),
         (.068, -1.324, .721, .091, .064),
         (.151, -1.386, .661, 0, 0)], 'aa5223', 'ffe3a9', tail=True)
build(g,'Tail')

# Each upper leg has a full shoulder or thigh and tapers to a knee or
# hock. Hind hocks face backward, with the stifle set well forward.
for hind in [False, True]:
    g = Horse()
    if hind:
        points = [(0,.307,0,.084,.139),(0,.171,.008,.198,.298),
                  (0,-.041,.031,.237,.382),(0,-.261,-.004,.227,.326),
                  (0,-.427,-.103,.196,.243),(0,-.552,-.091,.151,.201),
                  (0,-.695,-.029,.103,.149),(0,-.771,.029,.09,.115)]
    else:
        points = [(0,.262,.042,.066,.104),(0,.156,.021,.171,.215),
                  (0,-.096,.015,.189,.254),(0,-.302,.066,.165,.192),
                  (0,-.484,.06,.131,.157),(0,-.638,0,.093,.112),
                  (0,-.765,0,.083,.094)]
    g.tube(points, 0, coat(copper, russet), 15, curve=3)
    g.ball((0,-.745,.021 if hind else -.016), (.101,.112,.118), russet, 11, 7)
    g.skin()
    build(g, 'Haunch' if hind else 'Shoulder')

g = Horse()
g.tube([(0,.038,0,.087),(0,-.094,0,.088),(0,-.206,.006,.077),
        (0,-.34,.016,.082),(0,-.452,.022,.115)], 0, coat(russet, 'a34523'), 12, curve=2)
g.tube([(0,-.175,.004,.083),(0,-.283,.019,.099),
        (0,-.411,.028,.127),(0,-.496,.01,.136)], 0, coat(milk, 'edc594'), 14, curve=2)
g.skin()
for j in range(11):
    a = j*tau/11
    x, z = cos(a), sin(a)
    lock(g, [(.073*x,-.126-.057*cos(j*4),.073*z,.005,.008),
             (.082*x,-.245,.082*z+.009,.042,.041),(.113*x,-.39,.115*z+.031,.062,.05),
             (.121*x,-.487,.123*z+.058,.039,.047),
             (.17*x,-.558+.045*sin(4*a),.17*z+.077,0,0)],
         'd39863', 'fff2d9')
build(g,'Sock')

g = Horse()
g.tube([(0,.103,.025,.09,.093),(0,.022,.011,.126,.123),
        (0,-.115,-.047,.139,.176),(0,-.141,-.045,.133,.167)],
       0, coat('5a3940','231d2b'), 15)
g.tube([(0,-.126,-.052,.14,.171),(0,-.14,-.052,.138,.172)],
       0, '2c2030', 15)
build(g,'Hoof')

export('horse')
