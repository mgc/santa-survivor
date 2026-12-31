"""Elf-sized refreshments counter. +Z faces the workshop apron."""

from craft import *
from kitchen import cherry, cream, flat, gilt, lathe, place, walnut

ruby, mahogany = "aa2524", "813326"
gold, pewter = "ffc344", "c0d7ed"
finish[gold] = (.24, .91)
finish[pewter] = (.32, .81)
finish[ruby] = (.41, .04)
top = .782


def twig(b, x, y, z, size, angle=0):
    """The same little gilded pine on wood, metal and glazed bowls."""
    def p(u, v):
        return (x + size * (u*cos(angle) - v*sin(angle)),
                y + size * (v*cos(angle) + u*sin(angle)), z)

    b.tube([p(0, -.5), p(0, .5)], .039 * size, gilt, 5)
    for h in [-.25, 0, .24]:
        for s in [-1, 1]:
            b.tube([p(0, h), p(s*(.31-.46*h), h+.208)], .035 * size, gilt, 5)


def bowl(b, x, y, z, r, color):
    lathe(b, x, z, [(y + h*r, w*r) for h, w in [
        (0, .56), (.14, .59), (.31, .76), (.58, .92), (.88, 1),
        (.92, .91), (.58, .82), (.22, .52)]], color)
    for h, w in [(.12, .6), (.89, .99)]:
        b.torus((x, y+h*r, z), w*r, .055*r, cream, 16, 5, flat)
    for i in [-1, 0, 1]:
        start = len(b.v)
        twig(b, 0, 0, 0, r*.44)
        a = i * .65
        place(b, start, (x+.91*r*sin(a), y+.57*r, z+.91*r*cos(a)), rot(a) @ rot(.41, "X"))


def shelf(b, y):
    # Nest the red bowls, with the small blue one peeking out beside them.
    for h in [0, .071]:
        bowl(b, -.655, y+h, .298, .137, ruby)
    bowl(b, -.424, y, .24, .099, "295d8b")
    bowl(b, .549, y, .25, .197, "116052")
    # Folded linen, a silver shaker, double jigger and two corked syrups.
    for i in range(2):
        h = y + .03 + i*.059
        b.box((-.195, h, .265), (.115, .059, .284), cream, .013)
        for x in [-.199, -.18]:
            b.box((x, h, .265), (.01, .06, .286), ruby, .004)
    x, z = -.083, .357
    lathe(b, x, z, [(y+h, r) for h, r in [
        (0, .037), (.011, .041), (.139, .056), (.155, .052), (.176, .033),
        (.18, .022), (.206, .023), (.211, .016)]], pewter)
    for h, r in [(.013, .041), (.139, .056), (.18, .024)]:
        b.torus((x, y+h, z), r, .005, gold if h == .139 else pewter, 12, 4, flat)
    lathe(b, .015, z, [(y, .034), (y+.05, .014), (y+.058, .014), (y+.119, .038)], gold, 12)
    for x, c, size in [(.103, "b80f37", 1), (.204, "187852", .88)]:
        lathe(b, x, .34, [(y+size*h, r) for h, r in [
            (0, .033), (.012, .043), (.096, .043), (.118, .021), (.147, .02)]], c, 12)
        b.torus((x, y+.139*size, .34), .021, .006, brass, 12, 4, flat)
        lathe(b, x, .34, [(y+.145*size, .018), (y+.173*size, .021)], "d99454", 9)


