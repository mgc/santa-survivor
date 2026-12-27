"""Needle sprays, winter skylight and normals shared by the valley and delivery trees."""

from craft import V, sin, cos, sqrt, shade
from mathutils.bvhtree import BVHTree


# Use two independent sprays in a single material. Tilt each shoot about
# its own axis so the needles are visible above and under a bough.
def sprig(M, start, tip, width, roll, tint, rng):
    axis = (V(tip) - V(start)).normalized()
    right = V((axis.z, 0.0, -axis.x)).normalized()
    up = axis.cross(right)
    across = width * (right * cos(roll) + up * sin(roll))
    tile = 0 if rng.random() < 0.49 else 1
    flip = rng.choice([-1, 1])
    k = len(M.v)
    for t, center in enumerate([start, tip]):
        for side in (-1, 1):
            pos = V(center) + across * side * (0.72 + 0.28 * t)
            u = (0.5 + 0.49 * side * flip + tile) * 0.5
            idx = M.pt(pos, shade(tint, 0.81 + 0.68 * t))
            M.sprigs[idx] = (u, 1.0 - t)
    M.face((k, k + 2, k + 1))
    M.face((k + 2, k + 3, k + 1))
    # The sun sees the tapered area of this spray. The tip is open
    # between the needles, so end the wedge just inside it.
    foot = V(start).lerp(V(tip), 0.18)
    k = len(M.shadow.v)
    for v in (foot - across * 0.53, foot + across * 0.53, V(start).lerp(V(tip), 0.88)):
        M.shadow.pt(v, tint)
    M.shadow.face((k, k + 1, k + 2))


def canopy_bvh(M):
    # Sprays are mostly air. Trace the tapered cores, reserving the full
    # silhouettes for solid wood and snow.
    solid = [f for f in M.f if f[0] not in M.sprigs]
    casts = [tuple(i + len(M.v) for i in f) for f in M.shadow.f]
    return BVHTree.FromPolygons(M.v + M.shadow.v, solid + casts)


def sky_light(M):
    # Integrate cosine-weighted visibility of the sky into the vertex paint.
    # Test the assembled crown so an upper tier shades the one below. The
    # canopy moves as a unit, so this lighting follows every instance.
    tree = canopy_bvh(M)
    samples = 48
    rays = []
    for i in range(samples):
        u = (i + 0.5) / samples
        a = i * 2.39996323
        rays.append(V((sqrt(u) * cos(a), sqrt(u) * sin(a), sqrt(1 - u))))
    for i, p in enumerate(M.v):
        pos = V(p)
        blocked = 0
        for ray in rays:
            d = tree.ray_cast(pos + ray * 0.047, ray, 2.5)[3]
            if d is not None:
                blocked += 1.0 - 0.16 * d * d
        sky = 1.0 - blocked / samples
        r, g, b, a = M.c[i]
        # Cool snow bounce in deep shade, warmer exposed tips. Keep the
        # submerged needles green enough to read against blue shadows.
        green = 1.29 if b < 0.22 and g > r else 1.0
        M.c[i] = (
            min(1, r * (0.365 + 1.06 * sky)),
            min(1, g * green * (0.45 + 0.94 * sky)),
            min(1, b * (0.603 + 0.687 * sky)),
            a,
        )


def needle_paint(M, mesh):
    # Round the apparent volume of the foliage. Normals fan out
    # along each spray and wrap around the branch instead of
    # giving the four corners of a flat rectangle the same light.
    directions = [V((0.0, 0.0, 0.0)) for _ in mesh.vertices]
    cards = sorted(M.sprigs)
    for i in range(0, len(cards), 4):
        indices = cards[i : i + 4]
        a, b, c, d = [V(M.v[idx]) for idx in indices]
        axis = (c + d - a - b).normalized()
        outward = V((c.x + d.x, c.y + d.y, 0.41)).normalized()
        wing = (d - c).normalized()
        for k, idx in enumerate(indices):
            side = 1 if k % 2 else -1
            lift = 0.741 if k < 2 else 0.536
            ray = axis * (0.13 if k < 2 else 0.355) + outward * 0.59 + wing * (side * 0.529)
            directions[idx] = (ray + V((0.0, 0.0, lift))).normalized()
    mesh.normals_split_custom_set_from_vertices(directions)
    uv = mesh.uv_layers.new(name="Needles")
    for loop in mesh.loops:
        uv.data[loop.index].uv = M.sprigs.get(loop.vertex_index, (0.0, 1.0))
