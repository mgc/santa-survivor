"""All workshop stations. A mill model origin is the chute on the deck."""
import os, sys

sys.path.insert(0, os.path.dirname(__file__))
from carving import *

clean()
M,L=Clay(),Clay()

# Aurora engine (glass, turning parts and moving toy separate)
g = -1.95
for y, r, h, c in [
    (0.59, 1.12, 0.96, iron),
    (1.17, 1.185, 0.38, wood),
    (1.405, 1.095, 0.13, bronze),
    (1.53, 1.028, 0.13, brass),
    (2.99, 1.03, 0.16, bronze),
    (3.13, 1.105, 0.135, brass),
    (3.25, 0.9, 0.16, bronze),
]:
    M.tube([(0, y - h / 2, g, r * 0.97), (0, y + h / 2, g, r)], 0, c, 24)
    if c == bronze:
        for j in range(22):
            M.ball(
                ((r + 0.015) * sin(tau * j / 22), y, g + (r + 0.015) * cos(tau * j / 22)),
                0.041,
                brass,
                6,
                4,
            )
M.ball((0, 3.26, g), (0.82, 0.28, 0.82), bronze, 18, 6)
for x in [-0.79, 0.79]:
    M.tube([(x, 1.46, g + 0.45), (x, 3.07, g + 0.45)], 0.046, brass)
    M.tube(
        [
            (x, 2.34, g, 0.107),
            (x * 1.6, 2.37, g, 0.114),
            (x * 1.8, 2.14, g, 0.109),
            (x * 1.8, 0.64, g, 0.119),
        ],
        0,
        bronze,
        10,
        curve=3,
    )
    M.box((x, 0.63, -1.09), (0.24, 1.24, 0.34), wood)
for y in [1.36, 1.43]:
    M.box((0, y, -1.06), (2.72, 0.096, 0.94), bronze)
M.box((0, 0.816, -0.89), (1.38, 1.07, 0.62), iron)
M.box((0, 0.85, -0.542), (1.2, 0.96, 0.105), bronze)
M.box((0, 0.85, -0.481), (1.02, 0.754, 0.098), coal)
L.box((0, 0.85, -0.43), (0.91, 0.65, 0.035), "ff9621")
for s in [-1, 1]:
    M.beam((s * 0.615, 0.774, -0.481), (s * 0.615, 1.22, -0.48), 0.135, 0.131, brass)
    M.beam((s * 0.615, 1.22, -0.48), (0, 1.53, -0.48), 0.136, 0.133, brass)
    M.beam((s * 0.603, 0.66, -0.53), (s * 0.603, 0.37, 0.56), 0.135, 0.21, bronze)
    M.box((s * 0.605, 0.205, 0.439), (0.163, 0.415, 0.169), wood)
for i in range(9):
    M.box(
        (0, 0.52 - i * 0.029, -0.46 + i * 0.12),
        (1.15, 0.1, 0.12),
        choice([oak, wood]),
        0.01,
        rot(0.24, "X"),
    )
M.torus((0, 1.592, -0.59), 0.233, 0.043, brass)
M.tube([(0, 1.596, -0.683), (0, 1.596, -0.567)], 0.218, bronze, 16)
for i in range(3):
    a = i * pi / 3
    M.tube(
        [
            (-0.156 * sin(a), 1.59 - 0.156 * cos(a), -0.532),
            (0.156 * sin(a), 1.59 + 0.156 * cos(a), -0.532),
        ],
        0.019,
        brass,
        5,
    )