def cabinet(b):
    # Feet, side panels and a dark back inside the three shelf openings.
    b.box((0, .419, -.42), (1.89, .568, .064), bark)
    b.box((0, .145, 0), (1.839, .057, .878), walnut)
    b.box((0, .145, .432), (1.839, .055, .036), cherry, .008)
    b.box((0, .567, 0), (1.766, .242, .888), walnut)
    for s in [-1, 1]:
        x = s*.902
        b.box((x, .425, 0), (.124, .561, .784), mahogany)
        b.box((s*.27, .318, .01), (.049, .287, .849), cherry, .009)
        for z in [-.386, .386]:
            b.box((x, .373, z), (.16, .692, .169), mahogany)
            b.box((x, .046, z), (.17, .089, .181), brass, .017)
            b.box((x, .125, z), (.178, .092, .184), walnut, .016)
        twig(b, x, .393, .473, .17)
    for x in [-.542, 0, .542]:
        b.box((x, .573, .446), (.522, .19, .052), bronze, .012)
        b.box((x, .573, .457), (.506, .174, .057), ruby, .014)
        # Half-round shell pulls with a rolled brass lip.
        b.tube([(x, .562+.063*sin(a*pi/12), .488, .082*cos(a*pi/12), .047*cos(a*pi/12))
                for a in range(7)], 0, gold, 16, tip=True)
        b.box((x, .563, .513), (.171, .014, .061), brass, .005)
        for s in [-1, 1]:
            twig(b, x+s*.155, .574, .489, .093, -.75*s)
            for h in [.513, .633]:
                b.ball((x+.228*s, h, .486), .011, brass, 6, 4)
    shelf(b, .174)
    for i in range(4):
        b.box((0, top-.051, -.39+i*.26), (2.078, .102, .259), shade(cherry, 1.19-.09*(i%3)), .014)
    for s in [-1, 1]:
        for t in [-1, 1]:
            b.box((s*.963, top-.05, t*.463), (.168, .108, .131), brass, .018)
            for x in [.925, .999]:
                b.ball((s*x, top-.051, t*.529), .011, gold, 7, 4)


def churn(b):
    # Red staves with brass hoops. The left crank drives the paddle shaft
    # through an iron bridge and a toothed wheel facing the player.
    start = len(b.v)
    lathe(b, 0, 0, [(0, .199), (.417, .231), (.469, .228)],
          lambda f, a: shade(mahogany, .99 + .29*cos(a*16)), 32, False)
    for i in range(16):
        a = tau * i/16
        b.tube([(.199*sin(a), 0, .199*cos(a)), (.233*sin(a), .458, .233*cos(a))], .004, walnut, 4)
    for h, r in [(.025, .213), (.159, .224), (.408, .242)]:
        lathe(b, 0, 0, [(h-.024, r-.007), (h-.018, r), (h+.017, r), (h+.024, r-.007)], brass, 24)
        if h > .1:
            for j in range(12):
                a = j*tau/12
                b.ball((r*sin(a), h, r*cos(a)), .011, gold, 6, 4)
    twig(b, 0, .28, .227, .135)
    lathe(b, 0, 0, [(.462, .231), (.482, .218)], ruby, 24, False)
    lathe(b, 0, 0, [(.481, .069), (.507, .068), (.512, .039), (.621, .035)], brass)
    bridge = [(-.235, .422, 0), (-.222, .538, 0), (-.144, .592, 0),
              (-.048, .629, 0), (.138, .629, 0), (.207, .59, 0), (.237, .418, 0)]
    b.tube(bridge, .029, iron, 6, ref=(0, 0, 1), curve=3)
    b.tube([(-.31, .523, 0), (-.203, .523, 0)], .041, bronze)
    b.beam((-.302, .525, 0), (-.314, .356, .129), .036, .034, brass, .006)
    b.tube([(-.307, .356, .129), (-.473, .356, .129)], .016, brass)
    b.tube([(-.335, .356, .129, .022), (-.447, .356, .129, .037),
            (-.465, .356, .129, .023)], 0, ruby, 10)
    b.ball((-.476, .356, .129), .02, brass)
    x, y = .145, .615
    b.tube([(x, y, -.02), (x, y, .128)], .028, bronze)
    b.torus((x, y, .083), .095, .019, brass, 24, 6)
    for i in range(12):
        a = tau*i/12
        b.box((x+.113*cos(a), y+.113*sin(a), .083), (.03, .028, .043), brass, .005, rot(a, "Z"))
        if i%2:
            b.tube([(x, y, .083), (x+.089*cos(a), y+.089*sin(a), .083)], .01, brass, 5)
    b.ball((x, y, .124), .024, gold)
    place(b, start, (-.687, top, .054), rot(.1))


