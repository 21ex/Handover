# The pictures in web/src/art/rooms were made for this app with Blender, by this script.
# blender -b -P rooms.py -- <out> <size> <samples> [room ...]
import bpy, sys, math, os
from mathutils import Vector
a=sys.argv[sys.argv.index("--")+1:]; OUT,SIZE,SAMPLES=a[0],int(a[1]),int(a[2]); ONLY=a[3:]
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]; return [x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]+[1]
M={}
def mat(name,col,rough=.55,metal=0,emit=0,trans=0,coat=0):
    if name in M: return M[name]
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value=lin(col); b.inputs["Roughness"].default_value=rough; b.inputs["Metallic"].default_value=metal
    b.inputs["Transmission Weight"].default_value=trans; b.inputs["Coat Weight"].default_value=coat
    if emit: b.inputs["Emission Color"].default_value=lin(col); b.inputs["Emission Strength"].default_value=emit
    M[name]=m; return m
def fin(o,m,bev=.03,seg=4):
    o.data.materials.append(m)
    if bev:
        x=o.modifiers.new("b","BEVEL"); x.width=bev; x.segments=seg; x.limit_method="ANGLE"; x.angle_limit=.7; x.harden_normals=False
    for p in o.data.polygons: p.use_smooth=True
    x=o.modifiers.new("w","WEIGHTED_NORMAL"); return o
def box(x,y,z,sx,sy,sz,m,bev=.03,rot=(0,0,0)):   # centre x,y ; z is the underside
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z+sz/2),rotation=rot); o=bpy.context.object; o.scale=(sx,sy,sz); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return fin(o,m,min(bev,min(sx,sy,sz)*.45))
def cyl(x,y,z,r,h,m,bev=.02,axis="z",r2=None,v=64):
    rot={"z":(0,0,0),"y":(math.pi/2,0,0),"x":(0,math.pi/2,0)}[axis]
    bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r,radius2=r if r2 is None else r2,depth=h,location=(x,y,z),rotation=rot); return fin(bpy.context.object,m,min(bev,h*.4))
def ball(x,y,z,r,m,s=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,radius=r,location=(x,y,z)); o=bpy.context.object; o.scale=s; return fin(o,m,0)
def tor(x,y,z,R,r,m,axis="z"):
    rot={"z":(0,0,0),"y":(math.pi/2,0,0),"x":(0,math.pi/2,0)}[axis]
    bpy.ops.mesh.primitive_torus_add(major_segments=72,minor_segments=16,major_radius=R,minor_radius=r,location=(x,y,z),rotation=rot); return fin(bpy.context.object,m,0)
LAMPS=[]
def bulb(x,y,z,e,r=.12): LAMPS.append((x,y,z,e,r))

def mats():
    g=dict(wall=mat("wall","#e9dfd0",.8),wall2=mat("wall2","#dccfbc",.8),edge=mat("edge","#f6efe4",.7),wood=mat("wood","#b9814f",.5),wood2=mat("wood2","#a9713f",.5),wood3=mat("wood3","#c58f5c",.5),
      dark=mat("dark","#3a2d25",.45),white=mat("white","#f7f4ee",.35,coat=.4),gold=mat("gold","#d9a63a",.28,1),brass=mat("brass","#b98a35",.3,1),green=mat("green","#3f5d4c",.75),moss=mat("moss","#6d8a5a",.8),
      clay=mat("clay","#b9603f",.75),sand=mat("sand","#d8bd93",.9),cream=mat("cream","#efe4d2",.9),ink=mat("ink","#24272c",.35,coat=.5),steel=mat("steel","#b9bec4",.25,.9),glass=mat("glass","#b9d3e0",.05,0,0,.6),
      tile=mat("tile","#d7dedd",.3,coat=.4),tile2=mat("tile2","#c5cfce",.3,coat=.4),blue=mat("blue","#4e6f8c",.8),mirror=mat("mirror","#dfe8ee",.03,1),stone=mat("stone","#8d8a84",.7),night=mat("night","#22364e",.3))
    return type("G",(),g)
