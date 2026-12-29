"""Item 17, bathroom towel bar. Move-out: bar gone, two large holes torn in the drywall."""
import math

import numpy as np

import common as c

LOOK = {"in": {"key": 0.60, "balance": (1.02, 1.0, 0.97)},
        "out": {"key": 0.54, "balance": (1.0, 1.0, 1.01)}}
PAINT = (0.575, 0.590, 0.580)
BAR_Z, REACH = 1.335, 0.305            # bar height, half the distance between the posts
TILE_EDGE = -0.505


def torn_drywall():
    """Paint, then torn paper, then crumbled gypsum, chosen by how far into the damage a point is."""
    n = c.Nodes("torn drywall")
    pos = n.position()
    zone = n.math("ADD", n.attribute("zone"), n.math("MULTIPLY", n.math("SUBTRACT", n.noise(pos, 260, 3, 0.6), 0.5), 0.35))
    fibres = n.noise(pos, 700, 3, 0.7)
    paper = n.mix(fibres, (0.27, 0.225, 0.170), (0.58, 0.535, 0.465))
    paper = n.mix(n.smooth(n.noise(pos, 95, 3, 0.6), 0.42, 0.62), paper, (0.66, 0.645, 0.61))
    gypsum = n.mix(n.smooth(n.noise(pos, 190, 4, 0.7), 0.3, 0.7), (0.52, 0.51, 0.485), (0.78, 0.775, 0.755))
    base = n.mix(n.smooth(zone, 0.42, 0.50), PAINT, paper)
    base = n.mix(n.smooth(zone, 1.35, 1.55), base, gypsum)
    broken = n.smooth(zone, 0.42, 0.6)
    crumble = n.math("MULTIPLY", n.math("MULTIPLY", n.noise(pos, 330, 5, 0.7), broken), 0.0026)
    height = n.math("ADD", c.paint_height(n, pos), crumble)
    return n.surface(n.principled(color=base, rough=n.smooth(broken, 0, 1, 0.40, 0.95), normal=n.bump(height, 1.0)))


def drywall_hole(cx, cz, seed, mat):
    """About 7 cm wide and taller than wide, because the bar was pulled out and down."""
    count = 288
    a = np.arange(count) * 2 * np.pi / count
    pull = 1 + 0.20 * np.clip(-np.sin(a), 0, 1) ** 2 + 0.05 * np.abs(np.sin(a))
    tear = (0.0335 + c.wobble(a, {2: 0.0034, 3: 0.0026, 4: 0.0016, 7: 0.0011, 12: 0.0007, 29: 0.0004}, seed)) * pull
    # Paper peels in patches: wide on some sides, torn flush with the gypsum on others.
    fringe = 0.0006 + 0.0075 * np.clip(c.wobble(a, {1: 0.45, 2: 0.35, 5: 0.35, 11: 0.18, 23: 0.10}, seed + 1), 0, 1.2)
    core = tear - fringe
    through = (tear - 0.0035) * (0.72 + c.wobble(a, {2: 0.07, 3: 0.05, 5: 0.03, 9: 0.018}, seed + 2))
    through = np.minimum(through, core - 0.003)
    rough = c.wobble(a, {5: 0.0007, 11: 0.0004, 19: 0.0003}, seed + 3)
    one = np.ones(count)
    rings = [(tear, 0 * a, 0.15 * one), (tear - 0.0003, 0.0004 * one, 0.7 * one),
             (core + 0.0006, 0.0007 * one, 1.1 * one), (core, 0.0016 * one, 1.8 * one)]
    for t in (0.15, 0.35, 0.55, 0.75, 0.9, 1.0):
        rings.append((core + (through - core) * t + rough * (t < 1), 0.0016 + 0.0105 * t ** 1.5 + rough * 1.5, 2 * one))
    rings += [(through + 0.0012, 0.0127 * one, 2 * one), (through + 0.05, 0.0129 * one, 2 * one)]

    def dent(radius, angle):  # wall face bruised and lifted at the lower edge, where the post levered out
        near = np.exp(-np.maximum(radius - tear, 0) / 0.007)
        return near * (0.0016 * np.clip(-np.sin(angle), 0, 1) - 0.0014 * np.clip(np.sin(angle), 0, 1))
    c.broken_patch("torn hole", cx, cz, 0.075, rings, mat, dent)


def cavity(cx, cz, stud):
    c.box("cavity back", (0.36, 0.012, 0.36), (cx, 0.106, cz), c.plain("back of far drywall", (0.20, 0.17, 0.14), 0.9))
    lumber = c.plain("stud", (0.36, 0.23, 0.12), 0.8, bump=0.0004, scale=160)
    c.box("stud", (0.038, 0.086, 0.36), (cx + stud, 0.057, cz), lumber)
    shade = c.dark("cavity side", (0.05, 0.045, 0.04))
    for s in (-1, 1):
        c.box("cavity side", (0.004, 0.095, 0.36), (cx + s * 0.18, 0.060, cz), shade)
        c.box("cavity end", (0.36, 0.095, 0.004), (cx, 0.060, cz + s * 0.18), shade)


