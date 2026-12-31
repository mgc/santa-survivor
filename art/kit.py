"""Workshop goods, carried supplies and defensive kit. Y up, forward -Z.
All pieces keep the same origin when carried, dropped or staged. Tools pivot
at the mitten. Each rigid layer is one vertex-painted mesh after export.
"""
import os, sys
sys.path.insert(0,os.path.dirname(__file__))
from craft import *
from cannon import carronade
from armor import cuirass
from copper import copper, nugget

clean()
blue='237ab2'
blueblack='163860'
ruby='de231c'
green='16704d'
silver='afbfd4'
honey='ffdf61'
tan='d79a55'
linen='fff1c9'
teal='1de2c5'
finish.update({ruby:(.463,0.), silver:(.29,.95), copper:(.316,.96), tan:(.617,0.)})
def pipe(mesh,a,b,r,c,n=10):
    mesh.tube([a,b],r,c,n)

def wheel(mesh,x,y,z,r,face=1):
    for d,t,col in [(.025,r,dark),(.048,.78*r,ruby),(.068,.38*r,brass)]:
        pipe(mesh,(x,y,z),(x,y,z+d*face),t,col,14)
    mesh.torus((x,y,z+.053*face),r*.65,.007,honey,12,4)

# Carriages, wind-up heads and a carved pine bird
g=Clay()
g.box((0,.17,0),(.79,.14,.29),green)
g.box((.205,.324,0),(.28,.31,.305),ruby,.035)
g.box((.205,.484,0),(.346,.045,.35),brass)
pipe(g,(-.34,.29,0),(.1,.29,0),.129,'289e84',14)
for x in [-.35,-.155,.035]:
    pipe(g,(x-.013,.29,0),(x+.013,.29,0),.136,brass,14)
g.tube([(-.225,.39,0,.05),(-.225,.487,0,.04),(-.225,.543,0,.085),(-.225,.555,0,.085)],0,iron,12)
pipe(g,(-.225,.51,0),(-.225,.532,0),.083,brass,12)
for side in [-1,1]:
    g.box((.2,.373,.154*side),(.175,.128,.013),blueblack)
    g.box((.17,.38,.164*side),(.022,.105,.006),snow)
    for x in [-.27,-.053,.21]:
        wheel(g,x,.12,.15*side,.111,side)
g.build('Train')

g=Clay()
g.ball((0,.244,0),(.275,.176,.151),lambda t,a:mix('fc652b',pine,t),16,10)
g.ball((.141,.406,0),.145,'da4b2c',16,9)
g.tube([(.194,.395,0,.069),(.383,.383,0,.003)],0,honey,9)
for s in [-1,1]:
    g.ball((.185,.439,.126*s),.029,coal)
    g.ball((.193,.448,.15*s),.009,ivory,6,4)
    for i in range(3):
        g.tube([(-.008,.308,.105*s,.068),(-.113,.306,.147*s,.071),(-.314,.286+i*.036,(.08+i*.032)*s,.01)],0,shade('23817b',1+i*.25),7)
    g.beam((.032,.115,.079*s),(.032,.037,.079*s),.029,.03,brass)
    g.box((.05,.021,.079*s),(.132,.042,.059),tan)
g.tube([(-.13,.25,0,.074),(-.388,.391,0,.034)],0,blue,8)
g.build('Bird')

g=Clay()
g.box((0,.297,0),(.326,.28,.217),blue,.056)
g.box((0,.286,.116),(.234,.163,.026),blueblack,.026)
g.torus((0,.3,.131),.053,.011,brass,12,5)
g.box((0,.505,0),(.39,.222,.242),'609bdd',.05)
g.box((0,.509,.119),(.324,.151,.03),'142739',.028)
for s in [-1,1]:
    g.ball((.087*s,.518,.144),(.026,.034,.016),teal)
    g.ball((.198*s,.51,0),(.046,.065,.067),brass)
    pipe(g,(s*.094,.608,0),(s*.127,.686,0),.01,silver)
    g.ball((s*.127,.697,0),.026,fire)
    g.ball((s*.168,.37,0),.057,brass)
    pipe(g,(s*.184,.369,0),(s*.228,.221,.023),.038,silver)
    g.ball((s*.231,.211,.033),.057,blueblack)
    g.torus((s*.233,.18,.073),.052,.015,brass,10,5)
    g.box((.087*s,.102,0),(.094,.191,.112),silver)
    g.box((.09*s,.048,.029),(.141,.094,.198),blueblack,.031)
    g.box((.09*s,.063,.128),(.068,.014,.009),fire)
