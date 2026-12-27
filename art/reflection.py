"""Workshop radiance probe in the aurora engine's bay, in Blender coordinates."""
import math
import os

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector


def workshop_probe(work):
    # The shell, roof, garland and lamps share a BVH. Don't bake a player,
    # machine or any moving parts into its own reflection.
    vertex, faces, lights = [], [], []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        start = len(vertex)
        vertex.extend(tuple(v.co) for v in obj.data.vertices)
        faces.extend(tuple(start + i for i in p.vertices) for p in obj.data.polygons)
        lamp = obj.name in ("CabinLights", "DeckLights", "LanternGlass", "GarlandLights")
        lights.extend([lamp] * len(obj.data.polygons))
    tree = BVHTree.FromPolygons(vertex, faces)
    eye = Vector((7.3, 6.16, 2.22))
    lamps = [Vector((x, 4.231, 3.49)) for x in (-1.426, 1.989, 6.197, 10.46, 13.41)]
    # Light groups let the actual in-game weather and shift drive exposure.
    # The three channels carry warm fixtures, the snow and open sky.
    h = 192
    panorama = np.zeros((h, h * 2, 3))
    for j in range(h):
        el = math.pi * (.5 - (j + .5) / h)
        y, r = math.sin(el), math.cos(el)
        for i in range(h * 2):
            phi = math.pi * ((i + .5) / h - 1)
            ray = Vector((math.sin(phi) * r, -math.cos(phi) * r, y))
            p, n, face, distance = tree.ray_cast(eye, ray)
            if p is None:
                if y < 0:
                    panorama[j, i, 1] = 1.36
                else:
                    panorama[j, i, 2] = 1.05 + 1.17 * math.exp(-8 * y)
            elif lights[face]:
                panorama[j, i, 0] = 14.
            else:
                # Diffuse timber, with a little cool ambient fill. These
                # low frequencies only need the first bounce.
                warm = .063
                for lamp in lamps:
                    delta = lamp - p
                    warm += 1.17 * abs(n.dot(delta.normalized())) / (.48 + delta.length_squared)
                panorama[j, i] = (warm, .04, .031)
    # A lat-long atlas holds three GGX convolutions. Leave the horizontal
    # seam periodic. The runtime clamps vertical coordinates within a level.
    filtered = [prefilter(panorama, roughness) for roughness in (.26, .47, .68)]
    # Square root encoding preserves the darker roof while keeping the HDR
    # cores of lanterns. Pack the result into a lossless WebP in pack.mjs.
    scale = (8., 1.5, 2.5)
    data = np.sqrt(np.clip(np.vstack(filtered) / scale, 0, 1))
    np.rint(data * 255).astype(np.uint8).tofile(os.path.join(work, "workshop.rgb"))


def prefilter(panorama, roughness):
    """Integrate the GGX lobe over every visible texel with N = V.

    Small bright bulbs produce noise when sampled sparsely at high roughness.
    At a fixed output latitude, rotating the lobe simply shifts its weights
    along each row. Periodic convolution gives every longitude in one pass.
    """
    rows, cols, channels = panorama.shape
    h = 64
    stride = rows // h
    assert rows == stride * h and cols == 2 * rows and stride % 2 == 1
    radiance = np.fft.rfft(panorama, axis=1)
    latitude = np.pi * (.5 - (np.arange(rows)[:, None] + .5) / rows)
    cos_delta = np.cos(2 * np.pi * np.arange(cols) / cols)
    area = np.cos(latitude)
    out = np.zeros((h, h * 2, channels))
    for j in range(h):
        angle = np.pi * (.5 - (j + .5) / h)
        nl = np.sin(angle) * np.sin(latitude) + np.cos(angle) * area * cos_delta
        # The half-vector distribution times N.H maps to D/4 in incoming
        # directions. Constant factors disappear on normalization.
        nh2 = (1 + nl) / 2
        kernel = area * np.maximum(nl, 0.) / (1 + (roughness**4 - 1) * nh2)**2
        weights = np.fft.rfft(kernel / kernel.sum(), axis=1)
        row = np.fft.irfft(np.sum(radiance * weights[:, :, None], axis=0), axis=0)
        out[j] = row[stride // 2::stride]
    return out