def towel_bar():
    metal = c.chrome()
    for s in (-1, 1):
        x = s * REACH
        c.lathe("post", [(0, 0.074), (0.0125, 0.074), (0.0145, 0.072), (0.0150, 0.068), (0.0150, 0.044),
                         (0.0140, 0.040), (0.0105, 0.034), (0.0100, 0.020), (0.0115, 0.013), (0.0235, 0.0095),
                         (0.0262, 0.0075), (0.0270, 0.004), (0.0270, 0.0)], metal, (x, 0, BAR_Z),
                (math.radians(90), 0, 0), 96)
    c.lathe("bar", [(0.0082, -REACH), (0.0082, REACH)], metal, (0, -0.056, BAR_Z), (0, math.radians(90), 0), 64)


def tiles():
    glaze = c.plain("wall tile", (0.79, 0.79, 0.77), 0.07, bump=0.00025, scale=9)
    c.box("grout", (0.6, 0.0045, 2.0), (TILE_EDGE - 0.3, -0.00225, 1.0), c.plain("grout", (0.52, 0.50, 0.46), 0.9))
    size, r = 0.152, c.rng(8)
    for i in range(3):
        for j in range(4, 14):
            c.box("tile", (size - 0.0025, 0.0085, size - 0.0025),
                  (TILE_EDGE - size * (i + 0.5), -0.0042 - r.uniform(0, 0.0004), size * (j + 0.5) - 0.02), glaze, 0.0022,
                  rotation=(r.uniform(-0.002, 0.002), 0, r.uniform(-0.002, 0.002)))
    c.box("caulk", (0.004, 0.007, 2.0), (TILE_EDGE + 0.0008, -0.003, 1.0), c.plain("caulk", (0.74, 0.73, 0.69), 0.5), 0.0015)


def toilet_tank(visit):
    china = c.plain("china", (0.80, 0.80, 0.78), 0.06)
    x, top = 0.09, 0.915
    c.box("tank", (0.43, 0.175, 0.36), (x, -0.105, top - 0.22), china, 0.022, 6)
    c.box("tank lid", (0.462, 0.203, 0.036), (x, -0.112, top - 0.018), china, 0.013, 6)
    if visit == "out":  # crumbs of gypsum that fell from the holes
        r, crumb = c.rng(14), c.plain("gypsum crumbs", (0.74, 0.735, 0.71), 0.95)
        for _ in range(46):
            size = r.uniform(0.0010, 0.0042) * r.uniform(0.5, 1)
            c.box("crumb", (size * 1.4, size, size * 0.8), (x + 0.205 - abs(r.gauss(0, 0.055)), -r.uniform(0.025, 0.15),
                  top + size * 0.35), crumb, rotation=(r.uniform(0, 3), r.uniform(0, 3), r.uniform(0, 3)))


def build(visit):
    paint = c.painted_wall("bath paint", PAINT, 0.40)
    c.room(-1.25, 1.35, 2.1, 2.44, paint, c.plain("bath floor", (0.42, 0.40, 0.37), 0.3), back=False)
    holes = [(-REACH, BAR_Z - 0.004, 0.075), (REACH, BAR_Z - 0.002, 0.075)] if visit == "out" else []
    c.wall_with_tiles("bath wall", -1.25, 1.35, 0, 2.44, holes, paint)
    if holes:
        torn = torn_drywall()
        for (cx, cz, _), seed, stud in zip(holes, (31, 77), (-0.045, 0.060)):
            drywall_hole(cx, cz, seed, torn)
            cavity(cx, cz, stud)
    else:
        towel_bar()
    tiles()
    toilet_tank(visit)

    if visit == "in":
        c.daylight((1.30, -1.05, 1.75), (0.7, 0.8), (-1, 0.55, -0.15), 26, c.DAYLIGHT["in"])
        c.daylight((-0.1, -1.0, 2.40), (0.35, 0.35), (0, 0.1, -1), 7, (1.0, 0.86, 0.70))
        c.phone_camera((0.020, -0.99, 1.41), (-0.010, 0, 1.262), roll=-0.7)
    else:
        c.daylight((1.30, -1.05, 1.75), (0.7, 0.8), (-1, 0.55, -0.15), 18, c.DAYLIGHT["out"])
        c.daylight((-0.1, -1.0, 2.40), (0.35, 0.35), (0, 0.1, -1), 7, (1.0, 0.86, 0.70))
        c.phone_camera((-0.015, -0.965, 1.43), (-0.030, 0, 1.268), roll=0.9)