g.build('Robot')

g=Clay()
for h,c in [(.081,coal),(.174,'f0ede0'),(.258,'293047')]:
    g.box((0,h,0),(.758,.095,.424),c,.033)
g.box((.032,.171,.215),(.427,.024,.014),coal)
g.ball((-.28,.175,.217),.022,green)
g.box((-.27,.27,.214),(.138,.016,.009),teal)
for i in range(11):
    g.box((.06+i*.021,.308,.069),(.01,.01,.203),coal)
g.box((-.152,.371,.018),(.334,.14,.169),snow,.048,rot(.172))
for s in [-1,1]:
    g.ball((-.152+.145*s,.35,.102),(.066,.091,.115),snow)
g.box((-.246,.439,.026),(.089,.012,.027),coal)
g.box((-.246,.441,.026),(.027,.014,.089),coal)
for i,c in enumerate([blue,ruby,green,honey]):
    a=i*pi/2
    g.ball((-.07+.039*cos(a),.441,.046+.039*sin(a)),.014,c,7,4)
g.build('Console')

# Pocket radio. A brass aerial socket, red thumb key and enamel case
# keep the silhouette readable even on the back of a moving sled.
g=Clay()
g.box((0,.267,0),(.385,.534,.215),coal,.05)
g.box((0,.278,.012),(.407,.46,.222),ruby,.044)
g.box((0,.381,.023),(.416,.218,.232),honey,.04)
g.box((0,.381,.135),(.33,.15,.031),pine)
g.box((-.031,.382,.152),(.219,.099,.012),teal)
for i in range(4):
    g.box((-.102+.044*i,.36+.007*i,.16),(.022,.021+.014*i,.009),pine)
for y,c in [(.412,ruby),(.352,linen)]:
    g.ball((.118,y,.15),(.022,.022,.014),c,8,4)
for i in range(4):
    g.box((0,.11+.041*i,.122),(.261-.018*(i-1.5)**2,.022,.017),coal)
g.box((-.211,.303,0),(.046,.15,.102),coal)
g.box((-.236,.303,0),(.028,.107,.081),ruby)
g.box((0,.283,-.116),(.182,.291,.031),pine)
g.box((0,.408,-.138),(.177,.041,.026),brass)
for x,r,c in [(-.118,.049,brass),(.103,.066,iron)]:
    pipe(g,(x,.516,0),(x,.576,0),r,c,12)
pipe(g,(.103,.576,0),(.103,.592,0),.061,ruby,12)
g.box((.103,.594,-.025),(.015,.01,.052),linen)
g.tube([(-.118,.57,0,.034),(-.118,.64,0,.022),(-.118,.814,0,.018)],0,coal,10)
for y in [.604,.63]:
    pipe(g,(-.118,y,0),(-.118,y+.012,0),.032,brass)
g.ball((-.118,.823,0),.038,ruby)
g.build('WalkieTalkie')

