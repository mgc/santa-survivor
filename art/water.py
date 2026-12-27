"""Project the sides of the bridge and each inscription into the water atlas.

These are local, parallel projections. The moving camera computes the hit on
each plane. Store lighting, luminous inlay and coverage separately so the
weather and colour of the carving can still change.
"""
import os

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def elevation(name, width, height, span, bottom, top, side=1, mask=False):
    mesh = bpy.data.objects[name].data
    bvh = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices for p in mesh.polygons])
    light = Vector((-.52, -.47 * side, .71)).normalized()
    if not mask:
        colors = mesh.color_attributes["Paint"]
        grey = np.empty((len(colors.data), 4), dtype=np.float32)
        colors.data.foreach_get("color", grey.ravel())
        grey = grey @ np.array([.213, .715, .072, 0.])
        tone = [sum(grey[i] for i in p.vertices) / len(p.vertices) for p in mesh.polygons]
    image = np.zeros((height, width, 3))
    ray = Vector((0, side, 0))
    # Four sub-texel samples retain the tips of the icicles and the narrow
    # nine-centimetre mark just above the diamond on the centre stone.
    for j in range(2 * height):
        y = bottom + (top - bottom) * (j + .5) / (2 * height)
        for i in range(2 * width):
            x = span * ((i + .5) / (2 * width) - .5)
            p, n, face, d = bvh.ray_cast(Vector((x, -8 * side, y)), ray)
            if p is None:
                continue
            px = image[j // 2, i // 2]
            if mask:
                px[1] += .25
            else:
                gain = .53 + .48 * abs(n.dot(light))
                px[0] += .25 * min(1., (tone[face] * gain)**.5)
                px[2] += .25
    return image


def blur(image, radius):
    # Extend the glow from the actual outline of each inlay.
    f = np.arange(-3 * radius, 3 * radius + 1) / radius
    w = np.exp(-.5 * f**2)
    for axis in (0, 1):
        image = np.apply_along_axis(np.convolve, axis, image, w / w.sum(), "same")
    return image


def riverbed():
    # A single non-repeating patch of shingle. Scatter, tilt and shade each
    # stone separately. Leave dark silt in the gaps between their bevels.
    rng = np.random.default_rng(230)
    y, x = np.mgrid[0:192, 0:128]
    x = (x + .5) / 7.3
    y = (y + .5) / 5.6
    first = np.full(x.shape, np.inf)
    second = first.copy()
    value = np.zeros_like(first)
    for j in range(-1, 36):
        for i in range(-1, 19):
            u, v = rng.uniform(-.48, .48, 2)
            dx, dy = x - i - u, y - j - v
            d = dx * dx + dy * dy
            second = np.minimum(second, np.maximum(first, d))
            value = np.where(d < first, rng.uniform(.16, .94) - .37 * dx - .21 * dy, value)
            first = np.minimum(first, d)
    lip = np.sqrt(second) - np.sqrt(first)
    pebble = np.clip(4.2 * lip, 0., 1.)
    return np.stack([value * (.41 + .59 * pebble), pebble, rng.random(x.shape)], axis=-1)


def water_atlas(work):
    atlas = np.zeros((384, 512, 3))
    frame = (128, 192, 2.4, -.36, 3.)
    stone = elevation("Menhir", *frame)
    for i in range(3):
        panel = atlas[:192, 128 * i:128 * (i + 1)]
        panel[:] = stone
        glyph = elevation("RuneInlay" + str(i), *frame, mask=True)[:, :, 1]
        panel[:, :, 1] = .58 * glyph + .59 * blur(glyph, 3) + .73 * blur(glyph, 11)
    atlas[:192, 384:] = riverbed()
    for j, side in enumerate((1, -1)):
        atlas[192 + 96*j:288 + 96*j] = elevation("HollowBridge", 512, 96, 12., -1., 2.36, side)
    np.rint(np.clip(atlas, 0., 1.) * 255).astype(np.uint8).tofile(os.path.join(work, "banks.rgb"))