def ice_bucket(b):
    x, z = -.316, .117
    lathe(b, x, z, [(top+h, r) for h, r in [
        (0, .101), (.023, .103), (.21, .134), (.217, .13), (.21, .121), (.147, .111)]], pewter)
    for h, r in [(.017, .101), (.213, .133)]:
        b.torus((x, top+h, z), r, .01, pewter, 18, 5, flat)
    for s in [-1, 1]:
        b.ball((x+.126*s, top+.173, z), .024, bronze)
    b.tube([(x+.136*cos(a*pi/14), top+.173-.1*sin(a*pi/14), z+.111*sin(a*pi/14))
            for a in range(15)], .009, brass)
    twig(b, x, top+.149, z+.129, .067)
    for dx, dy, dz, a in [(-.061, .214, .034, -.26), (.041, .211, .061, .3),
                          (.049, .225, -.04, -.4), (-.056, .228, -.054, .19), (0, .276, -.013, .46)]:
        # Thin facets catch the light along the edges of each ice cube.
        start = len(b.v)
        b.box((0, 0, 0), (.091, .088, .09),
              lambda i, u, v: ["2b82d7", "58bdf4", "acfaff", "ffffff"][i], .009)
        b.tube([(-.04, .04, -.033), (-.04, .04, .037), (.036, .04, .04)],
               .0038, "efffff", 4)
        place(b, start, (x+dx, top+dy, z+dz), rot(a, "Z") @ rot(a*1.3))


def chopping_board(b):
    x = .111
    b.box((x, top+.031, .067), (.484, .062, .579), "f2b265", .023)
    b.torus((x-.177, top+.062, -.148), .03, .006, cherry, 12, 4, flat)
    lathe(b, x-.177, -.148, [(top+.061, .03), (top+.064, .028)], walnut, 12)
    # Taper the bevel toward the tip. Lay the knife diagonally on the board.
    start = len(b.v)
    outline = [(-.26, -.039), (-.127, -.056), (.027, -.056), (.027, .052),
               (-.109, .045), (-.186, .02)]
    edge = [b.pt((u, 0, v), "e2f4ff") for u, v in outline]
    blade = [b.pt((u, .01, v*.85-.007), pewter) for u, v in outline]
    b.face(edge, False)
    b.join(edge, blade, False, flip=True)
    b.face(blade[::-1], False)
    b.box((.117, .008, -.018), (.199, .037, .064), walnut, .011)
    b.box((.036, .008, -.018), (.022, .04, .069), pewter, .006)
    for u in [.081, .144, .184]:
        b.ball((u, .028, -.018), .006, gold, 6, 4)
    place(b, start, (x+.027, top+.073, .068), rot(.83))


def cloche(b):
    x, z = .681, .044
    lathe(b, x, z, [(top, .213), (top+.015, .241), (top+.059, .288), (top+.073, .283),
                    (top+.048, .25)], bronze, 28)
    b.torus((x, top+.07, z), .278, .012, brass, 28, 6, flat)
    b.torus((x, top+.084, z), .254, .008, gold, 28, 5, flat)
    lathe(b, x, z, [(top+.053, .253), (top+.084, .253)] + [
        (top+.084+.254*sin(i*pi/20), .253*cos(i*pi/20)) for i in range(1, 10)], gold, 32)
    lathe(b, x, z, [(top+.33, .059), (top+.349, .06), (top+.356, .026), (top+.39, .027)], brass)
    b.ball((x, top+.407, z), (.052, .042, .052), gold, 16, 8)


def snackbar(b):
    cabinet(b)
    churn(b)
    ice_bucket(b)
    chopping_board(b)
    cloche(b)