def shell(g,floor="wood",w=4,h=2.6):
    box(0,0,-.22,w+.3,w+.3,.2,g.edge,.07)
    if floor=="wood":
        n=10
        for i in range(n):
            y=-w/2+w/n*(i+.5); cut=[-.6,.5,-1.1,1.0,.1][i%5]
            for x0,x1,k in((-w/2,cut,i),(cut,w/2,i+1)): box((x0+x1)/2,y,-.03,x1-x0-.012,w/n-.012,.05,[g.wood,g.wood2,g.wood3][k%3],.008)
    elif floor=="tile":
        n=7
        for i in range(n):
            for j in range(n): box(-w/2+w/n*(i+.5),-w/2+w/n*(j+.5),-.03,w/n-.02,w/n-.02,.05,g.tile if (i+j)%2 else g.tile2,.01)
    elif floor=="deck":
        n=13
        for i in range(n): box(-w/2+w/n*(i+.5),0,-.03,w/n-.05,w-.02,.06,[g.wood2,g.wood][i%2],.015)
def walls(g,h=2.6,w=4):
    box(0,w/2+.075,-.02,w+.3,.15,h,g.wall,.05); box(-w/2-.075,0,-.02,.15,w+.0,h,g.wall2,.05)
    box(.03,w/2-.02,0,w-.06,.05,.16,g.edge,.015); box(-w/2+.02,0,0,.05,w-.06,.16,g.edge,.015)
def window(g,y,z=1.0,W=1.3,H=1.1,blinds=True):     # on the left wall
    x=-1.98; box(x,y,z,.08,W,H,g.edge,.03); box(x+.03,y,z+.08,.06,W-.16,H-.16,g.night,.005)
    if blinds:
        for i in range(9): box(x+.09,y,z+.14+i*(H-.28)/9,.05,W-.2,.022,g.white,.005,(0,.5,0))
    else: box(x+.07,y,z+.08,.04,.05,H-.16,g.edge,.01); box(x+.07,y,z+H/2-.02,.04,W-.16,.05,g.edge,.01)
    box(x+.08,y,z-.05,.2,W+.12,.06,g.edge,.02)
def pic(g,x,z,w,h,c,y=1.975): box(x,y,z,w,.05,h,g.dark,.012); box(x,y-.022,z+.04,w-.08,.03,h-.08,g.cream,.004); ball(x,y-.03,z+h*.48,min(w,h)*.22,c,(1,.12,1))
def plant(g,x,y,s=1,z=0):
    cyl(x,y,z+.17*s,.15*s,.34*s,g.clay,.03,r2=.2*s)
    for i in range(9):
        t=i*2.4; r=(.08+.03*(i%3))*s; ball(x+math.cos(t)*r*1.5,y+math.sin(t)*r*1.5,z+(.5+.09*(i%5))*s,.17*s,g.moss if i%2 else g.green,(.55,.55,1.1))
def pendant(g,x,y,z,r=.28,e=70):
    cyl(x,y,(z+3.0)/2+.1,.012,3.0-z,g.dark,0); cyl(x,y,z+.12,r,.26,g.gold,.03,r2=.07); ball(x,y,z-.01,.09,M["glow"]); bulb(x,y,z-.12,e)

def living(g):
    shell(g); walls(g); window(g,-.35)
    cyl(.35,-.3,.02,1.25,.035,g.cream,.012); tor(.35,-.3,.035,1.1,.012,g.clay)
    for x in(-.35,.55): box(x,1.22,.34,.88,.75,.24,g.green,.09)
    box(.1,1.36,.12,2.1,.95,.26,g.green,.08); box(.1,1.74,.3,2.1,.26,.72,g.green,.11)
    for x in(-1.02,1.22): box(x,1.36,.12,.24,.98,.6,g.green,.1)
    box(-.55,1.42,.58,.44,.16,.42,g.gold,.07,(-.28,0,.1)) if False else box(-.55,1.42,.58,.44,.17,.42,mat("cush","#d9a441",.9),.07,(-.28,0,.12)); box(.85,1.44,.58,.4,.16,.38,g.cream,.07,(-.28,0,-.15))
    cyl(.35,-.3,.38,.52,.06,g.wood3,.025); [cyl(.35+math.cos(t)*.32,-.3+math.sin(t)*.32,.19,.03,.36,g.dark,.008) for t in(.6,2.7,4.8)]
    box(.27,-.3,.41,.34,.24,.045,g.clay,.01,(0,0,.4)); cyl(.58,-.42,.47,.06,.11,g.white,.02)
    cyl(1.68,1.35,.03,.2,.05,g.brass,.015); cyl(1.68,1.35,.85,.018,1.6,g.brass,0); cyl(1.68,1.35,1.72,.3,.4,M["shade"],.02,r2=.2); bulb(1.68,1.35,1.6,75,.14)
    pic(g,-.15,1.5,.62,.72,g.clay); pic(g,.55,1.62,.46,.5,g.blue); plant(g,-1.6,1.55,1.25); box(-1.72,-.35,0,.42,1.3,.42,g.wood3,.03); box(-1.5,-.35,.2,.02,1.2,.02,g.dark,0)
