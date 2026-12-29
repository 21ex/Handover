"""Item 20, bedroom door. Move-out: one fist-sized hole (about 9 cm) through the hollow-core skin."""
import math

import numpy as np

import common as c

LOOK = {"in": {"key": 0.66, "balance": (1.02, 1.0, 0.97)},
        "out": {"key": 0.60, "balance": (0.99, 1.0, 1.01)}}
WIDTH, HEIGHT = 0.762, 2.03
STILE, MIDDLE = 0.112, 0.100
PANEL = (WIDTH - 2 * STILE - MIDDLE) / 2
ROWS = [(0.235, 0.775), (0.965, 1.595), (1.695, 1.905)]
COLUMNS = [(-WIDTH / 2 + STILE, -WIDTH / 2 + STILE + PANEL), (MIDDLE / 2, MIDDLE / 2 + PANEL)]
FIELD = 0.0028                                     # how far the flat middle of a panel sits back
HOLE = (sum(COLUMNS[0]) / 2, 1.285, 0.064)         # centre x, centre z, half size of the detailed patch


def door_paint(name, damaged=False):
    n = c.Nodes(name)
    pos = n.position()
    emboss = n.noise(pos, 1.0, 4, 0.6, stretch=(430, 430, 22))
    grime = n.smooth(n.noise(pos, 6, 5, 0.65), 0.5, 0.85)
    base = n.mix(n.math("MULTIPLY", grime, 0.07), c.TRIM, (0.50, 0.46, 0.39))
    height = n.math("MULTIPLY", emboss, 0.00030)
    rough = 0.36
    if damaged:
        x, _, z = n.split(pos)
        base = n.mix(n.math("MULTIPLY", cracks(n, x, z), 0.85), base, (0.16, 0.10, 0.06))
        zone = n.math("ADD", n.attribute("zone"),
                      n.math("MULTIPLY", n.math("SUBTRACT", n.noise(pos, 300, 3, 0.6), 0.5), 0.30))
        fibre = n.noise(pos, 1.0, 4, 0.75, stretch=(900, 900, 380))
        board = n.mix(fibre, (0.150, 0.082, 0.040), (0.400, 0.265, 0.155))
        broken = n.smooth(zone, 0.42, 0.52)
        base = n.mix(broken, base, board)
        rough = n.smooth(broken, 0, 1, 0.36, 0.95)
        height = n.math("ADD", height, n.math("MULTIPLY", n.math("MULTIPLY", fibre, broken), 0.0014))
    return n.surface(n.principled(color=base, rough=rough, normal=n.bump(height, 1.0)))


def cracks(n, x, z):
    """Hairline cracks in the paint running out from the hole: (angle, start, end) in degrees and metres."""
    total = 0.0
    px, pz = n.math("SUBTRACT", x, HOLE[0]), n.math("SUBTRACT", z, HOLE[1])
    bend = n.math("MULTIPLY", n.math("SUBTRACT", n.noise(n.position(), 75, 3, 0.6), 0.5), 0.010)
    for degrees, start, end in ((158, 0.046, 0.062), (214, 0.046, 0.064), (8, 0.044, 0.059), (262, 0.042, 0.057)):
        ca, sa = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
        along = n.math("ADD", n.math("MULTIPLY", px, ca), n.math("MULTIPLY", pz, sa))
        off = n.math("ADD", n.math("SUBTRACT", n.math("MULTIPLY", pz, ca), n.math("MULTIPLY", px, sa)), bend)
        width = n.smooth(along, start, end, 0.00080, 0.00012)
        line = n.math("LESS_THAN", n.math("ABSOLUTE", off), width)
        line = n.math("MULTIPLY", line, n.math("GREATER_THAN", along, start - 0.012))
        line = n.math("MULTIPLY", line, n.math("LESS_THAN", along, end))
        total = n.math("MAXIMUM", total, line)
    return total


def panel_depth(x, z):
    """Moulded six-panel skin: sticking groove, then a slope up to a flat field."""
    depth = np.zeros_like(x)
    for x0, x1 in COLUMNS:
        for z0, z1 in ROWS:
            d = np.minimum(np.minimum(x - x0, x1 - x), np.minimum(z - z0, z1 - z))
            groove = 0.0078 * c.smoothstep(d, 0.0, 0.011)
            groove = groove - (0.0078 - FIELD) * c.smoothstep(d, 0.0155, 0.040)
            depth = np.where(d > 0, groove, depth)
    return depth


def lines(edges, limit):
    """Grid lines: dense where the mouldings are, sparse on the flats."""
    out = set(np.round(np.linspace(-limit if limit < 1 else 0, limit, 40), 5))
    for e, direction in edges:
        out |= set(np.round(e + direction * np.linspace(-0.001, 0.042, 34), 5))
    return np.array(sorted(out))


