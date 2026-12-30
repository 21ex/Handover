# The 3D fixtures in web/src/floor were made for this app with Blender, by this script.
# blender -b -P fixtures.py -- <out folder> [samples] [room ...]
# Then pack.mjs makes the files small, and joins what each run says about its fixtures.
# A room is 4 by 4 with its back wall at +y and its left wall at -x. Each part is one thing that can have a problem, so the app
# can put it where it belongs in a room of any size, and put a mark on it. Shading is baked into the corners with Cycles.
import bpy, sys, math, os, json
from mathutils import Vector
a=sys.argv[sys.argv.index("--")+1:]; OUT=a[0]; SAMPLES=int(a[1]) if len(a)>1 else 64; ONLY=a[2:]
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]; return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c)
C=dict(edge="#f6efe4",wood="#b9814f",wood2="#a9713f",wood3="#c58f5c",dark="#3a2d25",white="#f7f4ee",gold="#d9a63a",brass="#b98a35",green="#47695a",moss="#6d8a5a",clay="#b9603f",sand="#d8bd93",
       cream="#efe4d2",ink="#24272c",steel="#b9bec4",tile="#d7dedd",tile2="#c5cfce",blue="#4e6f8c",night="#35506d",water="#9cc6d2",cush="#d9a441",glow="#ffdf9e",mirror="#cfe0ea",lemon="#e0b43c")
NOW=None; PARTS={}; MARKS={}
class part:
    def __init__(s,name): s.name=name
    def __enter__(s): global NOW; NOW=s.name; PARTS.setdefault(NOW,[])
    def __exit__(s,*_): global NOW; NOW=None
def mark(name,x,y,z): MARKS[name]=(NOW,x,y,z)
def fin(o,c,bev=.03):
    if bev:
        m=o.modifiers.new("b","BEVEL"); m.width=bev; m.segments=2; m.limit_method="ANGLE"; m.angle_limit=.7
        bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier="b")
    at=o.data.color_attributes.new("Col","FLOAT_COLOR","CORNER"); k=lin(C[c])
    for d in at.data: d.color=(*k,1)
    g=o.data.attributes.new("glow","FLOAT","FACE")
    for d in g.data: d.value=1 if c=="glow" else 0
    o.data.polygons.foreach_set("use_smooth",[True]*len(o.data.polygons)); PARTS[NOW].append(o); return o
def box(x,y,z,sx,sy,sz,c,bev=.03,rot=(0,0,0)):      # centre x,y ; z is the underside
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z+sz/2),rotation=rot); o=bpy.context.object; o.scale=(sx,sy,sz); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return fin(o,c,min(bev,min(sx,sy,sz)*.45))
def cyl(x,y,z,r,h,c,bev=.02,axis="z",r2=None,v=28):  # z is the middle
    rot={"z":(0,0,0),"y":(math.pi/2,0,0),"x":(0,math.pi/2,0)}[axis]
    bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r,radius2=r if r2 is None else r2,depth=h,location=(x,y,z),rotation=rot); return fin(bpy.context.object,c,min(bev,h*.4,r*.4))