def gear(n, name):
    G = Clay()
    G.torus((0, 0, 0), 0.84, 0.107, bronze, 36, 8)
    G.torus((0, 0, 0.065), 0.846, 0.04, brass, 36, 6)
    for i in range(n):
        a = i * tau / n
        G.box(
            (0.96 * cos(a), 0.96 * sin(a), 0),
            (0.224, 0.163, 0.201),
            choice([bronze, "cf823c"]),
            0.023,
            rot(a, "Z"),
        )
    for i in range(8):
        a = i * pi / 4
        G.box((0.422 * cos(a), 0.422 * sin(a), 0), (0.81, 0.076, 0.109), bronze, 0.018, rot(a, "Z"))
    for z, r, h, c in [
        (0, 0.269, 0.33, bronze),
        (0.19, 0.199, 0.076, brass),
        (0.262, 0.141, 0.096, iron),
        (0.325, 0.066, 0.044, brass),
    ]:
        G.tube([(0, 0, z - h / 2), (0, 0, z + h / 2)], r, c, 18)
    G.build(name)


gear(18,"Wheel")
# A brass cowl, turning valve and hot copper flue outline the glass.
for y,r,h,c in [(3.39,.39,.15,brass),(3.53,.28,.16,bronze),(3.65,.37,.09,brass)]:
    M.tube([(0,y-h/2,g),(0,y+h/2,g)],r,c,16)
M.tube([(0,3.639,g),(0,3.97,g),(.02,4.293,-2.451),(0,4.437,-2.636),(0,7.005,-2.636)],
       .21,bronze,12,curve=3)
for y in [4.71,5.69,6.744]:
    M.torus((0,y,-2.636),.222,.048,brass,12,6,rot(pi/2,"X"))
for sign in [-1,1]:
    M.tube([(1.059*sign,.84,-1.156),(1.308*sign,.818,-.903),(1.46*sign,.536,-.922),
            (1.436*sign,.17,-1.336)],.117,bronze,9,curve=3)
    for h in [.36,1.852,2.76]:
        M.torus((sign*1.398,h,g),.109,.032,brass,12,5,rot(pi/2,"X"))
# Car racks pivot around the same x,z as the chute. The three upper levels
# are added by the larger hopper upgrade.
def racks(M,start,count):
    bottom=0 if not start else .317+start*.571
    top=.368+(start+count)*.571
    for sign in [-1,1]:
        x=-1.71+.529*sign
        M.box((x,(bottom+top)/2,-.947),(.11,top-bottom,.174),wood)
        M.box((x,top,-.947),(.148,.079,.186),brass)
    for i in range(start,start+count):
        y=.415+.571*i
        M.box((-1.71,y-.036,-.614),(1.13,.072,.84),"562c21")
        M.box((-1.71,y-.039,-.188),(1.153,.078,.066),bronze)
        for sign in [-1,1]:
            M.ball((-1.71+.431*sign,y-.039,-.15),.023,brass,6,4)
            M.beam((-1.71+.408*sign,y-.36,-.94),(-1.71+.408*sign,y-.083,-.325),
                   .044,.074,bronze)
racks(M,0,2)
# Steel blade emerges from its bronze seat for wooden toys.
M.box((-.978,.802,-.657),(.449,.127,.52),bronze)
M.box((-.965,.854,-.659),(.386,.063,.137),coal)
M.build("MagicMill")
L.build("Furnace")
M=Clay()
racks(M,2,3)
M.build("LongChute")

M=Clay()
M.tube([(0,0,-.032),(0,0,.023)],.361,"c7c9cd",28)
for j in range(24):
    a=tau*j/24
    M.tube([(.32*cos(a),.32*sin(a),0,.064),
            (.439*cos(a+.054),.439*sin(a+.054),0,.004)],
           0,"b0acb8",4,ref=(0,0,1),smooth=False)
M.tube([(0,0,.021),(0,0,.087)],.148,bronze,12)
M.tube([(0,0,.088),(0,0,.119)],.071,iron,6,smooth=False)
M.build("MillSaw")

# Articulated gripper, link pivots modelled in positive local Y.
M=Clay()
for y,w,t,c in [(.151,.467,.301,iron),(.271,.504,.115,brass),(.542,.363,.437,bronze),
                (.81,.293,.319,wood),(.961,.534,.116,brass),(1.046,.431,.061,iron)]:
    M.tube([(1.64,y-t/2,-1.127),(1.64,y+t/2,-1.127)],w,c,14)
