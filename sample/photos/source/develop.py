"""Turn a linear render into something close to an ordinary phone picture: exposure, tone, grain, JPEG."""
import bpy
import numpy as np

LUMA = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def blur(array, sigma):
    radius = max(1, int(3 * sigma + 0.5))
    x = np.arange(-radius, radius + 1)
    kernel = np.exp(-x ** 2 / (2 * sigma ** 2))
    kernel /= kernel.sum()
    for axis in (0, 1):
        pad = [(0, 0)] * array.ndim
        pad[axis] = (radius, radius)
        padded = np.pad(array, pad, mode="edge")
        array = sum(k * np.take(padded, np.arange(i, i + array.shape[axis]), axis=axis)
                    for i, k in enumerate(kernel))
    return array


def film(x):
    """Filmic curve (Hable) with white at 6x middle exposure: soft highlights, open shadows."""
    def f(v):
        return (v * (0.22 * v + 0.03) + 0.002) / (v * (0.22 * v + 0.30) + 0.06) - 0.002 / 0.06
    return np.clip(f(x * 1.9) / f(6.0 * 1.9), 0, 1)


def develop(source, target, seed=0, key=0.40, awb=0.75, balance=(1.0, 1.0, 1.0), grain=0.0065,
            contrast=0.42, saturation=1.12, vignette=0.12, percentile=50, quality=85):
    image = bpy.data.images.load(source)
    image.colorspace_settings.name = "Non-Color"
    w, h = image.size
    pixels = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgb = np.maximum(pixels.reshape(h, w, 4)[..., :3], 0)

    # Auto exposure like a phone meter: centre-weighted, on a middle percentile of brightness.
    luma = rgb @ LUMA
    centre = luma[h // 6: -h // 6, w // 6: -w // 6]
    rgb = rgb * (key / max(np.percentile(centre, percentile), 1e-6))

    # Auto white balance pulls the average most of the way to neutral, then each visit keeps its own tint.
    mean = np.clip(rgb, 0, 2).mean(axis=(0, 1))
    rgb = rgb * (mean.mean() / mean) ** awb * np.array(balance, dtype=np.float32)

    yy, xx = np.mgrid[-1:1:h * 1j, -1:1:w * 1j].astype(np.float32)
    rgb = rgb * (1 - vignette * ((xx ** 2 + (0.75 * yy) ** 2) / 1.5625) ** 1.3)[..., None]
    rgb = rgb + 0.035 * blur(np.minimum(rgb, 4.0), 0.012 * w)  # lens glare around bright areas

    rgb = film(rgb)
    rgb = np.where(rgb <= 0.0031308, 12.92 * rgb, 1.055 * np.maximum(rgb, 1e-6) ** (1 / 2.4) - 0.055)
    rgb = rgb + contrast * (rgb - 0.5) * (1 - np.abs(2 * rgb - 1))
    grey = (rgb @ LUMA)[..., None]
    rgb = grey + (rgb - grey) * saturation

    # Sensor grain, stronger in the shadows, then the light sharpening every phone applies.
    rng = np.random.default_rng(seed)
    scale = w / 1600
    fine = blur(rng.standard_normal((h, w, 1)).astype(np.float32), 0.65) * 2.2
    colour = blur(rng.standard_normal((h, w, 3)).astype(np.float32), 1.6) * 4.0
    rgb = rgb + (fine + 0.35 * colour) * grain * (1.35 - 0.8 * grey) * min(1, scale + 0.3)
    rgb = np.clip(rgb + 0.35 * (rgb - blur(rgb, 1.0)), 0, 1)

    result = bpy.data.images.new("developed", w, h, alpha=False)
    out = np.ones((h, w, 4), dtype=np.float32)
    out[..., :3] = rgb
    result.pixels.foreach_set(out.ravel())
    result.file_format = "JPEG"
    result.save(filepath=target, quality=quality)
    print("SAVED", target)
