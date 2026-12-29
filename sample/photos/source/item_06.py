"""Item 6, living room window and blinds. Move-out: three slats snapped off, their stubs still in place."""
import math

import numpy as np

import common as c

LOOK = {"in": {"key": 0.54, "balance": (1.02, 1.0, 0.965), "percentile": 50},
        "out": {"key": 0.49, "balance": (1.0, 1.0, 1.01), "percentile": 50}}
W, Z0, Z1 = 1.24, 0.98, 2.14                    # window opening
SLAT, PITCH, TILT = 0.050, 0.0425, 38           # 2 inch slats, partly closed
LADDERS = (-0.43, 0.0, 0.43)
# slat number (from the top): (start, end) of the piece still hanging, as x positions
SNAPPED = {9: (-W / 2 + 0.012, -0.375), 12: (0.335, W / 2 - 0.012), 15: (-W / 2 + 0.012, -0.300)}


def outdoors(visit):
    """Soft, overexposed view: sky, a low building, trees (green in September, bare with snow in December)."""
    h, w = 420, 560
    zz, xx = np.mgrid[0:1:h * 1j, 0:1:w * 1j]
    top, low = ((0.80, 0.90, 1.0), (1.0, 0.99, 0.96)) if visit == "in" else ((0.86, 0.90, 0.95), (0.95, 0.96, 0.97))
    img = np.array(low) + (np.array(top) - np.array(low)) * zz[..., None]
    building = (zz < 0.44) & (xx > 0.46)
    brick = np.array((0.30, 0.20, 0.16)) * (1 + 0.08 * c.fractal((h, w), 1.0, 2)[..., None])
    img = np.where(building[..., None], brick, img)
    windows = building & ((xx * 9) % 1 > 0.55) & ((zz * 8.2) % 1 > 0.45) & (zz < 0.40)
    img = np.where(windows[..., None], (0.10, 0.12, 0.15), img)
    crown = 0.40 + 0.055 * c.fractal((h, w), 2.4, 4, low=2)
    trees = (zz < crown) & (xx < 0.52)
    leaf = (0.10, 0.17, 0.06) if visit == "in" else (0.30, 0.28, 0.27)
    leaves = np.array(leaf) * (1 + 0.35 * c.fractal((h, w), 1.2, 6)[..., None])
    img = np.where(trees[..., None], np.clip(leaves, 0.02, 1), img)
    ground = np.array((0.17, 0.22, 0.10) if visit == "in" else (0.80, 0.83, 0.88))
    img = np.where((zz < 0.20)[..., None], ground, img)
    soft = np.fft.irfft2(np.fft.rfft2(img, axes=(0, 1)) * np.exp(
        -((np.fft.fftfreq(h)[:, None] * h) ** 2 + (np.fft.rfftfreq(w)[None] * w) ** 2) / 45 ** 2)[..., None],
        s=(h, w), axes=(0, 1))
    return np.clip(soft, 0, 1)


def backdrop(visit, strength):
    n = c.Nodes("outdoors")
    pos = n.position()
    x, _, z = n.split(pos)
    uv = n.combine(n.math("ADD", n.math("DIVIDE", x, 9.0), 0.5), n.math("DIVIDE", n.math("ADD", z, 1.6), 6.8))
    glow = n.add("ShaderNodeEmission", {"Color": n.image(outdoors(visit), uv, "view"), "Strength": strength})
    c.quad("outdoors", [(-4.5, 4.0, -1.6), (4.5, 4.0, -1.6), (4.5, 4.0, 5.2), (-4.5, 4.0, 5.2)],
           n.surface(glow.outputs[0]))