def door_skin(mat, hole):
    xs = lines([(e, d) for x0, x1 in COLUMNS for e, d in ((x0, 1), (x1, -1))], WIDTH / 2)
    zs = lines([(e, d) for z0, z1 in ROWS for e, d in ((z0, 1), (z1, -1))], HEIGHT)
    if hole:
        cx, cz, half = HOLE
        xs = np.unique(np.concatenate([xs[np.abs(xs - cx) > half], [cx - half, cx + half]]))
        zs = np.unique(np.concatenate([zs[np.abs(zs - cz) > half], [cz - half, cz + half]]))
    gx, gz = np.meshgrid(xs, zs)
    depth = panel_depth(gx, gz)
    verts = np.stack([gx, depth, gz], -1).reshape(-1, 3)
    faces, w = [], len(xs)
    for j in range(len(zs) - 1):
        for i in range(w - 1):
            if hole and abs((xs[i] + xs[i + 1]) / 2 - cx) < half and abs((zs[j] + zs[j + 1]) / 2 - cz) < half:
                continue
            faces.append((j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i))
    c.add_mesh("door skin", verts, faces, mat, smooth=True)


def punched_hole(mat):
    """Jagged polygon with brown hardboard edges, snapped shards folded inwards, cardboard core behind."""
    cx, cz, half = HOLE
    r, count = c.rng(52), 288
    a = np.arange(count) * 2 * np.pi / count
    corners = np.radians([8, 31, 58, 76, 104, 139, 158, 187, 214, 243, 262, 291, 318, 341])
    radii = np.array([47, 38, 45, 36, 43, 41, 50, 44, 51, 40, 46, 37, 46, 40]) / 1000
    outline = np.interp(a, corners, radii, period=2 * math.pi)
    outline = outline + c.wobble(a, {23: 0.0005, 41: 0.0005, 67: 0.0004}, 5)
    chipped = 0.0010 + 0.0022 * np.clip(0.6 + c.wobble(a, {3: 0.5, 5: 0.5, 11: 0.4}, 9), 0, 2)
    one = np.ones(count)
    rings = [(outline, 0 * a, 0.15 * one), (outline - 0.0003, 0.0003 * one, 0.8 * one),
             (outline - chipped, 0.0009 * one, 1 * one),
             (outline - chipped - 0.0006 + c.wobble(a, {37: 0.0003, 53: 0.0003}, 3), 0.0022 * one, 1 * one),
             (outline - chipped + 0.0003, 0.0034 * one, 1 * one), (outline + 0.03, 0.0036 * one, 1 * one)]

    spread = np.fft.irfft(np.fft.rfft(outline) * np.exp(-(np.arange(count // 2 + 1) / 5.0) ** 2), count)

    def dent(radius, angle):  # the skin around the hole gives way with it
        lean = 0.75 + 0.35 * np.sin(3 * angle + 1.0) * np.sin(angle)
        return 0.0046 * lean * np.exp(-np.maximum(radius - spread + 0.002, 0) / 0.0070)
    c.broken_patch("punched skin", cx, cz, half, rings, mat, dent).location.y = FIELD

    # Shards still hinged on the rim, folded into the door.
    board = c.plain("hardboard back", (0.225, 0.130, 0.068), 0.95, bump=0.0010, scale=420)
    front = c.plain("shard paint", c.TRIM, 0.4)
    for start, width, length, fold in ((0.35, 0.50, 0.024, 62), (1.65, 0.42, 0.030, 74), (2.75, 0.55, 0.021, 55),
                                       (4.05, 0.46, 0.028, 70), (5.20, 0.60, 0.023, 58)):
        rim = [np.interp(start + width * t, a, outline, period=2 * math.pi) - 0.0014 for t in (0, 0.5, 1)]
        base = [(rim[k] * math.cos(start + width * t), rim[k] * math.sin(start + width * t))
                for k, t in enumerate((0, 0.5, 1))]
        mid = start + width * r.uniform(0.35, 0.65)
        f = math.radians(fold)
        inward = np.interp(mid, a, outline, period=2 * math.pi) - length * math.cos(f)
        verts = []
        for back in (0.0, 0.0028):
            verts += [(cx + x, FIELD + 0.0050 + back, cz + z) for x, z in base]
            for shift, reach in ((-0.10, 0.86), (0.07, 1.0)):
                rr = inward + (1 - reach) * length
                verts.append((cx + rr * math.cos(mid + shift), FIELD + 0.0050 + back + reach * length * math.sin(f),
                              cz + rr * math.sin(mid + shift)))
        faces = [(0, 1, 2, 4, 3), (9, 7, 6, 5, 8)[::-1], (0, 3, 8, 5), (3, 4, 9, 8), (4, 2, 7, 9)]
        obj = c.add_mesh("shard", verts, faces, front)
        obj.data.materials.append(board)
        c.fix_normals(obj)
        for face in obj.data.polygons:
            face.material_index = 0 if face.index == 0 else 1

    # Cardboard honeycomb, crushed where the fist went in.
    card = c.plain("kraft core", (0.335, 0.262, 0.182), 0.9, bump=0.0004, scale=240)
    for k in range(9):
        x = cx + (k - 4) * 0.0165
        verts, faces, steps = [], [], 60
        weak, shift = r.uniform(0.65, 1.15), r.uniform(-0.012, 0.012)
        for s in range(steps + 1):
            z = cz - 0.11 + 0.22 * s / steps
            sway = 0.0078 * math.sin(2 * math.pi * z / 0.036 + (k % 2) * math.pi)
            crush = 0.018 * math.exp(-(((x - cx) / 0.040) ** 2 + ((z - cz - shift) / 0.036) ** 2)) * weak * r.uniform(0.9, 1.1)
            verts += [(x + sway + r.uniform(-0.0012, 0.0012), 0.0105 + crush, z), (x + sway, 0.0315, z)]
        for s in range(steps):
            faces.append((2 * s, 2 * s + 1, 2 * s + 3, 2 * s + 2))
        c.add_mesh("honeycomb", verts, faces, card)
    c.quad("far skin", [(cx - 0.2, 0.0318, cz - 0.3), (cx + 0.2, 0.0318, cz - 0.3), (cx + 0.2, 0.0318, cz + 0.3),
                        (cx - 0.2, 0.0318, cz + 0.3)], c.plain("far skin", (0.180, 0.128, 0.085), 0.95))


def knob(x, z):
    metal = c.nickel()
    c.lathe("door knob", [(0, 0.0640), (0.0100, 0.0635), (0.0185, 0.0610), (0.0245, 0.0555), (0.0268, 0.0480),
                          (0.0255, 0.0410), (0.0205, 0.0345), (0.0140, 0.0300), (0.0118, 0.0250), (0.0120, 0.0130),
                          (0.0145, 0.0095), (0.0285, 0.0070), (0.0320, 0.0045), (0.0328, 0.0)], metal, (x, 0, z),
            (math.radians(90), 0, 0), 96)
    c.lathe("privacy pin", [(0, 0.0006), (0.0022, 0.0006), (0.0024, 0)], c.dark(), (x, -0.0640, z),
            (math.radians(90), 0, 0), 24)


def build(visit):
    trim, paint = c.trim_paint(), c.painted_wall()
    c.room(-1.5, 1.4, 2.7, 2.44, paint, c.plain("carpet", (0.30, 0.26, 0.21), 0.95), back=False)
    edge = WIDTH / 2 + 0.003
    for x0, x1, z0, z1 in ((-1.5, -edge, 0, 2.44), (edge, 1.4, 0, 2.44), (-edge, edge, HEIGHT + 0.004, 2.44)):
        c.quad("door wall", [(x0, 0.004, z0), (x1, 0.004, z0), (x1, 0.004, z1), (x0, 0.004, z1)], paint)
    skin = door_paint("door paint")
    door_skin(skin, visit == "out")
    if visit == "out":
        punched_hole(door_paint("door paint, broken", True))
    c.quad("dark gap", [(-0.5, 0.045, 0), (0.5, 0.045, 0), (0.5, 0.045, 2.1), (-0.5, 0.045, 2.1)], c.dark("door gap"))
    for s in (-1, 1):
        c.box("jamb", (0.018, 0.10, 2.04), (s * (edge + 0.009), 0.0535, 1.02), trim, 0.001)
        side = c.moulding("casing", c.CASING, HEIGHT + 0.07, trim, (s * (edge + 0.006), 0.004, 0), axis="z")
        side.scale.x = s
    c.moulding("casing top", c.CASING, WIDTH + 0.13, trim, (-WIDTH / 2 - 0.065, 0.004, HEIGHT + 0.010))
    knob(WIDTH / 2 - 0.062, 0.925)
    metal = c.nickel()
    for z in (0.28, 1.02, 1.78):
        c.lathe("hinge", [(0, -0.046), (0.0055, -0.045), (0.0055, 0.045), (0, 0.046)], metal,
                (-edge + 0.001, -0.0045, z), segments=32)
    c.rocker_switch(0.60, 1.17)

    if visit == "in":
        c.daylight((1.34, -1.15, 1.55), (1.0, 1.2), (-1, 0.62, -0.05), 40, c.DAYLIGHT["in"])
        c.phone_camera((0.03, -1.17, 1.40), (-0.035, 0, 1.215), roll=0.9)
    else:
        c.daylight((1.34, -1.15, 1.55), (1.0, 1.2), (-1, 0.62, -0.05), 28, c.DAYLIGHT["out"])
        c.phone_camera((-0.005, -1.13, 1.42), (-0.060, 0, 1.225), roll=-0.7)
