"""Item 5, living room wall. Move-out: six small nail holes where pictures used to hang."""
import math

import common as c

LOOK = {"in": {"key": 0.82, "balance": (1.02, 1.0, 0.96)},
        "out": {"key": 0.72, "balance": (0.99, 1.0, 1.02)}}
# x, z and size factor of each hole; a hole is about 5 mm with a crumbled ring around it
HOLES = [(-0.235, 1.655, 1.15), (0.015, 1.668, 1.25), (0.262, 1.650, 1.12),
         (-0.110, 1.392, 1.20), (0.142, 1.405, 1.14), (0.395, 1.388, 1.24)]


def nailed_wall():
    n = c.Nodes("wall paint, nail holes")
    pos = n.position()
    x, _, z = n.split(pos)
    jitter = n.math("ADD", n.math("MULTIPLY", n.math("SUBTRACT", n.noise(pos, 330, 3, 0.6), 0.5), 0.0040),
                    n.math("MULTIPLY", n.math("SUBTRACT", n.noise(pos, 120, 1, 0.5), 0.5), 0.0060))
    nearest = None
    for hx, hz, size in HOLES:
        d = n.math("SQRT", n.math("ADD", n.math("POWER", n.math("ABSOLUTE", n.math("SUBTRACT", x, hx)), 2.0),
                                  n.math("POWER", n.math("ABSOLUTE", n.math("SUBTRACT", z, hz)), 2.0)))
        d = n.math("DIVIDE", d, size)
        nearest = d if nearest is None else n.math("MINIMUM", nearest, d)
    rough_d = n.math("ADD", nearest, jitter)
    core_d = n.math("ADD", nearest, n.math("MULTIPLY", jitter, 0.35))
    hole = n.math("SUBTRACT", 1.0, n.smooth(core_d, 0.0019, 0.0024))
    chipped = n.math("SUBTRACT", 1.0, n.smooth(rough_d, 0.0040, 0.0047))
    burr = n.smooth(rough_d, 0.0085, 0.0046)

    tint = n.smooth(n.noise(pos, 1.1, 3, 0.6), 0.3, 0.7)
    base = n.mix(tint, [v * 0.975 for v in c.WALL], c.WALL)
    base = n.mix(chipped, base, (0.60, 0.575, 0.53))
    base = n.mix(hole, base, (0.010, 0.009, 0.008))
    height = c.paint_height(n, pos)
    height = n.math("ADD", height, n.math("MULTIPLY", burr, 0.0007))
    height = n.math("SUBTRACT", height, n.math("MULTIPLY", chipped, 0.0012))
    height = n.math("SUBTRACT", height, n.math("MULTIPLY", hole, 0.0030))
    return n.surface(n.principled(color=base, rough=n.smooth(chipped, 0, 1, 0.58, 0.9), normal=n.bump(height, 1.0)))


def thermostat(x, z):
    """Plain line-voltage dial thermostat, the usual partner of a baseboard heater."""
    body = c.plain("thermostat plastic", (0.76, 0.75, 0.70), 0.35)
    c.rounded_plate("thermostat body", 0.072, 0.118, 0.026, 0.006, (x, 0, z), body, 0.004)
    c.lathe("thermostat dial", [(0, 0.012), (0.0165, 0.012), (0.0185, 0.0105), (0.0195, 0.0)], body,
            (x, -0.026, z - 0.018), (math.radians(90), 0, 0))
    mark = c.dark("dial mark", (0.12, 0.12, 0.12))
    c.box("dial pointer", (0.0016, 0.0006, 0.009), (x, -0.0382, z - 0.0085), mark)
    for i in range(6):
        c.box("vent", (0.040, 0.0006, 0.0014), (x, -0.0261, z + 0.026 + i * 0.0042), mark)


def build(visit):
    wall = c.painted_wall() if visit == "in" else nailed_wall()
    c.room(-0.80, 3.0, 3.4, 2.44, c.painted_wall("other walls"), c.plain("floor", (0.33, 0.21, 0.12), 0.35), back=False)
    c.quad("picture wall", [(-0.80, 0, 0), (3.0, 0, 0), (3.0, 0, 2.44), (-0.80, 0, 2.44)], wall)
    thermostat(0.545, 1.455)
    trim = c.trim_paint()
    # Closet door on the left: casing, a dark reveal line, then the edge of the slab.
    c.moulding("closet casing", c.CASING, 2.10, trim, (-0.538, 0, 0), axis="z")
    c.box("closet jamb", (0.020, 0.008, 2.06), (-0.553, -0.001, 1.03), trim, 0.001)
    c.quad("closet reveal", [(-0.80, -0.0004, 0), (-0.55, -0.0004, 0), (-0.55, -0.0004, 2.06), (-0.80, -0.0004, 2.06)],
           c.dark("reveal"))
    c.box("closet door", (0.230, 0.004, 2.04), (-0.6825, -0.0015, 1.02), c.trim_paint("closet paint", (0.77, 0.76, 0.73)), 0.001)

    if visit == "in":
        c.daylight((-0.76, -0.95, 1.65), (0.8, 1.2), (1, 0.42, -0.1), 34, c.DAYLIGHT["in"])
        c.daylight((1.4, -3.3, 1.5), (1.2, 1.1), (-0.2, 1, 0), 8, c.DAYLIGHT["in"])
        c.phone_camera((0.045, -0.93, 1.515), (0.020, 0, 1.510), roll=-0.8)
    else:
        c.daylight((-0.76, -0.95, 1.65), (0.8, 1.2), (1, 0.42, -0.1), 24, c.DAYLIGHT["out"])
        c.daylight((1.4, -3.3, 1.5), (1.2, 1.1), (-0.2, 1, 0), 6, c.DAYLIGHT["out"])
        c.phone_camera((0.075, -0.90, 1.530), (0.052, 0, 1.520), roll=1.0)
