"""Copper Crown. Three copper plates lift out of a permanent basalt bed."""
from carving import turn
from craft import Clay, cos, sin, tau, shade, snow, random

copper = "e16a3d"


def crag(m, rng, x, z, w, d, h, yaw, slope, cap=True):
    # Angular blocks settle well below the trail, including on the steep side.
    # Carry the same inclined plane into the snow so it hugs the ledge.
    with turn([m], x, z, yaw):
        rim = []
        for i in range(7):
            a = i * tau / 7 + rng.uniform(-.16, .16)
            k = rng.uniform(.88, 1.14)
            rim.append((w * k * cos(a), -d * k * sin(a), rng.uniform(-.04, .04),
                        rng.choice(["34405c", "4c536e", "393f56", "566382", "52526a"])))
        prev = None
        for y, size, light in [(-.55, 1.09, .24), (.04, 1.14, .59),
                               (h * .86, .91, .93), (h, .76, 1.31)]:
            ring = []
            for u, v, notch, tint in rim:
                ring.append(m.pt((u * size + .13 * y, y + slope * u + notch, v * size),
                                 shade(tint, light)))
            if prev:
                m.join(prev, ring, False)
            prev = ring
        m.face(ring, False)
        if not cap:
            return
        prev = None
        for y, size, light in [(-.057, .83, .43), (.025, .89, .79), (.086, .64, 1.08)]:
            ring = []
            for u, v, notch, _ in rim:
                ring.append(m.pt((u * size + .13 * h, h + y + slope * u + notch, v * size),
                                 shade(snow, light)))
            if prev:
                m.join(prev, ring)
            prev = ring
        m.face(ring)


def plate(m, rng, x, z, yaw, w, d, height, lean, pitch, cut):
    # Two ledges on a broken chisel end. The vertical step runs across
    # the thickness of the plate so it also reads from the back.
    outline = [(-.96, .66), (-.79, 1), (.12, .97), (.25, .97), (.78, .90), (1, .58),
               (.96, -.67), (.72, -.97), (.32, -1), (.21, -1), (-.74, -.93), (-1, -.49)]
    steps = [.93, .99, 1, .86, .88, .82, .88, .91, .89, 1.02, 1.03, .97]
    if height < 1.5:
        steps = [.9, .94, .98, 1.04, 1, .98, .94, .96, 1, .95, .87, .89]
    with turn([m], x, z, yaw):
        def point(u, v, t, size=1):
            return (u * w * size + lean * t,
                    .14 + (height - .14 + u * cut - .065 * v) * t,
                    v * d * size + pitch * t)

        # Separate colours on each side of a crease sharpen the broad planes.
        # The irregular raised edge of the patina follows the base of each one.
        root, patina, tips, middle, lip, top = [], [], [], [], [], []
        for i, (u, v) in enumerate(outline):
            root.append(point(u, v, 0, .77))
            patina.append(point(u, v, rng.uniform(.24, .33)))
            middle.append(point(u, v, rng.uniform(.56, .75), rng.uniform(.97, 1.14)))
            length = rng.uniform(.24, .78)
            tips.append(tuple(a + (b - a) * length for a, b in zip(patina[-1], middle[-1])))
            lip.append(point(u, v, steps[i] - .032))
            top.append(point(u, v, steps[i], .91))
        for i in range(len(outline)):
            light = [.39, .65, 1.06, .81, .66, .96, .36, .67, 1.15, .71, 1, .58][i]

            def pair(rim, tint):
                return [m.pt(rim[j], shade(tint, light * rng.uniform(.65, 1.35)))
                        for j in (i-1, i)]

            # Thin tongues of oxidation meet the raw copper at a sharp seam.
            base = pair(patina, "396f6e")
            m.join(pair(root, "173033"), base, False, False)
            notch = tuple(.41 * a + .59 * b for a, b in zip(patina[i-1], patina[i]))
            low = m.pt(notch, shade("396f6e", light))
            left, right = pair(tips, "69988b")
            m.face((base[0], low, left), False)
            m.face((low, base[1], right), False)
            low = m.pt(notch, shade("a43a28", light))
            left, right = pair(tips, "b55239")
            upper = pair(middle, copper)
            m.face((left, low, upper[0]), False)
            m.face((low, right, upper[1]), False)
            m.face((upper[0], low, upper[1]), False)
            # Split the broad planes diagonally where the copper fractured.
            edges = pair(lip, "e57648")
            m.face((upper[0], upper[1], edges[0]), False)
            mid = m.pt(middle[i], shade("cd5834", light))
            rim = m.pt(lip[i-1], shade("f59152", light))
            m.face((mid, edges[1], rim), False)
            m.join(pair(lip, "ffc080"), pair(top, "ffb671"), False, False)
        # Cap the two ledges and the riser. A sliver of exposed metal catches
        # the grazing light along the high edge.
        for ids, tint in [([10, 11, 0, 1, 2, 9], "ff9452"), ([9, 2, 3, 8], "a04025"),
                          ([8, 3, 4, 5, 6, 7], "ef7942")]:
            m.face([m.pt(top[i], shade(tint, rng.uniform(.88, 1.34))) for i in ids], False)
        m.tube([(*top[0], .002), (*top[1], .012), (*top[2], .003)], 0, "ffcf93", 4)


def copper_crown():
    rock, ore = Clay(), Clay()
    rng = random.Random(457)
    crag(rock, rng, 0, 0, .95, .86, .22, .3, 0, False)
    # The splintered rear wall remains visible between plates from above.
    crag(rock, rng, -.09, -.56, .52, .41, .77, -.36, .24)
    crag(rock, rng, .59, -.38, .49, .37, .64, .71, .39, False)
    crag(rock, rng, -.68, -.31, .43, .43, .53, -.64, -.33)
    crag(rock, rng, -.76, .28, .40, .45, .31, .12, -.09, False)
    crag(rock, rng, .78, .18, .38, .46, .39, .13, .13)
    crag(rock, rng, -.47, .71, .41, .38, .22, .35, -.15)
    crag(rock, rng, .26, .73, .46, .37, .39, -.17, .30)
    crag(rock, rng, .88, .58, .32, .35, .19, .61, -.08, False)
    crag(rock, rng, -.17, .99, .28, .21, .12, -.51, .05, False)
    plate(ore, rng,  .03, -.08, .13, .45, .242, 1.54, -.39, .02, -.08)
    plate(ore, rng,  .21,  .18, -.19, .371, .239, 1.15,  .49, .08,  .15)
    plate(ore, rng, -.16,  .32, .35, .33, .221,  .84, -.48, .06, -.09)
    rock.build("VeinRock")
    ore.build("CopperVein")


def nugget(m):
    # A chipped-off end with the same copper planes and a strip of patina.
    # Keep the hand and the sled's packing cell centred on its widest point.
    rim = [(-.15, .042, .94), (-.081, .12, .75), (.106, .096, .48),
           (.162, .011, .77), (.115, -.098, .63), (-.046, -.112, .87),
           (-.142, -.064, .92)]
    prev = None
    for y, size, dx, tint in [(-.105, .61, -.012, "402e36"), (-.025, 1, 0, "873626"),
                              (.064, .87, .013, copper), (.108, .52, .008, "ffb771")]:
        ring = []
        for i, (u, v, k) in enumerate(rim):
            color = "307d70" if i in (0, 6) and y < 0 else tint
            ring.append(m.pt((u * size + dx, y * k - .25 * u, v * size), shade(color, .39 + .88 * k)))
        if prev:
            m.join(prev, ring, False)
        else:
            m.face(ring[::-1], False)
        prev = ring
    m.face(ring, False)
