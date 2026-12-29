"""Item 16, bathroom sink. Move-out only: one 1 cm chip on the front edge of the rim."""
import math

import numpy as np

import common as c

LOOK = {"out": {"key": 0.60, "awb": 0.35, "balance": (0.99, 1.0, 1.02)}}
TOP = 0.830                         # counter height
CENTRE, AXES = (0.0, -0.305), (0.252, 0.200)
CHIP_ANGLE, CHIP_INSET = math.radians(-66), 0.0085   # place on the rim, distance in from its outer edge
# distance in from the outer edge, height above the counter
PROFILE = [(0.0, 0.0), (0.0002, 0.0045), (0.0018, 0.0090), (0.0050, 0.0122), (0.0100, 0.0138), (0.0170, 0.0142),
           (0.0240, 0.0136), (0.0300, 0.0112), (0.0345, 0.0065), (0.0375, -0.0010), (0.0410, -0.0160),
           (0.0500, -0.0480), (0.0640, -0.0800), (0.0850, -0.1070), (0.1130, -0.1260), (0.1450, -0.1360),
           (0.1790, -0.1410)]


def smooth_profile():
    """Catmull-Rom through PROFILE, with extra points where the chip sits."""
    pts = np.array(PROFILE)
    ext = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    out = []
    for i in range(1, len(ext) - 2):
        steps = 34 if pts[i - 1][0] < 0.018 else 8
        for t in np.linspace(0, 1, steps, endpoint=False):
            p0, p1, p2, p3 = ext[i - 1:i + 3]
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2
                              + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return np.array(out + [pts[-1]])


def sink(mat):
    profile = smooth_profile()
    coarse = np.linspace(-math.pi, math.pi, 260, endpoint=False)
    fine = CHIP_ANGLE + np.linspace(-0.040, 0.040, 110)
    angles = np.array(sorted(set(np.round(np.concatenate([coarse, fine]), 6))))
    inset, height = profile[:, 0][:, None], profile[:, 1][:, None]
    ca, sa = np.cos(angles)[None], np.sin(angles)[None]
    # The rim is oval, the drain is round: ease from one to the other on the way down.
    ease = c.smoothstep(inset, 0.04, 0.179)
    x = (AXES[0] - inset * (1 + ease * 0.290)) * ca
    y = (AXES[1] - inset) * sa
    z = np.broadcast_to(height, x.shape).copy()

    # Rim normal in the profile plane, used to push the chip into the china.
    di, dh = np.gradient(profile[:, 0]), np.gradient(profile[:, 1])
    length = np.hypot(di, dh) + 1e-12
    out_n, up_n = (dh / length)[:, None], (di / length)[:, None]
    speed = math.hypot(AXES[0] * math.sin(CHIP_ANGLE), AXES[1] * math.cos(CHIP_ANGLE))
    walk = np.concatenate([[0], np.cumsum(np.hypot(np.diff(profile[:, 0]), np.diff(profile[:, 1])))])
    v = (walk - np.interp(CHIP_INSET, profile[:, 0], walk))[:, None]
    u = (angles[None] - CHIP_ANGLE) * speed
    phi = np.arctan2(v, u)
    # Shell-shaped flake: 10 mm along the rim, about 7 mm across.
    edge = 1 / np.sqrt((np.cos(phi) / 0.0050) ** 2 + (np.sin(phi) / 0.0035) ** 2)
    edge = edge * (1 + c.wobble(phi, {2: 0.05, 3: 0.09, 5: 0.06, 8: 0.05, 13: 0.03}, 18))
    q = np.hypot(u, v) / edge
    inside = q < 1
    ripple = 0.00012 * np.sin(q * 16 + 2 * np.sin(phi))
    depth = np.where(inside, 0.00055 + 0.0019 * (1 - q ** 2) + ripple, 0)
    x -= depth * out_n * ca
    y -= depth * out_n * sa
    z -= depth * up_n
    zone = np.where(inside, 1.0, 0.0)

    rows, cols = x.shape
    verts = np.stack([x + CENTRE[0], y + CENTRE[1], z + TOP], -1).reshape(-1, 3)
    faces = [(r * cols + k, r * cols + (k + 1) % cols, (r + 1) * cols + (k + 1) % cols, (r + 1) * cols + k)
             for r in range(rows - 1) for k in range(cols)]
    c.add_mesh("sink", verts, faces, mat, smooth=True, attributes={"zone": zone.ravel()})


def china():
    n = c.Nodes("china")
    pos = n.position()
    chip = n.smooth(n.attribute("zone"), 0.25, 0.75)
    grit = n.noise(pos, 900, 4, 0.7)
    body = n.mix(grit, (0.120, 0.100, 0.080), (0.330, 0.285, 0.230))
    film = n.math("MULTIPLY", n.smooth(n.noise(pos, 26, 5, 0.65), 0.5, 0.8), 0.06)
    glaze = n.mix(film, (0.80, 0.80, 0.78), (0.58, 0.56, 0.50))
    height = n.math("MULTIPLY", n.math("MULTIPLY", grit, chip), 0.0005)
    return n.surface(n.principled(color=n.mix(chip, glaze, body), rough=n.smooth(chip, 0, 1, 0.055, 0.85),
                                  normal=n.bump(height, 1.0)))


def laminate_counter():
    n = c.Nodes("counter laminate")
    pos = n.position()
    speck = n.noise(pos, 420, 3, 0.7)
    patch = n.noise(pos, 38, 4, 0.6)
    base = n.ramp(speck, [(0.30, (0.170, 0.140, 0.110)), (0.43, (0.420, 0.370, 0.305)),
                          (0.57, (0.520, 0.470, 0.400)), (0.70, (0.690, 0.650, 0.580))])
    base = n.mix(n.math("MULTIPLY", n.smooth(patch, 0.35, 0.7), 0.35), base, (0.36, 0.305, 0.24))
    return n.surface(n.principled(color=base, rough=n.smooth(patch, 0.3, 0.7, 0.24, 0.32),
                                  normal=n.bump(n.noise(pos, 700, 2, 0.5), 0.00006)))


