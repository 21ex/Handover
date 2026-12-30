"""Item 4, living room laminate floor. Move-out: one deep burn mark, 10 cm wide, mid-floor."""
import math

import numpy as np

import common as c

LOOK = {"in": {"key": 0.25, "awb": 0.32, "balance": (1.0, 1.0, 0.99)},
        "out": {"key": 0.23, "awb": 0.15, "balance": (0.99, 1.0, 1.04)}}
PLANK_W, PLANK_L = 0.192, 1.285
BURN = (0.03, -1.62)   # centre on the floor
BURN_AREA = 0.20       # side of the square that carries the burn map


def burn_maps(size=900):
    """Maps of the burn, keyed by name. The visible mark measures 10 cm side to side."""
    yy, xx = np.mgrid[-1:1:size * 1j, -1:1:size * 1j] * (BURN_AREA / 2)
    shape = (size, size)
    angle, dist = np.arctan2(yy, xx), np.hypot(xx, yy * 1.10)
    outline = sum(a * np.cos(k * angle + p) for k, a, p in
                  ((2, 0.0022, 0.6), (3, 0.0026, 2.1), (5, 0.0016, 4.0), (8, 0.0009, 1.2), (13, 0.0006, 5.0)))
    ragged = c.fractal(shape, 2.2, 3, low=6)
    r = dist - outline - 0.0011 * ragged
    char = 1 - c.smoothstep(r + 0.0018 * c.fractal(shape, 1.8, 4, low=9), 0.031, 0.0405)
    scorch = 1 - c.smoothstep(r, 0.034, 0.0515)

    # Burnt core splits into irregular plates with open cracks between them, dusted with ash.
    rng = np.random.default_rng(12)
    warp_x, warp_y = (0.0018 * c.fractal(shape, 2.2, k, low=5) for k in (7, 8))
    near, second, plate = np.full(shape, 9.0), np.full(shape, 9.0), np.zeros(shape)
    for px, py in rng.uniform(-0.055, 0.055, (95, 2)):
        d = np.hypot(xx + warp_x - px, yy + warp_y - py)
        second = np.where(d < near, near, np.minimum(second, d))
        plate = np.where(d < near, rng.random(), plate)
        near = np.minimum(near, d)
    crack = (1 - c.smoothstep(second - near, 0.0006, 0.0030)) * char
    grit = c.fractal(shape, 1.5, 10, low=12)
    ash = c.smoothstep(c.fractal(shape, 1.7, 9, low=6) + 0.35 * grit, 0.25, 1.7) * (1 - c.smoothstep(r, 0.018, 0.034))
    ash = ash * (1 - crack)

    blister = np.exp(-((r - 0.0400) / 0.0024) ** 2) * (0.65 + 0.35 * np.clip(ragged, -1.5, 1.5))
    height = -0.0036 * (1 - c.smoothstep(r, 0.027, 0.0385)) + 0.0013 * blister
    height = height + char * (0.0012 * (plate - 0.5) + 0.00028 * grit - 0.0020 * crack)
    return {"char": char, "scorch": scorch, "ash": ash, "crack": crack, "plate": plate, "radius": r, "height": height}


def burn_crater(maps, mat):
    """The burn as real geometry: a sunken, cracked core with a blistered lip standing above the floor."""
    step = 2
    radius, height = maps["radius"][::step, ::step], maps["height"][::step, ::step]
    size = radius.shape[0]
    axis = np.linspace(-BURN_AREA / 2, BURN_AREA / 2, maps["radius"].shape[0])[::step]
    index, verts = np.full(radius.shape, -1), []
    for j, i in zip(*np.nonzero(radius < 0.0430)):
        index[j, i] = len(verts)
        verts.append((BURN[0] + axis[i], BURN[1] + axis[j], height[j, i] + 0.00006))
    faces = [f for j in range(size - 1) for i in range(size - 1)
             if min(f := (index[j, i], index[j, i + 1], index[j + 1, i + 1], index[j + 1, i])) >= 0]
    c.add_mesh("burn crater", verts, faces, mat, smooth=True)