def ball(x,y,z,r,c,s=(1,1,1),n=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=n,ring_count=n//2+1,radius=r,location=(x,y,z)); o=bpy.context.object; o.scale=s; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return fin(o,c,0)
def tor(x,y,z,R,r,c,axis="z"):
    rot={"z":(0,0,0),"y":(math.pi/2,0,0),"x":(0,math.pi/2,0)}[axis]
    bpy.ops.mesh.primitive_torus_add(major_segments=24,minor_segments=8,major_radius=R,minor_radius=r,location=(x,y,z),rotation=rot); return fin(bpy.context.object,c,0)
def plant(name,x,y,s=1):
    with part(name):
        cyl(x,y,.17*s,.15*s,.34*s,"clay",.03,r2=.2*s)
        for i in range(8):
            t=i*2.4; r=(.08+.03*(i%3))*s; ball(x+math.cos(t)*r*1.5,y+math.sin(t)*r*1.5,(.5+.09*(i%5))*s,.17*s,"moss" if i%2 else "green",(.55,.55,1.1),12)
def window(y,W=1.3):                                   # stands in the left wall, a little higher than it
    with part("window"):
        x=-1.95; box(x,y,.45,.12,W,1.15,"edge",.03); box(x+.045,y,.54,.05,W-.16,.97,"night",.005)
        for i in range(8): box(x+.085,y,.6+i*.112,.04,W-.2,.03,"white",.006,(0,.5,0))
        box(x+.06,y,.4,.2,W+.12,.06,"edge",.02); mark("window",x+.1,y,1.15)
def door(x,y,rot=0,c="green"):
    with part("door"):
        s=set(bpy.data.objects)
        box(0,0,0,1.1,.12,1.86,"edge",.03); box(0,-.04,.03,.92,.09,1.75,c,.025)
        for z in(.18,.98):
            for dx in(-.2,.2): box(dx,-.09,z,.3,.03,.64,c,.02)
        ball(-.36,-.13,.9,.05,"gold"); cyl(-.36,-.1,1.06,.03,.02,"gold",.004,"y")
        if rot:
            for o in set(bpy.data.objects)-s: o.location=Vector((o.location.x*math.cos(rot)-o.location.y*math.sin(rot),o.location.x*math.sin(rot)+o.location.y*math.cos(rot),o.location.z)); o.rotation_euler.z+=rot
        for o in set(bpy.data.objects)-s: o.location+=Vector((x,y,0))
        mark("door",x,y-.12,1.2)
def heater(y,L=1.2):
    with part("heater"):
        box(-1.9,y,.08,.16,L,.34,"white",.03); [box(-1.815,y,.15+i*.07,.02,L-.12,.025,"steel",.004) for i in range(3)]; mark("heater",-1.85,y,.42)

def entrance():
    door(.45,1.94)
    with part("mat"): box(.45,1.2,0,1.15,.72,.035,"sand",.012); box(.45,1.2,.03,.95,.52,.012,"clay",.004)
    with part("bench"):
        box(-1.66,.3,.36,.5,1.6,.08,"wood3"); [box(-1.66,y,0,.44,.07,.38,"wood2",.015) for y in(-.42,1.02)]
        for y,c in((-.12,"white"),(.12,"white"),(.5,"ink"),(.72,"ink")): box(-1.58,y,.0,.36,.14,.13,c,.05); box(-1.68,y,.06,.17,.13,.12,c,.045)
        box(-1.78,.05,.44,.16,.5,.42,"cush",.07,(0,-.15,0)); box(-1.78,.75,.44,.16,.44,.36,"cream",.07,(0,-.15,0)); mark("hooks",-1.8,.3,.95)
    with part("console"): box(1.72,.1,.0,.38,1.2,.72,"wood3"); [box(1.515,y,.1,.02,.52,.52,"wood",.01) for y in(-.18,.38)]; cyl(1.72,.38,.86,.08,.26,"clay",.03); box(1.7,-.15,.72,.2,.3,.06,"blue",.01)
    plant("plant",1.5,-1.4,1.05)
def living():
    with part("rug"): cyl(.3,-.35,.018,1.3,.035,"cream",.012,v=48); tor(.3,-.35,.035,1.14,.014,"clay")
    with part("sofa"):
        for x in(-.35,.55): box(x,1.22,.34,.88,.75,.24,"green",.09)
        box(.1,1.36,.12,2.1,.95,.26,"green",.08); box(.1,1.74,.3,2.1,.26,.72,"green",.11)
        for x in(-1.02,1.22): box(x,1.36,.12,.24,.98,.6,"green",.1)
        box(-.55,1.42,.58,.44,.17,.42,"cush",.07,(-.28,0,.12)); box(.85,1.44,.58,.4,.16,.38,"cream",.07,(-.28,0,-.15))
    with part("table"):
        cyl(.3,-.35,.38,.52,.06,"wood3",.025); [cyl(.3+math.cos(t)*.32,-.35+math.sin(t)*.32,.19,.03,.36,"dark",.008) for t in(.6,2.7,4.8)]
        box(.22,-.35,.41,.34,.24,.045,"clay",.01,(0,0,.4)); cyl(.53,-.47,.47,.06,.11,"white",.02)
    with part("lamp"): cyl(1.72,1.4,.03,.2,.05,"brass",.015); cyl(1.72,1.4,.78,.018,1.46,"brass",0); cyl(1.72,1.4,1.56,.29,.38,"glow",.02,r2=.2); mark("light",1.72,1.4,1.6)
    window(.55); heater(-1.05); plant("plant",1.5,-1.45,1.15)
    with part("shelf"): box(1.78,.0,0,.34,1.4,.46,"wood3"); box(1.78,.0,.52,.08,1.15,.66,"ink",.02); box(1.78,0,.46,.14,.4,.07,"ink",.01)
def kitchen():
    with part("counter"):
        for x in(-1.6,-1.0): box(x,1.62,.1,.58,.68,.78,"green",.02); box(x,1.265,.16,.52,.03,.66,"green",.02); cyl(x+.19,1.23,.7,.014,.16,"gold",.004,v=10)
        box(-.39,1.62,.06,.58,.68,.82,"steel",.03); box(-.39,1.265,.12,.5,.03,.6,"tile2",.02); cyl(-.39,1.23,.74,.014,.4,"ink",.004,"x",v=10); mark("dishwasher",-.39,1.2,.6)
        box(.23,1.62,.06,.6,.68,.84,"white",.03); box(.23,1.265,.18,.48,.03,.42,"ink",.03); cyl(.23,1.23,.68,.015,.46,"steel",.004,"x",v=10); [cyl(.03+i*.13,1.26,.78,.028,.05,"ink",.008,"y",v=12) for i in range(4)]
        box(-.68,1.6,.88,2.46,.76,.07,"cream",.02); box(.23,1.62,.945,.52,.54,.02,"ink",.01); [tor(.23+p*.13,1.62+q*.14,.965,.075,.01,"steel") for p in(-1,1) for q in(-1,1)]; mark("stove",.23,1.5,1.0)
        cyl(.1,1.76,1.05,.1,.13,"clay",.02); box(-1.3,1.6,.94,.6,.44,.03,"steel",.02); box(-1.3,1.6,.95,.5,.34,.03,"ink",.03); mark("sink",-1.3,1.45,1.0)
        cyl(-1.3,1.86,1.1,.022,.34,"gold",.005,v=12); tor(-1.3,1.77,1.27,.09,.02,"gold","x"); mark("tap",-1.3,1.8,1.4); mark("counter",-.75,1.4,1.0); mark("cabinet",-1.0,1.2,.5)
    with part("fridge"): box(1.4,1.55,.03,.86,.82,1.75,"white",.07); box(1.4,1.13,1.04,.8,.03,.7,"white",.03); box(1.4,1.13,.08,.8,.03,.9,"white",.03); cyl(1.1,1.08,1.3,.018,.34,"steel",.005,v=10); cyl(1.1,1.08,.74,.018,.34,"steel",.005,v=10); mark("fridge",1.4,1.05,1.3)
    with part("table"):
        cyl(.35,-.6,.72,.66,.06,"wood3",.025); cyl(.35,-.6,.36,.06,.7,"dark",.01); cyl(.35,-.6,.03,.32,.05,"dark",.02); ball(.32,-.55,.84,.1,"lemon"); ball(.48,-.67,.83,.09,"clay")
        for x,y in((-.62,-.75),(1.28,-.3),(.5,-1.5)): cyl(x,y,.46,.2,.07,"clay",.03); [cyl(x+math.cos(t)*.13,y+math.sin(t)*.13,.22,.016,.44,"dark",.004,v=8) for t in(.8,2.4,3.9,5.5)]
    window(-.6,1.1)
def bathroom():
    with part("tub"): box(-1.4,.55,0,1.05,2.5,.62,"white",.2); box(-1.4,.55,.5,.78,2.2,.135,"water",.12); cyl(-1.84,1.2,.8,.025,.24,"gold",.006,v=12); cyl(-1.74,1.2,.9,.022,.24,"gold",.006,"x",v=12); mark("tub",-1.2,.4,.66); mark("tiles",-1.7,-.4,.7)
    with part("vanity"):
        box(.3,1.62,.08,1.0,.62,.7,"wood3"); box(.3,1.6,.78,1.08,.7,.07,"white",.025); cyl(.3,1.55,.9,.27,.14,"white",.05,r2=.31); cyl(.3,1.55,.965,.25,.02,"tile2",0); cyl(.3,1.86,1.0,.02,.3,"gold",.005,v=12); cyl(.3,1.77,1.13,.018,.2,"gold",.005,"y",v=12)
        box(.08,1.3,.4,.4,.02,.3,"wood",.01); box(.52,1.3,.4,.4,.02,.3,"wood",.01); mark("sink",.3,1.4,1.0); mark("tap",.3,1.8,1.25)
        cyl(.3,1.95,1.48,.4,.05,"gold",.015,"y",v=40); cyl(.3,1.92,1.48,.36,.03,"mirror",0,"y",v=40); mark("mirror",.3,1.88,1.5)
    with part("toilet"): box(1.5,1.62,0,.42,.5,.4,"white",.13); cyl(1.5,1.32,.42,.25,.09,"white",.035); box(1.5,1.78,.42,.5,.24,.5,"white",.07); mark("toilet",1.5,1.4,.6)
    with part("towel"): cyl(1.9,.0,.92,.018,.9,"gold",.005,"y",v=12); [box(1.93,y,.88,.08,.05,.07,"gold",.01) for y in(-.44,.44)]; box(1.88,.05,.38,.07,.5,.56,"clay",.025); mark("towel",1.85,.0,1.0)
    with part("mat"): box(-.25,-.3,0,1.0,.7,.045,"cream",.02)
    with part("basket"): cyl(1.4,-1.35,.24,.28,.46,"sand",.05,r2=.32); ball(1.4,-1.35,.47,.24,"white",(1,1,.5))
    plant("plant",-1.5,-1.45,.95)
def bedroom():
    with part("rug"): box(.25,.0,0,2.9,2.3,.03,"cream",.012)
    with part("bed"):
        box(.25,1.88,0,2.0,.16,1.15,"wood3",.06); box(.25,.75,.12,1.86,2.15,.22,"wood2",.05); box(.25,.75,.3,1.78,2.08,.3,"white",.12); box(.25,.35,.38,1.88,1.42,.27,"blue",.12); box(.25,.98,.42,1.88,.36,.26,"cream",.1)
        for x in(-.2,.7): box(x,1.5,.6,.76,.44,.2,"white",.1,(.32,0,0))
        box(.25,1.26,.62,.52,.2,.3,"clay",.08,(.5,0,0))
    with part("light"): box(1.62,1.66,.1,.5,.46,.42,"wood3"); cyl(1.62,1.66,.6,.09,.16,"clay",.03); cyl(1.62,1.66,.84,.2,.27,"glow",.02,r2=.13); mark("light",1.62,1.6,1.05)
    with part("closet"):
        box(-1.68,1.1,0,.6,1.5,1.75,"wood3")
        for y in(.74,1.46): box(-1.37,y,.06,.03,.68,1.63,"wood",.015)
        for y in(1.0,1.2): cyl(-1.34,y,.9,.014,.22,"gold",.004,v=10)
        mark("closet",-1.35,1.1,1.2)
    window(-.75,1.15); door(1.93,-.9,-math.pi/2,"cream"); plant("plant",-1.5,-1.65,.85)
    with part("bench"): box(.25,-.75,0,1.2,.42,.36,"sand",.08)
def laundry():
    with part("washer"):
        for x in(-.95,.2):
            box(x,1.5,.02,1.05,.9,1.2,"white",.07); box(x,1.04,.98,.97,.03,.2,"white",.02); cyl(x+.32,1.01,1.08,.06,.05,"steel",.01,"y",v=16); box(x-.2,1.015,1.04,.3,.02,.09,"ink",.01); cyl(x,1.03,.54,.36,.06,"steel",.02,"y"); cyl(x,.995,.54,.28,.05,"ink",.02,"y"); ball(x,1.0,.54,.22,"night",(1,.3,1))
        for i,c in enumerate(("clay","cream","green")): box(-.95,1.55,1.22+i*.1,.5,.36,.1,c,.04)
        mark("washer",-.95,1.0,1.0); mark("dryer",.2,1.0,1.0)
    with part("shelf"): box(1.5,1.6,0,.62,.6,1.5,"wood3"); [box(1.5,1.29,z,.54,.03,.42,"wood",.01) for z in(.06,.54,1.02)]
    with part("basket"): cyl(1.3,-.3,.3,.34,.6,"sand",.06,r2=.4); [ball(1.3+dx,-.3+dy,.62,.2,c,(1,1,.6),12) for dx,dy,c in((-.12,.05,"white"),(.14,-.05,"blue"),(0,.16,"clay"))]
    with part("mat"): box(-.4,-.5,0,1.4,.9,.04,"cream",.02)
    plant("plant",-1.5,-1.4,.95)
def balcony():
    def chair(n,x,y,r):
        with part(n):
            s=set(bpy.data.objects); box(0,0,.34,.7,.66,.1,"wood3"); box(0,.32,.4,.7,.08,.62,"wood3",.03,(-.2,0,0)); box(0,-.02,.43,.6,.56,.12,"cream",.05); [box(p*.3,q*.27,0,.06,.06,.36,"wood2",.01) for p in(-1,1) for q in(-1,1)]
            for o in set(bpy.data.objects)-s: v=o.location.copy(); o.location=(x+v.x*math.cos(r)-v.y*math.sin(r),y+v.x*math.sin(r)+v.y*math.cos(r),v.z); o.rotation_euler.z+=r
    chair("chair",-.6,.85,.35); chair("chair2",.95,.55,-.75)
    with part("table"): cyl(.1,-.1,.42,.36,.05,"clay",.02); cyl(.1,-.1,.2,.03,.4,"dark",.006); cyl(.1,-.1,.5,.06,.12,"glow",.02); mark("light",.1,-.1,.6)
    plant("plant",-1.45,1.45,1.3); plant("plant2",1.5,1.5,1.15); plant("plant3",1.5,-1.4,.95)
def dining():
    with part("rug"): cyl(.2,-.2,.018,1.5,.035,"cream",.012,v=48)
    with part("table"):
        box(.2,-.2,.7,2.0,1.05,.08,"wood3"); [box(.2+p*.85,-.2+q*.4,.03,.08,.08,.68,"wood2",.015) for p in(-1,1) for q in(-1,1)]
        for x,y,s in((-.35,.65,1),(.75,.65,1),(-.35,-1.05,-1),(.75,-1.05,-1)): box(x,y,.42,.46,.44,.07,"green"); box(x,y+.2*s,.48,.46,.05,.5,"green"); [box(x+p*.19,y+q*.18,.03,.04,.04,.4,"dark",.008) for p in(-1,1) for q in(-1,1)]
        for x in(-.4,.2,.8): cyl(x,-.2,.8,.13,.02,"white",.008)
        cyl(.2,.05,.88,.07,.18,"clay",.03); ball(.2,.05,1.06,.15,"moss")
    with part("sideboard"): box(-.2,1.74,0,1.7,.42,.78,"wood3"); [box(x,1.52,.08,.76,.02,.62,"wood",.01) for x in(-.6,.2)]; cyl(.35,1.74,.95,.12,.3,"glow",.02,r2=.08); mark("light",.35,1.7,1.15); mark("cabinet",-.2,1.5,.5)
    window(-.3,1.4); plant("plant",1.55,1.5,1.2)
def office():
    with part("rug"): box(.1,-.1,0,2.4,1.9,.03,"blue",.012)
    with part("desk"):
        box(.2,1.5,.72,1.9,.8,.07,"wood3",.025); [box(.2+p*.85,1.5+q*.3,0,.07,.07,.72,"dark",.012) for p in(-1,1) for q in(-1,1)]; box(.2,1.68,.92,.85,.05,.5,"ink",.02); box(.2,1.7,.79,.1,.1,.18,"ink",.01); box(.2,1.3,.79,.5,.16,.02,"white",.008)
        cyl(-.5,1.55,.82,.06,.07,"brass",.01); cyl(-.5,1.55,1.0,.014,.34,"brass",0,v=10); cyl(-.5,1.55,1.22,.15,.18,"glow",.02,r2=.08); mark("light",-.5,1.5,1.35)
    with part("chair"): cyl(.2,.55,.46,.28,.1,"clay",.04); box(.2,.33,.55,.5,.08,.55,"clay",.05); cyl(.2,.55,.24,.035,.38,"ink",.01); cyl(.2,.55,.05,.28,.05,"ink",.02)
    with part("shelf"):
        box(1.64,1.72,0,.56,.42,1.6,"wood2",.02)
        for k,(z,n) in enumerate(((.12,6),(.6,6),(1.08,5))): [box(1.44+i*.075,1.49,z,.06,.1,.27+.03*((i+k)%3),("clay","cream","green","blue")[(i+k)%4],.008) for i in range(n)]
    window(-.3); plant("plant",1.5,-1.4,1.1)
def room():
    with part("rug"): cyl(.15,-.3,.018,1.2,.035,"cream",.012,v=48)
    with part("boxes"):
        for x,y,z,sx,sy,sz in((-1.35,1.45,0,.8,.7,.6),(-1.45,1.5,.6,.55,.5,.42),(-.55,1.55,0,.62,.55,.45)): box(x,y,z,sx,sy,sz,"sand"); box(x,y,z+.002,.09,sy+.008,sz+.004,"cream",.004)
    door(.9,1.94,0,"cream"); window(-.4,1.4); plant("plant",1.5,-1.35,1.1)
ROOMS=dict(entrance=entrance,living=living,kitchen=kitchen,bathroom=bathroom,bedroom=bedroom,laundry=laundry,balcony=balcony,dining=dining,office=office,room=room)

def only(o):
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active=o
def bake(o):                                            # the corners that light doesn't reach, into the vertices
    ao=o.data.color_attributes.new("AO","FLOAT_COLOR","CORNER"); o.data.color_attributes.active_color=ao; only(o)
    bpy.ops.object.bake(type="AO",target="VERTEX_COLORS"); return [d.color[0] for d in o.data.color_attributes["AO"].data]
def plane(x,y,z,sx,sy,rot=(0,0,0),cuts=0):
    if cuts: bpy.ops.mesh.primitive_grid_add(x_subdivisions=cuts,y_subdivisions=cuts,size=1,location=(x,y,z),rotation=rot)
    else: bpy.ops.mesh.primitive_plane_add(size=1,location=(x,y,z),rotation=rot)
    o=bpy.context.object; o.scale=(sx,sy,1); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return o
def material(name,alpha=False):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value=.62
    v=m.node_tree.nodes.new("ShaderNodeVertexColor"); v.layer_name="Paint"; m.node_tree.links.new(v.outputs["Color"],b.inputs["Base Color"])
    if alpha: m.node_tree.links.new(v.outputs["Alpha"],b.inputs["Alpha"])
    return m
ABOUT={}
for name,fn in ROOMS.items():
    if ONLY and name not in ONLY: continue
    bpy.ops.wm.read_factory_settings(use_empty=True); PARTS.clear(); MARKS.clear(); s=bpy.context.scene
    s.render.engine="CYCLES"; s.cycles.samples=SAMPLES; w=bpy.data.worlds.new("w"); s.world=w; w.light_settings.distance=1.1
    try:
        p=bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type="METAL"; p.get_devices(); [setattr(d,"use",True) for d in p.devices]; s.cycles.device="GPU"
    except Exception as e: print("cpu",e)
    fn(); paint,shade=material("paint"),material("shade",True); done=[]
    for n,objs in PARTS.items():
        bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); o=bpy.context.object; o.name=n
        bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); done.append(o)
    guard=[plane(0,0,-.002,9,9),plane(0,2.02,.55,4.2,1.1,(math.pi/2,0,0)),plane(-2.02,0,.55,1.1,4.2,(0,math.pi/2,0))]
    for o in done:
        ao=bake(o); col=[tuple(d.color) for d in o.data.color_attributes["Col"].data]; glow=[d.value for d in o.data.attributes["glow"].data]
        out=[None]*len(col)
        for poly in o.data.polygons:
            for li in poly.loop_indices:
                k=1 if glow[poly.index] else .34+.66*min(1,ao[li]); c=col[li]; out[li]=(c[0]*k,c[1]*k,c[2]*k,0 if glow[poly.index] else 1)   # alpha 0 says: this shines
        for n in("AO","Col"): o.data.color_attributes.remove(o.data.color_attributes[n])
        o.data.attributes.remove(o.data.attributes["glow"]); at=o.data.color_attributes.new("Paint","FLOAT_COLOR","CORNER")
        for d,c in zip(at.data,out): d.color=c
        o.data.color_attributes.active_color=at; o.data.materials.clear(); o.data.materials.append(paint)
    # a soft shadow on the floor under each part, on its own, so it can move with it
    guard[0].hide_render=True; ABOUT[name]=dict(parts={},marks={}); extra=[]
    for g in guard[1:]: g.hide_render=True
    for o in done:
        for q in done: q.hide_render=q is not o
        vs=[o.matrix_world@v.co for v in o.data.vertices]; lo=[min(v[i] for v in vs) for i in range(3)]; hi=[max(v[i] for v in vs) for i in range(3)]
        cx,cy=(lo[0]+hi[0])/2,(lo[1]+hi[1])/2; ABOUT[name]["parts"][o.name]=[round(x,3) for x in (cx,cy,(hi[0]-lo[0])/2,(hi[1]-lo[1])/2,hi[2])]
        if hi[2]>.08:
            g=plane(cx,cy,.004,hi[0]-lo[0]+.9,hi[1]-lo[1]+.9,cuts=26); ao=bake(g); at=g.data.color_attributes.new("Paint","FLOAT_COLOR","CORNER")
            for d,v in zip(at.data,ao): d.color=(.03,.03,.05,max(0,min(.8,(1-v)*.85)))
            g.data.color_attributes.remove(g.data.color_attributes["AO"]); g.data.color_attributes.active_color=at; g.data.materials.append(shade); g.name=o.name+"--shade"; extra.append((g,cx,cy))
        extra.append((o,cx,cy))
    for m,(p,x,y,z) in MARKS.items(): ABOUT[name]["marks"][m]=[p,x,y,z]
    for g in guard: bpy.data.objects.remove(g)
    for o,cx,cy in extra:
        o.hide_render=False; s.cursor.location=(cx,cy,0); only(o); bpy.ops.object.origin_set(type="ORIGIN_CURSOR"); o.location=(0,0,0); o.name=f"{name}/{o.name}"
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,name+".glb"),export_format="GLB",export_yup=True,export_vertex_color="ACTIVE",export_texcoords=False,export_apply=True,export_animations=False)
    print("DONE",name,sum(len(o.data.polygons) for o,_,_ in extra),flush=True)
for k,v in ABOUT.items(): json.dump(v,open(os.path.join(OUT,k+".json"),"w"),separators=(",",":"))