def kitchen(g):
    shell(g); walls(g)
    for i in range(14):
        for j in range(3): box(-1.72+i*.2,1.975,1.0+j*.18,.185,.03,.165,g.tile if (i+j)%3 else g.tile2,.01)
    for i,x in enumerate((-1.55,-.93,.31)): box(x,1.62,.12,.6,.7,.78,g.green,.02); box(x,1.255,.17,.54,.03,.66,g.green,.02); cyl(x+.2,1.22,.72,.014,.16,g.gold,.004)
    box(-.31,1.62,.06,.6,.7,.84,g.white,.03); box(-.31,1.26,.2,.48,.03,.42,g.ink,.03); cyl(-.31,1.22,.7,.015,.46,g.steel,.004,"x"); [cyl(-.51+i*.13,1.25,.8,.028,.05,g.ink,.008,"y") for i in range(4)]
    box(-.62,1.6,.9,2.5,.78,.07,g.cream,.02); box(-.31,1.62,.965,.52,.56,.02,g.ink,.01); [tor(-.31+a*.13,1.62+b*.14,.985,.075,.01,g.steel) for a in(-1,1) for b in(-1,1)]
    cyl(-.43,1.76,1.06,.1,.13,g.clay,.02); box(-1.3,1.6,.955,.6,.44,.03,g.steel,.02); box(-1.3,1.6,.965,.5,.34,.03,g.ink,.03)
    cyl(-1.3,1.86,1.13,.02,.34,g.gold,.005); tor(-1.3,1.77,1.3,.09,.02,g.gold,"x"); 
    for x in(-1.5,-.95,.32): box(x,1.8,1.72,.54,.36,.68,g.green,.02); cyl(x+.17,1.6,1.82,.012,.12,g.gold,.004)
    box(-.31,1.8,1.86,.6,.38,.54,g.steel,.03)
    box(1.35,1.55,.05,.86,.82,1.9,g.white,.07); box(1.35,1.13,1.12,.8,.03,.78,g.white,.03); box(1.35,1.13,.1,.8,.03,.96,g.white,.03); cyl(1.05,1.08,1.4,.018,.36,g.steel,.005); cyl(1.05,1.08,.8,.018,.36,g.steel,.005)
    cyl(.35,-.55,.72,.66,.06,g.wood3,.025); cyl(.35,-.55,.36,.06,.7,g.dark,.01); cyl(.35,-.55,.03,.32,.05,g.dark,.02)
    for x,y in((-.62,-.7),(1.25,-.25),(.5,-1.5)): cyl(x,y,.46,.2,.07,g.clay,.03); [cyl(x+math.cos(t)*.13,y+math.sin(t)*.13,.22,.016,.44,g.dark,.004) for t in(.8,2.4,3.9,5.5)]
    ball(.32,-.5,.84,.1,mat("lemon","#e0b43c",.6)); ball(.48,-.62,.83,.09,g.clay); window(g,-.5,1.05,1.2,1.0); pendant(g,.35,-.55,1.75)
