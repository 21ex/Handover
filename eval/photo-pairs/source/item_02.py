"""Item 2, entrance wall with coat hooks. Move-out: four small scuffs under the hooks."""
import math

import numpy as np

import common as c

LOOK = {"in": {"key": 0.68, "balance": (1.02, 1.0, 0.97)},
        "out": {"key": 0.60, "balance": (0.99, 1.0, 1.02)}}
PATCH = (-0.45, 1.20, 0.80, 0.40)  # x0, z0, width, height of the area that carries the scuffs
# centre x, centre z, length, thickness, angle, strength
SCUFFS = [(-0.235, 1.452, 0.055, 0.011, 14, 0.85), (-0.120, 1.395, 0.034, 0.008, -32, 0.70),
          (0.045, 1.437, 0.046, 0.013, 68, 0.60), (0.150, 1.375, 0.062, 0.009, 6, 0.90)]


def scuff_map(ppm=2400):
    """Rubbed-on dark marks: a bundle of thin streaks that skip over the roller texture."""
    x0, z0, width, height = PATCH
    h, w = int(height * ppm), int(width * ppm)
    zz, xx = np.mgrid[0:h, 0:w] / ppm
    total = np.zeros((h, w))
    field = c.fractal((1024, 1024), 1.3, 5, low=8, high=260)
    for i, (cx, cz, length, thick, angle, strength) in enumerate(SCUFFS):
        a = math.radians(angle)
        dx, dz = xx - (cx - x0), zz - (cz - z0)
        u, v = dx * math.cos(a) + dz * math.sin(a), -dx * math.sin(a) + dz * math.cos(a)
        v = v - 5.0 * u ** 2 * (1 if i % 2 else -1)  # slight arc, the way a bag swings
        rng = np.random.default_rng(40 + i)
        # Paint texture makes a rub skip, and the skips are drawn out along the direction of the rub.
        skip = field[(v * 9000).astype(int) % 1024, (u * 1500 + 200 * i).astype(int) % 1024]
        mark = np.zeros_like(total)
        for _ in range(12):
            offset, start = rng.uniform(-0.5, 0.5) * thick, rng.uniform(-0.5, -0.1) * length
            run, fat = rng.uniform(0.35, 0.95) * length, rng.uniform(0.0006, 0.0022)
            along = c.smoothstep(u, start, start + 0.12 * run) * (1 - c.smoothstep(u, start + 0.55 * run, start + run))
            mark += rng.uniform(0.35, 1.0) * along * np.exp(-((v - offset) / fat) ** 2)
        smear = 0.50 * np.exp(-(u / (0.42 * length)) ** 4 - (v / (0.55 * thick)) ** 2)
        rubbed = np.clip(mark, 0, 1) * c.smoothstep(skip, -1.8, 0.4) + smear * c.smoothstep(skip, -1.6, 1.4)
        total = np.maximum(total, strength * np.clip(rubbed, 0, 1))
    return total


def scuffed_wall():
    n = c.Nodes("wall paint, scuffed")
    pos = n.position()
    mark = n.image(scuff_map(), c.wall_uv(n, *PATCH), "scuffs")
    tint = n.smooth(n.noise(pos, 1.1, 3, 0.6), 0.3, 0.7)
    base = n.mix(tint, [v * 0.975 for v in c.WALL], c.WALL)
    base = n.mix(n.math("MULTIPLY", mark, 0.88), base, (0.055, 0.050, 0.046))
    return n.surface(n.principled(color=base, rough=n.smooth(mark, 0, 1, 0.58, 0.40),
                                  normal=n.bump(c.paint_height(n, pos), 1.0)))


def coat_hook(x, z, metal):
    y = -0.018
    c.rounded_plate("hook plate", 0.022, 0.066, 0.0035, 0.0105, (x, y, z), metal, 0.0012)
    top = [(x, y - 0.002, z + 0.004), (x, y - 0.020, z + 0.000), (x, y - 0.045, z + 0.004),
           (x, y - 0.060, z + 0.022), (x, y - 0.066, z + 0.048)]
    low = [(x, y - 0.002, z - 0.012), (x, y - 0.014, z - 0.026), (x, y - 0.028, z - 0.031),
           (x, y - 0.037, z - 0.022), (x, y - 0.039, z - 0.010)]
    for path, r in ((top, 0.0042), (low, 0.0038)):
        c.tube("hook arm", path, r, metal, radii=[1.5, 1.15, 1, 0.95, 0.9])
        bulb = [(0.0072 * math.sin(math.radians(a)), 0.0072 * math.cos(math.radians(a))) for a in range(0, 181, 15)]
        c.lathe("hook tip", bulb, metal, path[-1], segments=32)
    for dz in (0.024, -0.024):
        c.lathe("hook screw", [(0, 0.0014), (0.0022, 0.0011), (0.0032, 0)], metal, (x, y - 0.0035, z + dz),
                (math.radians(90), 0, 0), 24)


def build(visit):
    wall = c.painted_wall() if visit == "in" else scuffed_wall()
    trim = c.trim_paint()
    c.room(-1.05, 1.9, 2.6, 2.44, c.painted_wall("other walls"), c.plain("entry tile", (0.36, 0.33, 0.29), 0.35),
           back=False)
    c.quad("hook wall", [(-1.05, 0, 0), (1.9, 0, 0), (1.9, 0, 2.44), (-1.05, 0, 2.44)], wall)

    c.box("hook rail", (0.70, 0.018, 0.092), (-0.06, -0.009, 1.605), trim, 0.003)
    metal = c.nickel()
    for i in range(5):
        coat_hook(-0.06 + (i - 2) * 0.145, 1.605, metal)

    c.rocker_switch(0.545, 1.165, gangs=2)
    c.moulding("door casing", c.CASING, 2.07, trim, (0.762, 0, 0), axis="z").scale.x = -1
    c.box("door jamb", (0.11, 0.02, 2.06), (0.815, 0.004, 1.03), trim, 0.002)
    c.box("entrance door", (0.9, 0.04, 2.04), (1.33, 0.0185, 1.02), c.trim_paint("door paint", (0.74, 0.73, 0.70)), 0.002)
    c.quad("door gap", [(0.868, -0.0005, 0), (0.884, -0.0005, 0), (0.884, -0.0005, 2.06), (0.868, -0.0005, 2.06)],
           c.dark("door gap"))
    c.moulding("baseboard", c.BASEBOARD, 1.75, trim, (-1.05, 0, 0))

    # Light spills in from the living room on the left, plus a weak ceiling light behind the phone.
    if visit == "in":
        c.daylight((-1.00, -0.95, 1.85), (0.55, 0.9), (1.0, 0.55, -0.22), 30, c.DAYLIGHT["in"])
        c.daylight((0.6, -1.5, 2.40), (0.30, 0.30), (0, 0.15, -1), 5, (1.0, 0.83, 0.64))
        c.phone_camera((0.05, -1.17, 1.50), (0.075, 0, 1.445), roll=0.7)
    else:
        c.daylight((-1.00, -0.95, 1.80), (0.65, 1.0), (1.0, 0.60, -0.18), 22, c.DAYLIGHT["out"])
        c.daylight((0.6, -1.5, 2.40), (0.30, 0.30), (0, 0.15, -1), 6, (1.0, 0.83, 0.64))
        c.phone_camera((0.105, -1.13, 1.48), (0.110, 0, 1.430), roll=-0.9)
