"""The eight baby-animal drivers of the "rich look": rich/models/drivers.glb.

Each racer is a `torso_<id>` (origin at the hips) and a `head_<id>` (origin at the neck pivot).
Everything is built in place around the hips at (0, 0, 0), facing -Y.

A racer is made of two groups of parts:
  solid    the big shapes. Their ambient occlusion is baked with the overlays hidden, so
           nothing lying on the skin leaves a dark halo around itself.
  overlay  cap, eyes, spots, stripes, masks: thin things that lie on the skin. Patterns are
           real geometry wrapped onto the shape, so their edges stay crisp at low triangle counts.

Run with no arguments to build and export. `--preview DIR` also renders check pictures there.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "rich", "models", "drivers.glb")
IDS = ["cheetah", "elephant", "penguin", "raccoon", "giraffe", "zebra", "lion", "hippo"]
NECK = Vector((0, -0.02, 0.62))

WHITE_PAINT, RIM_PAINT, ACCENT = "#f4f4f4", "#d4d4d4", "#fbfbfb"
INK, GLINT, WHEEL, BLUSH, PINK, MOUTH = "#1c1420", "#ffffff", "#e6e9f4", "#f08f8c", "#f4a9b8", "#6e2c32"

V = Vector
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))


# ---------------------------------------------------------------- mesh makers

def mesh(verts, faces, color, mat="fixed", shade=(0.86, 1.08), outward=None, closed=True, sharp=55):
    """A part from raw lists. The colour gets a soft gradient: darker underneath, lighter on top."""
    me = bpy.data.meshes.new("p")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    if closed:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    elif outward is not None:
        bm.normal_update()
        for f in bm.faces:
            if f.normal.dot(f.calc_center_median() - outward) < 0:
                f.normal_flip()
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp))
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("p", me)
    bpy.context.scene.collection.objects.link(o)
    paint(o, color, mat)
    base = V(hex_rgb(color))
    lo, hi = shade
    paint_by(o, lambda p, n: base * (lo + (hi - lo) * min(1, max(0, 0.5 + 0.5 * n.z))))
    return o


def loft(rings, color, start=None, end=None, **kw):
    """Join rings of equal length into a surface; `start` and `end` close it with a point."""
    n = len(rings[0])
    verts = [v for r in rings for v in r]
    faces = []
    for i in range(len(rings) - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            faces.append((a, b, b + n, a + n))
    for tip, ring, flip in ((start, 0, True), (end, len(rings) - 1, False)):
        if tip is None:
            continue
        t = len(verts)
        verts.append(tip)
        for j in range(n):
            a, b = ring * n + j, ring * n + (j + 1) % n
            faces.append((b, a, t) if flip else (a, b, t))
    return mesh(verts, faces, color, **kw)


def ball(c, r, color, seg=12, rings=8, axes=(X, Y, Z), **kw):
    """Ellipsoid with radii r along `axes`; its poles are on the third axis."""
    c, (a, b, up) = V(c), [V(q).normalized() for q in axes]
    r = (r, r, r) if isinstance(r, (int, float)) else r
    loops = []
    for i in range(1, rings):
        t = math.pi * i / rings
        loops.append([c + a * (r[0] * math.sin(t) * math.cos(p)) + b * (r[1] * math.sin(t) * math.sin(p)) - up * (r[2] * math.cos(t))
                      for p in (2 * math.pi * j / seg for j in range(seg))])
    return loft(loops, color, start=c - up * r[2], end=c + up * r[2], **kw)


def dome(c, r, color, seg=10, rings=2, axes=(X, Z, -Y), **kw):
    """Only the half of an ellipsoid that faces along the third axis: all that shows of a thing set into a skin."""
    c, (a, b, out) = V(c), [V(q).normalized() for q in axes]
    loops = []
    for i in range(rings):
        t = math.radians(100 - 100 * i / rings)  # from just behind the rim to the tip
        loops.append([c + a * (r[0] * math.sin(t) * math.cos(p)) + b * (r[1] * math.sin(t) * math.sin(p)) + out * (r[2] * math.cos(t))
                      for p in (2 * math.pi * j / seg for j in range(seg))])
    return loft(loops, color, end=c + out * r[2], closed=False, outward=c, **kw)


def tube(path, radii, color, sides=8, ref=Y, caps=True, **kw):
    """A tube along `path`. radii: one number or (side, depth) per point; `ref` fixes the depth direction.
    A radius of 0 at an end makes a point."""
    path = [V(p) for p in path]
    radii = [(r, r) if isinstance(r, (int, float)) else r for r in radii]
    loops, tips = [], [path[0], path[-1]]
    for i, p in enumerate(path):
        if radii[i][0] == 0:
            continue
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = t.cross(V(ref)).normalized()
        depth = side.cross(t).normalized()
        loops.append([p + side * radii[i][0] * math.cos(a) + depth * radii[i][1] * math.sin(a)
                      for a in (2 * math.pi * j / sides for j in range(sides))])
    ends = tips if caps else [tips[i] if radii[-i][0] == 0 else None for i in (0, 1)]
    return loft(loops, color, start=ends[0], end=ends[1], **kw)


def torus(c, big, small, color, axis=Z, seg=16, sides=6, **kw):
    c, axis = V(c), V(axis).normalized()
    a = axis.orthogonal().normalized()
    b = axis.cross(a)
    loops = []
    for i in range(seg):
        t = 2 * math.pi * i / seg
        d = a * math.cos(t) + b * math.sin(t)
        loops.append([c + d * (big + small * math.cos(p)) + axis * small * math.sin(p)
                      for p in (2 * math.pi * j / sides for j in range(sides))])
    verts = [v for r in loops for v in r]
    faces = [(i * sides + j, ((i + 1) % seg) * sides + j, ((i + 1) % seg) * sides + (j + 1) % sides, i * sides + (j + 1) % sides)
             for i in range(seg) for j in range(sides)]
    return mesh(verts, faces, color, **kw)


# ---------------------------------------------------------------- wrapping things onto an ellipsoid

class Skin:
    """An ellipsoid surface to lay patterns and features on. Directions are (azimuth, elevation) in
    degrees: azimuth 0 is the front (-Y), 90 is +X, 180 the back."""

    def __init__(self, c, r):
        self.c, self.r = V(c), V(r)

    @staticmethod
    def dir(az, el):
        a, e = math.radians(az), math.radians(el)
        return V((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))

    def at(self, d, lift=0.0):
        d = d.normalized()
        return self.c + V((d.x * self.r.x, d.y * self.r.y, d.z * self.r.z)) * (1 + lift)

    def normal(self, d):
        d = d.normalized()
        return V((d.x / self.r.x, d.y / self.r.y, d.z / self.r.z)).normalized()

    def frame(self, az, el):
        """Point, outward normal, right and up on the surface."""
        d = self.dir(az, el)
        n = self.normal(d)
        right = Z.cross(n).normalized()
        return self.at(d), n, right, n.cross(right).normalized()


def patch(sk, az, el, rx, ry, color, turn=0, n=8, rings=1, lift=0.014, wobble=0.0, seed=0, **kw):
    """A rounded patch (spot, mask, blaze) lying on a skin. rx and ry are half sizes in degrees."""
    d0 = sk.dir(az, el)
    right = Z.cross(d0).normalized() if abs(d0.z) < 0.99 else X.copy()
    up = d0.cross(right).normalized()
    ct, st = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    right, up = right * ct + up * st, up * ct - right * st
    verts, faces = [sk.at(d0, lift)], []
    for k in range(1, rings + 1):
        f = k / rings
        for j in range(n):
            a = 2 * math.pi * j / n
            w = 1 + wobble * math.sin(seed * 7.3 + j * 2.4)
            x = math.radians(rx) * math.cos(a) * f * w
            y = math.radians(ry) * math.sin(a) * f * w
            verts.append(sk.at(d0 + right * x + up * y, lift))
    for j in range(n):
        faces.append((0, 1 + j, 1 + (j + 1) % n))
    for k in range(rings - 1):
        for j in range(n):
            a, b = 1 + k * n + j, 1 + k * n + (j + 1) % n
            faces.append((a, a + n, b + n, b))
    return mesh(verts, faces, color, closed=False, outward=sk.c, **kw)


def stripe(sk, points, color, steps=8, lift=0.016, **kw):
    """A band through (azimuth, elevation, half width in degrees) points, lying on a skin."""
    def sample(t):
        i = min(int(t * (len(points) - 1)), len(points) - 2)
        f = t * (len(points) - 1) - i
        return [points[i][k] * (1 - f) + points[i + 1][k] * f for k in range(3)]
    ds = [sk.dir(*sample(i / steps)[:2]) for i in range(steps + 1)]
    verts, faces = [], []
    for i, d in enumerate(ds):
        t = (ds[min(i + 1, steps)] - ds[max(i - 1, 0)]).normalized()
        side = d.cross(t).normalized() * math.radians(sample(i / steps)[2])
        verts += [sk.at(d + side, lift), sk.at(d, lift + 0.004), sk.at(d - side, lift)]
    for i in range(steps):
        for j in range(2):
            a = i * 3 + j
            faces.append((a, a + 1, a + 4, a + 3))
    return mesh(verts, faces, color, closed=False, outward=sk.c, **kw)


def line(sk, points, radius, color, lift=0.012):
    """A thin raised line (a smile) lying on a skin."""
    path = [sk.at(sk.dir(a, e), lift) for a, e in points]
    radii = [radius * (0.45 if i in (0, len(path) - 1) else 1) for i in range(len(path))]
    return tube(path, radii, color, sides=4, ref=sk.normal(sk.dir(*points[len(points) // 2])), shade=(1, 1))


def eye(sk, az, el, size, white=0.0, iris=None):
    """A big glossy eye with two glints. `white` adds a pale rim of that relative width."""
    p, n, right, up = sk.frame(az, el)
    parts = []
    axes = (right, up, n)
    if white:
        parts.append(dome(p - n * size * 0.22, (size * (1 + white), size * (1.18 + white), size * 0.42), "#fffdf6", 12, 2, axes, shade=(0.95, 1.05)))
    c = p + n * (size * 0.02 if white else -size * 0.08)
    parts.append(dome(c, (size, size * 1.18, size * 0.5), INK, 12, 3, axes, shade=(1, 1)))
    front = c + n * size * 0.47
    parts.append(dome(front - right * size * 0.3 + up * size * 0.42, (size * 0.33, size * 0.36, size * 0.14), GLINT, 6, 1, axes, shade=(1.1, 1.1)))
    parts.append(dome(front + right * size * 0.3 - up * size * 0.45, (size * 0.16, size * 0.16, size * 0.09), GLINT, 5, 1, axes, shade=(1.1, 1.1)))
    return parts


# ---------------------------------------------------------------- the shared head and torso

def cap(sk, scale=1.075, tilt=36, reach=77, seg=18, brim=True):
    """The team-coloured racing cap: top and back of the head, a short peak and an accent button."""
    t = math.radians(tilt)
    axis = V((0, math.sin(t), math.cos(t)))  # leaning back
    a = X
    b = axis.cross(a).normalized()
    shell = Skin(sk.c, sk.r * scale)

    def ring(theta, lift=0.0):
        return [shell.at(axis * math.cos(theta) + (a * math.cos(p) + b * math.sin(p)) * math.sin(theta), lift)
                for p in (2 * math.pi * j / seg for j in range(seg))]

    th = math.radians(reach)
    loops = [ring(th * f) for f in (0.3, 0.6, 0.88)]
    parts = [loft(loops, WHITE_PAINT, start=shell.at(axis), mat="paint", closed=False, outward=sk.c, shade=(0.88, 1.05))]
    # the band round the edge, a shade darker, with a lip turned in to the head
    parts.append(loft([ring(th * 0.88), ring(th, 0.012), ring(th, 1 / scale - 1)], RIM_PAINT, mat="paint",
                      closed=False, outward=sk.c, shade=(0.9, 1.05)))
    if brim:  # peak over the forehead
        inner, outer = [], []
        front = tilt - reach  # elevation of the cap's front edge is 90 + this
        el = 90 + front
        for i in range(7):
            az = -44 + 44 * i / 3
            f = math.cos(math.radians(az * 1.9))
            d = sk.dir(az, el - 2 * (1 - f))
            p = shell.at(d)
            inner.append(p)
            outer.append(p + V((d.x * 0.3, -1, 0)).normalized() * (0.02 + 0.13 * f) + Z * (0.012 * f))
        rows = [inner, outer, [q - Z * 0.028 for q in outer], [q - Z * 0.035 for q in inner]]
        n = len(inner)
        verts = [v for r in rows for v in r]
        faces = [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i) for k in range(3) for i in range(n - 1)]
        faces += [(0, n, 2 * n, 3 * n), (n - 1, 4 * n - 1, 3 * n - 1, 2 * n - 1)]
        parts.append(mesh(verts, faces, WHITE_PAINT, mat="paint", shade=(0.85, 1.02), sharp=40))
    top = shell.at(axis)
    n = shell.normal(axis)
    parts.append(ball(top + n * 0.012, (0.085, 0.085, 0.045), ACCENT, 8, 4, (X, n.cross(X), n), mat="accent", shade=(0.9, 1.05)))
    return parts


class Animal:
    def __init__(self):
        self.parts = {"torso": ([], []), "head": ([], [])}  # (solid, overlay)

    def add(self, where, *objs, on=False):
        for o in objs:
            self.parts[where][1 if on else 0].extend(o if isinstance(o, list) else [o])


def trim_hidden(obj, sk, tilt=36, reach=77):
    """Drop the skin that the cap covers."""
    t = math.radians(tilt)
    axis = V((0, math.sin(t), math.cos(t)))
    limit = math.cos(math.radians(reach - 9))

    def under(v):
        d = v.co - sk.c
        return V((d.x / sk.r.x, d.y / sk.r.y, d.z / sk.r.z)).normalized().dot(axis) > limit

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(under(v) for v in f.verts)], context="FACES")
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def base_head(an, color, c=(0, -0.02, 1.07), r=(0.48, 0.45, 0.45), seg=18, rings=11, neck=True, capseg=18, **capkw):
    sk = Skin(c, r)
    an.add("head", trim_hidden(ball(c, r, color, seg, rings), sk, reach=capkw.get("reach", 77)))
    if neck:
        an.add("head", tube([(0, -0.01, 0.56), (0, -0.02, c[2] - r[2] * 0.6)], [0.15, 0.175], color, sides=8, caps=False))
    an.add("head", cap(sk, seg=capseg, **capkw), on=True)
    return sk


def muzzle(an, c, r, color, seg=12, rings=7):
    an.add("head", ball(c, r, color, seg, rings))
    return Skin(c, r)


def smile(an, sk, el, width=24, dip=9, radius=0.015, color=MOUTH):
    an.add("head", line(sk, [(width * f, el + dip * (f * f - 0.4)) for f in (-1, -0.66, -0.33, 0, 0.33, 0.66, 1)], radius, color), on=True)


def blush(an, sk, az, el, size=8):
    for s in (-1, 1):
        an.add("head", patch(sk, s * az, el, size * 1.25, size * 0.75, BLUSH, n=8, lift=0.012, shade=(1, 1)), on=True)


def round_ear(an, pos, size, outer, inner, lean, back=None, seg=10, rings=6):
    """A cup-shaped ear standing at `pos`, leaning outward by `lean` degrees."""
    s = 1 if pos[0] > 0 else -1
    a = math.radians(lean) * s
    up, right = V((math.sin(a), 0, math.cos(a))), V((math.cos(a), 0, -math.sin(a)))
    p = V(pos)
    axes = (right, up, Y)
    an.add("head", ball(p, (size, size, size * 0.45), outer, seg, rings, axes))
    an.add("head", dome(p - Y * size * 0.36 - up * size * 0.08, (size * 0.62, size * 0.62, size * 0.16), inner, 8, 2, (right, up, -Y)), on=True)
    if back:
        an.add("head", dome(p + Y * size * 0.36 + up * size * 0.14, (size * 0.6, size * 0.55, size * 0.14), back, 8, 2, (right, up, Y)), on=True)


def point_ear(an, base, tip, width, outer, inner, tipcolor=None):
    base, tip = V(base), V(tip)
    d = tip - base
    pts = [base + d * f for f in (0, 0.35, 0.7, 1)]
    w = [width * k for k in (0.95, 1, 0.55, 0)]
    an.add("head", tube(pts, [(q, q * 0.45) for q in w], outer, sides=8))
    ipts = [base + d * f - Y * width * 0.42 for f in (0.2, 0.4, 0.62, 0.8)]
    an.add("head", tube(ipts, [0, (width * 0.55, width * 0.14), (width * 0.34, width * 0.11), 0], inner, sides=6), on=True)
    if tipcolor:
        tp = [base + d * f for f in (0.66, 0.86, 1.02)]
        an.add("head", tube(tp, [(width * 0.71, width * 0.35), (width * 0.4, width * 0.22), 0], tipcolor, sides=8, caps=False), on=True)


def torso(an, color, paw, belly=None, wide=1.0):
    """Seated body, two arms reaching to the steering wheel, and the team scarf."""
    body = Skin((0, 0.01, 0.29), (0.25 * wide, 0.21, 0.30))
    an.add("torso", ball(body.c, body.r, color, 12, 8))
    if belly:
        an.add("torso", patch(body, 0, -6, 42, 50, belly, n=10, rings=2), on=True)
    for s in (-1, 1):
        an.add("torso", tube([(s * 0.17 * wide, -0.01, 0.46), (s * 0.245 * wide, -0.13, 0.40), (s * 0.215, -0.28, 0.40), (s * 0.165, -0.42, 0.43)],
                             [0.095, 0.082, 0.07, 0.064], color, sides=6, ref=Z, caps=False))
        an.add("torso", ball((s * 0.16, -0.455, 0.44), (0.074, 0.074, 0.068), paw, 6, 4))
    # steering wheel, facing the driver
    axis = V((0, 0.5, 0.87))
    an.add("torso", torus((0, -0.48, 0.42), 0.165, 0.027, WHEEL, axis=axis, seg=14, sides=4))
    an.add("torso", tube([(-0.15, -0.48, 0.42), (0.15, -0.48, 0.42)], [0.018, 0.018], WHEEL, sides=4, ref=Z, caps=False))
    an.add("torso", ball((0, -0.48, 0.42), 0.04, WHEEL, 6, 4))
    # scarf and its tail, which flies behind
    an.add("torso", torus((0, -0.01, 0.55), 0.19 * max(1, wide), 0.07, WHITE_PAINT, axis=(0, -0.12, 1), seg=14, sides=5,
                          mat="paint", shade=(0.85, 1.05)))
    an.add("torso", tube([(0.07, 0.17, 0.56), (0.12, 0.28, 0.50), (0.14, 0.32, 0.38), (0.16, 0.38, 0.29)],
                         [(0.06, 0.035), (0.075, 0.025), (0.09, 0.02), (0.1, 0.016)], WHITE_PAINT, sides=4, ref=Y, mat="paint",
                         shade=(0.9, 1.05)), on=True)
    return body


def tail(an, points, radii, color, sides=5):
    an.add("torso", tube(points, radii, color, sides=sides, ref=X, caps=False))


# ---------------------------------------------------------------- the animals

def cheetah(an):
    F, C, D = "#f6b73c", "#fff1cc", "#4a2a14"
    body = torso(an, F, C, belly=C)
    for az, el in ((150, 25), (-150, 30), (180, -5), (110, 5), (-112, 0), (135, -20), (-130, -18)):
        an.add("torso", patch(body, az, el, 10, 10, D, n=5), on=True)
    tail(an, [(-0.08, 0.17, 0.1), (-0.2, 0.34, 0.16), (-0.28, 0.4, 0.34), (-0.28, 0.37, 0.5), (-0.25, 0.33, 0.6)],
         [0.05, 0.048, 0.048, 0.052, 0], F)
    an.add("torso", ball((-0.26, 0.345, 0.575), 0.058, D, 6, 4), on=True)

    h = base_head(an, F, reach=73)
    m = muzzle(an, (0, -0.40, 0.95), (0.19, 0.13, 0.135), C)
    an.add("head", patch(m, 0, 30, 24, 17, D, n=10, rings=2), on=True)
    smile(an, m, -28, width=34, dip=16)
    for s in (-1, 1):
        an.add("head", eye(h, s * 23, 4, 0.098, white=0.16), on=True)
        # tear lines, from the eye down to the mouth
        an.add("head", stripe(h, [(s * 15, -6, 1.8), (s * 22, -16, 3.0), (s * 33, -27, 1.0)], D, steps=6), on=True)
        round_ear(an, (s * 0.34, 0.04, 1.51), 0.155, F, "#8a4a26", 30, back=D)
        for az, el, q in ((62, 22, 7), (68, -3, 8), (92, 8, 7.5), (60, -27, 6), (96, -18, 7), (125, -12, 8), (152, -20, 9), (172, -8, 8)):
            an.add("head", patch(h, s * az, el, q, q, D, n=6), on=True)
    an.add("head", patch(h, 0, 27, 4, 6, D, n=6), patch(h, 180, -30, 9, 8, D, n=6), on=True)
    blush(an, h, 44, -18)


def elephant(an):
    F, D, IN = "#8fb0d8", "#6f8cba", "#f6aec2"
    body = torso(an, F, D)
    tail(an, [(0, 0.18, 0.12), (0, 0.33, 0.14), (0, 0.38, 0.05)], [0.04, 0.03, 0.022], F)
    an.add("torso", ball((0, 0.385, 0.03), (0.05, 0.05, 0.065), "#4b6290", 6, 4))

    h = base_head(an, F, r=(0.45, 0.43, 0.46))
    for s in (-1, 1):
        # huge ears: flat rounded fans with a thick rim and pink inside
        c = V((s * 0.60, 0.04, 1.10))
        axes = (V((s * 0.96, -0.02, 0.0)), V((0, 0, 1)), V((-0.16 * s, 1, 0)))
        an.add("head", ball(c, (0.32, 0.40, 0.075), F, 14, 6, axes, shade=(0.84, 1.1)))
        an.add("head", dome(c + V((s * 0.025, -0.058, -0.015)), (0.22, 0.29, 0.032), IN, 12, 2, (axes[0], Z, -axes[2])), on=True)
        an.add("head", eye(h, s * 25, 5, 0.092, white=0.2), on=True)
        an.add("head", tube([(s * 0.155, -0.40, 0.90), (s * 0.19, -0.47, 0.83), (s * 0.20, -0.56, 0.81)], [0.042, 0.033, 0],
                            "#fff5da", sides=6, ref=X), on=True)
    # trunk, curling up at the tip
    path = [(0, -0.36, 1.02), (0, -0.49, 0.96), (0, -0.57, 0.86), (0, -0.60, 0.74), (0, -0.66, 0.66), (0, -0.76, 0.66), (0, -0.80, 0.75)]
    radii = [0.135, 0.112, 0.092, 0.08, 0.071, 0.066, 0.068]
    an.add("head", tube(path, radii, F, sides=8, ref=X, shade=(0.9, 1.08)))
    an.add("head", ball((0, -0.803, 0.762), (0.05, 0.05, 0.022), D, 8, 3, (X, V((0, 0.92, 0.4)), V((0, -0.4, 0.92)))), on=True)
    smile(an, h, -37, width=30, dip=12, radius=0.014, color="#3f4d70")
    blush(an, h, 45, -16)


def penguin(an):
    K, W, O = "#2c3656", "#fbfbff", "#ff9d1e"
    body = torso(an, K, K, belly=W)
    for s in (-1, 1):  # flippers over the arms
        an.add("torso", tube([(s * 0.21, 0.04, 0.47), (s * 0.38, 0.05, 0.39), (s * 0.49, 0.04, 0.27)],
                             [(0.05, 0.085), (0.045, 0.095), 0], K, sides=6, ref=X))
    tail(an, [(0, 0.17, 0.1), (0, 0.29, 0.1), (0, 0.39, 0.16)], [(0.1, 0.05), (0.07, 0.035), 0], K)

    h = base_head(an, K, r=(0.47, 0.44, 0.45))
    # white face: two rounds round the eyes and a wide chin make a heart shape
    for s in (-1, 1):
        an.add("head", patch(h, s * 21, 3, 25, 27, W, n=14, rings=3, lift=0.011 + 0.002 * s), on=True)
        an.add("head", eye(h, s * 21, 4, 0.094, white=0.0), on=True)
    an.add("head", patch(h, 0, -25, 49, 27, W, n=18, rings=3, lift=0.016), on=True)
    # beak: a plump upper and a small lower half
    an.add("head", tube([(0, -0.40, 0.985), (0, -0.50, 0.975), (0, -0.585, 0.955), (0, -0.645, 0.935)],
                        [(0.14, 0.085), (0.10, 0.058), (0.055, 0.032), 0], O, sides=10, ref=Z, shade=(0.8, 1.12)), on=True)
    an.add("head", tube([(0, -0.40, 0.92), (0, -0.48, 0.90), (0, -0.55, 0.885)], [(0.095, 0.045), (0.06, 0.03), 0],
                        "#e8740f", sides=8, ref=Z), on=True)
    blush(an, h, 42, -20)
    for s, height in ((-1, 0.14), (0, 0.21), (1, 0.14)):
        an.add("head", tube([(s * 0.04, -0.14, 1.50), (s * 0.09, -0.12, 1.50 + height * 0.7), (s * 0.15, -0.05, 1.50 + height),
                             (s * 0.19, 0.04, 1.48 + height * 0.9)], [0.055, 0.042, 0.027, 0], K, sides=6, ref=X, caps=False), on=True)
    # little feather flicks behind the cap
    for s, dx in ((-1, 0.09), (1, 0.09), (1, 0.0)):
        an.add("head", tube([(s * dx, 0.34, 0.83), (s * dx * 1.5, 0.45, 0.78), (s * dx * 1.8, 0.53, 0.80)], [0.055, 0.035, 0], K,
                            sides=5, ref=X))


def raccoon(an):
    F, L, D = "#98a0b0", "#eef0f6", "#2b2735"
    body = torso(an, F, D, belly=L)
    # big ringed tail standing up behind
    pts = [(0.1, 0.17, 0.1), (0.21, 0.33, 0.14), (0.30, 0.42, 0.27), (0.35, 0.44, 0.42), (0.37, 0.42, 0.57), (0.37, 0.39, 0.70), (0.36, 0.36, 0.79)]
    rad = [0.06, 0.09, 0.11, 0.115, 0.105, 0.08, 0]
    for i in range(6):
        an.add("torso", tube([pts[i], pts[i + 1]], [rad[i], rad[i + 1]], D if i % 2 else "#b4bac8", sides=6, ref=X, caps=False))

    h = base_head(an, F, r=(0.49, 0.43, 0.43))
    for s in (-1, 1):
        # cheek ruff: two soft points each side
        for z, out in ((0.98, 0.64), (0.86, 0.56)):
            an.add("head", tube([(s * 0.36, -0.08, z), (s * 0.50, -0.07, z - 0.025), (s * out, -0.06, z - 0.09)],
                                [(0.10, 0.07), (0.07, 0.045), 0], L, sides=7, ref=Y))
        # white brow, then the dark mask over it
        an.add("head", patch(h, s * 25, 17, 24, 9, L, turn=-s * 14, n=10, rings=2, lift=0.012), on=True)
        an.add("head", patch(h, s * 31, -1, 27, 15, D, turn=-s * 20, n=14, rings=2, lift=0.022), on=True)
        an.add("head", eye(h, s * 24, 2, 0.085, white=0.24), on=True)
        point_ear(an, (s * 0.29, 0.03, 1.38), (s * 0.45, 0.06, 1.74), 0.15, F, "#f2c4cc", tipcolor=D)
    an.add("head", patch(h, 0, 19, 5, 13, D, n=8, rings=2, lift=0.024), on=True)
    m = muzzle(an, (0, -0.39, 0.93), (0.18, 0.14, 0.12), L)
    an.add("head", ball((0, -0.532, 0.968), (0.066, 0.042, 0.046), D, 8, 5, shade=(1, 1.3)), on=True)
    smile(an, m, -24, width=32, dip=16)


def giraffe(an):
    F, C, D, M = "#ffcc48", "#fff0c8", "#b0621f", "#7a3f18"
    body = torso(an, F, D, belly=C)
    for az, el, q in ((140, 28, 17), (-145, 5, 19), (168, -18, 16), (100, 0, 14), (-102, 25, 13)):
        an.add("torso", patch(body, az, el, q, q * 0.9, D, n=6, wobble=0.16, seed=az), on=True)
    tail(an, [(0, 0.18, 0.14), (0, 0.33, 0.16), (0, 0.38, 0.05)], [0.035, 0.028, 0.024], F)
    an.add("torso", ball((0, 0.385, 0.02), (0.055, 0.055, 0.08), M, 6, 4))

    # the long neck belongs to the head, so it turns with it
    an.add("head", tube([(0, 0.0, 0.57), (0, 0.01, 0.85), (0, 0.005, 1.15), (0, -0.01, 1.45)], [0.16, 0.14, 0.128, 0.135], F,
                        sides=8, ref=Y, shade=(0.9, 1.06)))
    for z, rn, spots in ((0.82, 0.142, (35, 150, -95)), (1.02, 0.133, (-35, 100, -155)), (1.2, 0.129, (50, 170, -80))):
        neck = Skin((0, 0.008, z), (rn, rn, 0.2))
        for i, az in enumerate(spots):
            an.add("head", patch(neck, az, (i - 1) * 9, 38, 26, D, n=6, rings=2, lift=0.035, wobble=0.14, seed=az + z), on=True)
    for i in range(5):  # mane down the back of the neck
        z = 0.76 + i * 0.145
        an.add("head", ball((0, 0.155 - i * 0.003, z), (0.045, 0.062, 0.085), M, 6, 4, (X, V((0, 1, -0.3)), V((0, 0.3, 1)))))
    h = base_head(an, F, c=(0, -0.04, 1.60), r=(0.375, 0.35, 0.34), seg=14, rings=9, neck=False, capseg=16)
    m = muzzle(an, (0, -0.34, 1.49), (0.215, 0.17, 0.14), C, seg=10, rings=6)
    for s in (-1, 1):
        an.add("head", patch(m, s * 25, 30, 8, 7, M, n=7, lift=0.02), on=True)
        an.add("head", eye(h, s * 31, 8, 0.082, white=0.2), on=True)
        # ossicones through the cap
        an.add("head", tube([(s * 0.11, -0.04, 1.86), (s * 0.15, -0.04, 2.13)], [0.048, 0.038], F, sides=6, ref=Y, caps=False))
        an.add("head", ball((s * 0.156, -0.04, 2.17), 0.078, M, 8, 6))
        # leaf-shaped ears out to the sides
        an.add("head", tube([(s * 0.30, 0.02, 1.68), (s * 0.45, 0.02, 1.73), (s * 0.62, 0.02, 1.76)], [(0.05, 0.04), (0.10, 0.035), 0],
                            F, sides=8, ref=Y))
        an.add("head", tube([(s * 0.37, -0.022, 1.70), (s * 0.47, -0.022, 1.732), (s * 0.565, -0.018, 1.752)],
                            [0, (0.058, 0.014), 0], PINK, sides=6, ref=Y), on=True)
        for az, el, q in ((75, -12, 12), (122, -20, 14)):
            an.add("head", patch(h, s * az, el, q, q * 0.85, D, n=6, wobble=0.15, seed=az * s), on=True)
    an.add("head", patch(h, 180, -30, 14, 11, D, n=6, wobble=0.15), on=True)
    smile(an, m, -24, width=34, dip=15)


def zebra(an):
    F, D, MZ = "#f7f7fc", "#23222f", "#57546a"
    body = torso(an, F, D)
    for s in (-1, 1):
        for el in (28, 3, -22):
            an.add("torso", stripe(body, [(s * 180, el + 6, 3), (s * 130, el + 2, 7), (s * 62, el - 8, 1.2)], D, steps=4), on=True)
    tail(an, [(0, 0.18, 0.14), (0, 0.33, 0.16), (0, 0.38, 0.06)], [0.035, 0.028, 0.024], F)
    an.add("torso", ball((0, 0.385, 0.02), (0.065, 0.065, 0.1), D, 6, 4))

    h = base_head(an, F, r=(0.45, 0.43, 0.46))
    for s in (-1, 1):
        an.add("head", eye(h, s * 25, 8, 0.092, white=0.0), on=True)
        for pts in (((52, 22, 1.0), (82, 14, 6.0), (125, 15, 3.0)),
                    ((43, -7, 1.0), (75, -9, 6.0), (135, -5, 4.5), (180, -5, 4.0)),
                    ((54, -30, 1.0), (92, -28, 6.0), (140, -26, 4.5), (180, -27, 4.0)),
                    ((97, 40, 1.0), (102, 26, 4.5), (112, 4, 1.2))):
            an.add("head", stripe(h, [(s * a, e, w) for a, e, w in pts], D, steps=4), on=True)
        point_ear(an, (s * 0.26, 0.02, 1.40), (s * 0.40, 0.03, 1.80), 0.125, F, PINK, tipcolor=D)
    for az in (-13, 13):  # stripes running up the forehead under the peak
        an.add("head", stripe(h, [(az * 0.45, 8, 1.0), (az, 22, 4.0), (az * 1.5, 40, 3.0)], D, steps=4), on=True)
    # a tall black and white mane over the top of the cap: the sign seen from behind
    for i in range(7):
        a = math.radians(-18 + i * 22.5)  # from the forehead over the crown to the nape
        base = V((0, -0.02 + math.sin(a) * 0.45, 1.07 + math.cos(a) * 0.48))
        out = V((0, math.sin(a), math.cos(a)))
        col = D if i % 2 == 0 else F
        an.add("head", ball(base + out * 0.045, (0.052, 0.1, 0.115), col, 6, 4, (X, out.cross(X), out)), on=True)
    m = muzzle(an, (0, -0.39, 0.90), (0.21, 0.15, 0.155), MZ, seg=10, rings=6)
    for s in (-1, 1):
        an.add("head", patch(m, s * 24, 22, 7, 10, D, turn=s * 25, n=8, lift=0.02), on=True)
    smile(an, m, -25, width=34, dip=16, color="#211a2a")
    blush(an, h, 47, -18, size=7)


def lion(an):
    F, C, M, MD = "#f9bd4a", "#fff1cf", "#b55f22", "#8a4318"
    body = torso(an, F, C, belly=C)
    tail(an, [(-0.06, 0.17, 0.1), (-0.2, 0.34, 0.12), (-0.3, 0.38, 0.3), (-0.3, 0.36, 0.46)], [0.042, 0.038, 0.036, 0.034], F)
    an.add("torso", tube([(-0.3, 0.36, 0.43), (-0.3, 0.355, 0.54), (-0.3, 0.33, 0.67)], [0.05, 0.095, 0], MD, sides=8, ref=X))

    h = base_head(an, F, c=(0, -0.05, 1.07), r=(0.44, 0.43, 0.43), seg=16, rings=10, capseg=14)
    # mane: a ring of soft tufts behind the face, two browns in turn
    for i in range(10):
        a = 2 * math.pi * (i + 0.5) / 10
        d = V((math.sin(a), 0, math.cos(a)))
        c = V((0, 0.03 if i % 2 else 0.07, 1.06))
        col = M if i % 2 else MD
        an.add("head", tube([c + d * 0.34, c + d * 0.50, c + d * 0.60 + Y * 0.02, c + d * 0.65 + Y * 0.04],
                            [(0.125, 0.085), (0.165, 0.10), (0.10, 0.07), 0], col, sides=6, ref=Y, caps=False, shade=(0.82, 1.14), sharp=180))
    an.add("head", torus((0, 0.05, 1.06), 0.40, 0.12, M, axis=Y, seg=10, sides=4, sharp=180))
    m = muzzle(an, (0, -0.42, 0.94), (0.19, 0.12, 0.13), C, seg=10, rings=6)
    an.add("head", patch(m, 0, 33, 25, 17, "#7a2f33", n=8, lift=0.02), on=True)
    smile(an, m, -27, width=34, dip=16)
    for s in (-1, 1):
        an.add("head", eye(h, s * 23, 6, 0.094, white=0.14), on=True)
        round_ear(an, (s * 0.35, -0.08, 1.50), 0.14, F, "#c4703c", 34)
    # forelock peeping from under the peak
    for s, dx in ((-1, 0.055), (1, 0.055)):
        an.add("head", tube([(s * dx, -0.40, 1.36), (s * dx * 1.2, -0.50, 1.35), (s * dx * 1.5 + 0.02, -0.53, 1.28)], [0.05, 0.035, 0], M,
                            sides=4, ref=X), on=True)
    blush(an, h, 45, -17)


def hippo(an):
    F, L, D, P = "#aa92c6", "#d8bcd8", "#7d6599", "#f29fb6"
    body = torso(an, F, D, belly=L, wide=1.12)
    tail(an, [(0, 0.19, 0.14), (0, 0.32, 0.16), (0, 0.36, 0.11)], [0.06, 0.04, 0.025], F)

    h = base_head(an, F, c=(0, 0.02, 1.12), r=(0.47, 0.41, 0.40), reach=80, seg=16, rings=10, capseg=16)
    m = muzzle(an, (0, -0.29, 0.945), (0.485, 0.32, 0.255), L, seg=16, rings=8)
    for s in (-1, 1):
        # eyes sit high, on their own bumps
        an.add("head", ball((s * 0.22, -0.27, 1.27), (0.155, 0.15, 0.155), F, 8, 5))
        bump = Skin((s * 0.22, -0.27, 1.27), (0.155, 0.15, 0.155))
        an.add("head", eye(bump, s * 10, 9, 0.085, white=0.22), on=True)
        an.add("head", dome(m.at(m.dir(s * 27, 38)), (0.085, 0.075, 0.062), L, 8, 2, (X, Y, m.normal(m.dir(s * 27, 38)))))
        an.add("head", ball(m.at(m.dir(s * 27, 38), 0.02) + V((0, -0.045, 0.035)), (0.038, 0.03, 0.026), "#6b4a7c", 6, 4), on=True)
        an.add("head", patch(m, s * 50, -6, 11, 8, P, n=6, lift=0.014, shade=(1, 1)), on=True)
        # two little square teeth
        p, n, right, up = m.frame(s * 13, -34)
        an.add("head", dome(p - up * 0.035 + n * 0.006, (0.045, 0.052, 0.022), "#fffdf2", 8, 2, (right, up, n), shade=(0.95, 1.1)), on=True)
        round_ear(an, (s * 0.36, 0.05, 1.52), 0.11, F, P, 36, seg=8, rings=5)
    smile(an, m, -23, width=50, dip=16, radius=0.018, color="#5d2e56")


ANIMALS = dict(cheetah=cheetah, elephant=elephant, penguin=penguin, raccoon=raccoon,
               giraffe=giraffe, zebra=zebra, lion=lion, hippo=hippo)


# ---------------------------------------------------------------- build, bake, export

def smooth_corners(obj):
    """One colour per vertex, so the exporter does not split vertices over bake noise."""
    me = obj.data
    col = me.color_attributes[LAYER]
    n = len(col.data)
    c = np.empty(n * 4, dtype=np.float32)
    col.data.foreach_get("color", c)
    c = c.reshape(-1, 4)
    idx = np.empty(n, dtype=np.int32)
    me.loops.foreach_get("vertex_index", idx)
    total = np.zeros((len(me.vertices), 4))
    np.add.at(total, idx, c)
    total /= np.maximum(1, np.bincount(idx, minlength=len(me.vertices)))[:, None]
    col.data.foreach_set("color", total[idx].astype(np.float32).ravel())


def show(obj, on):
    obj.hide_render = not on
    obj.hide_set(not on)


def build(rid):
    an = Animal()
    ANIMALS[rid](an)
    groups = {}
    for where, (solid, overlay) in an.parts.items():
        groups[where] = (join(solid, where + "_solid"), join(overlay, where + "_over") if overlay else None)
    overs = [o for _, o in groups.values() if o]
    for o in overs:
        show(o, False)
    bake_ao([s for s, _ in groups.values()], strength=0.55, samples=32, distance=0.32)
    for o in overs:
        show(o, True)
    bake_ao(overs, strength=0.3, samples=32, distance=0.15)
    out = []
    for where, (solid, over) in groups.items():
        o = join([solid] + ([over] if over else []), f"{where}_{rid}")
        smooth_corners(o)
        set_origin(o, NECK if where == "head" else (0, 0, 0))
        out.append(o)
    return out


def main():
    reset()
    made = {}
    for rid in IDS:
        made[rid] = build(rid)
        for o in made[rid]:
            show(o, False)
    objs = [o for rid in IDS for o in made[rid]]
    size = export_glb(OUT, objs)
    print(f"{'name':18s}{'tris':>6s}")
    for o in objs:
        limit = 1500 if o.name.startswith("head") else 800
        n = tri_count(o)
        print(f"{o.name:18s}{n:6d}{'  OVER ' + str(limit) if n > limit else ''}")
    print(f"drivers.glb {size} bytes")
    if "--preview" in sys.argv:
        preview(made, sys.argv[sys.argv.index("--preview") + 1])


# ---------------------------------------------------------------- check pictures (not exported)

TEAM = dict(cheetah=("#ffb020", "#fff0c2"), elephant=("#4aa8ff", "#d4ebff"), penguin=("#ff5d8f", "#ffd6e3"),
            raccoon=("#9b6bff", "#e2d6ff"), giraffe=("#37c871", "#cff5de"), zebra=("#ef4444", "#ffd4d4"),
            lion=("#14b8a6", "#c8f3ee"), hippo=("#a3d42a", "#e8f7c2"))


def tint(obj, team):
    me = obj.data
    col = me.color_attributes[LAYER]
    for poly in me.polygons:
        name = me.materials[poly.material_index].name
        if name in ("paint", "accent"):
            k = hex_rgb(team[0 if name == "paint" else 1])
            for i in poly.loop_indices:
                c = col.data[i].color
                col.data[i].color = (c[0] * k[0], c[1] * k[1], c[2] * k[2], 1)


def preview(made, folder):
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    only = [a for a in sys.argv if a in IDS] or IDS
    for rid in only:
        for o in made[rid]:
            show(o, True)
            tint(o, TEAM[rid])
        z = 1.1 if rid == "giraffe" else 0.88
        d = 4.9 if rid == "giraffe" else 4.1
        render_preview(f"{folder}/{rid}_front.png", look_at=(0, -0.1, z), distance=d, azimuth=160, elevation=9, size=(420, 460), samples=20)
        render_preview(f"{folder}/{rid}_back.png", look_at=(0, -0.1, z), distance=d, azimuth=14, elevation=30, size=(420, 460), samples=20)
        for o in made[rid]:
            show(o, False)


main()
