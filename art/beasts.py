"""Winter visitors. Each moving part has its own pivot and vertex paint.
Author facing -Z. Dimensions here correspond to one unit = one metre.
"""
import os,sys
sys.path.insert(0,os.path.dirname(__file__))
from craft import *
import krampus

clean()
finish.update({
    "e49a39": (.39,.86), "eaa946": (.28,.99), "e42b24": (.28,.24),
    "f9e5ba": (.39,.035), "b08b65": (.53,0.), "3c2731": (.44,0.),
    "8e192c": (.38,0.), "f24b4a": (.34,0.),
})
ink='141122'
wool='a11f22'
edge='d03e24'
shadow='581729'
ash='aebce0'
gold='e49a39'
bone='f8e6b4'
def fur(a,b):
    return lambda t,u:shade(mix(a,b,t),.89+.12*cos(11*u)+.052*cos(19*u+t*8))
def shaft(g,a,b,r,c,n=9):
    g.tube([a,b],r,c,n)

# The coat and hood are in a forward hunch. A tattered train trails behind.
g=Clay()
g.tube([(0,.87,.331,1.22,.851),(0,1.83,.173,1.26,.832),(0,3.07,0,.972,.771),
        (0,4.4,-.18,1.171,.897),(0,5.092,-.291,1.469,.864),(0,5.573,-.37,1.16,.737),
        (0,5.88,-.384,.728,.563)],0,fur(shadow,wool),28,curve=3)
krampus.braid(g)
def mantle(t,a):
    # The shoulders are broad, then narrow to show the belt and deep folds.
    flutter=sin(10*a+1.43*t)+sin(17*a+2*t)*.68
    r=1.46+.52*t+.29*sin(pi*(t+.073))+.144*flutter*(.52+t)
    down=4.59*t+.58*t**4*(.47*sin(7*a)+.38*sin(15*a))
    down+=.23*t**8*(1+cos(23*a+.661))
    return (r*sin(a),5.569-down-.45*sin(a)**2, -.352+(.783+r*t*.38)*cos(a)+t*t*1.418)
g.grid([[(mantle(i/24,-2.336+4.672*j/64),shade(mix(wool,shadow,i/28),
         1+.312*cos(10*(-2.336+4.672*j/64)+1.43*i/24)+.132*cos(17*(-2.336+4.672*j/64)+2*i/24)))
        for j in range(65)]for i in range(25)])
krampus.border(g, mantle)
for s in [-1,1]:
    g.tube([mantle(t/24,2.336*s) for t in range(25)],.041,edge,7)
    g.tube([(s*.71,5.52,-.426,.343),(s*1.438,5.118,-.23,.484),(s*1.669,4.94,-.13,.33)],0,wool,13,curve=3)
# Leather belt, iron buckle and heavy coat embroidery
g.tube([(0,3.073,-.043,1.047,.837),(0,3.22,-.044,1.052,.846),(0,3.406,-.056,1.065,.844)],0,bark,24)
g.box((0,3.24,-.92),(.664,.486,.138),bronze,.054)
g.box((0,3.24,-.995),(.456,.289,.04),dark)
for s in [-1,1]:
    g.tube([(s*.374,.871,-.481),(s*.31,2.283,-.696),(s*.236,3.01,-.751)],.038,gold,7)
    for j in range(6):
        x=(.521+.143*j)*s
        y=5.187-.045*j
        g.tube([(x,y,-.901,.122),(x*.966,y-.356,-1.098,.218),
                (x*.941,y-.752,-1.172,.157),(x*.766,y-1.315+.113*j,-1.148,0.)],
               0,fur('777193',bone),7,curve=2,tip=True)
# Four panels of thick shearling, worked gold bands and coat fastenings.
for i in range(30):
    a=tau*i/30
    c=shade(mix('c5bdd4','f2dcc5',.37),.79+.193*sin(i*8))
    g.ball((1.237*cos(a),.914+.042*cos(5*a),.285+.848*sin(a)),(.167,.153,.169),c,8,5,noise=.092)