def laminate(burn=None, crater=False):
    """Oak-look laminate. burn = maps of the burn; crater = the piece of floor inside the burn itself."""
    n = c.Nodes("laminate")
    along, across, offset, tone, pith, depth, taper, seam = (
        n.attribute(a) for a in ("along", "across", "offset", "tone", "pith", "depth", "taper", "seam"))
    p = n.combine(along, across, offset)

    # Printed oak: slice a tapering trunk, so growth rings turn into cathedral arches.
    warp = n.math("SUBTRACT", n.noise(p, 1.0, 3, 0.5, stretch=(2.6, 16, 1)), 0.5)
    side = n.math("SUBTRACT", across, pith)
    cut = n.math("ADD", depth, n.math("MULTIPLY", along, taper))
    radius = n.math("SQRT", n.math("ADD", n.math("MULTIPLY", side, side), n.math("MULTIPLY", cut, cut)))
    radius = n.math("ADD", radius, n.math("MULTIPLY", warp, 0.030))
    ring = n.math("FRACT", n.math("DIVIDE", radius, 0.0075))
    ring = n.math("MULTIPLY", n.smooth(ring, 0.0, 0.80), n.math("SUBTRACT", 1.0, n.smooth(ring, 0.86, 1.0)))
    ring = n.math("MULTIPLY", ring, n.smooth(n.noise(p, 1.0, 2, 0.5, stretch=(2.0, 22, 1)), 0.30, 0.70, 0.25, 1.0))
    streak = n.noise(p, 1.0, 4, 0.62, stretch=(1.7, 210, 1))
    fibre = n.noise(p, 1.0, 3, 0.65, stretch=(11, 950, 1))
    cloud = n.noise(p, 1.0, 2, 0.5, stretch=(1.3, 5, 1))
    grain = n.math("SUBTRACT", n.math("MULTIPLY", streak, 0.62), n.math("MULTIPLY", ring, 0.15))
    grain = n.math("ADD", grain, n.math("MULTIPLY", cloud, 0.22))
    grain = n.math("ADD", grain, n.math("MULTIPLY", n.math("SUBTRACT", tone, 0.5), 0.13))
    base = n.ramp(grain, [(0.14, (0.200, 0.128, 0.074)), (0.32, (0.310, 0.212, 0.130)),
                          (0.46, (0.392, 0.278, 0.178)), (0.62, (0.455, 0.335, 0.225))])
    pores = n.math("MULTIPLY", n.smooth(fibre, 0.55, 0.66), n.smooth(ring, 0.1, 0.9, 0.40, 1.0))
    ticks = n.smooth(n.noise(p, 1.0, 2, 0.6, stretch=(38, 1150, 1)), 0.62, 0.70)
    pores = n.math("MAXIMUM", pores, n.math("MULTIPLY", ticks, 0.8))
    base = n.mix(n.math("MULTIPLY", pores, 0.58), base, (0.120, 0.074, 0.041))
    base = n.mix(n.math("MULTIPLY", seam, 0.85), base, (0.060, 0.038, 0.022))

    pos = n.position()
    dust = n.smooth(n.noise(pos, 9, 5, 0.7), 0.45, 0.75)
    rough = n.math("ADD", n.math("MULTIPLY", dust, 0.07), n.smooth(streak, 0.3, 0.7, 0.27, 0.33))
    height = n.math("ADD", n.math("MULTIPLY", pores, -0.00005), n.math("MULTIPLY", n.noise(pos, 3.0, 1, 0.4), 0.0009))

    if burn is None:
        return n.surface(n.principled(color=base, rough=rough, normal=n.bump(height, 1.0), specular=0.45))

    x, y, _ = n.split(pos)
    uv = n.combine(n.math("ADD", n.math("DIVIDE", n.math("SUBTRACT", x, BURN[0]), BURN_AREA), 0.5),
                   n.math("ADD", n.math("DIVIDE", n.math("SUBTRACT", y, BURN[1]), BURN_AREA), 0.5))
    char, scorch, ash, crack, plate = (n.image(burn[k], uv, k) for k in ("char", "scorch", "ash", "crack", "plate"))
    brown = n.ramp(scorch, [(0.0, (1, 1, 1)), (0.22, (0.74, 0.56, 0.36)), (0.60, (0.27, 0.135, 0.060)),
                            (1.0, (0.075, 0.036, 0.018))])
    base = n.mix(1.0, base, brown, "MULTIPLY")
    soot = n.mix(plate, (0.007, 0.0062, 0.0055), (0.034, 0.028, 0.023))
    base = n.mix(char, base, n.mix(crack, soot, (0.0015, 0.0013, 0.0012)))
    base = n.mix(n.math("MULTIPLY", ash, 0.75), base, (0.27, 0.255, 0.235))
    rough = n.math("ADD", n.math("MULTIPLY", char, 0.30), rough)
    rough = n.math("ADD", n.math("MULTIPLY", ash, 0.35), rough)
    height = n.math("ADD", height, n.math("MULTIPLY", n.math("MULTIPLY", n.noise(pos, 900, 4, 0.7), char), 0.0007))
    shader = n.principled(color=base, rough=rough, normal=n.bump(height, 1.0), specular=0.40)
    if not crater:  # open the floor where the crater mesh takes over
        inside = n.math("SUBTRACT", 1.0, n.image((burn["radius"] > 0.0415).astype(float), uv, "opening"))
        near_x = n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", x, BURN[0])), BURN_AREA * 0.45)
        near_y = n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", y, BURN[1])), BURN_AREA * 0.45)
        opening = n.math("GREATER_THAN", n.math("MULTIPLY", inside, n.math("MULTIPLY", near_x, near_y)), 0.5)
        mix = n.add("ShaderNodeMixShader", {0: opening})
        n.set(mix, 1, shader)
        n.set(mix, 2, n.add("ShaderNodeBsdfTransparent").outputs[0])
        shader = mix.outputs[0]
    return n.surface(shader)


