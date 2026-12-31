"""All workshop stations. A mill model origin is the chute on the deck."""
import os, sys

sys.path.insert(0, os.path.dirname(__file__))
from carving import *
from snackbar import snackbar

clean()
M = Clay()

# Aurora engine (glass, turning parts and moving toy separate)
g = -1.95
lacquer = '8a1222'
finish[lacquer] = (.35, .05)
for y, r, h, c in [
    (0.59, 1.12, 0.96, iron),
    (1.17, 1.185, 0.38, wood),
    (1.405, 1.095, 0.13, bronze),
    (1.53, 1.028, 0.13, brass),
    (2.99, 1.03, 0.16, bronze),
    (3.13, 1.105, 0.135, brass),
    (3.25, 0.9, 0.16, bronze),
]:
    if c in (iron, wood):
        # Leave a pocket in the front of the drum, deep enough for the
        # clockwork and a whole toy behind the closed doors.
        rings = []
        for height, radius in [(y - h / 2, r * .97), (y + h / 2, r)]:
            ring = [M.pt((radius * sin(j*pi/12), height, g + radius * cos(j*pi/12)), c)
                    for j in range(2, 23)]
            ring.extend(M.pt((x, height, -1.47), c) for x in (-.53, .53))
            rings.append(ring)
        M.join(*rings)
        M.face(rings[0][::-1], False)
        M.face(rings[1], False)
    elif c == brass:
        # Rolled lips and a recessed turned band. Adjacent rings give the
        # reflection a continuous curve as the camera passes the engine.
        M.tube([(0,y+dy,g,r+dr) for dy,dr in [
            (-h/2,-.038),(-h/2+.012,-.004),(-h/2+.027,.005),(-.022,-.013),
            (.023,-.013),(h/2-.026,.006),(h/2-.013,.003),(h/2,-.024)]],
            0,lambda t,a:shade(brass, .56 if .38<t<.62 else 1.14),32)
    else:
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
M.ball((0, 3.26, g), (0.82, 0.28, 0.82), lacquer, 24, 7)
# Brass straps follow the enamel dome from the outer rim to the crown.
for j in range(12):
    a = j*tau/12
    M.tube([(.819*cos(t)*sin(a),3.26+.28*sin(t),g+.819*cos(t)*cos(a))
            for t in [.23,.44,.67,.9,1.13,1.35,pi/2]],.016,brass,5,cap=False)
for y in [2.722, 1.84]:
    for x in [-.79,.79]:
        M.tube([(x,y-.043,g+.45,.055),(x,y-.027,g+.45,.074),
                (x,y+.029,g+.45,.074),(x,y+.043,g+.45,.054)],0,bronze,10)
for x in [-0.79, 0.79]:
    M.tube([(x, 1.46, g + 0.45), (x, 3.07, g + 0.45)], 0.046, brass)
    M.box((x, 0.63, -1.09), (0.24, 1.24, 0.34), wood)
M.box((0, 1.395, -1.06), (2.72, 0.17, 0.94), oak)
M.box((0, 1.44, -1.06), (2.74, 0.035, 0.955), brass)
M.tube([(0,0,g),(0,.185,g)],1.17,wood,24)
M.tube([(0,.14,g),(0,.19,g)],1.18,bronze,24)
# The conveyor levels out just inside the cabinet.
M.box((0, .92, -1.454), (1.09, .86, .055), bark)
M.box((0, 1.316, -.956), (1.34, .046, .942), bronze, .008)
M.box((0, .412, -.956), (1.34, .188, .942), iron)
for i in range(8):
    M.box((0, .535, -.58 - i * .12), (1.05, .1, .12), oak, .009)
for s in [-1, 1]:
    M.box((s * .591, .846, -.956), (.158, .912, .942), bronze)
    M.beam((s * 0.603, 0.66, -0.53), (s * 0.603, 0.37, 0.56), 0.135, 0.21, bronze)
    M.box((s * 0.605, 0.205, 0.439), (0.163, 0.415, 0.169), wood)
    for dz in [-.29,-.07,.15,.37]:
        M.ball((s*.605,.71-.269*(dz+.29),dz),(.026,.02,.026),brass,6,3)
for i in range(9):
    M.box(
        (0, 0.52 - i * 0.029, -0.46 + i * 0.12),
        (1.15, 0.1, 0.12),
        choice([oak, wood]),
        0.01,
        rot(0.24, "X"),
    )

