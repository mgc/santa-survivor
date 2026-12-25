"""Winter visitors. Each moving part has its own pivot and vertex paint.
Author facing -Z. Dimensions here correspond to one unit = one metre.
"""
import os,sys
sys.path.insert(0,os.path.dirname(__file__))
from craft import *

clean()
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
def mantle(t,a):
    # The shoulders are broad, then narrow to show the belt and deep folds.
    flutter=sin(10*a+1.43*t)+sin(17*a+2*t)*.68
    r=1.46+.52*t+.29*sin(pi*(t+.073))+.144*flutter*(.52+t)
    down=4.56*t+.68*t**4*(.47*sin(7*a)+.38*sin(15*a))
    return (r*sin(a),5.569-down-.45*sin(a)**2, -.352+(.783+r*t*.38)*cos(a)+t*t*1.418)
g.grid([[(mantle(i/24,-2.336+4.672*j/64),shade(mix(wool,shadow,i/28),
         1+.312*cos(10*(-2.336+4.672*j/64)+1.43*i/24)+.132*cos(17*(-2.336+4.672*j/64)+2*i/24)))
        for j in range(65)]for i in range(25)])
for s in [-1,1]:
    g.tube([mantle(t/21,2.334*s) for t in range(22)],.041,edge,7)
    for j in range(9):
        a=s*(.15+j*.258)
        x,y,z=mantle(.915,a)
        g.tube([(x,y,z,.196),(x+s*.114,y-.611,z+.288,.129),(x+s*.132,y-rand(.7,1.373),z+.541,.004)],0,shadow,7)
    g.tube([(s*.71,5.52,-.426,.343),(s*1.438,5.118,-.23,.484),(s*1.669,4.94,-.13,.33)],0,wool,13,curve=3)
# Leather belt, iron buckle and heavy coat embroidery
g.tube([(0,3.073,-.043,1.047,.837),(0,3.22,-.044,1.052,.846),(0,3.406,-.056,1.065,.844)],0,bark,24)
g.box((0,3.24,-.92),(.664,.486,.138),bronze,.054)
g.box((0,3.24,-.995),(.456,.289,.04),dark)
for s in [-1,1]:
    g.tube([(s*.374,.871,-.481),(s*.31,2.283,-.696),(s*.236,3.01,-.751)],.038,gold,7)
    for j in range(7):
        x=(.556+.23*j)*s
        y=4.978-.081*j
        g.tube([(x,y,-.716,.116),(.881*s,y-.49,-.99,.185),(.511*s,y-1.29,-1.06,.01)],0,fur('696b8d',bone),8,curve=3)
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
    g.tube([(.733*s,5.477,-.678,.139),(1.287*s,5.247,-.59,.234),
       (1.554*s,4.953,-.577,.191),(1.673*s,4.651,-.621,.039)],0,fur(ash,bone),9,curve=3)
# Sack sits on one shoulder with the cord tied off against the chest
g.ball((1.571,4.565,1.085),(1.222,1.606,1.106),fur('382131','976346'),22,13,rot(-.43,'Z'),.049)
g.tube([(1.215,5.551,.839,.703),(.96,5.959,.642,.257),(.815,6.329,.56,.477)],0,fur(bark,oak),14)
for j in range(4):
    g.torus((.971,5.912+j*.043,.637),.289,.039,bronze,16,6,rot(pi/2,'X'))
g.tube([(.959,5.934,.533),(1.51,5.167,-.492),(1.063,4.026,-.958),(.37,3.352,-.942)],.074,bronze,8,curve=4)
g.build('YuleMantle')

# A hood whose mouth remains in shadow, lined with broken white fur.
g=Clay()
g.tube([(0,-.306,.277,1.015,.814),(0,.134,.089,.874,.836),(0,.742,-.127,.707,.69),
        (0,1.481,-.328,.313,.288),(.149,1.722,-.327,.031,.028)],0,fur('70182b',edge),22,curve=3)
g.ball((0,.242,-.514),(.726,.937,.634),ink,20,12)
g.tube([(-.82,-.413,-.755,.153),(-.807,.359,-.799,.138),(-.5,.961,-.976,.127),
        (0,1.251,-1.063,.105),(.5,.961,-.976,.127),(.807,.359,-.799,.138),(.82,-.413,-.755,.153)],0,wool,11,curve=4)
for s in [-1,1]:
    g.ball((s*.236,.278,-1.136),(.104,.026,.018),'ff9854',8,5,rot(.256*s,'Z'))
    for i in range(9):
        x=s*(.033+i*.073)
        y=.014-.023*i
        color=shade(mix(ash,'f2f0ff',.74-i*.056),rand(.76,1))
        g.tube([(x,y+.202,-1.03,.093),(x*1.163,y-.398,-1.123,.187),
                (x*1.048,y-.842,-1.252,.174),(.691*x-.131,y-1.37,-1.296,.132),
                (.507*x-.344+.08*sin(i),y-2.779+1.63*abs(x)+rand(-.42,.25),-1.612,.003)],0,color,9,curve=3)
        if i<7:
            g.tube([(0,.047,-1.294,.083),(.377*s,-.081,-1.342,.122),
                    (.648*s,-.268-.033*i,-1.292,.07),(.868*s,-.362+.037*i,-1.173,.003)],0,shade(ash,1.01+i*.043),7,curve=3)