def planks(mat, x0, x1, y0, y1):
    """Individual planks with a fine eased edge, staggered like a real click-lock floor."""
    r = c.rng(21)
    ease, drop = 0.0013, 0.0011
    verts, faces = [], []
    data = {k: [] for k in ("along", "across", "offset", "tone", "pith", "depth", "taper", "seam")}
    y = y0
    while y < y1:
        x = x0 - r.uniform(0.15, 1.0) * PLANK_L
        while x < x1:
            flip = r.choice((-1, 1))
            plank = {"offset": r.uniform(0, 90), "tone": r.random(), "pith": r.uniform(-0.09, 0.09),
                     "depth": r.uniform(0.004, 0.10), "taper": r.uniform(0.02, 0.055)}
            outer = [(x, y), (x + PLANK_L, y), (x + PLANK_L, y + PLANK_W), (x, y + PLANK_W)]
            inner = [(x + ease, y + ease), (x + PLANK_L - ease, y + ease),
                     (x + PLANK_L - ease, y + PLANK_W - ease), (x + ease, y + PLANK_W - ease)]
            k = len(verts)
            verts += [(*p, -drop) for p in outer] + [(*p, 0.0) for p in inner]
            faces += [(k + 4, k + 5, k + 6, k + 7)]
            faces += [(k + i, k + (i + 1) % 4, k + 4 + (i + 1) % 4, k + 4 + i) for i in range(4)]
            data["seam"] += [1.0] * 4 + [0.0] * 4
            for px, py in outer + inner:
                data["along"].append(px - x)
                data["across"].append((py - y - PLANK_W / 2) * flip)
                for key, value in plank.items():
                    data[key].append(value)
            x += PLANK_L
        y += PLANK_W
    c.add_mesh("planks", verts, faces, mat, attributes=data)


def build(visit):
    c.room(-2.0, 2.3, 4.2, 2.44, c.painted_wall(), None)
    burn = burn_maps() if visit == "out" else None
    planks(laminate(burn), -2.0, 2.3, -4.2, 0.0)
    if burn:
        burn_crater(burn, laminate(burn, crater=True))
    trim = c.trim_paint()
    c.moulding("baseboard", c.BASEBOARD, 4.3, trim, (-2.0, 0, 0))
    c.moulding("shoe mould", [(0.012, 0), (0.024, 0), (0.023, 0.006), (0.018, 0.012), (0.012, 0.014)], 4.3, trim,
               (-2.0, 0, 0))
    c.duplex_outlet(0.36, 0.33)

    # Balcony door on the left, a second window behind the phone.
    if visit == "in":
        c.daylight((-1.95, -1.15, 1.15), (1.5, 1.9), (1, -0.12, -0.12), 95, c.DAYLIGHT["in"])
        c.daylight((0.8, -4.15, 1.5), (1.2, 1.1), (0, 1, -0.1), 22, c.DAYLIGHT["in"])
        c.phone_camera((0.12, -2.42, 1.00), (0.065, -1.415, 0.0), roll=-1.1)
    else:
        c.daylight((-1.95, -1.15, 1.15), (1.5, 1.9), (1, -0.12, -0.12), 62, c.DAYLIGHT["out"])
        c.daylight((0.8, -4.15, 1.5), (1.2, 1.1), (0, 1, -0.1), 18, c.DAYLIGHT["out"])
        c.phone_camera((0.075, -2.39, 0.98), (0.045, -1.400, 0.0), roll=0.8)