def bath(g):
    shell(g,"tile"); walls(g)
    for i in range(10):
        for j in range(6): box(-1.975,-1.8+i*.4,.18+j*.2,.03,.385,.185,g.tile if (i*2+j)%5 else g.tile2,.01)
    box(-1.38,.55,.0,1.05,2.5,.62,g.white,.2); box(-1.38,.55,.5,.78,2.2,.14,mat("water","#9cc6d2",.08,coat=1),.12)
    cyl(-1.82,1.2,.82,.025,.2,g.gold,.006); cyl(-1.72,1.2,.9,.022,.24,g.gold,.006,"x"); box(-.98,-.2,.6,.2,.5,.06,g.gold,.02) if False else None
    box(.35,1.62,.1,1.0,.62,.7,g.wood3,.03); box(.35,1.6,.8,1.08,.7,.07,g.white,.025); cyl(.35,1.55,.92,.27,.14,g.white,.05,r2=.31); cyl(.35,1.55,.985,.25,.02,g.tile2,0)
    cyl(.35,1.88,1.03,.02,.3,g.gold,.005); cyl(.35,1.79,1.17,.018,.2,g.gold,.005,"y"); cyl(.35,1.95,1.72,.42,.05,g.gold,.015,"y"); cyl(.35,1.92,1.72,.385,.03,g.mirror,0,"y")
    for x in(-.25,.95): cyl(x,1.9,1.78,.05,.26,M["shade"],.02); bulb(x,1.72,1.78,26,.08)
    box(.1,1.3,.42,.86,.02,.3,g.wood3,.01); cyl(.5,1.27,.55,.014,.14,g.gold,.004)
    box(1.5,1.62,.0,.42,.5,.4,g.white,.13); cyl(1.5,1.3,.42,.25,.09,g.white,.035); box(1.5,1.78,.42,.5,.24,.52,g.white,.07)
    cyl(1.5,1.92,1.42,.018,.62,g.gold,.005,"x"); box(1.5,1.88,1.0,.42,.05,.42,g.clay,.02)
    box(-.1,-.35,.02,1.1,.7,.05,g.cream,.025); plant(g,-1.55,-1.25,1.0); cyl(1.35,-1.1,.22,.28,.44,g.sand,.05); box(1.35,-1.1,.42,.36,.34,.12,g.white,.05)
def bed(g):
    shell(g); walls(g); window(g,-.75,1.0,1.15,1.05)
    box(.25,.1,.02,2.9,2.4,.03,g.cream,.012)
    box(.25,1.86,.0,2.0,.16,1.2,g.wood3,.06); box(.25,.75,.12,1.86,2.15,.22,g.wood2,.05); box(.25,.75,.3,1.78,2.08,.3,g.white,.12); box(.25,.35,.38,1.88,1.42,.27,g.blue,.12); box(.25,.98,.42,1.88,.36,.26,g.cream,.1)
    for x in(-.2,.7): box(x,1.5,.6,.76,.44,.2,g.white,.1,(.32,0,0))
    box(.25,1.26,.62,.52,.2,.3,g.clay,.08,(.5,0,0)); 
    for x in(-1.15,1.6): box(x,1.62,.12,.5,.48,.42,g.wood3,.03); box(x,1.37,.2,.42,.02,.24,g.wood2,.01); cyl(x,1.35,.32,.02,.03,g.gold,.004,"y")
    for x in(-1.15,1.6): cyl(x,1.62,.62,.09,.16,g.clay,.03); cyl(x,1.62,.86,.2,.27,M["shade"],.02,r2=.13); bulb(x,1.58,.84,30,.1)
    pic(g,.25,1.5,.95,.66,g.gold); box(-1.68,.62,.0,.55,1.1,1.95,g.wood3,.03)
    for y in(.36,.89): box(-1.395,y,.06,.03,.5,1.83,g.wood,.015)
    for y in(.56,.69): cyl(-1.36,y,1.0,.014,.22,g.gold,.004)
    box(1.0,-1.35,.0,.95,.42,.36,g.sand,.08); plant(g,-1.55,-1.6,.9)
def entrance(g):
    shell(g); walls(g)
    box(.5,1.95,0,1.2,.1,2.2,g.edge,.03); box(.5,1.9,.03,1.0,.08,2.1,g.green,.03)
    for z in(.2,1.15): 
        for x in(.27,.73): box(x,1.85,z,.34,.03,.78,g.green,.02)
    ball(.12,1.79,1.05,.05,g.gold); cyl(.12,1.84,1.05,.06,.02,g.gold,.005,"y"); cyl(.12,1.84,1.25,.035,.02,g.gold,.005,"y"); cyl(.5,1.84,1.62,.03,.02,g.gold,.005,"y")
    box(.5,1.05,.02,1.15,.72,.04,g.sand,.015); box(.5,1.05,.045,.95,.52,.012,g.clay,.004)
    box(-1.93,.35,1.55,.06,1.7,.16,g.wood3,.02)
    for i in range(5): y=-.3+i*.33; cyl(-1.84,y,1.62,.018,.13,g.gold,.004,"x"); ball(-1.77,y,1.63,.03,g.gold)
    box(-1.74,.05,.82,.14,.44,.78,g.clay,.07); box(-1.72,.69,1.02,.13,.36,.4,mat("bag","#d9a441",.8),.06); tor(-1.76,.69,1.45,.13,.014,g.dark,"x"); ball(-1.7,1.03,1.6,.17,g.sand,(.5,1,.7))
    box(-1.66,.25,.36,.5,1.6,.08,g.wood3,.03); [box(-1.66,y,0,.44,.07,.38,g.wood2,.015) for y in(-.48,.98)]
    for y,m in((-.12,g.white),(.12,g.white),(.5,g.ink),(.72,g.ink)): box(-1.55,y,.02,.36,.14,.13,m,.05); box(-1.65,y,.08,.17,.13,.12,m,.045)
    cyl(1.55,1.55,.02+.32,.17,.62,g.stone,.03); cyl(1.6,1.52,.75,.018,.7,g.dark,.004); ball(1.55,1.55,.0,.01,g.dark); pic(g,-.75,1.35,.6,.8,g.moss); pendant(g,.3,-.1,1.95,.3,80); plant(g,1.45,-1.35,1.1)