# One plain enamel panel, mirrored at the opposite hinge in the game.
door = Clay()
green = "107451"
finish[green] = (.38, 0.)
door.box((.25, 0, 0), (.488, .692, .052), green, .011)
door.box((.25, 0, .026), (.416, .618, .012), brass, .003)
door.box((.25, 0, .035), (.396, .598, .019), shade(green, .78), .006)
for y in [-.224, .224]:
    door.tube([(0, y-.053, .022), (0, y+.053, .022)], .024, brass, 10)
    door.box((.054, y, .048), (.116, .036, .014), bronze, .005)
    door.ball((.098, y, .057), .013, brass, 8, 4)
door.tube([(.412, 0, .04), (.412, 0, .071)], .017, bronze, 8)
door.ball((.412, 0, .081), .034, brass, 12, 6)
door.build("MillDoor")

# The two wheels have the same tooth pitch and turn on their own axles.
for name, teeth in [("MillGear", 15), ("MillPinion", 10)]:
    gear = Clay()
    radius = .0172 * teeth
    gear.torus((0, 0, 0), radius - .039, .015, brass, teeth*2, 6)
    for i in range(teeth):
        a = tau*i/teeth
        gear.box(((radius-.004)*cos(a), (radius-.004)*sin(a), 0), (.044, .042, .036),
                 brass, .004, rot(a, "Z"))
    for i in range(5):
        a = tau*i/5
        gear.beam((0, 0, 0), ((radius-.03)*cos(a), (radius-.03)*sin(a), 0),
                  .029, .032, bronze, .004)
    gear.tube([(0, 0, -.065), (0, 0, .035)], .055, bronze, 12)
    gear.tube([(0, 0, .035), (0, 0, .047)], .026, brass, 8)
    gear.build(name)


def flywheel():
    # Smooth wooden rim and brass tyre, with one pin at each spoke.
    G = Clay()
    G.torus((0, 0, 0), 0.901, 0.107, oak, 40, 8)
    G.torus((0, 0, 0.065), 0.963, 0.034, brass, 40, 6)
    for i in range(8):
        a = i * pi / 4
        G.box((0.476 * cos(a), 0.476 * sin(a), 0), (0.83, 0.098, 0.113), bronze, 0.018, rot(a, "Z"))
        G.ball((0.887 * cos(a), 0.887 * sin(a), 0.101), 0.031, brass, 6, 4)
    for z, r, h, c in [
        (0, 0.269, 0.33, bronze),
        (0.19, 0.199, 0.076, brass),
        (0.262, 0.141, 0.096, iron),
        (0.325, 0.066, 0.044, brass),
    ]:
        G.tube([(0, 0, z - h / 2), (0, 0, z + h / 2)], r, c, 18)
    G.build("Wheel")


flywheel()
# The flywheels sit behind the glass. Each spindle carries a leather
# drive belt down to a matching pulley on the side of the cabinet.
for sign, height in [(-1, 1.964), (1, 2.138)]:
    x, end = sign * 1.56, sign * 1.12
    M.box((x, height * .5, -2.71), (.145, height, .19), wood)
    M.box((x, .09, -2.71), (.35, .18, .39), bronze)
    M.beam((x, height, -2.71), (sign*.79, 1.22, -2.71), .116, .142, oak)
    for u, v, z in [(x, height, -3.04), (end, .67, -2.06)]:
        M.tube([(u,v,z),(u,v,-1.61)],.117,bronze,14)
        M.tube([(u,v,-1.738),(u,v,-1.58)],.178,wood,18)
        M.tube([(u,v,-1.58),(u,v,-1.536)],.2,brass,18)
        M.tube([(u,v,-1.536),(u,v,-1.459)],.119,bronze,14)
        M.tube([(u,v,-1.459),(u,v,-1.429)],.062,brass,8)
    for side in [-1,1]:
        offset = V((height-.67, end-x, 0)).normalized() * side * .177
        M.beam(V((x,height,-1.66))+offset, V((end,.67,-1.66))+offset,
               .046, .122, "833722", .006)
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
M.build("MagicMill")
M=Clay()
racks(M,2,3)
M.build("LongChute")

# Inlaid speed markers on the spinning rim of the larger wheel.
M=Clay()
for i in range(4):
    arc = [i*pi/2 + .19 + j*.099 for j in range(9)]
    M.tube([(.899*cos(a), .899*sin(a), .108) for a in arc], .031, ivory, 6)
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


