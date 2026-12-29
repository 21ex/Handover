"""Shared toolkit for the sample pictures: shader helpers, mesh helpers, apartment fixtures, light.

Units are metres. The surface being inspected is the plane y = 0 (walls) or z = 0 (floors);
the room is on the -y side and x runs to the right.
"""
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector

# --------------------------------------------------------------------------- colours (linear)
WALL = (0.70, 0.675, 0.62)
TRIM = (0.80, 0.79, 0.76)
CEILING = (0.80, 0.79, 0.77)
PLASTIC = (0.80, 0.79, 0.75)


# --------------------------------------------------------------------------- shader helpers
class Nodes:
    """Very small wrapper that makes node graphs readable in code."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.tree = self.mat.node_tree
        self.tree.nodes.clear()
        self.out = self.add("ShaderNodeOutputMaterial")

    def add(self, kind, inputs=None, **props):
        node = self.tree.nodes.new(kind)
        for key, value in props.items():
            setattr(node, key, value)
        for key, value in (inputs or {}).items():
            self.set(node, key, value)
        return node

    def set(self, node, key, value):
        socket = node.inputs[key]
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        elif hasattr(socket.default_value, "__len__") and hasattr(value, "__len__"):
            n = len(socket.default_value)
            socket.default_value = (tuple(value) + (1.0,))[:n]
        else:
            socket.default_value = value

    def math(self, op, a, b=0.0, c=0.0, clamp=False):
        node = self.add("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, value in enumerate((a, b, c)):
            self.set(node, i, value)
        return node.outputs[0]

    def vmath(self, op, a, b=(0, 0, 0)):
        node = self.add("ShaderNodeVectorMath", operation=op)
        self.set(node, 0, a)
        self.set(node, 1, b)
        return node.outputs["Value" if op in {"LENGTH", "DISTANCE", "DOT_PRODUCT"} else "Vector"]

    def position(self):
        return self.add("ShaderNodeNewGeometry").outputs["Position"]

    def attribute(self, name, output="Fac"):
        return self.add("ShaderNodeAttribute", attribute_name=name).outputs[output]

    def split(self, vec):
        node = self.add("ShaderNodeSeparateXYZ", {0: vec})
        return node.outputs[0], node.outputs[1], node.outputs[2]

    def combine(self, x=0.0, y=0.0, z=0.0):
        return self.add("ShaderNodeCombineXYZ", {0: x, 1: y, 2: z}).outputs[0]

    def noise(self, vec, scale=1.0, detail=2.0, rough=0.5, distortion=0.0, stretch=None):
        if stretch:
            vec = self.vmath("MULTIPLY", vec, stretch)
        node = self.add("ShaderNodeTexNoise", {"Vector": vec, "Scale": scale, "Detail": detail,
                                               "Roughness": rough, "Distortion": distortion})
        return node.outputs[0]

    def smooth(self, value, lo, hi, a=0.0, b=1.0):
        node = self.add("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        for i, v in enumerate((value, lo, hi, a, b)):
            self.set(node, i, v)
        return node.outputs[0]

    def ramp(self, fac, stops):
        node = self.add("ShaderNodeValToRGB", {0: fac})
        elements = node.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (pos, colour) in zip(elements, stops):
            element.position = pos
            element.color = (*colour, 1.0)
        return node.outputs[0]

    def mix(self, fac, a, b, blend="MIX"):
        node = self.add("ShaderNodeMix", data_type="RGBA", blend_type=blend, clamp_factor=True)
        sockets = [s for s in node.inputs if s.enabled]
        for socket, value in zip(sockets, (fac, a, b)):
            if isinstance(value, bpy.types.NodeSocket):
                self.tree.links.new(value, socket)
            elif hasattr(value, "__len__"):
                socket.default_value = (*value, 1.0)[:4]
            else:
                socket.default_value = value
        return next(s for s in node.outputs if s.enabled)

    def image(self, array, vec, name="map", colour=False):
        node = self.add("ShaderNodeTexImage", {"Vector": vec}, extension="CLIP", interpolation="Cubic")
        node.image = image_from_array(name, array)
        return node.outputs[0]

    def bump(self, height, distance, strength=1.0, normal=None):
        inputs = {"Height": height, "Distance": distance, "Strength": strength}
        if normal is not None:
            inputs["Normal"] = normal
        return self.add("ShaderNodeBump", inputs).outputs[0]

    def principled(self, **inputs):
        names = {"color": "Base Color", "rough": "Roughness", "metal": "Metallic", "normal": "Normal",
                 "coat": "Coat Weight", "coat_rough": "Coat Roughness", "ior": "IOR", "alpha": "Alpha",
                 "specular": "Specular IOR Level", "sss": "Subsurface Weight",
                 "sss_radius": "Subsurface Radius", "sss_scale": "Subsurface Scale",
                 "transmission": "Transmission Weight", "aniso": "Anisotropic"}
        node = self.add("ShaderNodeBsdfPrincipled", {names[k]: v for k, v in inputs.items()})
        return node.outputs[0]

    def surface(self, shader):
        self.tree.links.new(shader, self.out.inputs["Surface"])
        return self.mat


def image_from_array(name, array):
    """2-D or RGB numpy array (row 0 = bottom) -> in-memory, non-colour image."""
    array = np.asarray(array, dtype=np.float32)
    if array.ndim == 2:
        array = np.repeat(array[..., None], 3, axis=2)
    h, w, _ = array.shape
    pixels = np.ones((h, w, 4), dtype=np.float32)
    pixels[..., :3] = array
    image = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    return image


def fractal(shape, beta=2.0, seed=0, low=1.0, high=None):
    """Smooth random field (zero mean, unit variance) with a 1/f^beta/2 spectrum."""
    rng = np.random.default_rng(seed)
    h, w = shape
    fy = np.fft.fftfreq(h)[:, None] * h
    fx = np.fft.rfftfreq(w)[None, :] * w
    f = np.sqrt(fx ** 2 + fy ** 2)
    gain = np.where(f >= low, 1.0 / np.maximum(f, 1e-6) ** (beta / 2), 0.0)
    if high:
        gain = gain * np.exp(-(f / high) ** 2)
    field = np.fft.irfft2(np.fft.rfft2(rng.standard_normal(shape)) * gain, s=shape)
    return (field - field.mean()) / (field.std() + 1e-9)


def smoothstep(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


# --------------------------------------------------------------------------- materials
def wall_uv(n, x0, z0, width, height):
    """Coordinates (0..1) of a rectangle on the wall y = 0, for picture-like marks."""
    x, _, z = n.split(n.position())
    return n.combine(n.math("DIVIDE", n.math("SUBTRACT", x, x0), width),
                     n.math("DIVIDE", n.math("SUBTRACT", z, z0), height))


def paint_height(n, pos, stipple=1.0):
    """Roller stipple plus the slow waviness every drywall wall has."""
    fine = n.noise(pos, 420, 3, 0.55)
    medium = n.noise(pos, 130, 2, 0.5)
    slow = n.noise(pos, 2.2, 2, 0.45)
    h = n.math("ADD", n.math("MULTIPLY", fine, 0.00016 * stipple),
               n.math("MULTIPLY", medium, 0.00022 * stipple))
    return n.math("ADD", h, n.math("MULTIPLY", slow, 0.0035))


def painted_wall(name="wall paint", colour=WALL, rough=0.58, stipple=1.0):
    n = Nodes(name)
    pos = n.position()
    tint = n.noise(pos, 1.1, 3, 0.6)
    base = n.mix(n.smooth(tint, 0.3, 0.7), [c * 0.975 for c in colour], colour)
    sheen = n.smooth(n.noise(pos, 7, 3, 0.6), 0.3, 0.7, rough - 0.05, rough + 0.05)
    return n.surface(n.principled(color=base, rough=sheen, normal=n.bump(paint_height(n, pos, stipple), 1.0)))


def trim_paint(name="trim paint", colour=TRIM, rough=0.32):
    n = Nodes(name)
    pos = n.position()
    brush = n.noise(pos, 1.0, 3, 0.6, stretch=(260, 260, 14))
    dirt = n.smooth(n.noise(pos, 14, 5, 0.65), 0.52, 0.8)
    base = n.mix(n.math("MULTIPLY", dirt, 0.10), colour, (0.45, 0.41, 0.34))
    return n.surface(n.principled(color=base, rough=n.smooth(dirt, 0, 1, rough, rough + 0.15),
                                  normal=n.bump(brush, 0.00010)))


def plain(name, colour, rough=0.4, metal=0.0, bump=0.0, scale=300, coat=0.0):
    n = Nodes(name)
    inputs = {"color": colour, "metal": metal, "coat": coat}
    pos = n.position()
    inputs["rough"] = n.smooth(n.noise(pos, 35, 4, 0.6), 0.3, 0.75, rough * 0.85, min(1, rough * 1.25))
    if bump:
        inputs["normal"] = n.bump(n.noise(pos, scale, 3, 0.55), bump)
    return n.surface(n.principled(**inputs))


def nickel():
    return plain("satin nickel", (0.60, 0.56, 0.50), 0.30, 1.0)


def chrome():
    return plain("chrome", (0.80, 0.81, 0.83), 0.055, 1.0)


def dark(name="dark cavity", colour=(0.012, 0.011, 0.010)):
    return plain(name, colour, 0.9)


# --------------------------------------------------------------------------- mesh helpers
def add_mesh(name, verts, faces, mat=None, smooth=False, attributes=None, location=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    for key, values in (attributes or {}).items():
        layer = mesh.attributes.new(key, "FLOAT", "POINT")
        layer.data.foreach_set("value", np.asarray(values, dtype=np.float32))
    mesh.update()
    if smooth:
        mesh.shade_smooth()
    return add_object(name, mesh, mat, location)


def add_object(name, data, mat=None, location=(0, 0, 0), rotation=(0, 0, 0)):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    if mat is not None:
        data.materials.append(mat)
    return obj


def box(name, size, centre, mat, bevel=0.0, segments=3, rotation=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segments, profile=0.5, affect="EDGES")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if bevel:
        mesh.shade_smooth()
    obj = add_object(name, mesh, mat, centre, rotation)
    if bevel:
        obj.modifiers.new("weighted", "WEIGHTED_NORMAL").keep_sharp = True
    return obj


def rounded_plate(name, width, height, depth, radius, centre, mat, edge=0.0015):
    """Plate standing on the wall y = 0, rounded in plan and softly bevelled towards the room."""
    outline = []
    for cx, cz, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(9):
            a = math.radians(start + k * 90 / 8)
            outline.append((cx * (width / 2 - radius) + radius * math.cos(a),
                            cz * (height / 2 - radius) + radius * math.sin(a), math.cos(a), math.sin(a)))
    rings = [(0.0, 0.0), (0.0, -(depth - edge))]
    rings += [(edge * (1 - math.cos(math.radians(a))), -(depth - edge) - edge * math.sin(math.radians(a)))
              for a in (30, 60, 90)]
    verts, faces, count = [], [], len(outline)
    for inset, y in rings:
        verts += [(x - nx * inset, y, z - nz * inset) for x, z, nx, nz in outline]
    for r in range(len(rings) - 1):
        for i in range(count):
            j = (i + 1) % count
            faces.append((r * count + i, r * count + j, (r + 1) * count + j, (r + 1) * count + i))
    faces.append(range((len(rings) - 1) * count, len(rings) * count))
    obj = add_mesh(name, verts, faces, mat, location=centre)
    fix_normals(obj, smooth_angle=50)
    return obj


def fix_normals(obj, smooth_angle=None):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if smooth_angle is not None:
        for face in bm.faces:
            face.smooth = True
        for edge in bm.edges:
            edge.smooth = len(edge.link_faces) == 2 and edge.calc_face_angle(0) < math.radians(smooth_angle)
    bm.to_mesh(obj.data)
    bm.free()


def lathe(name, profile, mat, location=(0, 0, 0), rotation=(0, 0, 0), segments=64, squash=(1, 1)):
    """Revolve (radius, height) points around the local z axis."""
    verts, faces, rows = [], [], len(profile)
    for r, z in profile:
        for k in range(segments):
            a = 2 * math.pi * k / segments
            verts.append((r * math.cos(a) * squash[0], r * math.sin(a) * squash[1], z))
    for i in range(rows - 1):
        for k in range(segments):
            j = (k + 1) % segments
            faces.append((i * segments + k, i * segments + j, (i + 1) * segments + j, (i + 1) * segments + k))
    obj = add_mesh(name, verts, faces, mat, location=location)
    obj.rotation_euler = rotation
    fix_normals(obj, smooth_angle=40)
    return obj


def tube(name, points, radius, mat, location=(0, 0, 0), radii=None, cyclic=False):
    """Round bar through a smooth path."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 6
    curve.use_fill_caps = True
    spline = curve.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for i, point in enumerate(points):
        spline.points[i].co = (*point, 1.0)
        spline.points[i].radius = radii[i] if radii else 1.0
    spline.use_endpoint_u = True
    spline.use_cyclic_u = cyclic
    spline.order_u = 4 if len(points) > 3 else len(points)
    spline.resolution_u = 12
    return add_object(name, curve, mat, location)