def laundry(g):
    shell(g,"tile"); walls(g)
    for x in(-.75,.45):
        box(x,1.5,.03,1.08,.92,1.24,g.white,.07); box(x,1.03,1.02,1.0,.03,.2,g.white,.02); cyl(x+.32,1.0,1.12,.06,.05,g.steel,.01,"y"); box(x-.22,1.005,1.08,.3,.02,.09,g.ink,.01)
        cyl(x,1.02,.56,.36,.06,g.steel,.02,"y"); cyl(x,.985,.56,.28,.05,g.ink,.02,"y"); ball(x,1.0,.56,.24,g.glass,(1,.35,1))
    box(-.15,1.72,1.62,2.7,.46,.07,g.wood3,.02); [box(x,1.86,1.46,.05,.2,.17,g.gold,.01) for x in(-1.2,.9)]
    for x,m,h in((-1.2,g.blue,.36),(-.95,g.white,.3),(-.7,mat("cush","#d9a441",.9),.34)): cyl(x,1.72,1.69+h/2,.095,h,m,.03); cyl(x,1.72,1.72+h,.045,.07,g.cream,.01)
    for i,m in enumerate((g.clay,g.cream,g.green)): box(.05,1.7,1.69+i*.11,.5,.34,.105,m,.04)
    plant(g,.85,1.7,.62,1.69); cyl(1.45,.1,.3,.34,.6,g.sand,.06,r2=.4); [ball(1.45+dx,.1+dy,.62,.2,m,(1,1,.6)) for dx,dy,m in((-.12,.05,g.white),(.14,-.05,g.blue),(0,.16,g.clay))]
    box(-1.0,-.6,.02,1.1,.8,.04,g.cream,.02); pendant(g,-.1,.0,2.0,.3,85); window(g,-.7,1.1,1.0,.95)
def balcony(g):
    shell(g,"deck"); box(-2.075,0,-.02,.15,4.0,2.6,g.wall2,.05)
    box(-1.98,.1,.02,.08,2.2,2.2,g.ink,.03); [box(-1.95,y,.1,.06,1.0,2.04,mat("pane","#e8b765",.2,0,1.0),.01) for y in(-.42,.62)]
    def rail(p,q):
        d=Vector(q)-Vector(p); L=d.length; n=int(L/.2); ang=math.atan2(d.y,d.x); c=(Vector(p)+Vector(q))/2
        box(c.x,c.y,1.1,L+.08,.1,.07,g.ink,.02,(0,0,ang)); box(c.x,c.y,.12,L,.05,.05,g.ink,.01,(0,0,ang))
        for i in range(n+1): v=Vector(p)+d*i/n; box(v.x,v.y,.1,.035,.035,1.02,g.ink,.006)
    rail((-1.95,1.95,0),(1.95,1.95,0)); rail((1.95,1.95,0),(1.95,-1.9,0))
    for (x,y,r) in((-.2,.95,-.5),(1.15,.1,-1.1)):
        e=bpy.data.objects.new("e",None); bpy.context.collection.objects.link(e); s=set(bpy.data.objects)
        box(0,0,.34,.7,.66,.1,g.wood3,.03); box(0,.32,.4,.7,.08,.62,g.wood3,.03,(-.2,0,0)); box(0,-.02,.43,.6,.56,.12,g.cream,.05); [box(a*.3,b*.27,0,.06,.06,.36,g.wood2,.01) for a in(-1,1) for b in(-1,1)]
        for o in set(bpy.data.objects)-s: o.parent=e
        e.location=(x,y,0); e.rotation_euler=(0,0,r)
    cyl(.35,.1,.42,.3,.05,g.clay,.02); cyl(.35,.1,.2,.03,.4,g.dark,.006); cyl(.35,.1,.5,.06,.12,M["shade"],.02); bulb(.35,.1,.7,14,.06)
    plant(g,-1.45,1.5,1.4); plant(g,1.5,1.5,1.2); plant(g,1.55,-1.5,1.0)
    P=[Vector((-1.95,-1.6,2.45)),Vector((1.9,1.9,2.15))]; cyl(1.93,1.93,1.1,.03,2.2,g.dark,.006); prev=None
    for i in range(12):
        t=i/11; v=P[0].lerp(P[1],t); v.z-=.55*math.sin(math.pi*t); ball(v.x,v.y,v.z-.06,.055,M["glow"]); bulb(v.x,v.y,v.z-.06,5,.05)
        if prev: d=v-prev; bpy.ops.mesh.primitive_cylinder_add(radius=.009,depth=d.length,location=(v+prev)/2,rotation=d.to_track_quat("Z","Y").to_euler()); bpy.context.object.data.materials.append(g.dark)
        prev=v