for y in [1.074,1.129,2.91]:
    rr=1.23 if y<2 else 1.006
    zz=.274 if y<2 else 0
    g.tube([(rr*1.029*cos(i*tau/32),y,zz+(.88 if y<2 else .813)*sin(i*tau/32)) for i in range(33)],.018,gold,5)
for j in range(4):
    y=1.367+j*.421
    g.ball((0,y,-.591-.061*j),.064,brass,9,6)
for s in [-1,1]:
    g.ball((.418*s,3.23,-.826),.049,brass,8,5)
# The shoulder sack has raised seams and transverse stitches.
sack=len(g.v)
g.ball((1.571,4.565,1.085),(1.222,1.606,1.106),fur('382131','976346'),22,13,rot(-.43,'Z'),.049)
krampus.stitch(g, sack)
g.tube([(1.215,5.551,.839,.703),(.96,5.959,.642,.257),(.815,6.329,.56,.477)],0,fur(bark,oak),14)
for j in range(4):
    g.torus((.971,5.912+j*.043,.637),.289,.039,bronze,16,6,rot(pi/2,'X'))
g.tube([(.959,5.934,.533),(1.51,5.167,-.492),(1.063,4.026,-.958),(.37,3.352,-.942)],.074,bronze,8,curve=4)
krampus.insignia(g)
krampus.bells(g)
g.build('YuleMantle')
krampus.hood()

g=Clay()
g.tube([(0,.21,.033,.417),(.123,-.34,0,.491),(.207,-1.02,-.12,.378),(.23,-1.91,-.252,.361),
        (.238,-2.52,-.451,.508)],0,fur(wool,shadow),18,curve=2)
for i in range(10):
    a=i*tau/10
    x=.24+cos(a)*.353
    z=-.447+sin(a)*.358
    g.ball((x,-2.482,z),(.205,.213,.19),shade(ash,rand(.69,1.02)),8,5)
g.ball((.254,-2.92,-.543),(.377,.492,.299),'392335')
for i in range(5):
    x=(i-2)*.139
    g.tube([(.272+x,-2.967,-.618,.106),(.29+x*1.05,-3.32,-.665,.087),
            (.27+x,-3.55+.049*abs(i-2),-.764,.069),(.251+x,-3.644+.086*abs(i-2),-.899,.017)],0,'37202a',8,curve=2)
    g.tube([(.27+x,-3.51+.049*abs(i-2),-.751,.074),
            (.251+x,-3.625+.086*abs(i-2),-.889,.053),
            (.225+x,-3.63+.086*abs(i-2),-1.019,.005)],0,lambda t,a:mix(iron,bone,t),7,curve=2)
krampus.pelt(g)
krampus.cuffs(g)
g.build('YuleArm')
g=Clay()
g.tube([(0,0,0,.396),(0,-.922,0,.306),(0,-1.629,-.067,.338)],0,fur(iron,bark),12)
g.ball((0,-1.582,-.201),(.383,.249,.651),bark,13,8)
g.torus((0,-1.114,0),.357,.059,bronze,12,5,rot(pi/2,'X'))
# Wide soled leather boots, reinforced shins and a turned-up toe.
g.ball((0,-1.746,-.235),(.413,.085,.662),ink,15,6)
g.tube([(0,-1.173,0,.348),(0,-1.31,-.022,.379),(0,-1.397,-.057,.353)],0,fur('6b3b28',bark),14)
g.box((0,-1.279,-.382),(.259,.141,.061),bronze,.027)
g.box((0,-1.28,-.416),(.178,.068,.022),bark,.012)
g.tube([(0,-1.636,-.487,.277,.147),(0,-1.64,-.784,.185,.12),
        (0,-1.596,-.907,.091,.082),(0,-1.502,-.957,.023,.027)],0,'512c20',13,curve=3)
g.build('YuleBoot')