def vinyl():
    """White faux-wood slats that let a little daylight glow through."""
    n = c.Nodes("slat vinyl")
    pos = n.position()
    grain = n.noise(pos, 1.0, 3, 0.6, stretch=(9, 260, 260))
    dust = n.smooth(n.noise(pos, 11, 4, 0.65), 0.45, 0.8)
    colour = n.mix(n.math("MULTIPLY", dust, 0.12), (0.80, 0.79, 0.755), (0.50, 0.47, 0.41))
    front = n.principled(color=colour, rough=0.42, normal=n.bump(grain, 0.00012))
    through = n.add("ShaderNodeBsdfTranslucent", {"Color": (0.78, 0.74, 0.66)}).outputs[0]
    mix = n.add("ShaderNodeMixShader", {0: 0.10})
    n.set(mix, 1, front)
    n.set(mix, 2, through)
    return n.surface(mix.outputs[0])


def slat(x0, x1, z, mat, random, broken=None):
    """Gently crowned slat; broken = 'left' or 'right' gives that end a jagged snap."""
    across, thick = np.linspace(-0.5, 0.5, 15), 0.0028
    a = math.radians(TILT + random.uniform(-1.3, 1.3))
    sag = random.uniform(-0.0012, 0.0012)
    ragged = [random.uniform(-0.007, 0.007) + 0.030 * (v + 0.5) * random.uniform(0.75, 1.1) for v in across]
    verts, faces, count = [], [], len(across)
    for end, x in enumerate((x0, x1)):
        for side in (0.5, -0.5):
            for i, v in enumerate(across):
                crown = 0.0022 * (1 - (2 * v) ** 2)
                y, h = v * SLAT, crown + side * thick
                jag = 0.0
                if broken == ("left", "right")[end]:
                    jag = ragged[i] * (1 if end == 0 else -1)
                verts.append((x + jag, y * math.cos(a) - h * math.sin(a),
                              z + (sag if end else -sag) + y * math.sin(a) + h * math.cos(a)))
    for i in range(count - 1):
        faces.append((i, i + 1, 2 * count + i + 1, 2 * count + i))
        faces.append((count + i, 3 * count + i, 3 * count + i + 1, count + i + 1))
        faces.append((i, count + i, count + i + 1, i + 1))
        faces.append((2 * count + i, 2 * count + i + 1, 3 * count + i + 1, 3 * count + i))
    for i in (0, count - 1):
        faces.append((i, 2 * count + i, 3 * count + i, count + i))
    obj = c.add_mesh("slat", verts, faces, mat, location=(0, 0.045, 0))
    c.fix_normals(obj, smooth_angle=30)


def blinds(visit):
    mat, cord = vinyl(), c.plain("cord", (0.74, 0.72, 0.67), 0.8)
    r = c.rng(3)
    c.box("valance", (W - 0.012, 0.010, 0.068), (0, 0.012, Z1 - 0.036), mat, 0.003)
    c.box("headrail", (W - 0.02, 0.045, 0.040), (0, 0.045, Z1 - 0.024), mat, 0.002)
    top = Z1 - 0.082
    number = int((top - Z0 - 0.03) / PITCH)
    half_y, half_z = SLAT / 2 * math.cos(math.radians(TILT)), SLAT / 2 * math.sin(math.radians(TILT))
    for i in range(1, number + 1):
        z = top - (i - 1) * PITCH
        x0, x1, broken = -W / 2 + 0.012, W / 2 - 0.012, None
        if visit == "out" and i in SNAPPED:
            piece = SNAPPED[i]
            broken = "right" if piece[0] == x0 else "left"
            x0, x1 = piece
        slat(x0, x1, z, mat, r, broken)
        for lx in LADDERS:
            c.tube("rung", [(lx, 0.045 - half_y, z - half_z - 0.002), (lx, 0.045, z - 0.0035),
                            (lx, 0.045 + half_y, z + half_z - 0.002)], 0.0006, cord)
    bottom = top - number * PITCH
    c.box("bottom rail", (W - 0.024, 0.050, 0.016), (0, 0.045, bottom), mat, 0.004)
    for lx in LADDERS:
        for y, z_off in ((0.045 - half_y - 0.001, 0), (0.045 + half_y + 0.001, 0), (0.045, 0)):
            c.tube("ladder cord", [(lx, y, Z1 - 0.05), (lx, y, bottom)], 0.0008, cord)
    c.tube("wand", [(-0.52, 0.004, Z1 - 0.06), (-0.521, 0.002, 1.75), (-0.519, 0.003, 1.48)], 0.0042,
           c.plain("wand", (0.75, 0.75, 0.73), 0.15))
    for k, x in enumerate((0.525, 0.533)):
        c.tube("pull cord", [(x, 0.006, Z1 - 0.06), (x + 0.002, 0.003, 1.7), (x, 0.004, 1.36 - 0.03 * k)], 0.0010, cord)
        c.lathe("tassel", [(0.002, 0), (0.0055, -0.006), (0.0075, -0.030), (0.0, -0.032)], mat,
                (x, 0.004, 1.36 - 0.03 * k), segments=24)