# Paper and tags stay on the parcel when a bow is added at the second mat.
for name,body,lid in [
      ('Package','ce2924','f13824'),('Gala','1959aa','227ed2'),
      ('BowGift','0f6c58','1f9571'),('Bag','b7793e','963f29')]:
    g=Clay()
    bag=name=='Bag'
    w=.577 if bag else .645
    h=.65 if bag else .47
    d=.33 if bag else .493
    g.box((0,h*.5,0),(w,h,d),body,.011)
    g.box((0,h*.946,0),(w+.031,.113,d+.036),lid,.012)
    if bag:
        for s in [-1,1]:
            g.tube([(-.131,h,.092*s),(-.095,h+.124,.092*s),(0,h+.151,.092*s),(.095,h+.124,.092*s),(.131,h,.092*s)],.014,brass,7,curve=3)
    elif name!='Package':
        # Printed snowflakes and a narrow foil edge distinguish Fancy paper
        # from plain red paper, even before a gift earns its satin bow.
        g.box((0,.406,0),(w+.035,.014,d+.04),honey,.004)
        for s in [-1,1]:
            for x,y,r in [(-.19,.266,.086),(.18,.134,.066),(0,.174,.04)]:
                for j in range(3):
                    a=j*pi/3
                    dx,dy=r*cos(a),r*sin(a)
                    g.beam((x+dx,y+dy,s*.249),(x-dx,y-dy,s*.249),.014,.008,linen)
            for k in [-1,1]:
                g.box((s*.19,.502,k*.14),(.068,.004,.068),linen,.001,rot(pi/4,'Y'))
    g.tube([(0,h+.033,.064),(.106,h+.077,.24),(.155,h-.049,.292)],.008,tan,6,curve=2)
    g.box((.169,h-.086,.291),(.182,.119,.021),linen,.013,rot(.15,"Z"))
    g.ball((.112,h-.071,.311),.017,red,7,5)
    g.build(name)

# Two crossing lengths of satin. Match the lid and the little step at its lip.
satin='ffae19'
g=Clay()
for s in [-1,1]:
    for x,z,w,d in [(.324,0,.009,.092),(0,.249,.092,.009)]:
        g.box((s*x,.198,s*z),(w,.395,d),satin,.003)
        g.box((s*(x+.017 if x else 0),.447,s*(z+.017 if z else 0)),(w,.123,d),satin,.003)
g.box((0,.504,0),(.682,.012,.092),satin,.004)
g.box((0,.508,0),(.092,.012,.537),honey,.004)
g.build('GiftSash')

# A folded loop pinches to a narrow neck at each end. The knot is the
# animation pivot, so the loops can spring open on the tying mat.
g=Clay()
def silk(t,a):
    return mix(satin,'fff3a1',.24+.68*abs(cos(a))**6+.08*sin(t*tau))
for s in [-1,1]:
    g.tube([(.018*s,.045,0,.035,.013),(.126*s,.139,-.02,.071,.016),
            (.235*s,.175,-.026,.089,.015),(.284*s,.121,0,.095,.014),
            (.226*s,.055,.017,.081,.016),(.099*s,.035,.016,.059,.015),
            (.018*s,.049,0,.031,.016)],0,silk,10,ref=(0,0,1),curve=3)
    g.tube([(.012*s,.043,.008,.035,.012),(.083*s,.031,.093,.055,.013),
            (.134*s,.039,.159,.056,.014),(.211*s,.023,.222,.06,.011)],
           0,silk,10,ref=(1,0,0),curve=3)
g.box((0,.079,.008),(.125,.13,.148),honey,.044,rot(.12,'Z'))
g.ball((0,.085,.076),(.045,.042,.025),ruby,9,5)
g.build('GiftBow')