# Wind-up sentries. Spend a few faces on the brasswork but save them
# on each copy of the clubs, teeth and tabard, even in the fallen ranks.
finish.update({
    "244159": (.34, .41), "503d3c": (.45, .28), edge: (.375, .16),
    shadow: (.43, .14), ash: (.31, .75), bone: (.54, .04)
})
g=Clay()
g.tube([(0,.416,0,.229),(0,.717,0,.202),(0,.984,0,.277),(0,1.022,0,.218)],0,'244159',12)
g.tube([(0,.515,0,.231),(0,.602,0,.227)],0,edge,12)
g.box((0,.561,-.222),(.142,.081,.042),gold)
for i in range(3):
    g.box((0,.699+i*.083,-.24),(.228,.034,.049),brass)
g.tube([(0,.949,0,.213),(0,1.268,0,.249)],0,'503d3c',12)
g.box((0,1.086,-.228),(.237,.144,.074),coal)
for i in range(-2,3):
    g.tube([(i*.04,1.098,-.273),(i*.04,1.157,-.273)],.021,bone,4,
           smooth=False,ref=(1,0,1))
for s in [-1,1]:
    g.ball((s*.103,1.227,-.226),(.067,.041,.039),'ff4a1d',7,5,rot(.28*s,'Z'))
    g.torus((s*.103,.91,.308),.101,.024,brass,10,4)
    g.tube([(.043*s,1.279,-.253),(.19*s,1.315,-.199)],.022,bronze,5)
g.tube([(0,1.265,0,.279),(0,1.358,0,.323),(0,1.655,0,.274)],0,fur(shadow,edge),12)
for y,r in [(1.303,.318),(1.62,.297)]:
    g.tube([(0,y,0,r),(0,y+.041,0,r)],0,brass,12)
# A striped pompom and a stamped star in a rolled brass bezel.
g.ball((0,1.748,0),.112,lambda t,a: mix(gold,bone,min(1.,t*1.4)),8,5)
g.torus((0,1.478,-.307),.098,.013,bronze,12,4)
for i in range(8):
    x,y=sin(i*pi/4),cos(i*pi/4)
    radius=.124 if i%2==0 else .081
    g.tube([(0,1.478,-.323,.031),(x*radius,1.478+y*radius,-.31,0.)],
           0,brass,5,cap=False,tip=True)
g.ball((0,1.478,-.345),.038,"e42b24",6,4)
g.build('Guard')
g=Clay()
g.tube([(0,.024,0,.109),(0,-.443,0,.087)],0,'244159')
g.ball((0,-.457,0),(.093,.117,.095),iron,7,4)
shaft(g,(0,-.599,.14),(0,-.089,-.512),.044,bronze,7)
g.ball((0,-.061,-.567),.172,iron,8,5)
for i in range(6):
    a=i*pi/3
    g.tube([(.113*cos(a),-.062+.11*sin(a),-.581,.061),
            (.238*cos(a),-.057+.241*sin(a),-.583,0.)],0,ash,5,cap=False,tip=True)
g.tube([(0,-.061,-.701,.096),(0,-.061,-.758,.068),(0,-.061,-.853,0.)],
       0,lambda t,a: mix(bronze,brass,t),6,smooth=False,cap=False,tip=True)
g.build('GuardArm')
g=Clay()
g.tube([(0,.028,0,.096),(0,-.38,0,.087)],0,ink,9)
g.ball((0,-.367,-.039),(.116,.093,.178),bark,8,5)
g.tube([(0,-.223,0,.107),(0,-.264,0,.11)],0,brass,9)
g.build('GuardBoot')

# A stalking wolf. Frost picks out the edges of the hackles and the ear
# tips. Keep a dark saddle, a deep chest and a narrow waist in silhouette.
slate='475271'
silver='becbe3'
guard='28324d'
charcoal='14192e'
sable='747e99'
fang='fff4c3'

def pelt(a,b):
    return lambda t,u:shade(mix(a,b,t),.93+.168*sin(u*5+t*4)+.09*cos(u*11+t*9))

def tuft(g,root,neck,point,tint,ref=None):
    g.tube([root,neck,point+(.003,)],0,tint,7,ref=ref)