def faucet():
    metal = c.chrome()
    y = -0.062
    c.box("faucet base", (0.158, 0.052, 0.018), (0, y, TOP + 0.009), metal, 0.0085, 6)
    c.lathe("faucet body", [(0.0235, 0.0), (0.0230, 0.030), (0.0215, 0.052), (0.0205, 0.056), (0.0, 0.058)], metal,
            (0, y, TOP + 0.016), segments=96)
    c.tube("spout", [(0, y, TOP + 0.045), (0, y - 0.030, TOP + 0.066), (0, y - 0.075, TOP + 0.083),
                     (0, y - 0.112, TOP + 0.080), (0, y - 0.124, TOP + 0.058)], 0.0115, metal,
           radii=[1.35, 1.2, 1.05, 1.0, 1.0])
    c.lathe("lever cap", [(0.0205, 0.0), (0.0210, 0.006), (0.0185, 0.018), (0.0110, 0.024), (0, 0.0255)], metal,
            (0, y, TOP + 0.0755), segments=96)
    c.tube("lever", [(0, y, TOP + 0.090), (0, y + 0.004, TOP + 0.108), (0, y - 0.010, TOP + 0.128),
                     (0, y - 0.040, TOP + 0.142)], 0.0052, metal, radii=[1.3, 1.1, 1.0, 1.15])
    drain = (CENTRE[0], CENTRE[1], TOP - 0.1412)
    c.lathe("drain flange", [(0.0225, -0.004), (0.0235, 0.0022), (0.0285, 0.0030), (0.0310, 0.0012), (0.0312, -0.001)],
            metal, drain, segments=96)
    c.lathe("stopper", [(0, 0.0062), (0.0120, 0.0056), (0.0180, 0.0036), (0.0190, 0.0010), (0.0170, -0.003)], metal, drain)
    c.lathe("drain shadow", [(0, -0.003), (0.0235, -0.003)], c.dark(), drain)


def build(visit):
    paint = c.painted_wall("bath paint", (0.575, 0.590, 0.580), 0.42)
    c.room(-0.95, 1.35, 2.2, 2.44, paint, c.plain("bath floor", (0.42, 0.40, 0.37), 0.3))
    counter = laminate_counter()
    # Counter with an oval opening so the bowl can sit below it.
    count, x0, x1, y0, y1 = 256, -0.62, 0.62, -0.555, 0.0
    verts, faces = [], []
    for k in range(count):
        a = 2 * math.pi * k / count
        dx, dy = math.cos(a), math.sin(a)
        reach = min((x1 if dx > 0 else x0) / dx if abs(dx) > 1e-9 else 9,
                    ((y1 - CENTRE[1]) if dy > 0 else (y0 - CENTRE[1])) / dy if abs(dy) > 1e-9 else 9)
        verts += [((AXES[0] - 0.012) * dx, CENTRE[1] + (AXES[1] - 0.012) * dy, TOP),
                  (reach * dx, CENTRE[1] + reach * dy, TOP)]
    for k in range(count):
        j = (k + 1) % count
        faces.append((2 * k, 2 * k + 1, 2 * j + 1, 2 * j))
    c.add_mesh("counter top", verts, faces, counter)
    for sx in (-1, 1):       # fill the corners the fan above cuts off
        for cy in (y0, y1):
            corner = [(sx * 0.62, cy), (sx * 0.38, cy), (sx * 0.62, CENTRE[1] + (cy - CENTRE[1]) * 0.4)]
            c.add_mesh("counter corner", [(x, y, TOP - 0.0002) for x, y in corner], [(0, 1, 2)], counter)
    c.lathe("counter nose", [(0.016, -0.62), (0.016, 0.62)], counter, (0, y0, TOP - 0.016), (0, math.radians(90), 0))
    c.box("backsplash", (1.24, 0.018, 0.095), (0, -0.009, TOP + 0.0475), counter, 0.005)
    c.tube("caulk", [(-0.62, -0.0195, TOP + 0.0005), (0, -0.0195, TOP + 0.0005), (0.62, -0.0195, TOP + 0.0005)], 0.0028,
           c.plain("caulk", (0.72, 0.71, 0.67), 0.5))
    c.box("vanity carcass", (1.20, 0.018, 0.78), (0, -0.505, 0.40), c.dark("carcass", (0.10, 0.09, 0.08)))
    white = c.trim_paint("vanity", (0.66, 0.65, 0.62))
    for x in (-0.30, 0.30):
        c.box("vanity door", (0.594, 0.018, 0.735), (x, -0.525, 0.412), white, 0.0025)
    sink(china())
    c.lathe("sink caulk", [(1.0, 0.0), (1.004, 0.0012), (1.010, 0.0)], c.plain("rim caulk", (0.70, 0.69, 0.64), 0.6),
            (CENTRE[0], CENTRE[1], TOP), segments=160, squash=AXES)
    faucet()
    c.daylight((1.30, -0.75, 1.75), (0.7, 0.8), (-1, 0.25, -0.55), 20, c.DAYLIGHT["out"])
    c.daylight((0, -0.25, 2.05), (0.60, 0.10), (0, -0.5, -1), 5, (1.0, 0.87, 0.72))
    c.phone_camera((0.165, -0.745, 1.165), (0.055, -0.385, 0.815), roll=-1.2, focus=0.45)