# Recessed service hatch, aligned with the wrist in factory.ts.
with turn([M],0,g,.45,2.268):
    rings=[]
    for z,r,c in [(.372,.248,"062d33"),(.678,.254,"106d66"),(.861,.254,iron),(.899,.266,bronze)]:
        rings.append([M.pt((r*cos(j*tau/24),r*sin(j*tau/24),z),c) for j in range(24)])
        if len(rings)>1:
            M.join(rings[-2],rings[-1],flip=True)
    M.face(rings[0],False)
    M.torus((0,0,.817),.299,.047,bronze,24,6)
    M.torus((0,0,.885),.306,.064,brass,24,8)
    M.torus((0,0,.93),.275,.018,bronze,24,5)
    for j in range(8):
        a=tau*j/8
        M.ball((.315*cos(a),.315*sin(a),.95),.023,ivory,6,4)
M.build("ArmSocket")
M=Clay()
M.box((0,.453,0),(.196,.97,.157),brass,.049)
M.box((0,.45,.081),(.083,.768,.011),bronze)
for y in [0,.91]:
    M.tube([(0,y,-.103),(0,y,.113)],.149,bronze,12)
    M.tube([(0,y,.113),(0,y,.146)],.124,brass,12)
    M.tube([(0,y,.146),(0,y,.166)],.069,iron,7,smooth=False)
M.build("ArmLink")
M.tube([(0,.91,.134),(0,.91,.234)],.115,iron,12)
M.tube([(0,.91,.223),(0,.91,.275)],.098,brass,12)
M.build("ArmWrist")
M=Clay()
M.tube([(0,.061,0),(0,-1,0)],.055,"b8c7bd",10)
M.tube([(0,-.673,0),(0,-.941,0)],.072,bronze,10)
M.tube([(0,-.732,0),(0,-.786,0)],.076,brass,10)
M.build("ArmPlunger")
M=Clay()
for sign in [-1,1]:
    M.tube([(0,0,0),(.173*sign,-.077,0),(.144*sign,-.294,0),(.094*sign,-.359,0)],
           .042,iron,6,curve=2)
    M.ball((.133*sign,-.264,0),(.041,.064,.059),brass,7,4)
M.ball((0,0,0),.09,iron,10,6)
M.tube([(0,-.009,0),(0,-.056,0)],.091,brass,10)
M.build("ArmClaw")
M=Clay()
for j in range(10):
    a=tau*j/10
    M.tube([(.36*sin(a),3.565,g+.36*cos(a)),(.382*sin(a),3.799,g+.382*cos(a))],
           .057,brass,6)
M.torus((0,3.799,g),.382,.039,brass,16,6,rot(pi/2,"X"))
M.tube([(-.968,2.381,g),(-1.56,2.391,g),(-1.87,2.747,g),(-1.793,3.198,g),(-1.323,3.467,g),
        (-.772,3.513,g),(-.435,3.684,g)],.103,bronze,10,curve=3)
M.build("Booster")

# Shared chest with a hinged, coopered lid and brass runners.
M=Clay()
# The team can see into the chest when the brass lid swings open.
M.box((0,.084,0),(1.976,.155,1.167),shade(bark,.66))
M.box((0,.174,0),(1.779,.037,.985),"3c1418",.009)
for i in range(8):
    tint=shade(wood,rand(.76,1.11))
    for side in [-1,1]:
        M.box((-.836+.239*i,.438,.515*side),(.232,.818,.103),tint,.006)
for z in [-.403,.403]:
    M.box((0,.191,z),(1.746,.012,.028),brass)
for x in [-.811,.811]:
    M.box((x,.191,0),(.021,.012,.84),brass)
