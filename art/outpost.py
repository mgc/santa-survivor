"""Detached cabin and open-front workshop, modelled on the shared yard grid."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from carving import *
from reflection import workshop_probe

clean()
M, L = Clay(), Clay()


def boards(x,y,z,w,h,n,mat=wood):
    M.box((x,y,z-.144),(w,h,.221),"2a212a",.009)
    for i in range(n):
        px=x+(i+.5)*w/n-w/2
        painted_board(M,px,y,z,w/n-.005,h,.158,mat)


def window(x,y,z,w=1.31,h=1.77):
    # One continuous gothic light with wrought diamond tracery.
    with turn([M,L],x,z,0,y):
        bottom=-h*.5
        def crown(f):
            return h*(.5-.39*abs(f)**1.42)
        arch=[(i*w/32,crown(i/16),0) for i in range(-16,17)]
        verts=[(-w/2,bottom,0),*arch,(w/2,bottom,0)]
        L.face([L.pt(v,"ffc859") for v in verts[::-1]],False)
        for a,b,c in [(.13,-.033,bark),(.08,.046,oak),(.025,.097,bronze)]:
            M.tube([(v[0],v[1],b) for v in verts],a,c,7)
        M.box((0,bottom-.048,.019),(w+.307,.14,.24),oak,.021)
        M.box((0,bottom-.16,.042),(w+.46,.118,.332),bark)
        M.ball((-.06,bottom-.079,.18),(w*.55,.072,.142),snow,11,5,noise=.12)
        M.box((0,0,.076),(.066,h,.087),wood)
        for sign in [-1,1]:
            for k in range(-2,3):
                strip=[]
                for j in range(45):
                    f=j/22-1
                    y=sign*f*h*.51+k*h*.51
                    if bottom<y<crown(f): strip.append((f*w*.5,y,.054))
                if len(strip)>1: M.tube([strip[0],strip[-1]],.026,"653121",5)
        M.ball((0,0,.109),.066,brass,8,4)


def roof(x,z,h,w,peak,depth,span=1):
    # Local ridge runs north. Both ends have curved carved finials.
    def pos(side,t,d,extra=0):
        a=abs(t)
        k=(2*d/depth-1)**4
        v=peak*((1-a)**2*.61+(1-a)*.39)
        return x+side*t*w,h+v+.58*k*((1-a)**3+.19)+extra,z-d
    n=round(depth*2.6)
    for side in [-1,1]:
        for level,col in [(0,wood),(.21,snow)]:
            rows=[]
            for k in range(n+1):
                row=[]
                for j in range(15):
                    f=j/14
                    irregular=(.05*sin(k*.55+j*.92)+.033*cos(k*1.7-j*1.55)+rand(-.012,.012)) if level else 0
                    point=pos(side,f,depth*k/n,level+irregular)
                    shade_factor=(.96+irregular*.79+rand(-.048,.048)) if level else rand(.57,.82)
                    row.append((point,shade(col,shade_factor)))
                rows.append(row)
            M.grid(rows,flip=(side<0) if level else side>0)
        for d in [0,depth]:
            for dy,r,c in [(-.122,.18,bark),(.013,.155,oak),(.123,.04,"c58b52"),(.215,.119,snow)]:
                M.tube([pos(side,j/14,d,dy) for j in range(15)],r,c,8)
            for j in range(14):
                M.ball(pos(side,(j+.61)/14,d,.227),(.227,.118,.152),snow,7,4,noise=.13)
        M.tube([pos(side,1,depth*k/n,-.061) for k in range(n+1)],.164,wood,8)
        M.tube([pos(side,1,depth*k/n,.113) for k in range(n+1)],.113,"dbe2ff",8)
        for j in range(2*n):
            d=(j+.5)*depth/(2*n)
            M.ball(pos(side,1,d,.159),(.171,rand(.094,.178),.245),
                   choice([snow,snow,"dae6ff"]),7,4,noise=.11)
            if j%4==1:
                M.beam(pos(side,.86,d,-.14),pos(side,1.025,d,-.18),.11,.14,bark)
            if j%6==2:
                length=rand(.12,.49)
                M.tube([(*pos(side,1.025,d,.15),.058),(*pos(side,1.027,d,-length),.002)],0,ice,6)
        for i in range(1,int(depth/1.75)+1):
            d=i*1.57
            if d>depth: break
            M.tube([pos(side,j/8,d,-.15) for j in range(9)],.14,oak,6)
    M.tube([pos(1,0,depth*k/n,-.13) for k in range(n+1)],.24,oak,8)
    M.tube([pos(1,0,depth*k/n,.166) for k in range(n+1)],.171,snow,8)
    for d,sign in [(0,1),(depth,-1)]:
        if sign<0 and span<1: continue
        center=pos(1,0,d)
        for side in [-1,1]:
            s=side*span
            scroll=[
                (*pos(side,.32,d,-.113),.132),
                (*pos(side,.09,d,-.123),.147),
                (x,center[1]-.012,center[2],.148),
                (x-.259*s,center[1]+.166*span,center[2]+.041*sign,.136),
                (x-.499*s,center[1]+.188*span,center[2]+.116*sign,.129),
                (x-.624*s,center[1]+.422*span,center[2]+.168*sign,.097),
                (x-.486*s,center[1]+.594*span,center[2]+.177*sign,.092),
                (x-.328*s,center[1]+.548*span,center[2]+.182*sign,.066),
                (x-.357*s,center[1]+.441*span,center[2]+.187*sign,.019),
            ]
            M.tube(scroll,0,"8c4e2b",8,curve=3)
            M.tube([(u,v,q+sign*r*.955,r*.149) for u,v,q,r in scroll],0,"e39a54",5,curve=3)
            M.tube([(u,v+r*.916,q,r*.424) for u,v,q,r in scroll[3:7]],0,snow,5,curve=3)
        with turn([M],x,center[2],0 if sign>0 else pi):
            M.box((0,h-.15,-.213),(w*1.87,.39,.35),oak,.03)
            for k in range(-13,14):
                f=abs(k/14)
                top=pos(1,f,d,-.151)[1]
                ht=top-h+.29
                M.box((k*w/14,h-.29+ht*.5,-.198),(w/14-.003,ht,.21),
                      shade(wood,rand(.67,1.26)),.014)


# Cabin, door and steps on the left. The roof faces the entrance lane.
for x,z,yaw,w,n in [(0,3.61,0,7.92,24),(0,-3.61,pi,7.92,24),
                      (3.91,0,pi/2,7.25,22),(-3.91,0,-pi/2,7.25,22)]:
    with turn([M,L],-13.4+x,-7.8+z,yaw):
        boards(0,1.83,0,w,3.76,n)
        for y,t in [(.15,.35),(.42,.114),(3.32,.147),(3.55,.206)]:
            M.box((0,y,.07),(w+.092,t,.238),wood if y<.5 else oak,.027)
        for sign in [-1,1]:
            M.box((sign*(w/2-.125),1.81,.042),(.32,3.62,.362),bark,.038)
            for y in [.49,3.13]:
                M.box((sign*(w/2-.125),y,.042),(.357,.116,.413),bronze,.016)
            if yaw==0: continue
            window(sign*1.67,1.89,.157,1.28,1.52)
            M.beam((sign*3.44,2.24,.19),(sign*2.74,3.39,.19),.224,.18,wood)
with turn([M,L],-13.4,-4.19,0):
    window(-1.77,1.86,.151,1.54,1.77)
    for sign in [-1,1]:
        x=-1.77+sign*1.27
        boards(x,1.79,.17,.631,1.5,3)
        for h in [1.23,2.27]: M.box((x,h,.267),(.681,.103,.115),oak)
        snowflake(M,x,1.78,.267,.237,ivory,.014)
    x=1.49
    with turn([M,L],x,.164,0):
        boards(0,1.545,0,1.76,2.517,7,"6e3622")
        M.tube([(-.973,.182,.049),(-.973,2.39,.049)]+
               [(-.973*cos(i*pi/16),2.39+.772*sin(i*pi/16),.049) for i in range(1,17)]+
               [(.973,.182,.049)],.113,oak,9)
        for y in [.68,2.3]:
            M.box((-.457,y,.122),(.9,.117,.103),iron)
            for j in [-.79,-.436,-.1]: M.ball((j,y,.184),.031,brass,6,4)
        M.torus((.631,1.344,.129),.107,.028,brass)
        M.ball((.631,1.439,.128),.054,brass,8,5)
        M.torus((0,2.268,.286),.452,.13,pine,26)
        for k in range(34):
            a=k*tau/34
            M.ball((.458*cos(a),2.268+.458*sin(a),.335),(.117,.144,.121),
                   choice(["194024","45632b","203616"]),6,4,rot(a+.66,"Z"))
            if k%2==0:
                M.ball((.458*cos(a),2.268+.458*sin(a),.432),.061,choice([red,brass]),7,4)
        bow(M,0,1.887,.431,.83)
        for sign in [-1,1]:
            a=1.371*sign
            M.box((a,1.706,0),(.223,3.51,.223),wood)
            M.beam((a,2.57,.021),(a,2.75,.519),.114,.113,iron)
            lamp(M,L,a,2.222,.47,1.45)
        for k in range(3):
            M.box((0,.43-.171*k,.319+k*.444),(2.36,.19,.519),shade("978088",1.08-.12*k),.038)
            M.box((0,.526-.171*k,.55+k*.444),(2.33,.033,.083),snow,.01)
        for sign in [-1,1]:
            M.box((1.31*sign,.419,1.344),(.289,.949,.319),wood,.043)
            M.beam((1.31*sign,1.155,.051),(1.31*sign,.811,1.455),.228,.243,oak)
            M.tube([(1.31*sign,1.283,.126),(1.31*sign,1.097,.79),(1.31*sign,.96,1.457)],.107,snow,7)
with turn([M,L],-9.02,-7.8,pi/2):
    roof(0,0,3.51,4.22,2.83,8.76)
    window(0,4.72,.055,1.24,1.63)
with turn([M,L],-11.91,-3.27,0):
    roof(0,0,3.39,2.216,2.543,4.58,.89)
    sprig(M,0,4.46,-.012,1.21)
    for sign in [-1,1]:
        # A carved eyebrow over the wreath, with a fine brass bead.
        curve=[(0,3.728,.176,.092),(.598*sign,3.56,.183,.114),
               (1.183*sign,3.233,.167,.147),(1.62*sign,3.079,.161,.096)]
        M.tube(curve,0,wood,8,curve=3)
        M.tube([(x,y,z+w,w*.174) for x,y,z,w in curve],0,bronze,5,curve=3)
        M.tube([(x,y+.092,z,w*.783) for x,y,z,w in curve],0,snow,7,curve=3)
        M.ball((1.63*sign,3.063,.18),.151,oak,8,5)
        M.ball((1.63*sign,3.063,.315),.052,brass,6,4)
        M.tube([(0,3.583,.096),(.634*sign,3.485,.095),(1.239*sign,3.212,.095),
                (1.683*sign,2.861,.095)],.115,oak,7,curve=3)
with turn([M,L],-15.48,-5.4,0):
    roof(0,0,4.06,1.393,1.293,2.878,.57)
    window(0,4.665,.011,.906,1.172)
for j in range(9):
    for k in [-1,1]:
        M.box((-14.13+(k*.234 if j%2 else 0),5.082+.304*j,-7.878+(0 if j%2 else .234*k)),
              (.461 if j%2 else .949,.299,.949 if j%2 else .461),
              choice(["665254","764f4a","644847","6d5a5e"]),.024)
for y,w,h,c in [(7.39,1.064,.107,iron),(7.686,1.183,.17,iron),(7.796,1.147,.072,bronze),(7.866,1.226,.091,snow)]:
    M.box((-14.13,y,-7.878),(w,h,w),c,.026)
M.box((-14.13,7.922,-7.878),(.837,.06,.839),coal)
# Project the bell's axle clear of the corner post, beside the lantern.
# The two swinging parts below share the pivot at porchBell in interior.ts.
with turn([M],-9.55,-3.17,0,2.69):
    M.box((0,-.025,-.749),(.27,.92,.11),iron,.025)
    M.beam((0,-.41,-.703),(0,0,-.26),.094,.091,bronze)
    M.box((0,0,-.346),(.16,.135,.78),iron,.025)
    for y in [-.369,.327]:
        M.ball((0,y,-.681),.058,brass,8,4)
    M.tube([(0,0,-.11),(0,0,.111)],.079,bronze,10)
    M.ball((0,0,.115),(.069,.069,.045),brass,10,5)
M.build("SleepingCabin")
L.build("CabinLights")

# Deck and rear wall, assembled in the yard coordinate system. Deck height
# .15 matches terrain.ts. Distinct layers allow cutaway on the boom.
M,L=Clay(),Clay()
M.box((6,-.017,-7.375),(19,.231,8.25),"221b20",.009)
for i in range(51):
    x=-3.5+(i+.5)*19/51
    joint=-5.447-(i*1.817%4.126)
    for a,b in [(-11.5,joint-.008),(joint+.008,-3.25)]:
        M.box((x,.087,(a+b)/2),(19/51-.007,.126,b-a),shade("875033",rand(.71,1.19)),.013)
        for z in [a+.117,b-.117]:
            M.ball((x+.093,.147,z),(.012,.007,.012),iron,5,3)
        off=rand(-.111,.111)
        if i%3:
            M.tube([(x+off,.151,b-.017,.003),
                    (x+off+.024,.151,b-.214,.008),
                    (x+off+.007,.151,b-.451,.002)],0,"4b2621",4)
        if i%4==1:
            M.ball((x+.012,.15,(a+b)*.5),(.036,.002,.103),"673522",7,3,noise=.114)
for i in range(25):
    x=-3.5+(i+.5)*19/25
    M.box((x,-.046,-3.217),(19/25-.006,.291,.211),
          choice(["756571","696170","8d7372","696578"]),.021)
# Keep floorboards below the player during a combat cutaway.
M.build("Floorboards")
M=Clay()
boards(6,2.29,-11.143,18.83,4.51,47,"6c3d29")
with turn([M],6,-11.403,pi):
    boards(0,2.29,0,18.87,4.51,41,"663820")
    for i in range(6):
        x=(i-2.5)*3.662
        M.box((x,2.196,.087),(.233,4.562,.212),wood,.024)
        for y in [.531,3.636]:
            M.box((x,y,.091),(.307,.172,.264),bronze,.018)
        if not i%2:
            for sign in [-1,1]:
                if i==0 and sign<0: continue
                M.beam((x+.057*sign,2.273,.091),(x+1.361*sign,3.828,.091),.189,.192,oak)
    for y in [.326,3.926]:
        M.box((0,y,.113),(18.97,.242,.223),oak)
        M.tube([(-9.436,y+.138,.172),(9.436,y+.138,.172)],.091,snow,7)
for x in [-3.18,.3,4.73,9.57,15.18]:
    M.box((x,2.28,-10.959),(.327,4.52,.309),wood,.036)
    M.box((x,.541,-10.959),(.38,.093,.362),bronze)
for i in [.537,3.777,4.272]:
    M.box((6,i,-10.94),(18.666,.232,.25),wood,.024)
for x in [.592,4.22,9.96,14.9]:
    M.beam((x,3.698,-10.833),(x+(-1 if x>2 else 1)*1.98,1.217,-10.833),.234,.228,oak)
for sign in [-1,1]:
    x=6+9.29*sign
    with turn([M,L],x,-9.698,pi/2*sign):
        boards(0,2.282,0,3.36,4.546,9)
        M.box((0,.241,.078),(3.497,.343,.284),bark,.026)
        for dx in [-1.48,1.48]:
            M.box((dx,2.281,.073),(.296,4.565,.299),wood,.026)
        window(0,2.29,.17,1.349,1.886)
        with turn([M,L],0,-.309,pi):
            M.box((0,.266,.052),(3.59,.278,.136),wood)
            window(0,2.29,.012,1.349,1.886)
M.build("Deck")
L.build("DeckLights")

M,L=Clay(),Clay()
for index,x in enumerate([-3.08,4.73,15.08]):
    with turn([M,L],x,-3.72,0):
        M.box((0,2.441,0),(.452,4.456,.494),"593327",.033)
        M.box((0,.471,0),(.722,.753,.728),"645362",.093)
        M.ball((0,.82,0),(.441,.098,.447),snow,11,4,noise=.084)
        for y,w,h,c in [(1.031,.54,.118,bark),(2.598,.516,.096,bronze),(3.272,.624,.207,oak),
                         (3.423,.553,.107,brass),(4.184,.546,.617,wood)]:
            M.box((0,y,0),(w,h,w+.034),c,.025)
            for sign in [-1,1]:
                M.ball((.29*w*sign,y,w/2+.035),.029,brass,6,4)
        for side in [0,pi*.5,-pi*.5]:
            with turn([M],0,0,side):
                front=.259 if not side else .231
                symbol=[(0,2.621,front),(-.153,2.274,front),
                        (0,1.929,front),(.153,2.274,front),(0,2.621,front)]
                M.tube(symbol,.021,brass,5)
                M.tube([(0,2.681,front),(0,1.721,front)],.018,brass,5)
                M.ball((0,2.271,front),.039,ivory,6,4)
                for sign in [-1,1]:
                    M.tube([(.181*sign,1.104,front-.017),(.181*sign,3.17,front-.017)],
                           .017,"925938",4)
        sprig(M,0,3.723,.318,.547)
        for sign in [-1,1]:
            if (x<0 and sign<0) or (x>14 and sign>0): continue
            points=[(0,2.27,0,.143),(.237*sign,3.038,0,.137),
                    (.967*sign,3.881,0,.168),(1.762*sign,4.241,0,.191)]
            M.tube(points,0,oak,8,ref=(0,0,1),curve=4)
            M.tube([(a,b,c+.161,r*.174) for a,b,c,r in points],0,bronze,6,curve=4)
            M.beam((.31*sign,3.441,0),(.314*sign,4.434,0),.155,.237,wood)
        M.tube([(0,2.579,0),(0,3.348,-.492),(0,4.44,-2.29)],.152,oak,8,curve=3)
    # A complete post and its brackets can move out of sight together.
    M.build("PorchPost"+str(index))
    M=Clay()
M.box((6,4.342,-3.736),(19.366,.427,.464),oak,.036)
M.box((6,4.122,-3.742),(19.236,.084,.483),bark)
M.box((6,4.259,-3.505),(19.268,.046,.037),bronze)
# Carve the rail behind the garland. Double bands and diamond studs
# make the deck readable at the distance of the far gate.
for row in [4.199,4.447]:
    M.box((6,row,-3.483),(19.136,.022,.033),"bf7742")
for j in range(21):
    x=-3.186+j*.918
    M.box((x,4.329,-3.482),(.144,.144,.047),"c98844",.017,rot(pi/4,"Z"))
    M.ball((x,4.329,-3.451),(.035,.035,.027),ivory,7,4)
    if j<20:
        for sign in [-1,1]:
            M.tube([(x+.11,4.329,-3.477),(x+.3,4.329+.068*sign,-3.477),
                    (x+.617,4.329+.068*sign,-3.477),(x+.808,4.329,-3.477)],
                   .015,"d49a5a",4,curve=2)
for x in [-1.426,1.989,6.197,10.463,13.413]:
    M.tube([(x,3.877,-4.231),(x,4.62,-4.231)],.023,iron,6)
    for j in range(4):
        M.torus((x,3.958+.136*j,-4.231),.082,.023,bronze,8,4,rot(j*pi/2))
    lamp(M,L,x,3.493,-4.231,1.279)
with turn([M,L],15.914,-7.397,pi/2):
    roof(0,0,4.549,4.707,3.19,19.828)
    window(0,5.757,-.036,1.219,1.593)
with turn([M,L],-3.914,-7.397,-pi/2):
    window(0,5.757,-.036,1.219,1.593)
# The delivery-end dormer turns out over the eaves. Double carving and a
# tall diamond-paned window keep the gable legible from the cabin lane.
with turn([M,L],13.47,-2.368,-.121):
    roof(0,0,4.654,2.377,2.995,4.724,1.174)
    window(0,5.624,.073,1.156,1.619)
    sprig(M,0,6.867,.061,.588)
    for sign in [-1,1]:
        M.tube([(0,7.941,.146),(.37*sign,7.039,.127),(.973*sign,5.917,.108),
                (1.729*sign,5.047,.083),(2.284*sign,4.739,.054)],.128,wood,8,curve=3)
        M.tube([(0,7.941,.264),(.37*sign,7.039,.245),(.973*sign,5.917,.226),
                (1.729*sign,5.047,.201),(2.284*sign,4.739,.172)],.022,"db8641",6,curve=3)
        M.beam((1.493*sign,4.366,-.133),(.832*sign,5.208,-.127),.19,.183,oak)
# The mill flue reaches the beacon. Upgrading the mill keeps the same chimney.
for y,w,h,c in [(7.78,.29,1.904,bronze),(7.63,.328,.16,iron),(8.47,.36,.215,brass),(8.691,.41,.181,bronze)]:
    M.tube([(7.3,y-h/2,-9.24),(7.3,y+h/2,-9.24)],w,c,12)
M.build("Eaves")
L.build("LanternGlass")

# Festive boughs appear only after installing the Workbench.
M,L=Clay(),Clay()
for a,b in [(-3.08,.826),(.826,4.73),(4.73,9.89),(9.89,15.08)]:
    n=27
    pathPts=[]
    for j in range(n+1):
        x=a+(b-a)*j/n
        y=4.238-.268*sin(j*pi/n)
        pathPts.append((x,y,-3.161))
        for sign in [-1,1]:
            M.ball((x,y+.061*sign,-3.138),(.213,.154,.153),choice(["164126","294527","386128","1e3925"]),
                    6,4,rot(.457*sign,"Z"),noise=.21)
        # Little cut leaves against the darker, rounded pine boughs.
        for d in [-1,1]:
            if j%2:
                M.ball((x,y+.138*d,-3.022),(.139,.048,.048),
                       choice(["456931","326534","5c803c","27482a"]),6,3,rot(d*.546,"Z"),noise=.074)
        if j%3==0: M.ball((x,y,-2.99),.079,"bc1e0d",7,4)
        if j%3==1: L.ball((x,y+.016,-2.964),.075,"ffe588",7,4)
        if j%6==3: M.ball((x,y+.136,-3.098),(.134,.041,.144),snow,6,3)
    M.tube(pathPts,.103,pine,6)
for x in [-3.08,.826,4.73,9.89,15.08]:
    bow(M,x,4.304,-2.917,1.256 if x==4.73 else .91,"dc1912")
M.build("Garland")
L.build("GarlandLights")

bake(bpy.data.objects["SleepingCabin"],[(-13.34,-3.343,2.223,92),(-10.54,-3.343,2.223,92)])
for piece in ["Floorboards"]+["PorchPost"+str(i) for i in range(3)]:
    bake(bpy.data.objects[piece],[(x,-4.231,3.565,88) for x in [-1.426,1.989,6.197,10.463,13.413]])
bake(bpy.data.objects["Deck"],[(x,-4.231,3.565,124) for x in [-1.426,1.989,6.197,10.463,13.413]])
bake(bpy.data.objects["Eaves"],[(x,-4.231,3.565,76) for x in [-1.426,1.989,6.197,10.463,13.413]])
workshop_probe(work)

# Cast a hollow lip with a dark return up to the crown. The clapper is
# independent, so it strikes the inside of the skirt as the bell swings.
B=Clay()
B.torus((0,-.067,0),.111,.036,bronze,16,6)
profile=[
    (-.22,.108,"392531"),(-.32,.204,"4e2c25"),(-.67,.25,"6d3822"),
    (-.866,.316,"80401e"),(-.985,.391,bronze),(-1.01,.441,brass),
    (-.955,.448,brass),(-.878,.367,bronze),(-.78,.33,brass),
    (-.681,.3,brass),(-.425,.269,brass),(-.326,.26,brass),
    (-.252,.225,brass),(-.181,.144,bronze),(-.158,.071,brass),
]
prev=None
for y,r,c in profile:
    row=[B.pt((r*sin(a*tau/28),y,r*cos(a*tau/28)),c) for a in range(28)]
    if prev: B.join(prev,row)
    else: B.face(row[::-1],False)
    prev=row
B.face(prev,False)
for y,r,w,c in [(-.97,.446,.018,brass),(-.89,.385,.014,brass),
                (-.795,.33,.016,bronze),(-.736,.316,.014,bronze),
                (-.329,.26,.019,brass),(-.293,.247,.014,bronze)]:
    B.torus((0,y,0),r,w,c,28,5,rot(pi/2,"X"))
B.ball((0,-.536,.263),(.159,.165,.04),red,16,8)
B.torus((0,-.536,.268),.153,.014,bronze,16,5)
snowflake(B,0,-.536,.306,.122,ivory,.011)
B.build("CabinBell")

R=Clay()
R.tube([(0,-.23,0),(0,-1.12,0)],.032,iron,8)
R.ball((0,-.997,0),(.116,.14,.116),bronze,12,7)
for k,c in enumerate([red,ivory]):
    R.tube([(.02*cos(i*.65+k*pi),-1.086-i*.017,.02*sin(i*.65+k*pi)) for i in range(30)],.024,c,6)
R.torus((0,-1.707,0),.135,.037,red,16,6)
R.tube([(0,-1.521,0),(0,-1.627,0)],.062,brass,9)
R.build("BellPull")
export("outpost")
