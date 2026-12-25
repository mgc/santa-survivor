"""Reusable rosemaling, ornaments and warm timber fittings."""

from craft import *
from contextlib import contextmanager


@contextmanager
def turn(layers, x, z, yaw, y=0):
    """Retain exact local coordinates as we turn gables and wall details."""
    start = [len(k.v) for k in layers]
    yield
    co, si = cos(yaw), sin(yaw)
    for layer, n in zip(layers, start):
        for i in range(n, len(layer.v)):
            a, b, h = layer.v[i]
            layer.v[i] = (x + a * co - b * si, -z + b * co + a * si, y + h)


def snowflake(M, x, y, z, r, color=ivory, width=0.012):
    M.ball((x, y, z), width * 2.2, color, 6, 4)
    for i in range(6):
        a = i * pi / 3

        def pt(t, offset=0):
            return x + r*(sin(a)*t+cos(a)*offset), y+r*(cos(a)*t-sin(a)*offset), z

        M.tube([pt(0), pt(1)], width, color, 4)
        for d in [-1, 1]:
            M.tube([pt(0.35), pt(0.62, 0.22*d)], width * .77, color, 4)
        M.ball(pt(1), width * 1.32, color, 5, 3)


def sprig(M, x, y, z, size=1):
    M.tube([(x,y-.76*size,z),(x,y+.7*size,z)],.023*size,brass,5)
    M.ball((x,y+.75*size,z), (.06*size,.09*size,.05*size),ivory,6,4)
    for sign in [-1, 1]:
        for k in range(3):
            h=y+(.49-.34*k)*size
            M.tube([
                (x,h-.28*size,z,.019*size),
                (x+sign*size*.15,h-.03*size,z,.033*size),
                (x+sign*size*.27,h,z,.021*size),
                (x+sign*size*.33,h-.07*size,z,.008*size),
            ],0,brass,5,curve=2)
            M.ball((x+sign*size*.31,h+.08*size,z),.036*size,ivory,6,4)


def bow(M, x, y, z, s=1, color=red):
    gold = "fd8a4a" if color == red else "ffee78"
    with turn([M],x,z,0,y):
        for sign in [-1,1]:
            M.tube([
                (0,0,0, .07*s, .06*s),
                (.21*sign*s,.13*s,.03*s,.104*s,.127*s),
                (.33*sign*s,.13*s,.04*s,.09*s,.12*s),
                (.324*sign*s,0,.055*s,.084*s,.14*s),
                (.161*sign*s,.009*s,.13*s,.042*s,.132*s),
                (0,0,.065*s,.05*s,.064*s)
            ],0,lambda t,a: mix(color, gold, .18*max(0,sin(a))),6,curve=2)
            M.tube([
                (.061*sign*s,-.04*s,.031*s,.075*s,.027*s),
                (.09*sign*s,-.2*s,.054*s,.094*s,.037*s),
                (.167*sign*s,-.355*s,.086*s,.082*s,.028*s),
                (.232*sign*s,-.455*s,.028*s,.09*s,.014*s)
            ],0,color,6,ref=(1,0,0),curve=2)
        M.ball((0,0,.157*s),(.113*s,.096*s,.091*s),shade(color,1.33),9,5)


def lamp(M, L, x, y, z, s=1):
    with turn([M,L],x,z,0,y):
        L.tube([(0,-.18*s,0,.117*s),(0,.135*s,0,.153*s)],0,"ffe49c",8,smooth=False)
        for sign in [-1,1]:
            M.tube([
                (0,sign*.133*s,0,.153*s),
                (0,sign*.17*s,0,.22*s),
                (0,sign*.205*s,0,.176*s),
                (0,sign*.296*s,0,.064*s),
            ],0,lambda t,a: mix(bronze,wood,t),8,smooth=False)
            M.torus((0,.168*s*sign,0),.21*s,.018*s,brass,8,4,rot(pi/2,"X"))
        for a in range(4):
            i,k=sin(a*pi/2+.78),cos(a*pi/2+.78)
            M.tube([(i*.118*s,-.168*s,k*.118*s),(i*.162*s,.127*s,k*.162*s)],.022*s,bark,5)
        M.torus((0,.326*s,0),.051*s,.014*s,brass,10,5)


def painted_board(M,x,y,z,w,h,depth,mat=wood):
    M.box((x,y,z),(w,h,depth),shade(mat,rand(.79,1.27)),.019)
    # Sparse fluted grain, knots, and a warm bevel on the lit side.
    for _ in range(2):
        px=x+rand(-.32,.32)*w
        t=y+rand(-.44,.1)*h
        l=h*rand(.17,.33)
        M.tube([(px,t,z+depth/2,.002),
                (px+.021,t+l*.5,z+depth/2,.011),
                (px-.012,t+l,z+depth/2,.001)],0,choice([bark,oak]),4)
    if rand(0,1)>.63:
        M.ball((x+rand(-.14,.14)*w,y+rand(-.34,.32)*h,z+depth/2),(.04,.112,.011),bark,6,4,rot(rand(-.1,.1),'Z'))


def sprout(M,x,y,z,a,r,c):
    """A pointed holly leaf with a folded rib and shallow lobes."""
    s,co=sin(a),cos(a)
    cols=[shade(c,.79),shade(c,1.493),c]
    rows=[]
    for t,span,h in [(0,.023,-.034),(.321,.235,.142),(.49,.158,.145),
                     (.603,.313,.183),(.692,.163,.154),(.867,.183,.1),(1,.021,.032)]:
        row=[]
        for j in range(3):
            d=(j-1)*span
            row.append(((x+r*(t*co-d*s),y+r*(h+(.097 if j==1 else 0)),
                         z+r*(t*s+d*co)),cols[j]))
        rows.append(row)
    M.grid(rows)
