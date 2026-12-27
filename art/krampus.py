"""Wear an Alpine winter mask inside the red hood. Coordinates relative to the neck."""
from craft import Clay, bark, brass, bronze, cos, dark, ivory, mix, pi, rot, shade, sin, tau

fleece = "272234"
tip = "f9e5ba"


def horn(g, side):
    # Taper, sweep back and hook over the forehead. The raised annuli fade
    # out before the tip. A narrow brass binding circles each root.
    def horn_paint(t, a):
        chalk = mix("453043", "b08b65", min(1, t * 1.65))
        hue = mix(chalk, tip, t ** 1.4)
        light = 0.85 + 0.19 * cos(a - 1.06) + 0.09 * cos(5 * a + t * 2)
        return shade(hue, light * (1 - 0.61 * ridges(t, a)))

    def ridges(t, a):
        return max(0, cos(11 * tau * t + 0.43 * sin(3 * a))) * (1 - t ** 4)

    g.tube([
        (0.458 * side, .571, -.571, .283),
        (.791 * side, .696, -.784, .337),
        (1.261 * side, .811, -.877, .286),
        (1.615 * side, 1.158, -.733, .231),
        (1.721 * side, 1.602, -.413, .189),
        (1.627 * side, 2.015, -.224, .136),
        (1.374 * side, 2.31, -.244, .091),
        (1.176 * side, 2.472, -.456, .049),
        (1.155 * side, 2.573 if side == 1 else 2.503, -.638, .006),
    ], 0, horn_paint, 12, ref=(0, 1, 0), curve=7,
        profile=lambda t, a: 1 - .154 * ridges(t, a) - .029 * cos(5 * a + t * 2))
    for d, width, metal in [(-.07, .019, bronze), (0, .04, "eaa946"), (.064, .022, brass)]:
        g.tube([((.966 + d + v) * side, .731 + .29 * (d + v), -.837, .348 - .15 * d)
                for v in [-width, width]], 0, metal, 14, ref=(0, 1, 0))