g=Clay()
g.tube([(0,.049,.829,.083,.124),(0,.068,.688,.269,.295),(0,.063,.499,.32,.334),
        (0,.095,.174,.236,.232),(0,.069,-.172,.304,.337),(0,.109,-.492,.379,.455),
        (0,.179,-.701,.347,.386),(0,.199,-.966,.246,.27)],0,
       lambda t,a:shade(mix(guard,slate,.507+.478*sin(a)),1+.188*cos(a*12+7*t)),16,curve=3)
# Swept-back crest above and behind the forequarters.
for i in range(8):
    z=-.836+.132*i
    rise=.56-.027*i
    tuft(g,(0,rise-.183,z,.174,.148),(.016*cos(7*i),rise-.018,z+.1,.109,.092),
         (.034*sin(i*4),rise+.077+.036*sin(i*9),z+.321),pelt(guard,sable))
for s in [-1,1]:
    # White throat and silver cheeks flow down into the chest.
    for i in range(4):
        x=s*(.044+i*.065)
        tuft(g,(x,.211,-.894+i*.016,.092,.114),(x*1.251,-.047,-.802,.109,.101),
             (x*1.398,-.318+i*.036,-.723+i*.037),pelt(silver,sable))
    for i in range(7):
        y=.432-.076*i
        tip=.126*cos(i*7.29)
        tuft(g,(s*(.17+.019*i),y,-.764,.114,.114),
             (s*(.317+.064*sin(i*.567)),y+.061,-.566,.108,.111),
             (s*(.352+.104*sin(i*.441)),y+.097-.049*i,-.31+tip),
             pelt(slate,shade(silver,.36+.153*cos(i*1.349))))
    for i in range(4):
        y=.307-.093*i
        tuft(g,(s*.261,y,-.511,.116),(s*.339,y+.06,-.273,.107),
             (s*.29,y+.079-.046*i,.044+.122*sin(4*i)),pelt(guard,slate))
    for i in range(4):
        y=.229-.071*i
        tuft(g,(s*.204,y,.322,.094),(s*.288,y+.091,.515,.086),
             (s*.266,y-.059,.79-.058*i),pelt(guard,sable))
g.build('WolfTorso')

# Brush with dark upper ridge and a distinct pale tip. Pivot at the dock.
g=Clay()
g.tube([(0,.047,0,.119),(0,.022,.189,.14),(.018,-.129,.394,.173),
        (.049,-.264,.657,.157),(.131,-.293,.904,.082),(.191,-.309,1.049,.004)],0,
       lambda t,a:shade(mix(guard,silver,max(0.,(t-.555)*2.22)),.837+.192*sin(a*7)),11,curve=3)
for s in [-1,1]:
    for i in range(4):
        y=.072-.098*i
        z=.109+.163*i
        tuft(g,(s*.028,y,z,.079),(s*.108,y-.061,z+.172,.085),
             (s*(.173+.021*i),y-.175,z+.333),pelt(guard,sable if i<2 else silver))
g.build('WolfBrush')

g=Clay()
g.tube([(0,.021,.236,.139,.186),(0,.029,.084,.309,.302),
        (0,.039,-.147,.307,.281),(0,.02,-.278,.22,.194),
        (0,.017,-.349,.163,.122)],0,pelt(slate,guard),16,curve=2)
# Black lip and an angular, pale muzzle.
g.tube([(0,-.098,-.167,.218,.093),(0,-.097,-.36,.178,.076),
        (0,-.099,-.553,.142,.051),(0,-.098,-.62,.115,.04)],0,charcoal,12)
g.tube([(0,-.02,-.187,.199,.118),(0,-.022,-.324,.183,.125),
        (0,-.051,-.508,.161,.093),(0,-.057,-.633,.118,.079)],0,
       lambda t,a:shade(mix(silver,sable,max(0,-sin(a))),.911+.092*sin(a*5+t)),13,curve=2)
g.tube([(0,.144,-.241,.123,.119),(0,.071,-.331,.101,.067),
        (0,.035,-.473,.078,.036),(0,.006,-.577,.061,.034)],0,pelt(guard,sable),9,curve=2)