def moulding(name, profile, length, mat, location, axis="x", mitre=(0, 0)):
    """Straight trim. profile = (out-of-wall, height) points; runs along x, or up along z.

    mitre=(1, 1) cuts both ends at 45 degrees so casings meet in proper corners.
    """
    count, verts = len(profile), []
    for end, cut in ((0, -mitre[0]), (length, mitre[1])):
        for out, up in profile:
            run = end + cut * up
            verts.append((run, -out, up) if axis == "x" else (up, -out, run))
    faces = [(i, (i + 1) % count, count + (i + 1) % count, count + i) for i in range(count)]
    faces += [tuple(range(count)), tuple(range(count, 2 * count))]
    obj = add_mesh(name, verts, faces, mat, location=location)
    fix_normals(obj, smooth_angle=35)
    return obj


BASEBOARD = [(0, 0), (0.012, 0), (0.012, 0.070), (0.0105, 0.078), (0.007, 0.083), (0.0055, 0.092),
             (0.003, 0.0955), (0, 0.096)]
CASING = [(0, 0), (0.009, 0), (0.0115, 0.003), (0.0125, 0.010), (0.0125, 0.020), (0.0145, 0.026),
          (0.0165, 0.034), (0.0170, 0.050), (0.0160, 0.0575), (0.0130, 0.0600), (0, 0.0600)]