def build(visit):
    paint, trim = c.painted_wall(), c.trim_paint()
    frame = c.plain("vinyl frame", (0.82, 0.82, 0.80), 0.30)
    c.room(-1.7, 1.7, 3.4, 2.44, paint, c.plain("floor", (0.33, 0.22, 0.13), 0.35), back=False)
    for x0, x1, z0, z1 in ((-1.7, -W / 2, 0, 2.44), (W / 2, 1.7, 0, 2.44), (-W / 2, W / 2, 0, Z0), (-W / 2, W / 2, Z1, 2.44)):
        c.quad("window wall", [(x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1)], paint)

    # Return, slider frame with its overlapping middle rail, stool and casing.
    c.box("return left", (0.02, 0.14, Z1 - Z0), (-W / 2 - 0.0095, 0.0715, (Z0 + Z1) / 2), trim)
    c.box("return right", (0.02, 0.14, Z1 - Z0), (W / 2 + 0.0095, 0.0715, (Z0 + Z1) / 2), trim)
    c.box("return top", (W, 0.14, 0.02), (0, 0.0715, Z1 + 0.0095), trim)
    c.box("sill return", (W, 0.16, 0.02), (0, 0.0815, Z0 - 0.0095), trim)
    c.box("stool", (W + 0.17, 0.050, 0.020), (0, -0.022, Z0 - 0.0095), trim, 0.004)
    for x in (-W / 2 + 0.025, W / 2 - 0.025):
        c.box("frame side", (0.05, 0.05, Z1 - Z0), (x, 0.145, (Z0 + Z1) / 2), frame, 0.004)
    for z in (Z0 + 0.031, Z1 - 0.026):
        c.box("frame rail", (W - 0.090, 0.046, 0.06), (0, 0.146, z), frame, 0.004)
    c.box("meeting rail", (0.055, 0.04, Z1 - Z0), (0.02, 0.14, (Z0 + Z1) / 2), frame, 0.004)
    for s in (-1, 1):
        side = c.moulding("casing side", c.CASING, Z1 - Z0 + 0.0015, trim, (s * (W / 2 + 0.002), 0, Z0), axis="z",
                          mitre=(0, 1))
        side.scale.x = s
    c.moulding("casing top", c.CASING, W + 0.003, trim, (-W / 2 - 0.0015, 0, Z1 + 0.002), mitre=(1, 1))
    c.moulding("apron", c.mirrored(c.CASING), W + 0.10, trim, (-W / 2 - 0.05, 0, Z0 - 0.020))
    blinds(visit)

    if visit == "in":
        backdrop(visit, 9.0)
        c.daylight((1.0, -3.2, 1.5), (1.3, 1.2), (-0.25, 1, 0), 40, c.DAYLIGHT["in"])
        c.phone_camera((0.14, -1.42, 1.53), (0.030, 0, 1.545), roll=0.6)
    else:
        backdrop(visit, 6.5)
        c.daylight((1.0, -3.2, 1.5), (1.3, 1.2), (-0.25, 1, 0), 29, c.DAYLIGHT["out"])
        c.phone_camera((0.175, -1.39, 1.555), (0.045, 0, 1.560), roll=-0.8)