g.ball((0,-.027,-.625),(.129,.079,.071),pelt('070a16','25293b'),12,7)
g.ball((0,.017,-.669),(.069,.011,.012),sable,7,4)
# Recessed sockets, folded brows and a broad fan of whiskers.
for s in [-1,1]:
    g.ball((s*.076,-.039,-.674),(.037,.024,.014),'050611',7,4,rot(-s*.266,'Z'))
    g.ball((s*.18,.07,-.277),(.136,.081,.067),'101222',10,6,
           rot(-s*.588) @ rot(s*.363,'Z'))
    tuft(g,(s*.042,.094,-.303,.046,.04),(s*.188,.155,-.293,.074,.071),
         (s*.367,.243,-.122),pelt(guard,slate))
    tuft(g,(s*.074,.136,-.293,.019),(s*.173,.19,-.296,.023),
         (s*.297,.216,-.184),pelt(sable,silver))
    for i in range(5):
        y=.153-.072*i
        tuft(g,(s*.177,y,-.135,.091,.098),(s*(.323-.012*i),y+.032,-.022,.114,.115),
             (s*(.481-.022*i),y+.082-.061*i,.164+.058*sin(i*4)),
             pelt(slate if i<2 else sable,sable if i<2 else silver))
    tuft(g,(s*.092,-.003,-.299,.039),(s*.219,-.028,-.23,.061),
         (s*.392,.017,-.118),pelt(silver,sable))
    for j in range(3):
        g.ball((s*(.149-.011*j),-.053-.029*(j%2),-.474-.046*j),.013,guard,6,3)
    # Two long canines and shorter teeth tucked behind them.
    for x,z,r,h in [(.115,-.512,.042,.161),(.145,-.393,.033,.099),(.166,-.312,.024,.071)]:
        g.tube([(s*x,-.099,z,r),(s*(x+.009),-.134-.48*h,z+.002,.67*r),
                (s*x,-.119-h,z+.034,.004)],0,pelt('bea989',fang),8)
    for i in range(2):
        shaft(g,(s*(.022+i*.04),-.123,-.587),(s*(.022+i*.04),-.168,-.583),.022,fang,6)
g.build('WolfMask')

# Keep the eyes in their own unlit layer. The brow overlaps the upper
# eyelid and the narrow, dark pupil stays visible against the amber.
g=Clay()
for s in [-1,1]:
    g.ball((s*.17,.071,-.314),(.093,.038,.045),'ffa20d',11,6,
           rot(-s*.53) @ rot(s*.352,'Z'))
    g.ball((s*.153,.067,-.342),(.043,.034,.023),'ffdd45',9,6)
    g.ball((s*.148,.064,-.363),(.013,.028,.007),ink,8,5)
    g.ball((s*.166,.081,-.364),.012,'fffde6',7,4)
g.build('WolfEyes')

# A single pinna reflected across the brow. The outer edge is silver,
# the recessed lining warm and dark.
g=Clay()
g.tube([(0,0,.006,.127,.101),(.031,.103,.048,.112,.077),
        (.073,.216,.104,.078,.048),(.118,.374,.139,.005,.004)],0,
       pelt(slate,charcoal),9)
g.tube([(.009,.029,-.047,.082,.063),(.04,.122,-.009,.081,.042),
        (.094,.289,.105,.004,.003)],0,pelt('a36261','492636'),8)
for s in [-1,1]:
    g.tube([(s*.089,.032,-.032,.022),(.04+s*.091,.137,.007,.019),
            (.111,.347,.117,.004)],0,pelt(silver,sable),6)
g.build('WolfEar')

# Jaw hinges behind the cheek, at (0, -.109, -.165) in WolfMask space.
g=Clay()
g.tube([(0,0,0,.163,.08),(0,-.051,-.129,.159,.093),
        (0,-.089,-.295,.124,.068),(0,-.101,-.459,.097,.059)],0,pelt(guard,silver),12)
g.tube([(0,.024,0,.144,.061),(0,-.011,-.17,.138,.061),
        (0,-.047,-.32,.113,.048),(0,-.065,-.467,.093,.032)],0,pelt('301329','130e19'),11)