def dining(g):
    shell(g); walls(g); window(g,-.2,1.0,1.4,1.1)
    cyl(.25,-.1,.02,1.45,.035,g.cream,.012); box(.25,-.1,.7,2.0,1.05,.08,g.wood3,.03); [box(.25+a*.85,-.1+b*.4,.03,.08,.08,.68,g.wood2,.015) for a in(-1,1) for b in(-1,1)]
    for x,y,r in((-.3,.75,0),(.8,.75,0),(-.3,-.95,math.pi),(.8,-.95,math.pi)):
        box(x,y,.42,.46,.44,.07,g.green,.03); box(x,y+(.2 if r==0 else -.2),.48,.46,.05,.5,g.green,.03); [box(x+a*.19,y+b*.18,.03,.04,.04,.4,g.dark,.008) for a in(-1,1) for b in(-1,1)]
    for x in(-.35,.25,.85): cyl(x,-.1,.8,.13,.02,g.white,.008)
    cyl(.25,-.1,.88,.07,.18,g.clay,.03); ball(.25,-.1,1.08,.16,g.moss); box(-.3,1.72,.1,1.5,.42,.75,g.wood3,.03); [box(x,1.5,.17,.68,.02,.6,g.wood2,.01) for x in(-.66,.06)]
    pic(g,-.3,1.4,.9,.66,g.gold); plant(g,1.5,1.5,1.3); pendant(g,.25,-.1,1.85,.34,85)
def office(g):
    shell(g); walls(g); window(g,-.3,1.05,1.3,1.05); box(.1,.1,.02,2.4,1.9,.03,g.blue,.012)
    box(.35,1.45,.72,1.9,.8,.07,g.wood3,.025); [box(.35+a*.85,1.45+b*.3,.0,.07,.07,.72,g.dark,.012) for a in(-1,1) for b in(-1,1)]
    box(.35,1.62,.92,.85,.05,.5,g.ink,.02); box(.35,1.64,.79,.1,.1,.18,g.ink,.01); box(.35,1.25,.79,.5,.16,.02,g.white,.008); cyl(-.35,1.5,.82,.06,.07,g.brass,.01); cyl(-.35,1.5,1.02,.014,.36,g.brass,0); cyl(-.28,1.5,1.24,.15,.16,M["shade"],.02,r2=.08); bulb(-.28,1.4,1.12,38,.08)
    cyl(.35,.62,.46,.28,.1,g.clay,.04); box(.35,.4,.55,.5,.08,.55,g.clay,.05); cyl(.35,.62,.24,.035,.38,g.ink,.01); cyl(.35,.62,.05,.28,.05,g.ink,.02)
    box(1.62,1.72,.0,.5,.42,1.8,g.wood2,.02); [box(1.62,1.5,z,.42,.03,.02,g.wood3,0) for z in(.5,.95,1.4)]
    for k,(z,n) in enumerate(((.12,5),(.56,6),(1.0,5),(1.45,4))): [box(1.45+i*.07,1.5,z,.055,.1,.27+.03*((i+k)%3),[g.clay,g.cream,g.green,g.blue][(i+k)%4],.008) for i in range(n)]
    pic(g,.35,1.62,.5,.5,g.moss); plant(g,-1.5,1.5,1.35); box(-1.72,-.3,.0,.44,1.2,.5,g.wood3,.03)