for sign in [-1,1]:
    M.box((.937*sign,.444,0),(.125,.878,1.225),bronze)
    M.torus((.988*sign,.57,0),.131,.029,iron,12,5,rot(pi/2))
    for x in [-.792,-.483,.483,.792]:
        M.box((x,.437,sign*.573),(.09,.845,.042),bronze,.008)
for y in [.119,.811]:
    for sign in [-1,1]:
        M.box((0,y,.527*sign),(2.027,.112,.174),bronze)
        M.box((0,y+.037,.531*sign),(2.038,.034,.177),brass)
        M.box((.934*sign,y,0),(.161,.112,.899),bronze)
        M.box((.934*sign,y+.037,0),(.167,.034,.896),brass)
    for i in range(10):
        M.ball((-.902+i*.2,y-.009,.617),.024,brass,6,4)
snowflake(M,0,.41,.612,.241,brass,.022)
M.box((0,.797,.619),(.215,.211,.065),iron)
M.torus((0,.774,.671),.059,.022,brass,10,5)
M.build("TeamChest")
M=Clay()
for i in range(12):
    a=(i+.5)*pi/12
    M.box((0,.413*sin(a),.553+.561*cos(a)),(1.948,.097,.146),shade(oak,rand(.6,.97)),.019,rot(a-pi/2,"X"))
for x in [-.938,-.484,.484,.938]:
    for i in range(12):
        a=i*pi/12
        b=(i+1)*pi/12
        M.tube([(x,.499*sin(a),.553+.611*cos(a)),(x,.499*sin(b),.553+.611*cos(b))],
               .054,brass if i%2 else bronze,6)
        if i%2: M.ball((x,.554*sin(a),.553+.656*cos(a)),.033,brass,6,4)
M.box((0,.048,.562),(2.025,.094,1.204),wood)
# Raised lozenge inside the lid, visible only during deposits.
for side in [-1,1]:
    M.box((side*.823,-.007,.557),(.061,.025,1.07),bronze)
    M.box((0,-.007,.557+side*.496),(1.772,.025,.062),bronze)
    for d in [-1,1]:
        M.tube([(.427*side,-.0194,.562),(0,-.019,.562+d*.349)],.016,brass,6)
for i in range(6):
    a=pi*i/3
    M.tube([(0,-.025,.562),(.219*cos(a),-.025,.562+.219*sin(a))],.018,brass,6)
for sign in [-1,1]:
    M.face([M.pt((.94*sign,.442*sin(i*pi/12),.553+.601*cos(i*pi/12)),wood) for i in range(13)],False)
M.build("ChestLid")


def table(M,x=-.7):
    for i in range(5):
        M.box((0,1.014,-.644+i*.322),(3.596,.206,.317),shade(oak,rand(.87,1.19)),.021)
    for sign in [-1,1]:
        for z in [-.61,.61]:
            px=1.528*sign
            M.box((px,.471,z),(.238,.942,.234),wood,.026)
            for h in [.114,.798,.891]:
                M.box((px,h,z),(.263,.091,.269),iron if h<.8 else bronze,.012)
                M.ball((px,h,z+.136),.023,brass,6,4)
        M.box((0,.797,.633*sign),(3.092,.196,.164),wood)
        M.box((1.521*sign,.314,0),(.093,.114,1.261),wood)
    M.box((0,.315,-.23),(3.083,.119,.561),wood)
    # Flat, cloth-covered work surface at y=1.267 in world space.
    M.box((x,.774,.827),(1.194,.651,.034),red,.009)
    M.box((x,1.128,.263),(1.202,.032,1.121),red,.013)
    for sign in [-1,1]:
        M.box((x+.553*sign,.774,.847),(.024,.623,.015),ivory,.006)
        M.tube([(x-.579,.734+.236*sign,.847),(x+.579,.734+.236*sign,.847)],.012,ivory,4)
    snowflake(M,x,.742,.852,.192,ivory,.012)
    for sign in [-1,1]:
        for i in range(3):
            M.ball((x+(.257+.083*i)*sign,.743,.851),.019,ivory,6,4)


