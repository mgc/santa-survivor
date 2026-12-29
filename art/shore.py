"""The holiday kit. Chairs face -Z. The back of the canvas reclines by
26 degrees. The winter heads and hats share their pivots with the shirts."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from craft import *

clean()
cream='ffebc3'
rose='d32e2a'
gold='ffc368'
oak='ad592f'
honey='e1954c'
leaf='7d991f'

def ring(g,x,y,z,r,d,c):
    g.tube([(x,y,z),(x,y+d,z)],r,c,12)

def spoke(g,c,a,r,w,color):
    x,y,z=c
    end=(x+r*cos(a),y+r*sin(a),z)
    g.tube([c,end],w,color,5)
    for s in [-1,1]:
        g.tube([(x+.62*r*cos(a),y+.62*r*sin(a),z),(x+.84*r*cos(a+s*.29),y+.84*r*sin(a+s*.29),z)],w*.72,color,4)

def bloom(g,p,col,scale=1):
    x,y,z=p
    for i in range(6):
        a=tau*i/6
        g.ball((x+.096*scale*cos(a),y+.096*scale*sin(a),z),(.118*scale,.079*scale,.034*scale),
            lambda t,b:shade(col,.69+.4*t+.13*cos(b)),9,5,rot(a,'Z') @ rot(.44),noise=.096)
    g.tube([(x,y,z),(x+.037*scale,y+.05*scale,z+.173*scale)],.009*scale,gold,6)
    for i in range(8):
        g.ball((x+scale*rand(.019,.064),y+scale*rand(.04,.086),z+.174*scale),.014*scale,fire,6,4)

# Wide stitched umbrella. Bowed ribs and a shallow scallop on each gore.
g=Clay()
panels=12
for i in range(panels):
    color=cream if i%2 else rose
    thread=rose if i%2 else cream
    def surface(u,t,h=0):
        a=tau*(i+u)/panels
        r=.023+t*(1.95-.082*sin(u*pi))
        y=.573-.32*t**1.46-(.243-.113*sin(u*pi))*t**4
        return V((r*cos(a),y+h,r*sin(a)))
    rows=[[(surface(u/10,v/10),shade(color,.79+.18*sin(u*pi/10)+.085*cos(v*.86))) for u in range(11)] for v in range(11)]
    g.grid(rows)
    for y in [.649,.677,.971]:
        g.tube([surface(u/14,y,.004) for u in range(15)],.0074,thread,5)
    def mark(u,v,dx,dy):
        g.tube([surface(u+dx*k/3,v+dy*k/3,.012) for k in range(4)],.0103,thread,5)
    for k in range(6):
        a=k*tau/6
        mark(.5,.824,cos(a)*.218,sin(a)*.129)
        for side in [-1,1]:
            mark(.5+.123*cos(a),.824+.073*sin(a),cos(a+side*.68)*.087,sin(a+side*.68)*.051)
    for s in [-1,1]:
        for j in range(3):
            mark(.5+.327*s,.818,cos(j*2.09)*.064,sin(j*2.09)*.043)
    g.tube([surface(0,v/10,-.012) for v in range(11)],.019,oak,7)
    g.beam((0,-.12,0),surface(0,.58),.047,.032,honey)
    g.tube([surface(u/10,1) for u in range(11)],.0175,shade(rose,.6),7)
    g.ball(surface(0,1),.036,brass)
for y in [-.18,-.137,-.094,.541,.59]:
    ring(g,0,y,0,.107,.032,honey)
g.ball((0,.621,0),(.065,.137,.065),brass)
g.tube([(0,-2.78,0),(0,.61,0)],.056,oak,12)
g.build('Parasol')

# A curved palm. The frond ribs taper out to individually folded blades.
g=Clay()
for i in range(19):
    t=i/19
    center=lambda v: (.652*v*v,v*3.486,.152*sin(v*3.14),.203-.079*v)
    x,y,z,r=center(t)
    g.tube([(x,y-.019,z,r*.91),center(t+.044),center(t+.059)],0,
        lambda t,a:shade('8d502c',(.71+.37*t)*(.86+.2*sin(a*8))),10,smooth=False)
    g.tube([(x,y,z),(x+.007,y+.043,z)],r,wood,10)
for i in range(6):
    a=tau*i/6
    g.ball((.619+.19*cos(a),3.248+rand(-.104,.094),.167*sin(a)),(.132,.198,.141),choice(['63341e','914127','cb7b2f']),9,6,noise=.1)
g.build('Copra')
g=Clay()
for i in range(14):
    a=tau*(i*.381966)
    length=rand(1.445,2.142)*(1-.029*i)
    height=.558+.067*i
    def rachis(t):
        return V((cos(a)*t*length, height*t*1.68-1.668*t*t,sin(a)*t*length))
    g.tube([(*rachis(t/10),.032*(1-t/11)) for t in range(11)],0,'a4b22f',6)
    for j in range(13):
        t=.086+.066*j
        w=(sin(pi*t)**.637)*(.309-.009*i)
        for side in [-1,1]:
            edge=V((-sin(a)*w*side,-.295*w,cos(a)*w*side))
            c=choice(['69931b','9ab12d','4f7717','8f9822','34621c'])
            first,second=rachis(t),rachis(t+.072)
            p=rachis(t+.22)+edge
            g.grid([[(first,shade(c,.84)),(second,c)],
                [(first.lerp(p,.53)+V((0,.052,0)),shade(c,1.17)),(second.lerp(p,.536)+V((0,.026,0)),c)],
                [(p,shade(c,1.21)),(p.lerp(second,.023),c)]],smooth=False)
g.build('Fronds')

g=Clay()
for i in range(15):
    a=rand(0,tau)
    r=rand(.22,.46)
    g.ball((r*cos(a),rand(.03,.236),r*sin(a)),(.328,.078,.127),choice(['46712e','225626','96ad1b']),
           9,5,rot(-a)@rot(rand(-.32,.582),'Z'),noise=.21)
for j in range(4):
    bloom(g,(j*.19-.298,rand(.19,.476),.156+rand(0,.214)),choice(['e92a28','ff5534','fa832d']),rand(.46,.845))
g.build('Hibiscus')

g=Clay()
for z,r,h in [(0,.061,.016),(.012,.012,.04)]:
    ring(g,0,z,0,r,h,cream)
g.tube([(0,.042,0,.041),(0,.089,0,.086),(0,.188,0,.078),(0,.211,0,.096)],0,
       lambda t,a:mix('f35a15','ffdf65',t),14)
ring(g,0,.205,0,.098,.012,'fff5ca')
g.tube([(.03,.18,0),(.02,.322,0),(-.056,.367,0)],.011,rose,6)
g.tube([(.017,.306,0),(.017,.323,0)],.012,cream,6)
g.tube([(.077,.22,-.019),(.077,.22,.011)],.052,ivory,14)
g.tube([(.077,.22,.013),(.077,.22,.016)],.044,fire,14)
bloom(g,(-.085,.212,.032),'e81f1f',.328)
g.build('Punch')

# Dark tortoiseshell lenses fit the actual crew faces.
g=Clay()
for s in [-1,1]:
    g.box((s*.094,1.38,-.199),(.178,.123,.032),'49232a',.031,rot(-s*.211)@rot(s*.086,'Z'))
    g.box((s*.094,1.38,-.208),(.149,.097,.031),'132238',.025,rot(-s*.211)@rot(s*.086,'Z'))
    g.beam((s*.119,1.422,-.22),(s*.06,1.35,-.233),.012,.007,'567088')
    g.beam((s*.174,1.41,-.19),(s*.215,1.40,.056),.023,.013,wood)
g.box((0,1.406,-.229),(.047,.021,.016),brass)
g.build('Shades')

# Tint Green and Teal's round wire frames on the same pivot as the
# original lenses. Leave room for an amber glint from the beach.
g=Clay()
for s in [-1,1]:
    x=s*.09
    g.ball((x,1.367,-.228),(.077,.077,.014),"101930",22,8)
    g.torus((x,1.367,-.232),.077,.009,"e7a443",26,6)
    g.beam((x-.036,1.364,-.242),(x+.009,1.41,-.242),.009,.006,'6594b5',.002)
    g.beam((x-.04,1.364,-.242),(x-.032,1.372,-.242),.01,.007,cream,.002)
g.build('Tint')

# Exposed cuffs and the liner are visible with the boots kicked off.
g=Clay()
g.tube([(0,-.019,0,.09),(0,.084,0,.073),(0,.148,.008,.087)],0,'6b3326',16)
g.tube([(0,.105,.005,.081),(0,.137,.009,.097),(0,.164,.009,.096)],0,'ab5c32',16)
g.tube([(0,.158,.009),(0,.166,.009)],.085,'371c26',16)
for i in range(14):
    a=tau*i/14
    g.ball((.097*cos(a),.148,.009+.097*sin(a)),.0057,'eda950',5,3)
g.build('BootCuff')

# Folding chair, bent knees, bare feet, alternate relaxed poses. The upper
# bodies are separate so the cast can breathe and nod independently.
shirts=['ce241b','194c9c','377236','e5761b','8a43a1','108581','db327c','86b526','209ed9','292b37']
skin=['ffb184','ffb48a','cc8056','a9583d','f9a37e','c98056','985137','ffc297','d9885e','b86744']
for seat,color in enumerate(shirts):
    face=skin[seat]
    g=Clay()
    # Horizontal rails support the canvas and stretch the folding frame.
    for y,z in [(1.326,.632), (.378,-.374), (.065,.441)]:
        g.beam((-.343,y,z),(.343,y,z),.052,.069,honey)
    for i in range(9):
        x= (i-4)*.071
        c=color if i%2==0 else cream
        g.grid([[((x+d,y-.043*(1-abs(x)*2.92),z),shade(c,.771+y*.217)) for d in [-.03557,.03557]]
                for y,z in [(.384,-.385),(.348,-.301),(.333,.028),(.418,.19),(1.328,.645)]],smooth=False)
    for side in [-1,1]:
        x=side*.343
        g.beam((x,.021,-.475),(x,1.368,.672),.076,.091,honey)
        g.beam((x,.021,.534),(x,.41,-.433),.064,.084,oak)
        g.beam((x,.418,.036),(x,1.366,.616),.103,.077,honey)
        g.beam((x,.658,.259),(x,.618,-.383),.097,.074,honey)
        g.beam((x,.29,-.262),(x,.626,-.29),.061,.073,oak)
        for y,z in [(.379,-.38),(.221,-.102),(.621,-.286),(1.293,.538)]:
            g.ball((x+side*.045,y,z),(.012,.024,.024),brass,7,4)
        knee=(side*.136,.452,-.323)
        g.tube([(side*.089,.453,.081,.135),(side*.116,.435,-.202,.13),(*knee,.113)],0,'453035',12)
        g.ball(knee,.094,face)
        ankle=(side*(.117 if seat%3 else .173),.087,-.681 if seat%2 else -.598)
        g.tube([(*knee,.097),(side*.141,.284,-.474,.09),(*ankle,.051)],0,face,10,curve=3)
        g.ball((ankle[0],.063,ankle[2]-.046),(.078,.06,.117),face)
        for i in range(5):
            g.ball((ankle[0]+side*(i-2)*.024,.036,ankle[2]-.137+i*.004),(.019,.024,.047-i*.004),face,7,4)
        shoulder=V((side*.174,.802,.145))
        if seat%3==0:
            elbow=V((side*.442,1.081,.124))
            hand=V((side*.192,1.113,.419))
        elif seat%3==1:
            elbow=V((side*.251,.62,-.037))
            hand=V((side*.04,.637,-.207))
        elif side<0:
            elbow=V((side*.349,.691,-.073))
            hand=V((side*.386,.878,-.267))
        else:
            elbow=V((side*.324,.682,-.046))
            hand=V((side*.329,.641,-.39))
        cuff=shoulder.lerp(elbow,.51)
        g.tube([(*shoulder,.077),(*elbow,.065)],0,face,10)
        g.ball(elbow,.066,face)
        g.tube([(*elbow,.066),(*hand,.041)],0,face,10)
        g.tube([(*shoulder,.109),(*cuff,.09)],0,color,12)
        g.ball(shoulder,.105,color)
        g.tube([(*shoulder.lerp(elbow,.445),.091),(*cuff,.095)],0,cream,12)
        g.ball(hand,(.06,.055,.082),face)
        for j in range(4):
            g.ball((hand.x+side*(j-1.5)*.021,hand.y-.011,hand.z-.056),(.018,.031,.049),face,6,5)
        g.ball((hand.x-.047*side,hand.y+.016,hand.z-.015),(.029,.032,.057),face,8,5)
    g.build('Lounge'+str(seat))
    g=Clay()
    g.tube([(0,.641,0,.203,.157),(0,.773,-.026,.192,.143),(0,1.029,-.014,.221,.147),
            (0,1.119,.01,.214,.155),(0,1.166,0,.126,.115)],0,lambda t,a:shade(color,.84+.42*t+.14*sin(12*a+1.4*t)),18)
    g.tube([(0,1.102,0,.108),(0,1.278,0,.105)],0,face,14)
    g.tube([(0,.658,0,.208,.164),(0,.685,0,.21,.165)],0,cream,16)
    for side in [-1,1]:
        g.beam((side*.137,1.154,-.098),(side*.054,1.031,-.168),.079,.028,shade(color,1.56))
        for k in range(6):
            spoke(g,(side*.098,.884,-.166),k*pi/3,.055,.004,cream)
    for side in [-1,1]:
        for k in range(6):
            spoke(g,(side*.139,1.007,-.135),k*pi/3,.038,.0032,cream)
            spoke(g,(side*.138,.758,-.139),k*pi/3,.033,.003,cream)
    for j in range(5):
        g.ball((0,.757+.064*j,-.175),.015,brass,6,4)
    g.build('Shirt'+str(seat))

# Volcanic islet. Grouped facets with bright green scrub on the crags.
g=Clay()
for j in range(6):
    x=1.94*(j-2.5)
    z=rand(-1,1)
    height=rand(2.67,4.68) if 1<j<5 else rand(.6,2.13)
    rows=[]
    profile=[(0,2.4),(.23,1.719),(.78,.82),(.93,.62),(1,.42)]
    for v,(t,w) in enumerate(profile):
        ring=[]
        for u in range(19):
            a=tau*u/18
            r=w*(1+.137*cos(3*a)+.125*sin(7*a))
            c=choice(['5c6169','857667','665e62','937966']) if t<.9 else '548231'
            ring.append(((x+r*cos(a)-.26*t,height*t+rand(-.09,.09),z+r*sin(a)),c))
        rows.append(ring)
    g.grid(rows,True,False)
    for u in range(32):
        a=tau*u/32
        t=rand(.06,.66)
        r=2.325-1.97*t
        g.ball((x+r*cos(a),height*t,z+r*sin(a)),(rand(.35,.81),rand(.29,.634),.414),
            lambda t,b:mix('285232','b8c342',t),7,4,noise=.22)
    g.ball((x-.22,height,z),(.718,.28,.716),'869526',10,5,noise=.17)
    g.ball((x,.032,z), (2.79,.214,2.916),ivory,14,4,noise=.17)
g.build('Islet')

g=Clay()
for i in range(32):
    r=rand(.426,1.387)
    g.ball((rand(-3.61,3.61),rand(.42,1.31),rand(-1.2,1.2)),(r*1.37,r,r),
      lambda t,b:mix('bec7f4','fff0d7',t),9,6,noise=.074)
g.build('Cumulus')
export('shore')