# Little bundles of gathered raw materials.
for name in ['Stick','Stone','Pinecone','Copper','Lanternbug','Holly']:
    g=Clay()
    if name=='Stick':
        for z in [-.04,.039]:
            g.tube([(-.296,0,z,.026),(-.079,.045,z,.035),(.08,.033,z,.029),(.28,.061,z,.02)],0,oak,7)
            g.tube([(0,.04,z),(.13,.145,z)],.018,tan,6)
            g.ball((-.298,0,z),.024,tan,6,4)
    if name=='Stone':
        g.ball((0,0,0),(.151,.109,.118),lambda t,a:mix(iron,silver,t),8,5,noise=.16)
    if name=='Copper':
        nugget(g)
        # Advance past the old nugget's noise without rerolling the other kit.
        random.getrandbits(520 * 32)
    if name=='Pinecone':
        g.ball((0,.054,0),(.081,.105,.081),bark,7,5)
        for j in range(4):
            for i in range(7):
                a=tau*(i+.5*j)/7
                r=.041+.037*sin(pi*j/4)
                g.ball((r*cos(a),.038*j,r*sin(a)),(.031,.043,.032),shade(oak,rand(.81,1.35)),6,4)
    if name=='Lanternbug':
        g.ball((0,.04,0),.105,'8cfff4')
        for s in [-1,1]:
            g.tube([(0,.04,0,.046),(.114*s,.124,0,.066),(.069*s,.207,0,.003)],0,teal,8,curve=3)
    if name=='Holly':
        for j in range(5):
            a=tau*j/5
            g.ball((.063*cos(a),.04+.035*cos(2*a),.056*sin(a)),.059,shade(ruby,rand(.77,1.2)),8,5)
        g.tube([(0,.051,0,.016),(.048,.164,0,.082),(.153,.234,0,.003)],0,green,6)
    g.build(name)