M=Clay()
table(M,.274)
# A weighty anvil and a red-painted carpenter's vise.
for y,width,h,depth in [(1.205,.774,.164,.571),(1.313,.673,.114,.516),(1.403,.478,.151,.437),
                        (1.546,.662,.192,.432),(1.71,1.064,.191,.474)]:
    M.box((-.915,y,0),(width,h,depth),iron,.032)
M.tube([(-1.353,1.689,0,.188),(-1.801,1.744,0,.029)],0,"777484",9)
M.box((-.914,1.823,0),(1.101,.056,.499),"9a8f8c",.014)
for x in [1.131,1.59]:
    M.box((x,1.246,.377),(.247,.244,.391),red,.036)
    M.box((x,1.401,.377),(.254,.094,.428),iron,.012)
M.tube([(1.222,1.217,.377),(1.866,1.217,.377)],.057,iron,9)
M.tube([(1.866,1.063,.377),(1.866,1.372,.377)],.027,brass,6)
for y in [1.051,1.389]: M.ball((1.866,y,.377),.046,bronze,8,4)
for i in range(5):
    x=.534+.215*i
    M.tube([(x,1.124,-.54),(x,1.143+rand(.154,.536),-.54)],.092,choice([iron,bronze,wood]),8)
M.build("Workbench")
# The pegboard must leave with the rear wall during the camera cutaway.
M=Clay()
# Tools hung on a pair of pegs below a round red shield.
M.box((-.22,2.842,-3.546),(4.12,.221,.302),oak)
for j in range(5):
    x=-1.943+j*.506
    h=1.577+rand(-.109,.134)
    M.tube([(x,h,-3.303),(x,2.931,-3.295)],.064,oak,8)
    for pos in [.064,.126,.182]:
        M.torus((x,h+pos,-3.303),.063,.011,red,8,4,rot(pi/2,"X"))
    for sign in [-1,1]:
        M.ball((x+.13*sign,2.801,-3.334),.051,brass,7,4)
    if j%2==0:
        M.box((x,2.732,-3.295),(.442,.226,.231),iron,.031)
        M.box((x-.171,2.732,-3.295),(.11,.264,.247),"aba2a1",.016)
    else:
        M.tube([(x-.11,2.733,-3.294,.153),(x+.225,2.697,-3.294,.244)],
               0,"a5a3a6",6,ref=(0,1,0),smooth=False)
M.tube([(1.14,2.451,-3.581),(1.14,2.451,-3.359)],.794,red,26)
M.torus((1.14,2.451,-3.352),.784,.046,brass,30,6)
for i in range(8):
    a=tau*i/8
    M.beam((1.14,2.451,-3.337),(1.14+.714*cos(a),2.451+.714*sin(a),-3.337),.059,.029,ivory)
    M.ball((1.14+.675*cos(a),2.451+.675*sin(a),-3.297),.031,brass,6,4)
M.ball((1.14,2.451,-3.301),(.291,.291,.164),bronze,16,6)
M.torus((1.14,2.451,-3.279),.289,.036,brass,18,6)
# Painted planks, shield rivets, mounting hooks and worn brass edges.
for j in range(16):
    a=tau*(j+.5)/16
    M.ball((1.14+.709*cos(a),2.451+.709*sin(a),-3.326),.032,brass,7,4)
M.torus((1.14,2.451,-3.323),.65,.015,"fac887",30,5)
M.torus((1.14,2.451,-3.323),.719,.016,"e38e54",30,4)
M.ball((1.14,2.451,-3.153),(.121,.121,.055),brass,11,5)
for j in range(5):
    x=-1.943+j*.506
    M.box((x,2.18,-3.601),(.493,1.628,.144),shade("492626",1+j*.082),.013)
    M.box((x,2.52,-3.304),(.162,.077,.166),"f7ab53",.012)
    for d in [-1,1]:
        M.tube([(x+d*.121,2.86,-3.398),(x+d*.121,2.81,-3.164),(x+d*.116,2.899,-3.132)],.022,brass,6)
        M.ball((x+d*.116,2.91,-3.132),.032,brass,6,3)
