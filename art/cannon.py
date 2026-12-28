"""The red carronade. Y up, gun points down -Z. Local origins for the
barrel's recoil, pivoting rope handles and iron round match cannon-body.ts.
"""
from craft import *


def carronade():
    random.seed(1798)
    vermilion = 'bf3528'
    heart = '8c2622'
    edge = 'f0874b'
    gunmetal = '424050'
    band = '56505b'
    stud = '957368'
    chalk = 'ffe5ad'
    finish.update({
        gunmetal: (.523, .74), band: (.442, .83), stud: (.351, .83),
        vermilion: (.58, 0), heart: (.67, 0),
    })

    # Three individual yarns spiral around the changing tangent of the cord.
    def hemp(g, points, r, turns, steps):
        line = [V(p) for p in path(points, steps)]
        paths = [[], [], []]
        axis = V((1, 0, 0)) if abs((line[1]-line[0]).normalized().x) < .9 else V((0, 0, 1))
        for i, p in enumerate(line):
            d = (line[min(i+1, len(line)-1)]-line[max(i-1, 0)]).normalized()
            b = d.cross(axis).normalized()
            axis = b.cross(d).normalized()
            for j in range(3):
                a = tau*(j/3 + turns*i/(len(line)-1))
                paths[j].append(p + (axis*cos(a) + b*sin(a)) * r*.46)
        for strand, color in zip(paths, ['edb461','cb8140','f2bd6b']):
            g.tube(strand, r*.566, color, 6)

    g = Clay()
    # A single continuous casting. Return along the inside of the bore so the
    # muzzle has a worn face, a bright inner bevel and a genuinely dark throat.
    rows = [
        (1.857,.016,iron), (1.838,.154,iron), (1.794,.198,band),
        (1.74,.209,band), (1.68,.19,iron), (1.65,.158,iron),
        (1.612,.159,iron), (1.588,.335,iron), (1.547,.364,band),
        (1.51,.365,band), (1.49,.48,iron), (1.42,.6,gunmetal),
        (1.287,.704,gunmetal), (1.12,.748,gunmetal), (.99,.754,gunmetal),
        (.631,.744,gunmetal), (.17,.727,gunmetal), (-.239,.702,gunmetal),
        (-.565,.678,gunmetal), (-1.06,.642,gunmetal), (-1.402,.636,gunmetal),
        (-1.55,.649,gunmetal), (-1.69,.694,gunmetal), (-1.739,.726,band),
        (-1.786,.734,iron), (-1.794,.753,bronze), (-1.827,.761,brass),
        (-1.85,.755,bronze), (-1.866,.737,iron), (-1.881,.738,iron),
        (-1.889,.761,bronze), (-1.907,.773,brass), (-1.984,.774,brass),
        (-2.018,.75,brass), (-2.02,.729,bronze), (-2.02,.713,band),
        (-2.02,.551,gunmetal), (-2.015,.534,stud), (-1.981,.511,iron),
        (-1.931,.51,'292435'), (-1.688,.505,'161224'), (-1.34,.503,'0d0a16'),
        (-.885,.501,'090714'), (-.868,.014,'090714'),
    ]
    def casting(z, r, col):
        row = []
        for j in range(32):
            a = tau*j/32
            patina = 1 + .085*sin(a*13 + z) + .038*sin(5*a-z*8) + .048*cos(a*7-z*4)
            row.append(g.pt((r*cos(a),r*sin(a),z),shade(col,patina*(.88+.14*sin(a)))))
        return row
    prev = None
    for z,r,col in rows:
        ring = casting(z,r,col)
        if prev:
            g.join(prev,ring,flip=True)
        else:
            g.face(ring,False)
        prev = ring
    g.face(prev[::-1],False)
    for z,r,w in [(-.38,.698,.23),(1.106,.749,.122)]:
        g.tube([(0,0,z+u*w,r+lip) for u,lip in
                [(-.58,-.02),(-.5,.027),(-.4,.043),(.4,.044),(.5,.026),(.58,-.02)]],
               0,band,32,cap=False)
        for j in range(14):
            a=tau*j/14
            g.ball(((r+.037)*cos(a),(r+.037)*sin(a),z),.042,stud,7,4)
    g.torus((0,.858,.52),.21,.085,band,24,9,rot(pi/2))
    g.box((0,.734,.52),(.24,.111,.65),band,.052)
    # A raised touch hole and brass plate on the breech.
    g.box((0,.722,1.302),(.181,.054,.185),bronze,.018,rot(.31,'X'))
    g.tube([(0,.725,1.3),(0,.775,1.314)],.054,brass)
    g.tube([(0,.753,1.31),(0,.78,1.319)],.029,coal)
    g.build('Carronade')

    g = Clay()
    # Broad timber runners have a dark rebate between the boards. Vary the
    # exposed end grain and chip the paint where the corners drag in snow.
    for y,h,w,d,c in [(.095,.25,2.024,3.71,vermilion),(.379,.323,1.967,3.637,heart),
                      (.674,.29,2.039,3.72,vermilion)]:
        def weather(i,x,z):
            if i==3 and (x*z>0 or y<.2): return mix(c,edge,.36)
            return shade(c,.86 + .11*i + .046*sin(z*8+x))
        g.box((0,y,0),(w,h,d),weather,.036)
        for side in [-1,1]:
            for j in range(14):
                z=rand(-1.69,1.69)
                height=y+rand(-.34,.34)*h
                l=rand(.028,.168)
                # Tapered strokes of wood showing through the paint.
                g.face([g.pt((side*(w/2+.003),height+v,z+t),col) for t,v,col in
                        [(-l,.0,c),(.3*l,.012,choice([edge,heart,heart,bronze])),
                         (l,.006,c),(-.25*l,-.009,c)]][::side],False)

    def snowstar(x,y,z,side,size,flank=False):
        def dot(u,v):
            if flank:
                return g.pt((x,y+v*size,z-u*size),chalk)
            return g.pt((x+u*size,y+v*size,z),chalk)
        for j in range(4):
            a=j*pi/2
            def facet(vertices):
                g.face([dot(u*cos(a)-v*sin(a),v*cos(a)+u*sin(a))
                        for u,v in vertices][::side],False)
            facet([(-.145,0),(.145,0),(0,1)])
            facet([(-.024,.053),(.053,-.024),(.73,.669),(.669,.73)])
            for i in range(2):
                branch=[(.481,.494),(.546,.51),(.538,.825),(.474,.704)]
                facet(branch if not i else [(v,u) for u,v in reversed(branch)])
    for side in [-1,1]:
        # Inset field for the winter star on both ends, clear of all six ropes.
        g.box((0,.445,side*1.854),(1.22,.664,.06),heart,.03)
        snowstar(0,.453,1.887*side,side,.294)
        for hand in [-1,1]:
            g.box((hand*.721,.41,side*1.854),(.16,.834,.106),band,.021)
            for y in [.119,.409,.697]:
                g.ball((hand*.721,y,side*1.91),(.044,.044,.031),stud,8,4)
            z=hand*.612
            g.box((side*1.008,.419,z),(.097,.836,.145),band,.02)
            g.box((side*.906,.81,z),(.272,.067,.145),band,.012)
            for y in [.126,.393,.689]:
                g.ball((side*1.056,y,z),(.032,.046,.046),stud,8,4)
        g.box((side*.674,.865,.044),(.424,.213,2.436),heart,.024)
        for z in [-.877,.792]:
            # Tapered bolsters cradle the casting, an iron cheek on each.
            old=None
            for y,w,c in [(.812,.431,heart),(1.313,.268,vermilion),(1.339,.244,edge)]:
                ring=[g.pt((side*.706+x,y,z+dz),c) for x,dz in
                      [(.187,w),(.187,-w),(-.187,-w),(-.187,w)]]
                if old: g.join(old,ring,False)
                old=ring
            g.face(old,False)
            g.box((side*.896,1.082,z),(.064,.543,.255),iron,.018)
            for y,r in [(.943,.042),(1.217,.089)]:
                g.tube([(side*.923,y,z),(side*.967,y,z),(side*.978,y,z,r*.75)],r,stud,8)
        for z in [-1.22,0,1.22]:
            for sign in [-1,1]:
                # Shackle pins are also the exact pivots of the moving loops.
                at=z+sign*.291
                g.box((side*1.041,.622,at),(.075,.174,.148),iron,.018)
                g.tube([(side*1.054,.624,at),(side*1.123,.624,at)],.053,stud,8)
            if z==0:
                # The new middle loop frames the original winter star.
                g.box((side*1.021,.572,0),(.017,.411,.386),heart,.007)
                snowstar(side*1.032,.581,0,side,.177,True)
            else:
                g.face([g.pt((side*1.022,.657+h,z+v),chalk) for h,v in
                        [(0,-.051),(.067,0),(0,.051),(-.067,0)]][::side],False)
    hemp(g,[(-.854,1.18,.834),(-.853,1.65,.776),(-.714,2.075,.65),
            (-.48,2.361,.573),(0,2.516,.534),(.48,2.361,.573),
            (.714,2.075,.65),(.853,1.65,.776),(.854,1.18,.834)],.074,6,9)
    g.build('CannonBed')

    g = Clay()
    # Shared swinging grip. At ±15 cm from centre the mitten meets the
    # braid about 30 cm below the pin, even as the whole loop rotates.
    hemp(g,[(0,0,-.291),(0,-.144,-.283),(0,-.275,-.196),
            (0,-.327,0),(0,-.275,.196),(0,-.144,.283),(0,0,.291)],.057,2.7,6)
    for side in [-1,1]:
        for j in range(3):
            g.torus((0,-.034-.039*j,side*.29),.056,.018,'e79c3b',10,5,rot(pi/2,'X'))
    g.build('HempGrip')
    g=Clay()
    g.ball((0,0,0),.29,lambda t,a:shade(gunmetal,.33+t*.82),18,11)
    g.build('IronShot')
