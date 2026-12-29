"""Render one sample picture of a made-up apartment. These are 3D renders, not photographs.

blender -b --factory-startup -P render.py -- --item 4 --visit out --work /tmp/work --out ..

Items: 2, 4, 5, 6, 17 and 20 have a move-in and a move-out picture; 16 has a move-out picture only.
Options: --scale 0.5 (test size), --samples 64, --develop-only (reuse the linear render in --work).
Made with Blender 5.2, everything procedural. About two minutes a picture on a laptop GPU.
"""
import argparse
import importlib
import os
import sys
import time

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import develop  # noqa: E402


def options():
    p = argparse.ArgumentParser()
    p.add_argument("--item", type=int, required=True)
    p.add_argument("--visit", choices=("in", "out"), required=True)
    p.add_argument("--work", required=True, help="folder for the temporary linear render")
    p.add_argument("--out", required=True, help="folder for the JPEG")
    p.add_argument("--scale", type=float, default=1.0)
    p.add_argument("--samples", type=int, default=128)
    p.add_argument("--develop-only", action="store_true")
    return p.parse_args(sys.argv[sys.argv.index("--") + 1:])


def use_gpu(scene):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        found = [d for d in prefs.devices if d.type == kind]
        if found:
            for device in prefs.devices:
                device.use = device.type == kind
            scene.cycles.device = "GPU"
            return kind
    return "CPU"


def main():
    opt = options()
    name = f"item-{opt.item:02d}-move-{opt.visit}"
    linear = os.path.join(opt.work, name + ".exr")
    scene_module = importlib.import_module(f"item_{opt.item:02d}")

    if not opt.develop_only:
        for data in (bpy.data.objects, bpy.data.meshes, bpy.data.lights, bpy.data.cameras):
            for block in list(data):
                data.remove(block)
        scene = bpy.context.scene
        scene.render.engine = "CYCLES"
        device = use_gpu(scene)
        scene.render.resolution_x, scene.render.resolution_y = 1600, 1200
        scene.render.resolution_percentage = round(opt.scale * 100)
        scene.cycles.samples = opt.samples
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.adaptive_threshold = 0.02
        scene.cycles.use_denoising = True
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
        scene.cycles.max_bounces = 10
        scene.cycles.diffuse_bounces = 6
        scene.cycles.sample_clamp_indirect = 8.0
        scene.cycles.caustics_reflective = False
        scene.cycles.caustics_refractive = False
        scene.cycles.seed = opt.item * 10 + (opt.visit == "out")
        scene.world = bpy.data.worlds.new("world")
        scene.world.color = (0, 0, 0)
        scene_module.build(opt.visit)
        scene.render.image_settings.file_format = "OPEN_EXR"
        scene.render.image_settings.color_depth = "16"
        scene.render.filepath = linear
        start = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {name} on {device} in {time.time() - start:.0f} s")

    os.makedirs(opt.out, exist_ok=True)
    look = getattr(scene_module, "LOOK", {}).get(opt.visit, {})
    develop.develop(linear, os.path.join(opt.out, name + ".jpg"), seed=opt.item * 7 + (opt.visit == "out"), **look)


main()