for y in [1.37,2.991]:
    M.box((-.912,y,-3.541),(2.702,.094,.162),bronze,.011)
M.build("ToolRack")


def roll(M,x,y,z,width,r,c):
    M.tube([(x-width/2,y,z),(x+width/2,y,z)],r,c,14)
    for sign in [-1,1]:
        a=x+width/2*sign
        M.tube([(a-.05,y,z),(a+.051,y,z)],r*1.08,ivory,14)
        M.tube([(a-.129,y,z),(a+.129,y,z)],r*.411,wood,10)
    for i in range(1,8):
        a=x+width*(i/8-.5)
        if i%2:
            snowflake(M,a,y,z+r,.162,ivory if c!=ivory else red,.011)
        else:
            M.torus((a,y,z),r,.019,brass,14,5,rot(pi/2))


M=Clay()
table(M,-.357)
# Paper rolls, ribbon spools and brushes. Center remains free for live toys.
M.tube([(-1.354,1.121,-.372),(-1.354,1.606,-.372)],.321,oak,12,smooth=False)
for h in [1.173,1.549]:
    M.torus((-1.354,h,-.372),.321,.021,brass,12,5,rot(pi/2,"X"))
for i in range(4):
    x=-1.354+(-.137 if i%2 else .137)
    z=-.372+(-.131 if i>1 else .131)
    u=x-.29 if i%2 else x+.217
    y=2.166+rand(-.151,.169)
    M.tube([(x,1.536,z),(u,y,z)],.118,choice([ivory,red]),9)
    M.ball((u,y,z),(.117,.012,.117),ivory,7,4)
    M.ball((u,y+.007,z),(.061,.014,.061),bronze,7,4)
for x in [1.112,1.544]:
    M.tube([(x,1.121,.291),(x,1.428,.291)],.161,brass,10)
    for y in [1.151,1.427]:
        M.torus((x,y,.291),.168,.022,oak,10,5,rot(pi/2,"X"))
M.tube([(1.126,1.391,.329),(1.165,1.148,.626),(1.164,1.134,.812),
        (1.207,.78,.937),(1.084,.519,.836)],.056,brass,6,curve=2)
for x in [-1.793,1.793]:
    M.box((x,2.281,-3.451),(.164,2.526,.236),oak)
    M.ball((x,3.584,-3.451),.122,brass,7,4)
    M.box((x,2.131,-3.206),(.114,.082,.661),wood)
roll(M,0,2.286,-3.202,3.21,.23,red)
M.build("Wrapping")
M=Clay()
roll(M,0,2.842,-3.202,3.21,.23,"395bb0")
roll(M,0,3.398,-3.202,3.21,.23,ivory)
M.build("FancyRolls")
M=Clay()
M.tube([(-1.822,1.667,-3.185),(1.816,1.667,-3.185)],.04,brass,8)
for i in range(10):
    x=-1.494+.332*i
    M.tube([(x-.141,1.667,-3.185),(x+.141,1.667,-3.185)],.199,
           choice([red,brass,pine,"1a60a4"]),10)
    M.torus((x-.142,1.667,-3.185),.194,.031,ivory,10,4,rot(pi/2))
M.build("RibbonSpools")
M=Clay()
for i in range(3):
    x=.714+i*.326
    M.box((x,.584,-.067),(.286,.476,.149),choice([red,brass,"3869a4"]),.017)
    snowflake(M,x,.575,.014,.088,ivory,.009)
    M.torus((x,.829,-.068),.079,.013,wood,10,4)
M.build("GiftBags")

for model in ["MagicMill","Workbench","Wrapping","TeamChest"]:
    bake(bpy.data.objects[model],[(0,1.916,3.253,106),(-1.306,-.183,2.364,44)])
export("mill")