def mirrored(profile):
    return [(out, -up) for out, up in profile]


def quad(name, corners, mat):
    return add_mesh(name, corners, [(0, 1, 2, 3)], mat)


def wall_with_tiles(name, x0, x1, z0, z1, tiles, mat, y=0.0):
    """Wall rectangle on the plane y with square openings left out for detailed patches (cx, cz, half)."""
    xs = sorted({x0, x1, *(c + s * h for c, _, h in tiles for s in (-1, 1))})
    zs = sorted({z0, z1, *(c + s * h for _, c, h in tiles for s in (-1, 1))})
    verts, faces = [], []
    for xa, xb in zip(xs, xs[1:]):
        for za, zb in zip(zs, zs[1:]):
            mx, mz = (xa + xb) / 2, (za + zb) / 2
            if any(abs(mx - cx) < h and abs(mz - cz) < h for cx, cz, h in tiles):
                continue
            k = len(verts)
            verts += [(xa, y, za), (xb, y, za), (xb, y, zb), (xa, y, zb)]
            faces.append((k, k + 1, k + 2, k + 3))
    return add_mesh(name, verts, faces, mat)


def wobble(angle, waves, seed):
    """Irregular closed outline: sum of a few harmonics, amplitudes given as {harmonic: size}."""
    r = random.Random(seed)
    return sum(size * np.cos(k * angle + r.uniform(0, 6.28)) for k, size in waves.items())