# Tools are shaped around the grip at (0,0,0), cutting edge toward -Z.
for name in ['Axe','Pick','Saw','Snips','Wand','Cane','Sword','Bow','Gun','Grenade']:
    g=Clay()
    if name in ['Axe','Pick']:
        g.tube([(0,-.31,.055,.054),(0,-.229,.036,.05),(0,.042,0,.043),(0,.41,-.02,.04),(0,.596,0,.043)],0,oak,9,curve=2)
        for y in [-.235,.161,.376,.41,.444,.555]:
            pipe(g,(0,y,-.01),(0,y+.02,-.01),.056,brass if y>.4 else bark)
        if name=='Axe':
            g.tube([(0,.51,.12,.058,.071),(0,.511,-.057,.065,.076),(0,.487,-.19,.052,.094),(0,.472,-.304,.023,.161),(0,.461,-.361,.009,.172)],0,lambda t,a:mix(iron,silver,t*t),10)
            g.tube([(0,.289,-.358),(0,.421,-.387),(0,.546,-.38),(0,.627,-.35)],.016,snow,7,curve=2)
        else:
            g.tube([(0,.303,-.525,.006),(0,.463,-.325,.041),(0,.527,0,.083),(0,.46,.28,.048),(0,.341,.42,.013)],0,lambda t,a:shade(silver,.85-.37*sin(t*pi)),8,curve=3)
    if name=='Saw':
        g.tube([(0,-.092,0),(0,-.136,.168),(0,.178,.125),(0,.184,-.08),(0,-.077,-.081),(0,-.092,0)],.037,oak,9,curve=2)
        g.tube([(0,.139,-.021,.017,.102),(0,.656,-.058,.016,.09),(0,.832,-.101,.015,.026)],0,silver,8)
        for i in range(13):
            g.tube([(0,.183+.041*i,-.096-.003*i,.027),(0,.18+.041*i,-.171-.003*i,.002)],0,iron,5)
    if name=='Snips':
        for s in [-1,1]:
            g.torus((.041*s,0,0),.064,.017,ruby,14,6)
            g.tube([(.056*s,.046,0,.017),(0,.168,0,.019),(-.097*s,.435,0,.004)],0,silver,7)
        g.ball((0,.171,0),.031,brass)
    if name=='Wand':
        # A lacquered spindle, striped like a peppermint stick. The ridged
        # five-point tin star is faced on both sides for the chase camera.
        g.tube([(0,-.206,0,.035),(0,-.151,0,.051),(0,.132,0,.039),
                (0,.17,0,.036),(0,.524,0,.022)],0,blueblack,12)
        g.ball((0,-.192,0),(.064,.067,.064),ruby)
        for y,r in [(-.164,.059),(.127,.052),(.157,.046),(.44,.039),(.48,.047)]:
            pipe(g,(0,y,0),(0,y+.025,0),r,brass,12)
        for k in range(2):
            stripe=[]
            for j in range(49):
                a=tau*j/15+pi*k
                r=.03-.009*j/48
                stripe.append((r*cos(a),.188+.248*j/48,r*sin(a)))
            g.tube(stripe,.018,ruby if k else linen,7)
        points=[]
        for j in range(10):
            a=tau*j/10
            r=.21 if j%2==0 else .101
            points.append((-r*sin(a),.658+r*cos(a)))
        for d in (-1,1):
            center=g.pt((0,.658,d*.079),honey)
            rim=[g.pt((x,y,d*.015),honey if i%2==0 else brass)
                 for i,(x,y) in enumerate(points)]
            for i in range(10):
                f=(center,rim[i-1],rim[i])
                g.face(f if d==1 else f[::-1],False)
            if d==1:
                g.join(back,rim,smooth=False)
            else:
                back=rim
            g.torus((0,.658,d*.062),.057,.011,honey,16)
            g.ball((0,.658,d*.071),(.049,.049,.034),teal,10,5)
    if name=='Sword':
        g.tube([(0,-.259,0,.046),(0,.14,0,.042)],0,bark)
        g.ball((0,-.251,0),.065,brass)
        g.tube([(-.197,.093,0),(-.079,.162,0),(0,.133,0),(.079,.162,0),(.197,.093,0)],.031,brass,7,curve=2)
        g.tube([(0,.146,0,.076,.029),(0,.339,0,.091,.028),(0,1.086,0,.06,.022),(0,1.267,0,.002,.001)],0,lambda t,a:mix(silver,snow,abs(cos(a))),4,smooth=False)
        g.ball((0,.17,.014),.053,teal)
    if name=='Cane':
        # The crook wraps around the mitten. Sharpen the long, exposed end.
        g.tube([(0,.056,-.279,.047),(0,-.116,-.288,.055),(0,-.254,-.247,.062),
                (0,-.309,-.129,.063),(0,-.254,-.027,.063),(0,-.129,0,.063),
                (0,.121,0,.064),(0,.362,0,.065),(0,.61,0,.064),(0,.795,0,.062),
                (0,.908,0,.043),(0,1.04,0,0)],0,
               lambda t,a:ruby if sin(54*t+a*2)>.0 else linen,14,curve=6,tip=True)
    if name=='Bow':
        g.tube([(0,-.749,.272,.013),(0,-.55,.098,.025),(0,-.378,-.028,.032),(0,0,0,.052),(0,.379,-.028,.032),(0,.561,.112,.025),(0,.75,.272,.013)],0,tan,9,curve=3)
        pipe(g,(0,-.746,.272),(0,.75,.272),.007,ivory,5)
        pipe(g,(0,-.132,0),(0,.135,0),.054,oak)
        pipe(g,(0,.071,.272),(0,.071,-.77),.012,tan,6)
        g.tube([(0,.071,-.759,.054),(0,.071,-.898,.002)],0,silver,4)
    if name=='Gun':
        g.tube([(0,.053,.339,.065,.133),(0,-.012,.009,.063,.066),(0,.074,-.287,.085,.066),(0,.08,-.619,.068,.033)],0,oak,9)
        for s in [-1,1]:
            pipe(g,(.041*s,.145,-.061),(.041*s,.145,-.88),.047,iron,12)
            pipe(g,(.041*s,.145,-.818),(.041*s,.145,-.857),.051,brass,12)
            pipe(g,(.041*s,.145,-.877),(.041*s,.145,-.886),.03,coal,10)
        g.box((0,.13,-.104),(.198,.166,.195),bronze)
        g.torus((0,.001,-.133),.067,.011,brass,12,5,rot(pi/2))
    if name=='Grenade':
        g.ball((0,.06,0),(.119,.157,.123),green,12,9)
        for y in [-.025,.041,.106,.151]:
            g.torus((0,y,0),.099+.024*cos((y-.063)*17),.011,bronze,12,5,rot(pi/2,'X'))
        g.box((0,.23,0),(.116,.071,.096),iron)
        g.torus((.06,.27,0),.058,.012,brass,12,5)
    g.build('Kit'+name)