def room(g):
    shell(g); walls(g); window(g,-.4,1.0,1.4,1.15)
    box(.7,1.95,0,1.1,.1,2.15,g.edge,.03); box(.7,1.9,.03,.92,.08,2.05,g.white,.03); [box(.7,1.85,z,.62,.03,.78,g.white,.02) for z in(.2,1.12)]; ball(.36,1.8,1.02,.045,g.gold)
    for x,y,z,sx,sy,sz in((-1.35,1.45,0,.8,.7,.6),(-1.45,1.5,.6,.55,.5,.42),(-.55,1.55,0,.62,.55,.45)): box(x,y,z,sx,sy,sz,g.sand,.03); box(x,y,z+.002,.09,sy+.008,sz+.004,g.cream,.004)
    cyl(.15,-.2,.02,1.15,.035,g.cream,.012); plant(g,1.5,-1.35,1.2); pendant(g,.15,-.2,1.95,.32,85)
ROOMS=dict(entrance=entrance,living=living,kitchen=kitchen,bathroom=bath,bedroom=bed,laundry=laundry,balcony=balcony,dining=dining,office=office,room=room)
def light(kind,loc,e,col,size=1,look=None):
    d=bpy.data.lights.new("l",kind); d.energy=e; d.color=lin(col)[:3]
    if kind=="AREA": d.size=size
    else: d.shadow_soft_size=size
    o=bpy.data.objects.new("l",d); o.location=loc; bpy.context.collection.objects.link(o)
    if look: o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat("-Z","Y").to_euler()
    return o
for name,fn in ROOMS.items():
    if ONLY and name not in ONLY: continue
    bpy.ops.wm.read_factory_settings(use_empty=True); M.clear(); LAMPS.clear(); s=bpy.context.scene
    g=mats(); glow=mat("glow","#ffd98f",.5,emit=1); shade=mat("shade","#f3dcae",.8,emit=1); fn(g)
    cam=bpy.data.cameras.new("c"); cam.type="ORTHO"; cam.ortho_scale=6.7; co=bpy.data.objects.new("c",cam); co.location=(10,-10,8.6); co.rotation_euler=(Vector((0,0,.98))-Vector(co.location)).to_track_quat("-Z","Y").to_euler(); bpy.context.collection.objects.link(co); s.camera=co
    s.render.engine="CYCLES"; s.cycles.samples=SAMPLES; s.cycles.use_denoising=True; s.cycles.max_bounces=6
    try:
        p=bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type="METAL"; p.get_devices(); [setattr(d,"use",True) for d in p.devices]; s.cycles.device="GPU"
    except Exception as e: print("cpu",e)
    s.render.film_transparent=True; s.render.resolution_x=s.render.resolution_y=SIZE; s.render.image_settings.file_format="PNG"; s.render.image_settings.color_mode="RGBA"
    s.view_settings.view_transform="AgX"; s.view_settings.look="AgX - Medium High Contrast"
    w=bpy.data.worlds.new("w"); s.world=w; w.use_nodes=True; bg=w.node_tree.nodes["Background"]
    for state in("on","off"):
        L=[]
        if state=="on":
            bg.inputs[0].default_value=lin("#8ea0c0"); bg.inputs[1].default_value=.32
            L+=[light("AREA",(5,-3,7),330,"#ffe3bd",3.5,(0,0,.5)),light("AREA",(-3,-6,4),90,"#a9c4ff",4,(0,0,.8))]+[light("POINT",(x,y,z),e*1.5,"#ffb765",r) for x,y,z,e,r in LAMPS]
            glow.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value=14; shade.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value=3.2
        else:
            bg.inputs[0].default_value=lin("#5b78a8"); bg.inputs[1].default_value=.30
            L+=[light("AREA",(-2,-7,7),150,"#86a6e0",4,(0,0,.5))]
            glow.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value=0; shade.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value=0
            if "pane" in M: M["pane"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value=0; M["pane"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value=lin("#22364e")
        s.render.filepath=os.path.join(OUT,f"{name}-{state}.png"); bpy.ops.render.render(write_still=True); print("DONE",name,state,flush=True)
        for o in L: bpy.data.objects.remove(o)
