"""Breakable pine, in world metres. The cut faces local +Z.
The standing model supplies the moving crown and its exact shadow.
"""
from craft import Clay, tau, pi, sin, cos, random, shade, mix, oak, ivory, wood

sides = 30
height = .60
length = 13.36
cuts = [2.8 + .58 * i for i in range(16)]
angles = [i * tau / sides for i in range(sides)]


def radius(u):
    return .707 - .047 * u


def bark_ring(m, u, y, width):
    ring = []
    for i, a in enumerate(angles):
        b = a + .023 * sin(3 * a + u * 1.2)
        w = width * (1 + .016 * sin(7 * a + u) + .011 * cos(3 * a))
        x, z = w * sin(b), w * cos(b)
        level = y(x, z) if callable(y) else y
        tint = ['64392b', '88543b', '512f2b', '74422e', '8c5840', '583632'][i % 6]
        light = .84 + .12 * sin(i * 4.81 + u * 1.48) + .09 * cos(4 * a - u)
        ring.append(m.pt((x, level, z), shade(tint, light)))
    return ring


def upper(m, prev, start, shift):
    for u in [.95, 1.81, *cuts, length]:
        if u <= start:
            continue
        ring = bark_ring(m, u, u+shift, radius(u))
        m.join(prev, ring, False)
        prev = ring
    m.face(prev, False)
    # Stringy ridges which catch the grazing light between bark plates.
    for i, a in enumerate(angles):
        if i % 3 == 1:
            continue
        ridge = []
        for u in [.94, 1.8, 2.8, *cuts[1:10]]:
            b = a+.03*sin(4*a+1.2*u)
            r = radius(u) * .988
            ridge.append((r*sin(b), u+shift, r*cos(b), .055*r, .031*r))
        m.tube(ridge, 0, shade(wood, .53+.37*sin(i*1.7)), 4, smooth=False,
               ref=(cos(a), 0, -sin(a)), cap=False)


def disc(m, r, flip=False):
    # Separate pale sapwood from the thin dark bark. Rings share the warp
    # of the sawn face rather than floating in front of it.
    sign = -1 if flip else 1
    prev = None
    for f, tint in [(.04,'a36131'),(.12,'eaa454'),(.20,'ffd58a'),(.215,'b8652b'),
                    (.26,'efa24b'),(.39,'ffd480'),(.41,'c57636'),(.48,'ec9b4b'),
                    (.61,'ffcc72'),(.63,'b87134'),(.68,'efa94d'),(.81,'ffc067'),
                    (.83,'bc7538'),(.90,'ffe19a'),(.925,'ffdf91'),(.941,'89502e'),
                    (1.025,'553126')]:
        ring = []
        for a in angles:
            b = f*(1+.021*sin(3*a+f)+.013*cos(5*a))
            y = r*sign*(.016 + f*(.012*sin(7*a)+.016*cos(4*a)))
            ring.append(m.pt((r*(b*sin(a)+.082*(1-f)), y, r*b*cos(a)),
                             shade(tint, .95+.05*sin(a*7+f))))
        if prev:
            m.join(prev,ring,False,flip=not flip)
        else:
            m.face(ring[::-1] if flip else ring,False)
        prev=ring


def splinters(m, rng, upward, count):
    for j in range(count):
        a = (j+rng.random()) * tau / count
        r = rng.uniform(.24,.58)
        x,z=r*sin(a),r*cos(a)
        h = rng.uniform(.045,.189)*(1 if upward else -1)
        if j%4 == 2:
            h *= 1.41
        m.tube([(x,-.08 if upward else .08,z,.04),
                (x,0,z,.053), (x+sin(a)*.05,h,z+cos(a)*.06)],
               0, lambda t,k: mix('c37837',ivory,t),4,tip=True,smooth=False)


def timber(roots):
    rng = random.Random(4910)
    foot=Clay()
    roots(foot,r=1.12,steep=True,stump=True)
    ring=bark_ring(foot,-1,-.58,.89)
    belt=bark_ring(foot,0,.26,.776)
    foot.join(ring,belt,False)
    # Split the bark down two inclined planes. Only the exposed front
    # opens into the V. Both cheeks end at the same recessed chord.
    lip=.73
    depth=.222
    width=depth/cos(6*tau/sides)
    def edge(z):
        return max(0,z-depth)
    low=bark_ring(foot,0,lambda x,z:lip-edge(z)*.335,width)
    high=bark_ring(foot,0,lambda x,z:lip+edge(z)*.665,width)
    foot.join(belt,low,False)
    upper(foot,high,0,height)
    for face, sign in [(low,1),(high,-1)]:
        prev=None
        for t, color in [(0,'ffdb8a'),(.12,'ffdf96'),(.163,'ce7134'),
                         (.207,'ffbf65'),(.38,'f3a848'),(.435,'bb6937'),
                         (.502,'ef9940'),(.78,'c66325'),(1,'65321d')]:
            row=[]
            for i in range(-6,7):
                x,z,y=foot.v[face[i]]
                far=max(0,1-(i/6)**2)
                z=-z
                surface=(x, y+(lip-y)*t+.009*far*sin(i*4)*sin(t*pi),
                         z+(depth-z)*t*min(1,far*5))
                row.append(foot.pt(surface,shade(color,(.71 if sign<0 else 1.21)*rng.uniform(.88,1.12))))
            if prev:
                foot.join(prev,row,False,closed=False,flip=sign<0)
            prev=row
    for i in range(14):
        a=rng.uniform(-.93,.93)
        x,z=width*sin(a),width*cos(a)
        y=lip-edge(z)*.335
        foot.tube([(x,y-.04,z-.02,.014),(x+.01,y+.009,z+.01,.024),
                   (x+.015,y+.045,z+rng.uniform(.05,.125))],0,
                  rng.choice([ivory,oak,'e4983a']),4,tip=True,smooth=False)
    foot.build("TimberNotch")

    log=Clay()
    butt=bark_ring(log,0,0,radius(0))
    upper(log,butt,0,0)
    disc(log,radius(0),True)
    splinters(log,rng,False,17)
    for j in range(24):
        u=rng.uniform(5.7,11.1)
        a=j*2.4
        reach=radius(u)+rng.uniform(.155,.34)
        x,z=reach*sin(a),reach*cos(a)
        log.tube([(x*.36,u,z*.36,.086),(x,u+.04,z,.045)],0,wood,6)
        log.tube([(x,u+.04,z),(x*1.012,u+.04,z*1.012)],.043,ivory,6)
    log.build("TimberBole")
    cap=Clay()
    disc(cap,1)
    cap.build("TimberCap")
    teeth=Clay()
    splinters(teeth,rng,True,24)
    teeth.build("TimberBreak")