# A birch sled with a low load bed, raised passenger seats and a push rail.
g=Clay()
for side in [-1,1]:
    x=.564*side
    runner=[(x,.075,1.03),(x,.057,-.617),(x,.091,-.961),(x,.263,-1.201),(x,.453,-1.127),(x,.393,-.982)]
    g.tube(runner,.063,oak,10,curve=3)
    g.tube([(x,y-.033,z) for x,y,z in runner],.036,brass,8,curve=3)
    for z in [-.62,.05,.682]:
        g.beam((x,.07,z),(x,.302,z-.062),.088,.112,bark)
        g.box((x,.162,z-.02),(.102,.042,.126),bronze)
    g.beam((x,.244,.643),(x,.918,1.163),.091,.091,oak)
    g.box((x,.914,1.167),(.106,.119,.115),brass)
    g.box((x,.431,-.115),(.07,.212,1.82),wood)
    g.box((x,.54,-.115),(.093,.051,1.841),ruby)
    for z in [-.851,-.27,.55]:
        g.ball((x+.04*side,.428,z),.024,brass,6,4)
for j in range(7):
    g.box(((j-3)*.168,.301,-.047),(.16,.128,1.971),shade(oak,rand(.83,1.21)))
g.box((0,.477,.566),(1.21,.132,.491),ruby,.041)
g.box((0,.525,.561),(1.19,.093,.458),'7c252a',.032)
g.box((0,.508,-.99),(1.22,.295,.083),wood)
pipe(g,(-.641,.921,1.16),(.641,.921,1.16),.068,oak)
for s in [-1,1]:
    pipe(g,(s*.48,.921,1.16),(s*.62,.921,1.16),.072,brass)
g.build('Runner')

# Leather cinches strapped around a full row of timber. Set vertical scale
# to the number of loaded rows in the client.
g=Clay()
for z in [-.691,.012]:
    for side in [-1,1]:
        x=.526*side
        g.box((x,.478,z),(.046,.844,.1),'583120',.013)
        g.box((x+.016*side,.491,z),(.042,.201,.15),brass,.014)
        g.box((x+.042*side,.491,z),(.014,.134,.093),'55362a',.005)
        for y in [.254,.683,.819]:
            g.ball((x+.023*side,y,z),.021,brass,6,4)
        g.beam((x,.891,z),(.445*side,.997,z),.048,.098,'583120')
    g.box((0,.988,z),(.92,.048,.099),'583120',.012)
    for sign in [-1,1]:
        g.box((0,1.006,z+sign*.042),(.93,.017,.015),'bf7741',.004)
g.build('Cinches')

# Barrels, palisades, spring trap and auto cannon. Barrel and turret aim at -Z.
g=Clay()
for i in range(12):
    a=i*tau/12
    # A curved, individually painted stave with a worn edge at the lip.
    tint=shade(ruby,rand(.72,1.15))
    def stave(t,angle):
        return shade(tint,.664+.39*t+.15*cos(angle*2))
    g.tube([(r*cos(a),y,-r*sin(a),.134,.061) for y,r in
            [(.018,.342),(.093,.359),(.477,.382),(.89,.359),(.988,.341)]],
           0,stave,6,ref=(sin(a),0,cos(a)))
for y,r in [(.092,.438),(.406,.462),(.9,.438)]:
    g.tube([(0,y-.042,0,r-.008),(0,y-.027,0,r),(0,y+.027,0,r),
            (0,y+.042,0,r-.008)],0,iron,18,cap=False)
    for i in range(8):
        a=(i+.5)*tau/8
        g.ball((r*cos(a),y,-r*sin(a)),.022,bronze,5,3)
pipe(g,(0,.901,0),(0,.979,0),.369,oak,16)
g.torus((0,.978,0),.365,.021,bronze,18,5,rot(pi/2,'X'))
pipe(g,(0,.98,0),(0,1.024,0),.069,brass)
g.tube([(0,1.01,0),(0,1.12,.015),(.102,1.16,.09)],.024,tan,7,curve=2)
for i in range(4):
    a=i*pi/2
    for r,k,t,c in [(.444,.292,.02,bronze),(.455,.253,.013,fire)]:
        g.box((r*sin(a),.663,r*cos(a)),(k,k,t),c,.006,rot(a)@rot(.785,'Z'))
    g.box((.467*sin(a),.699,.467*cos(a)),(.04,.122,.014),coal,.003,rot(a))
    g.ball((.467*sin(a),.59,.467*cos(a)),.026,coal,6,3)