g.tube([(0,.056,-.018,.109,.024),(0,.043,-.188,.098,.03),
        (0,.006,-.341,.068,.024),(0,-.026,-.388,.019,.007)],0,pelt('671829','dc5756'),10)
for s in [-1,1]:
    for x,z,h in [(.093,-.384,.087),(.109,-.279,.061),(.127,-.176,.051)]:
        g.tube([(s*x,-.062,z,.029),(s*x,-.021,z,.022),
                (s*(x-.008),-.026+h,z-.012,.003)],0,pelt('baa991',fang),7)
g.build('WolfJaw')

# Paired links leave the toes level while elbows and hocks flex.
g=Clay()
g.tube([(0,.133,0,.094),(0,.025,0,.169),(0,-.141,-.016,.141),
        (0,-.337,0,.084),(0,-.421,0,.071)],0,pelt(slate,guard),11,curve=2)
for s in [-1,1]:
    tuft(g,(s*.056,.041,.052,.064),(s*.089,-.116,.089,.074),
         (s*.064,-.27,.153),pelt(slate,sable))
g.build('WolfThigh')
g=Clay()
g.tube([(0,.031,0,.072),(0,-.039,0,.079),(0,-.194,.018,.051),
        (0,-.33,.011,.046),(0,-.412,0,.061)],0,pelt(guard,sable),9,curve=2)
g.build('WolfShin')
g=Clay()
g.ball((0,.012,-.027),(.101,.083,.132),pelt(sable,slate),11,6)
for i in [-1,0,1]:
    g.ball((.059*i,-.027,-.111+.026*abs(i)),(.052,.057,.079),pelt(silver,sable),8,5)
    g.tube([(.059*i,-.01,-.155,.025),(.066*i,-.062,-.213+.013*abs(i),.003)],0,bone,6)
g.build('WolfPaw')

# Heavy northern bear.
brown='84513b'
base='472832'
light='c5845a'
g=Clay()
g.tube([(0,0,.844,.091,.16),(0,.043,.604,.33,.331),(0,.055,.199,.284,.303),
        (0,.046,-.207,.324,.371),(0,.109,-.554,.37,.46),(0,.276,-.777,.288,.29)],0,
       lambda t,a:shade(mix(base,brown,.56+.36*cos(a*2)),.89+.25*sin(11*a+3*t)),16,curve=3)
for s in [-1,1]:
    for j in range(9):
        x=.21+j*.009
        y=.502-.047*j
        g.tube([(s*x,y,-.709,.063),(s*(x+.073),y-.089,-.511,.113),
                (s*(x+.14),y-.233,-.364+j*.011,.003)],0,shade(brown,rand(.82,1.26)),7,curve=2)
g.ball((0,.094,-.27),(.486,.521,.774),fur(brown,base),16,10,noise=.035)
g.build('BearTorso')
g=Clay()
g.ball((0,.029,-.044),(.327,.329,.336),fur(brown,base),14,10)
snout=.53
g.tube([(0,-.079,-.093,.206,.141),(0,-.09,-.31,.166,.137),(0,-.104,-snout,.103,.081)],0,light,12)
g.ball((0,-.063,-snout),(.114,.076,.065),ink,11,6)
g.tube([(0,-.157,-.223,.121,.066),(0,-.148,-snout,.091,.02)],0,ink,9)
for s in [-1,1]:
    g.ball((s*.152,.078,-.327),(.073,.062,.049),ink,10,7)
    g.ball((s*.151,.073,-.349),(.059,.049,.043),'fff3d4',10,6)
    g.ball((s*.148,.073,-.384),.034,ink,8,5)
    g.ball((s*.155,.09,-.413),.012,snow,6,4)
    g.tube([(.123*s,-.135,-.407,.024),(.121*s,-.221,-.386,.004)],0,bone,7)
    g.ball((s*.247,.288,-.008),.127,brown)
    g.ball((s*.254,.277,-.094),(.087,.087,.045),base)