def hood():
    g = Clay()
    eyes = Clay()
    # A red cap and rolled edge let the ears and horns break the silhouette.
    g.tube([(0, -.306, .277, 1.015, .814), (0, .134, .089, .924, .836),
            (0, .742, -.127, .787, .69), (0, 1.481, -.328, .313, .288),
            (.149, 1.722, -.327, .031, .028)], 0,
           lambda t, a: shade(mix("70182b", "c13c29", t), .88 + .13 * cos(a * 11)), 22, curve=3)
    g.ball((0, .185, -.641), (.862, 1.023, .667), fleece, 19, 14)
    for side in [-1, 1]:
        g.tube([(.01 * side, 1.236, -.934, .173), (.424 * side, 1.061, -.852, .211),
                (.674 * side, .712, -.67, .295), (.855 * side, .239, -.557, .29),
                (.84 * side, -.421, -.535, .259), (.922 * side, -.653, -.342, .151)],
               0, "9c2130", 12, curve=3)
        g.tube([(.01 * side, 1.17, -1.086), (.359 * side, 1.061, -1.021),
                (.561 * side, .911, -.941)], .042, "db6a38", 6, curve=3)
        horn(g, side)
        # Ferrules, set with small studs on the forward edge.
        for y in [-.13,0,.13]:
            g.ball((.966*side,.743+y,-1.179+y*y),.034,brass,7,4)
        g.tube([(.039*side,1.241,-1.092), (.296*side,1.16,-1.046),
                (.491*side,.993,-.963)],.026,brass,6,curve=3)
        # Darker cut below each eye catches a narrow strip of fire.
        g.tube([(.15*side,.167,-1.323,.013), (.314*side,.136,-1.321,.044),
                (.474*side,.214,-1.27,.03), (.554*side,.328,-1.212,.006)],
               0,"6a3940",6,curve=2)
        # Pointed goat ears with a gold loop on just one side.
        g.tube([(.611 * side, .187, -.95, .196), (.96 * side, .286, -.963, .24),
                (1.255 * side, .33, -.98, .153), (1.482 * side, .525, -.939, .004)],
               0, fleece, 8, curve=4)
        g.tube([(.805 * side, .206, -1.139, .049), (1.061 * side, .291, -1.151, .106),
                (1.401 * side, .459, -.998, .006)], 0, "913b38", 7, curve=3)
        if side < 0:
            g.torus((-1.26, .084, -.958), .132, .035, brass, 13, 5)
        # Tilt the eye slits and heavy carved brows in opposite halves of the mask.
        g.ball((.338 * side, .3, -1.211), (.343, .212, .127), "130d20", 12, 7, rot(side * .34, "Z"))
        g.tube([(.039 * side, .374, -1.314, .061), (.235 * side, .463, -1.296, .14),
                (.55 * side, .598, -1.069, .169), (.711 * side, .741, -.931, .01)],
               0, "413344", 9, curve=3)
        eye = rot(side * .326, "Z")
        eyes.ball((.335 * side, .261, -1.331), (.207, .082, .062), "ff5a13", 13, 6, eye)
        eyes.ball((.296 * side, .251, -1.377), (.111, .06, .026), "ffdb6c", 10, 6, eye)
        eyes.ball((.291 * side, .25, -1.397), (.022, .058, .018), "501828", 7, 5)
        # Raked tufts follow the cheekbones down into the white of Santa's beard.
        for i in range(7):
            x, y = .539 + .04 * i, .154 - i * .117
            g.tube([(x * side, y + .164, -1.041, .095),
                    ((x + .095) * side, y, -1.031, .178),
                    ((x + .282) * side, y - .252, -.97, .146),
                    ((x + .309) * side, y - .606 + .134 * sin(i), -.83, .005)],
                   0, lambda t, a: mix("352538", "807684", t ** 2.6), 7, curve=2)
        for i in range(10):
            x = .056 + i * .075
            y = -.327 - .27 * x
            strand = mix("bbadac", "ece1d9", .5 + .47 * sin(i * 2.31))
            g.tube([(x * side, y + .112, -1.038, .133),
                    (x * 1.05 * side, y - .378, -1.227, .181),
                    ((x + .126) * side, y - .85, -1.271, .16),
                    ((x * .792 + .097) * side, y - 1.385 + .411 * x, -1.389, .134),
                    ((x * .455 - .163) * side - .143, y - 2.4 + 1.34 * x + .171 * sin(i * 1.76), -1.596, .004)],
                   0, lambda t, a: shade(mix("302637", strand, min(1, 1.31 * t ** 1.49)),
                                         1.06 + .18 * cos(3*a + 8*t)), 8, curve=3)
    g.tube([(0,-.677,-1.186,.155),(-.039,-.963,-1.295,.172),
            (.031,-1.441,-1.416,.156),(-.025,-2.021,-1.519,.102),
            (.08,-2.61,-1.595,0.)],0,
           lambda t,a: shade(mix("645369","ece1d9",t**.79),
                             .96+.24*cos(4*a+4*t)),9,curve=3,tip=True)
    # The mask has depth so the snarl is readable from well below the chin.
    g.ball((0, -.363, -1.236), (.563, .417, .307), "512638", 16, 8)
    g.ball((0, -.318, -1.379), (.473, .326, .232), "210e1a", 17, 9)
    g.tube([(0, .463, -1.251, .092), (0, .201, -1.311, .163),
            (0, -.039, -1.486, .212), (0, -.145, -1.613, .059)],
           0, "5f3b3a", 11, curve=4)
    g.ball((0, -.055, -1.574), (.249, .138, .139), "3c2731", 12, 7)
    for s in [-1, 1]:
        g.ball((.142 * s, -.086, -1.671), (.067, .047, .042), "150f1b", 8, 5)
        g.tube([(.13 * s, .035, -1.327, .122), (.336 * s, -.027, -1.367, .187),
                (.514 * s, -.196, -1.287, .101), (.651 * s, -.275, -1.186, .009)],
               0, "523443", 8, curve=3)
        # Yellowed canines protrude above the lower lip.
        g.tube([(.316 * s, -.577, -1.421, .103), (.424 * s, -.434, -1.536, .114),
                (.484 * s, -.271, -1.565, .074), (.484 * s, -.055, -1.551, .005)],
               0, lambda t, a: mix("ae713b", tip, min(1, 2 * t)), 9, curve=3)
        for i in range(2):
            x = .116 + i * .148
            g.tube([(x * s, -.139, -1.503, .084),
                    ((x + .021) * s, -.279 - .143 * i, -1.581, .006)], 0, ivory, 7)
    g.tube([(.035, -.413, -1.501, .172, .072), (.006, -.508, -1.68, .178, .087),
            (-.018, -.78, -1.757, .127, .077), (-.126, -1.043, -1.742, .097, .058),
            (-.259, -1.132, -1.706, .06, .04), (-.326, -1.095, -1.696, .008, .006)],
           0, lambda t, a: shade(mix("8e192c", "f24b4a", t), .8 + .25 * cos(a * 2)), 10,
           ref=(1, 0, 0), curve=4)
    g.torus((0,1.198,-1.129),.122,.032,brass,12,5)
    g.ball((0,1.198,-1.156),(.08,.11,.036),"e42b24",8,4)
    g.build("YuleHood")
    eyes.build("YuleEyes")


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
         for x,y,z in [(.204,.217,1.417),(.312,.253,1.453),(.444,.305,1.392)]]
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
    for i in range(12):
        a = i*tau/12
        x, z = cos(a), sin(a)
        fall = .719 + .12*cos(3*a+.6) + .071*sin(5*a)
        cream = mix("edd8b0", "ffeac9", .55+.42*sin(i*17))
        g.tube([(.098+.366*x, .115, .349*z, .147),
                (.114+.502*x, -.119, .526*z, .179),
                (.135+.513*x, -.39, .545*z, .126),
                (.165+.488*x-.061*z, -fall, .502*z+.062*x-.031, 0.)],
               0, lambda t,b: shade(mix("777393",cream,min(1.,t*1.45)),
                                      1+.115*cos(3*b+2*t)),7,tip=True)
    g.torus((.147,-.358,-.664),.158,.031,bronze,12,5)
    g.ball((.147,-.358,-.677),(.134,.134,.047),brass,10,5)
    g.ball((.147,-.358,-.711),(.072,.083,.041),"e42b24",7,4)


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