g.build('Powder')

for broken in [False,True]:
    g=Clay()
    for i in range(9):
        x=(i-4)*.289
        h=rand(.23,.68) if broken else rand(1.242,1.65)
        lean=rand(-.2,.2)
        g.tube([(x,.01,0,.158),(x+lean*.53,h*.58,.026,.155),(x+lean*.91,h*.86,.042,.148),(x+lean,h,0,.012)],0,lambda t,a:shade(tan if t>.75 else wood,1+.14*cos(11*a)),7,smooth=False)
        if i in [1,7]:
            g.beam((x,.04,.439),(x,h*.7,.073),.118,.121,bark)
            g.beam((x,.04,-.439),(x,h*.7,-.073),.118,.121,bark)
    for y in ([.278] if broken else [.341,.948]):
        g.box((0,y,.163),(2.6,.167,.127),oak,.012)
        g.box((0,y,-.163),(2.6,.167,.127),oak,.012)
        for x in [-.908,.908]:
            for n in range(-1,2):
                g.torus((x+n*.042,y,0),.243,.026,tan,14,5,rot(pi/2))
    if not broken:
        for s in [-1,1]:
            g.box((0,.812,s*.236),(.381,.51,.027),ruby)
            for i in range(3):
                a=i*pi/3
                g.beam((.136*cos(a),.812+.136*sin(a),s*.26),(-.136*cos(a),.812-.136*sin(a),s*.26),.018,.015,ivory)
    g.build('Broken' if broken else 'Palisade')
g=Clay()
for x in [-.168,.168]:
    g.box((x,.071,0),(.185,.088,1.157),wood)
g.torus((0,.161,0),.514,.054,iron,24,6,rot(pi/2,'X'))
for i in range(16):
    a=i*tau/16
    g.tube([(.504*cos(a),.174,.504*sin(a),.075),(.376*cos(a),.357,.376*sin(a),.006)],0,silver,4,smooth=False)
pipe(g,(0,.123,0),(0,.176,0),.249,bronze,14)
pipe(g,(0,.171,0),(0,.186,0),.206,ruby,14)
g.build('Spring')
g=Clay()
for i in range(3):
    a=tau*i/3
    g.beam((0,.711,0),(.619*cos(a),.037,.619*sin(a)),.153,.167,oak)
g.tube([(0,.549,0,.194),(0,.643,0,.288),(0,.71,0,.279)],0,bronze,14)
g.build('TurretBase')
g=Clay()
g.box((0,.093,0),(.667,.186,.563),ruby)
for s in [-1,1]:
    g.box((.286*s,.257,0),(.107,.389,.379),oak)
    g.ball((.331*s,.341,0),.098,brass)
g.tube([(0,.345,.316,.212),(0,.345,-.223,.189),(0,.345,-.812,.122),(0,.345,-.97,.191)],0,lambda t,a:shade(iron,1+.4*cos(7*a)),14)
for z,r in [(.213,.221),(-.29,.193),(-.79,.146),(-.966,.197)]:
    pipe(g,(0,.345,z),(0,.345,z-.049),r,brass,14)
pipe(g,(0,.345,-1.017),(0,.345,-1.029),.136,coal,14)
g.box((0,.591,-.11),(.101,.11,.17),brass)
g.ball((0,.606,-.2),.044,teal)
g.build('TurretGun')
# Fallen gate timbers. A level surface on the broad, splintered beam
# supports the boots of the crew as they see Santa off.
g=Clay()
for i in range(4):
    z=(i-1.5)*.391
    g.box((0,.152,z),(7.38+rand(-.12,.24),.363,.391),shade(oak,rand(.73,1.1)),.028)
    for d in [-1,1]:
        x=3.75*d
        g.box((3.38*d,.173,z),(.082,.391,.406),iron,.01)
        g.ball((3.39*d,.366,z),(.04,.017,.04),brass,7,4)
        for j in range(4):
            a=rand(-.107,.107)
            g.tube([(x*.946,.141+a,z+a,.084), (x,.221+a,z+.64*a,.053),
                    (x+rand(.123,.37)*d,.212+1.41*a,z+a*1.32,.003)],0,tan,5,smooth=False)
    g.box((0,.337,z),(7.324,.049,.383),'c8d4ec',.022)