def broken_patch(name, cx, cz, half, rings, mat, dent=None, count=288, spread=22):
    """Square wall patch with a real hole in it.

    rings: [(radius(angle), depth(angle), zone(angle)), ...] from the outside in, depth into the wall.
    dent(radius, angle) pushes the still-intact surface inwards near the hole.
    """
    angle = np.arange(count) * 2 * np.pi / count
    square = half / np.maximum(np.abs(np.cos(angle)), np.abs(np.sin(angle)))
    first = rings[0][0]
    rows = []
    for t in np.linspace(0, 1, spread):
        radius = square + (first - square) * (1 - (1 - t) ** 1.8)
        fade = 1 - smoothstep(radius / square, 0.80, 1.0)
        depth = (dent(radius, angle) if dent else 0 * angle) * fade
        rows.append((radius, depth, 0 * angle))
    edge_depth = rows[-1][1]
    rows += [(r, d + edge_depth, z) for r, d, z in rings]
    verts, zone, faces = [], [], []
    for radius, depth, z in rows:
        for i in range(count):
            verts.append((cx + radius[i] * math.cos(angle[i]), depth[i], cz + radius[i] * math.sin(angle[i])))
        zone.extend(np.broadcast_to(z, (count,)))
    for r in range(len(rows) - 1):
        for i in range(count):
            j = (i + 1) % count
            faces.append((r * count + i, (r + 1) * count + i, (r + 1) * count + j, r * count + j))
    return add_mesh(name, verts, faces, mat, smooth=True, attributes={"zone": zone})