# Thick folded edge inside the pointed hood, gathered at the cheeks.
for s in [-1,1]:
    g.tube([(.012*s,1.215,-.873,.155),(.333*s,1.077,-.754,.209),
        (.608*s,.772,-.581,.243),(.742*s,.263,-.511,.319),
        (.694*s,-.172,-.564,.282),(.758*s,-.552,-.383,.208)],0,fur('821828',shadow),10,curve=3)
    for i in range(7):
        a=i/6
        g.ball((s*(.309+.515*sin(a*1.62)),1.085-1.402*a,-.866+.197*a),.071+.057*a,'b23932',8,5)
    g.ball((s*.256,.273,-1.15),(.043,.031,.021),bone,8,5)
    g.tube([(.076*s,.379,-1.157,.027),(.31*s,.466,-1.071,.053),(.52*s,.465,-.972,.03)],0,ink,8,curve=2)
g.build('YuleHood')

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

# Wind-up sentries, once regular tin soldiers.
g=Clay()
g.tube([(0,.416,0,.229),(0,.717,0,.202),(0,.984,0,.277),(0,1.022,0,.218)],0,'244159',12)
g.tube([(0,.515,0,.231),(0,.602,0,.227)],0,edge,12)
g.box((0,.561,-.222),(.142,.081,.042),gold)
for i in range(3):
    g.box((0,.699+i*.083,-.24),(.228,.034,.049),brass)
g.tube([(0,.949,0,.213),(0,1.268,0,.249)],0,'503d3c',12)
g.box((0,1.086,-.228),(.237,.144,.074),coal)
for i in range(-2,3):
    g.box((i*.04,1.126,-.274),(.03,.068,.034),bone)
for s in [-1,1]:
    g.ball((s*.103,1.227,-.226),(.067,.041,.039),'ff4a1d',7,5,rot(.28*s,'Z'))
    g.torus((s*.103,.91,.308),.101,.024,brass,11,6)
g.tube([(0,1.265,0,.279),(0,1.358,0,.323),(0,1.655,0,.274)],0,fur(shadow,edge),12)
for y,r in [(1.303,.318),(1.62,.297)]:
    g.tube([(0,y,0,r),(0,y+.041,0,r)],0,brass,12)
g.ball((0,1.766,0),.112,bone)
g.build('Guard')
g=Clay()
g.tube([(0,.024,0,.109),(0,-.443,0,.087)],0,'244159')
g.ball((0,-.457,0),(.093,.117,.095),iron)
shaft(g,(0,-.599,.14),(0,-.089,-.512),.044,bronze)
g.ball((0,-.061,-.567),.172,iron)
for i in range(6):
    a=i*pi/3
    g.tube([(.113*cos(a),-.062+.11*sin(a),-.581,.061),(.238*cos(a),-.057+.241*sin(a),-.583,.001)],0,ash,5)
g.build('GuardArm')
g=Clay()
g.tube([(0,.028,0,.096),(0,-.38,0,.087)],0,ink,9)
g.ball((0,-.367,-.039),(.116,.093,.178),bark)
g.torus((0,-.246,0),.096,.019,brass,10,5,rot(pi/2,'X'))
g.build('GuardBoot')

# Quadrupeds. Separate fore/hind pivot, pastern and paw for planted strides.
for bear in [False,True]:
    name='Bear' if bear else 'Wolf'
    brown='6e4032' if bear else '4a5068'
    base='30222a' if bear else '22253e'
    light='b3774e' if bear else 'a3acc9'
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
    if bear:
        g.ball((0,.094,-.27),(.486,.521,.774),fur(brown,base),16,10,noise=.035)
    else:
        g.tube([(0,.094,.694,.102),(.08,.034,.984,.138),(.108,-.201,1.272,.141),
                (.207,-.262,1.57,.086),(.26,-.346,1.676,.017)],0,fur(brown,light),9,curve=3)
    g.build(name+'Torso')
    g=Clay()
    g.ball((0,.029,-.044),(.327,.329,.336) if bear else (.26,.245,.258),fur(brown,base),14,10)
    snout=.53 if bear else .568
    g.tube([(0,-.079,-.093,.206,.141),(0,-.09,-.31,.166,.137),(0,-.104,-snout,.103,.081)],0,light,12)
    g.ball((0,-.063,-snout),(.114,.076,.065),ink,11,6)
    g.tube([(0,-.157,-.223,.121,.066),(0,-.148,-snout,.091,.02)],0,ink,9)
    for s in [-1,1]:
        g.ball((s*.149,.068,-.222),(.056,.034,.053),'ffb52b',9,6,rot(.23*s,'Z'))
        g.ball((s*.155,.069,-.261),.018,ink,7,4)
        g.tube([(.123*s,-.135,-.407,.024),(.121*s,-.221,-.386,.004)],0,bone,7)
        if bear:
            g.ball((s*.247,.288,-.008),.127,brown)
            g.ball((s*.254,.277,-.094),(.087,.087,.045),base)
        else:
            g.tube([(s*.13,.124,.041,.104),(s*.156,.219,.043,.093),
                    (s*.203,.422,.048,.005)],0,base,8)
            g.tube([(s*.14,.187,-.021,.059),(s*.194,.349,.014,.003)],0,'a26e72',7)
            for j in range(4):
                g.tube([(s*.143,-.013,-.05,.116),(s*.246,-.086+.049*j,.038,.079),
                       (s*(.29+j*.032),-.178+.052*j,.143,.002)],0,shade(light,.56+j*.095),7)
    g.build(name+'Mask')
    g=Clay()
    g.tube([(0,.06,0,.111),(0,-.114,.037,.139),(0,-.31,.004,.079),(0,-.414,0,.059)],0,brown,9)
    g.build(name+'Thigh')
    g=Clay()
    g.tube([(0,.031,0,.064),(0,-.296,0,.043),(0,-.385,0,.056)],0,base,9)
    g.ball((0,-.389,-.048),(.096,.066,.137),brown if bear else light,9,5)
    for i in [-1,0,1]:
        g.tube([(.043*i,-.397,-.135,.021),(.047*i,-.426,-.21,.003)],0,bone,5)
    g.build(name+'Paw')
export('beasts')