for j in range(18):
    x=rand(-3.75,3.75)
    d=(-1,1)[j%2]
    g.ball((x,.338,.706*d),(rand(.153,.591),rand(.044,.12),.165),snow,9,6,noise=.091)
for i in range(3):
    x=2.83*(i-1)
    g.box((x,.169,.791),(.157,.359,.063),iron)
    for y in [.097,.279]:
        g.ball((x,y,.817),(.045,.039,.028),brass,6,4)
g.build('Breach')

# The fallen hat at the dark chute. The brim lies on the boards, so its
# knitted folds bunch up under the tip instead of holding a head shape.
# Neutral wool takes the dye of the first elf in the actual crew.
from carving import lamp
g,h=Clay(),Clay()
lamp(g,h,0,.356,0,1.16)
g.tube([(0,0,0,.172),(0,.039,0,.183),(0,.111,0,.121)],0,bronze,8)
g.torus((0,.032,0),.176,.019,brass,8,5,rot(pi/2,'X'))
g.build('CampLight')
h.build('CampWick')

g,h=Clay(),Clay()
def knitted(t,a):
    folds=sin(a*8+t*18)+.7*cos(a*13+t*15)
    return shade('fbeee6',.797+.122*folds+.073*sin(t*78+2*sin(a*9)))
g.tube([(0,.082,0,.201,.26),(.01,.136,.008,.222,.259),
        (.034,.192,.017,.194,.198),(.123,.242,.014,.126,.122),
        (.218,.269,.006,.097,.099),(.32,.24,.02,.076,.079),
        (.411,.148,.04,.061,.06),(.467,.052,.054,.039,.037),
        (.542,.024,.074,.02,.016),(.624,.019,.091,.004,.004)],
       0,knitted,28,ref=(0,0,1),curve=5)
def rim(a,y,inflate=0):
    w=1+.03*cos(a*5)+.02*sin(a*9+6*y)
    return ((.281+inflate)*cos(a)*w,y+.022*cos(2*a+.78)+.014*sin(a*5+.1),(.226+inflate)*sin(a)*w)
rows=[]
for y,extra,col in [(.009,-.03,'462f3c'),(.029,-.008,'927895'),(.05,-.003,'ab9f9f'),
                    (.071,.004,'a18a9a'),(.134,.005,'c8acb5'),(.149,-.001,'dabeb9'),(.153,-.048,'53334e')]:
    rows.append([(rim(tau*i/64,y,extra),shade(col,.88+.102*sin(tau*i/4))) for i in range(65)])
g.grid(rows)
g.build('FallenCap')
for y in [.053,.135]:
    h.tube([rim(tau*i/72,y,.007) for i in range(73)],.005,brass,6)
for i in range(40):
    h.tube([rim(tau*(i+u)/40,.094+.018*cos(pi*(i+u)),.009) for u in [0,.5,1]],
           .0038,linen,5)
for i in range(6):
    a=i*pi/3
    def stitch(x,y):
        return (x,.219+y,.214-y*.65)
    h.tube([stitch(0,0),stitch(.068*cos(a),.065*sin(a))],.0049,linen,5)
    for side in [-1,1]:
        h.tube([stitch(.032*cos(a),.032*sin(a)),
                stitch(.056*cos(a+.292*side),.056*sin(a+.292*side))],.0036,linen,5)
h.ball((.624,.021,.091),(.028,.024,.026),brass,10,5)
h.build('CapThread')
carronade()
cuirass()
export('kit')