def room(x0, x1, depth, height, wall_mat, floor_mat, ceiling_mat=None, back=True):
    """Closed box so daylight bounces the way it does in a real room."""
    ceiling_mat = ceiling_mat or plain("ceiling", CEILING, 0.8)
    if back:
        quad("wall back", [(x0, 0, 0), (x1, 0, 0), (x1, 0, height), (x0, 0, height)], wall_mat)
    quad("wall left", [(x0, -depth, 0), (x0, 0, 0), (x0, 0, height), (x0, -depth, height)], wall_mat)
    quad("wall right", [(x1, 0, 0), (x1, -depth, 0), (x1, -depth, height), (x1, 0, height)], wall_mat)
    quad("wall front", [(x1, -depth, 0), (x0, -depth, 0), (x0, -depth, height), (x1, -depth, height)], wall_mat)
    if floor_mat:
        quad("floor", [(x0, -depth, 0), (x1, -depth, 0), (x1, 0, 0), (x0, 0, 0)], floor_mat)
    quad("ceiling", [(x0, 0, height), (x1, 0, height), (x1, -depth, height), (x0, -depth, height)], ceiling_mat)


# --------------------------------------------------------------------------- fixtures
def rocker_switch(x, z, gangs=1):
    plastic = plain("switch plastic", PLASTIC, 0.28)
    seam = dark("switch seam", (0.10, 0.095, 0.085))
    width = 0.070 + 0.046 * (gangs - 1)
    rounded_plate("switch plate", width, 0.115, 0.0055, 0.004, (x, 0, z), plastic, 0.002)
    for g in range(gangs):
        gx = x + 0.046 * (g - (gangs - 1) / 2)
        rounded_plate("switch seam", 0.0345, 0.0680, 0.0058, 0.001, (gx, 0, z), seam, 0.0002)
        box("switch rocker", (0.0325, 0.006, 0.0660), (gx, -0.0052, z), plastic, 0.0012,
            rotation=(math.radians(3.2 if g % 2 else -3.2), 0, 0))
        for s in (-1, 1):
            lathe("plate screw", [(0, 0.0012), (0.0022, 0.0010), (0.0030, 0)], plastic,
                  (gx, -0.0055, z + s * 0.0485), (math.radians(90), 0, 0), 20)


def duplex_outlet(x, z):
    plastic = plain("outlet plastic", PLASTIC, 0.30)
    slot = dark("outlet slot")
    rounded_plate("outlet plate", 0.070, 0.115, 0.0055, 0.004, (x, 0, z), plastic, 0.002)
    for s in (-1, 1):
        cz = z + s * 0.0195
        rounded_plate("outlet face", 0.034, 0.028, 0.0075, 0.010, (x, 0, cz), plastic, 0.0008)
        for dx, h in ((-0.0064, 0.0085), (0.0064, 0.0070)):
            box("slot", (0.0018, 0.0012, h), (x + dx, -0.0073, cz + 0.003), slot)
        lathe("ground", [(0, 0.0004), (0.0024, 0.0004), (0.0024, 0)], slot, (x, -0.0074, cz - 0.0075),
              (math.radians(90), 0, 0), 20)
    lathe("screw", [(0, 0.0012), (0.0022, 0.0010), (0.0030, 0)], nickel(), (x, -0.0055, z),
          (math.radians(90), 0, 0), 20)


# --------------------------------------------------------------------------- light and camera
def daylight(centre, size, direction, watts, colour, spread=180):
    """A window: soft rectangular daylight, never seen directly by the camera."""
    light = bpy.data.lights.new("window light", "AREA")
    light.shape = "RECTANGLE"
    light.size, light.size_y = size
    light.energy = watts
    light.color = colour
    light.spread = math.radians(spread)
    obj = add_object("window light", light, None, centre)
    obj.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
    obj.visible_camera = False
    return obj


def phone_camera(position, target, roll=0.0, focus=None):
    """26 mm-equivalent main camera of a phone held by hand (4:3)."""
    data = bpy.data.cameras.new("phone")
    data.sensor_width = 36.0
    data.lens = 27.0  # 26 mm equivalent is measured on the diagonal, this is the same view on 4:3
    data.clip_start = 0.02
    data.dof.use_dof = True
    data.dof.aperture_fstop = 7.0
    position, target = Vector(position), Vector(target)
    data.dof.focus_distance = focus or (target - position).length
    obj = add_object("phone", data, None, position)
    quat = (target - position).to_track_quat("-Z", "Y")
    obj.rotation_euler = (quat.to_matrix() @ Euler((0, 0, math.radians(roll))).to_matrix()).to_euler()
    bpy.context.scene.camera = obj
    return obj


DAYLIGHT = {"in": (1.0, 0.955, 0.89), "out": (0.92, 0.965, 1.0)}  # early September, mid December


def rng(seed):
    return random.Random(seed)