def build_table(M, name):
    # Match the elf's elbows. Shorten the legs below the work surface, but
    # scale the tools uniformly and leave wall hangings against the back wall.
    # Center the hanging paper behind the table as seen from the square.
    # This also clears the mill flywheel, including with the ribbon upgrade.
    rack_offset = -.28 if name == "ToolRack" else 1.02
    for i, (x, depth, y) in enumerate(M.v):
        if depth > 2:
            M.v[i] = (x * .84 + rack_offset, depth, y * .84 - .15)
        else:
            height = y * .7 if y <= 1.117 else 1.117 * .7 + (y - 1.117) * .84
            M.v[i] = (x * .84, depth * .84, height)
    M.build(name)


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
    # The paper and ribbon sit on this cloth. Match the mats in game/yard.ts.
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
build_table(M, "Workbench")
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
build_table(M, "ToolRack")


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
roll_x = -1.18
M.tube([(roll_x,1.121,-.372),(roll_x,1.606,-.372)],.321,oak,12,smooth=False)
for h in [1.173,1.549]:
    M.torus((roll_x,h,-.372),.321,.021,brass,12,5,rot(pi/2,"X"))
for i in range(4):
    x=roll_x+(-.137 if i%2 else .137)
    z=-.372+(-.131 if i>1 else .131)
    u=x-.15 if i%2 else x+.161
    y=2.166+rand(-.151,.169)
    M.tube([(x,1.536,z),(u,y,z)],.118,choice([ivory,red]),9)
    M.ball((u,y,z),(.117,.012,.117),ivory,7,4)
    M.ball((u,y+.007,z),(.061,.014,.061),bronze,7,4)
# Keep the front-right half clear for the second cloth.
for x in [1.112,1.544]:
    M.tube([(x,1.121,-.51),(x,1.428,-.51)],.161,brass,10)
    for y in [1.151,1.427]:
        M.torus((x,y,-.51),.168,.022,oak,10,5,rot(pi/2,"X"))
for x in [-1.793,1.793]:
    M.box((x,2.281,-3.451),(.164,2.526,.236),oak)
    M.ball((x,3.584,-3.451),.122,brass,7,4)
    M.box((x,2.131,-3.206),(.114,.082,.661),wood)
roll(M,0,2.286,-3.202,3.21,.23,red)
build_table(M, "Wrapping")
M=Clay()
roll(M,0,2.842,-3.202,3.21,.23,"395bb0")
roll(M,0,3.398,-3.202,3.21,.23,ivory)
build_table(M, "FancyRolls")
M=Clay()
# The gold-edged green mat and hanging bow only appear with Ribbon bows.
x=.894
felt,honey='097158','ffdf61'
M.box((x,1.128,.263),(1.202,.032,1.121),felt,.013)
M.box((x,.774,.827),(1.194,.651,.034),felt,.009)
for s in [-1,1]:
    M.box((x+.553*s,.774,.847),(.027,.623,.015),honey,.006)
    M.box((x+.553*s,1.145,.263),(.027,.008,1.109),honey,.003)
    M.box((x,1.145,.263+.508*s),(1.102,.008,.019),honey,.003)
    M.tube([(x-.559,.774+.281*s,.847),(x+.559,.774+.281*s,.847)],.013,honey,5)
    M.ball((x+.414*s,.774,.853),.035,ivory,8,5)
bow(M,x,.831,.866,.712,'ffad1b')
M.tube([(1.542,1.391,-.464),(1.641,1.148,.144),(1.64,1.134,.792),
        (1.703,.78,.937),(1.59,.519,.836)],.046,brass,6,curve=2)
M.tube([(-1.822,1.667,-3.185),(1.816,1.667,-3.185)],.04,brass,8)
for i in range(10):
    x=-1.494+.332*i
    M.tube([(x-.141,1.667,-3.185),(x+.141,1.667,-3.185)],.199,
           choice([red,brass,pine,"1a60a4"]),10)
    M.torus((x-.142,1.667,-3.185),.194,.031,ivory,10,4,rot(pi/2))
build_table(M, "RibbonSpools")
M=Clay()
for i in range(3):
    x=.714+i*.326
    M.box((x,.584,-.067),(.286,.476,.149),choice([red,brass,"3869a4"]),.017)
    snowflake(M,x,.575,.014,.088,ivory,.009)
    M.torus((x,.829,-.068),.079,.013,wood,10,4)
build_table(M, "GiftBags")

M=Clay()
snackbar(M)
M.build("Snackbar")

for model in ["MagicMill","Workbench","Wrapping","TeamChest","Snackbar"]:
    bake(bpy.data.objects[model],[(0,1.916,3.253,106),(-1.306,-.183,2.364,44)])
export("mill")
