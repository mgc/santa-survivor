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
        return shade(hue, light * (1 - 0.38 * ridges(t, a)))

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
        profile=lambda t, a: 1 - .095 * ridges(t, a) - .029 * cos(5 * a + t * 2))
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
                   0, lambda t, a: mix("302637", strand, min(1, 1.31 * t ** 1.49)), 8, curve=3)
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