g.build('BearMask')
g=Clay()
g.tube([(0,.06,0,.111),(0,-.114,.037,.139),(0,-.31,.004,.079),(0,-.414,0,.059)],0,brown,9)
g.build('BearThigh')
g=Clay()
g.tube([(0,.031,0,.064),(0,-.296,0,.043),(0,-.385,0,.056)],0,base,9)
g.ball((0,-.389,-.048),(.096,.066,.137),brown,9,5)
for i in [-1,0,1]:
    g.tube([(.043*i,-.397,-.135,.021),(.047*i,-.426,-.21,.003)],0,bone,5)
g.build('BearPaw')
# A paper crown cut with uneven scissors. A crease runs down the middle
# of each point. Make one side shorter and crease the other sideways.
g=Clay()
count=10
step=tau/count

def band(a,y,pad=0):
    ridge=.007*sin(9*a+4*y)+.005*sin(13*a-8*y)+.003*cos(17*a+5*y)
    radius=.226+pad+ridge+.033*y
    return V((radius*sin(a),y+.007*sin(6*a)+.008*cos(3*a),
              -(.956*radius)*cos(a)))

def sheet(points,colour):
    g.face([g.pt(p,colour) for p in points],False)

# Front and back, with a dark ochre folded edge. Leave the opening empty.
for i in range(count):
    a=i*step
    corners=[a-step*.5,a,a+step*.5]
    low=[band(u,0) for u in corners]
    high=[band(u,.142) for u in corners]
    rise=[.352,.302,.386,.33,.317,.373,.257,.307,.362,.295][i]-.027
    lean=[-.177,-.099,.158,-.13,.144,-.078,.115,-.118,.057,.158][i]
    peak=band(a+lean,rise,.016+.026*sin(5.74*i))
    crease=band(a+.48*lean,(rise+.162)*.5,.031)
    ochre='b66e17'
    paper=shade('edb727',.912+.158*sin(9*i))
    for j in range(2):
        mid=band((corners[j]+corners[j+1])*.5,.066+.011*sin(17*i),.004*sin(i+j))
        left,i0=low[j],high[j]
        right,i1=low[j+1],high[j+1]
        sheet([left,mid,right],shade(paper,.743+.151*j))
        sheet([left,i0,mid],shade(paper,1.128-.258*j))
        sheet([right,mid,i1],shade(paper,.781+.272*j))
        sheet([i0,i1,mid],shade(paper,1.072-.161*j))
        g.tube([left,right],.005,ochre,5)
    sheet([high[0],crease,high[1]],paper)
    sheet([high[2],high[1],crease],shade(paper,1.228))
    sheet([high[0],peak,crease],shade(paper,.726))
    sheet([high[2],crease,peak],'ffe072')
    for j in [0,2]:
        g.tube([high[j],peak],.0047,'8e5b16',5)
    # The red dots and blue and green stars are glued paper cutouts.
    star=i%3!=1
    tint=('43bb60','f3272e','39affb')[i%3] if i!=count-1 else '328cff'
    if i==count-2:
        star=False
        tint='fb2428'
    for pad,scale,colour in [(.009,1.13,shade(tint,.343)),(.012,1.,tint)]:
        center=band(a,.084,pad)
        rim=[]
        for j in range(10):
            k=j*tau/10+.247*sin(i*11)
            rad=scale*((.026 if j%2 else .064) if star else .038)
            rim.append(band(a+sin(k)*rad/.228,.084+cos(k)*rad,pad))
        for j in range(10):
            sheet([center,rim[j-1],rim[j]],shade(colour,.971+.12*cos(j)))
g.build('BearCrown')

# The mask, coat, arms and boots each have a rigid local frame.
# Preserve the surface on the tin guards. Animals keep their old materials.
for part in list(bpy.context.scene.objects):
    if part.name in ("YuleHood", "YuleMantle", "YuleArm", "YuleBoot"):
        if part.name == "YuleHood":
            bake(part, [(x, -1.422, .269, 4.5) for x in (-.32,.32)], samples=32)
            krampus.temper(part)
        else:
            bake(part, [], samples=32)
    elif not part.name.startswith("Guard"):
        part.data.attributes.remove(part.data.attributes["_surface"])

export('beasts')
