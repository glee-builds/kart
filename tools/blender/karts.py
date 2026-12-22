"""Builds Safari Sprint's three "rich look" karts (leaf, log, jeep) into rich/models/karts.glb.

Each kart is a body mesh, four wheel meshes (origin at the wheel centre, axle along X) and two
markers (seat, exhaust). The front points along Blender -Y. Run with no arguments.
"""
import json, math, os, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from mathutils import Vector, Matrix

OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../rich/models/karts.glb"))
PI = math.pi

# Trim whites. Paint and accent parts stay near white so the team colour shows.
BODY_WHITE = "#f7f7f7"
TRIM = "#f2f2f2"


# ------------------------------------------------------------------ small mesh builders

def mesh(verts, faces, color, mat="fixed", sharp=45, fix_normals=True):
    """A new object from raw vertices and faces, painted one colour and smooth shaded."""
    me = bpy.data.meshes.new("part")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    if fix_normals:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    o = bpy.data.objects.new("part", me)
    bpy.context.scene.collection.objects.link(o)
    paint(o, color, mat)
    shade(o, sharp)
    return o


def shade(obj, angle):
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.set_sharp_from_angle(angle=math.radians(angle))
    return obj


def vcolor(obj, fn):
    """Recolour per corner from the vertex index (keeps the material)."""
    layer = obj.data.color_attributes[LAYER]
    for loop in obj.data.loops:
        layer.data[loop.index].color = (*hex_rgb(fn(loop.vertex_index)), 1.0)
    return obj


def rbox(size, loc, color, mat="fixed", bevel=0.06, seg=2, rot=(0, 0, 0), shape=None, sharp=75):
    """A rounded box. `shape(x, y, z) -> (x, y, z)` can taper it before the bevel."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if shape:
            v.co = Vector(shape(*v.co))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, affect="EDGES", profile=0.5, clamp_overlap=True)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(loc) @ euler(rot), verts=bm.verts)
    bm.verts.index_update()
    verts = [v.co.copy() for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return mesh(verts, faces, color, mat, sharp)


def euler(rot):
    return Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")


def grid(rows, color, mat="fixed", closed=False, sharp=45, fix_normals=True):
    """Skin a list of equal-length point rows with quads. `closed` joins the last column to the first."""
    n = len(rows[0])
    verts = [p for r in rows for p in r]
    faces = []
    for i in range(len(rows) - 1):
        for j in range(n if closed else n - 1):
            k = (j + 1) % n
            faces.append([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j])
    return mesh(verts, faces, color, mat, sharp, fix_normals)


def tube(points, radius, color, mat="fixed", sides=6, caps=True):
    """A swept round tube through `points`; `radius` is a number or one per point."""
    pts = [Vector(p) for p in points]
    rad = radius if isinstance(radius, (list, tuple)) else [radius] * len(pts)
    rows, normal = [], None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if normal is None:
            normal = t.orthogonal().normalized()
        normal = (normal - t * normal.dot(t)).normalized()
        side = t.cross(normal)
        rows.append([p + (normal * math.cos(a) + side * math.sin(a)) * rad[i] for a in (2 * PI * j / sides for j in range(sides))])
    verts = [v for r in rows for v in r]
    faces = []
    for i in range(len(rows) - 1):
        for j in range(sides):
            k = (j + 1) % sides
            faces.append([i * sides + j, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + j])
    if caps:
        faces.append(list(range(sides))[::-1])
        faces.append([(len(rows) - 1) * sides + j for j in range(sides)])
    return mesh(verts, faces, color, mat, 100 if sides <= 4 else 80)  # few splits, small file


def spline(ctrl, steps):
    """Catmull-Rom through the control points, `steps` pieces per span."""
    c = [Vector(p) for p in ctrl]
    c = [c[0] * 2 - c[1]] + c + [c[-1] * 2 - c[-2]]
    out = []
    for i in range(1, len(c) - 2):
        for s in range(steps):
            t = s / steps
            a, b, d, e = c[i - 1], c[i], c[i + 1], c[i + 2]
            out.append(0.5 * ((2 * b) + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (-a + 3 * b - 3 * d + e) * t ** 3))
    out.append(c[-2])
    return out


def lathe(profile, color, mat="fixed", seg=10, loc=(0, 0, 0), axis=(0, 0, 1), sharp=65):
    """Spin a (radius, height) profile round `axis`. A radius of 0 closes the end."""
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    rows = [[Vector(loc) + q @ Vector((r * math.cos(2 * PI * j / seg), r * math.sin(2 * PI * j / seg), h)) for j in range(seg)] for r, h in profile]
    return grid(rows, color, mat, closed=True, sharp=sharp)


def ball(r, loc, color, mat="fixed", scale=(1, 1, 1), seg=10, rings=6):
    prof = [(r * math.sin(PI * i / rings), -r * math.cos(PI * i / rings)) for i in range(rings + 1)]
    o = lathe(prof, color, mat, seg, sharp=60)
    for v in o.data.vertices:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) + Vector(loc)
    return o


# ------------------------------------------------------------------ wheels

def wheel(name, centre, radius, width, side, style):
    """A fat toy tyre, a dished `accent` rim and a `paint` spoke pattern. `side` is +1 or -1 along X
    (the outer face). One marker peg breaks the symmetry so that the spin reads."""
    r, w, seg = radius, width, 14

    def ring(profile, color, mat, sharp=50):
        rows = [[Vector((side * x, rr * math.cos(2 * PI * j / seg), rr * math.sin(2 * PI * j / seg))) for j in range(seg)] for rr, x in profile]
        return grid(rows, color, mat, closed=True, sharp=sharp)

    def disc(rr, x, color, mat, n=seg):
        verts = [Vector((side * x, rr * math.cos(2 * PI * j / n), rr * math.sin(2 * PI * j / n))) for j in range(n)]
        o = mesh(verts, [list(range(n))], color, mat, fix_normals=False)
        if o.data.polygons[0].normal.x * x * side < 0:
            o.data.flip_normals()
        return o

    h = w / 2
    parts = [ring([(r * 0.62, -h * 0.82), (r * 0.82, -h), (r * 0.95, -h * 0.78), (r, -h * 0.34),
                   (r, h * 0.34), (r * 0.95, h * 0.78), (r * 0.82, h), (r * 0.62, h * 0.82)], style["tyre"], "fixed", 60)]
    # rim: a raised lip, then a shallow dish
    parts.append(ring([(r * 0.64, h * 0.80), (r * 0.56, h * 0.96), (r * 0.47, h * 0.66)], TRIM, "accent", 35))
    parts.append(disc(r * 0.47, h * 0.66, "#c4c4c4", "accent"))
    parts.append(disc(r * 0.64, -h * 0.80, "#8a8a8a", "accent"))
    x = side * h * 0.80
    for i in range(style["spokes"]):
        a = 2 * PI * i / style["spokes"] + PI / 2
        d, p = Vector((0, math.cos(a), math.sin(a))), Vector((0, -math.sin(a), math.cos(a)))
        # a flat petal: narrow at the hub, broad in the middle
        shape = [(0.08, -0.07), (0.33, -style["petal"]), (0.54, -0.07), (0.54, 0.07), (0.33, style["petal"]), (0.08, 0.07)]
        back = [Vector((x - side * 0.02, 0, 0)) + d * (u * r) + p * (v * r) for u, v in shape]
        front = [Vector((x + side * 0.045, 0, 0)) + d * ((0.33 + (u - 0.33) * 0.9) * r) + p * (v * r * 0.7) for u, v in shape]
        n = len(shape)
        faces = [[n + j for j in range(n)]] + [[j, (j + 1) % n, n + (j + 1) % n, n + j] for j in range(n)]
        parts.append(mesh(back + front, faces, BODY_WHITE, "paint", 40))
    parts.append(lathe([(r * 0.2, 0), (r * 0.17, 0.07), (r * 0.09, 0.095), (0, 0.1)], style["cap"], "fixed", 8, (x - side * 0.01, 0, 0), (side, 0, 0)))
    a = PI / 2 + PI / style["spokes"]  # the odd one out: a peg between two spokes
    parts.append(lathe([(r * 0.1, 0), (r * 0.085, 0.05), (0, 0.065)], style["peg"], "fixed", 6,
                       (x, math.cos(a) * r * 0.37, math.sin(a) * r * 0.37), (side, 0, 0)))
    o = join(parts, name)
    o.location = centre
    return o


WHEELS = {
    "leaf": dict(tyre="#4a3424", spokes=3, petal=0.21, cap="#f3b43c", peg="#fff1b0"),
    "log": dict(tyre="#54341f", spokes=4, petal=0.15, cap="#e9c185", peg="#d8432f"),
    "jeep": dict(tyre="#2a2a32", spokes=5, petal=0.12, cap="#dfe4ee", peg="#f0a83a"),
}


def wheels(shape, x, yf, yr, rf, wf, rr, wr):
    out = []
    for tag, sx, y, r, w in (("fl", 1, yf, rf, wf), ("fr", -1, yf, rf, wf), ("rl", 1, yr, rr, wr), ("rr", -1, yr, rr, wr)):
        # "left" is the kart's own left: +X when the front points along -Y
        out.append(wheel("wheel_%s_%s" % (shape, tag), (sx * x, y, r), r, w, sx, WHEELS[shape]))
    return out


def axles(x, ys, z):
    return [tube([(-x, y, z), (x, y, z)], 0.055, "#4b3b30", sides=6, caps=False) for y in ys]


# ------------------------------------------------------------------ Leaf Buggy

def leaf_body():
    """A big leaf cupped round the driver: rolled edges, a curled tip at the nose, a stalk at the
    tail, veins, a twig bumper and acorn tail lights."""
    parts = []
    y0, y1 = -1.08, 1.12
    T = 16

    def lerp_keys(t, keys):
        for (a, va), (b, vb) in zip(keys, keys[1:]):
            if t <= b:
                s = (t - a) / (b - a)
                s = s * s * (3 - 2 * s) * 0.5 + s * 0.5
                return va + (vb - va) * s
        return keys[-1][1]

    widths = [(0, 0.17), (0.14, 0.45), (0.32, 0.62), (0.55, 0.67), (0.75, 0.60), (0.9, 0.40), (1, 0.07)]
    walls = [(0, 0.10), (0.18, 0.27), (0.35, 0.40), (0.6, 0.46), (0.82, 0.40), (1, 0.10)]
    lift = [(0, 0.34), (0.13, 0.12), (0.28, 0.0), (0.72, 0.0), (0.88, 0.09), (1, 0.30)]
    # half a cross-section, centre to rolled edge: (share of half width, share of wall height)
    cross = [(0.0, 0.0), (0.36, 0.035), (0.70, 0.13), (0.92, 0.42), (1.01, 0.76), (0.96, 1.0), (0.83, 0.97)]

    def surf(t, k, side):
        """Point on the leaf; k indexes `cross` (may be fractional)."""
        i = min(int(k), len(cross) - 2)
        f = k - i
        cx = cross[i][0] * (1 - f) + cross[i + 1][0] * f
        cz = cross[i][1] * (1 - f) + cross[i + 1][1] * f
        saw = [-0.02, 0.11, -0.06][int(round(t * T)) % 3] if 0.05 < t < 0.95 else 0.0
        w = lerp_keys(t, widths) * (1 + saw * max(0, (cx - 0.7) / 0.3))
        z = 0.325 + lerp_keys(t, lift) + cz * lerp_keys(t, walls) - (0.028 if k < 0.5 else 0.0)
        return Vector((side * cx * w, y0 + t * (y1 - y0), z))

    ks = list(range(len(cross)))

    def row(t):
        return [surf(t, k, -1) for k in ks[::-1]] + [surf(t, k, 1) for k in ks[1:]]

    rows = [row(i / T) for i in range(T + 1)]
    # the nose tip rolls up and back into a scroll
    half = [p.x for p in rows[0]]
    base = rows[0][len(cross) - 1]
    curl = []
    cy, cz, R = y0, base.z + 0.17, 0.17
    for i in range(1, 8):
        a = i / 7 * PI * 1.6
        rr = R * (1 - 0.45 * i / 7)
        y, z = cy - rr * math.sin(a), cz - rr * math.cos(a) + (R - rr) * 0.3
        k = 1 - 0.8 * i / 7
        curl.append([Vector((hx * k, y, z + (p.z - base.z) * k * 0.7)) for hx, p in zip(half, rows[0])])
    rows = curl[::-1] + rows
    blade = grid(rows, BODY_WHITE, "paint", sharp=70, fix_normals=False)
    up = blade.data.polygons[len(blade.data.polygons) // 2].normal.z
    if up < 0:
        blade.data.flip_normals()
    n = len(rows[0])
    # paler toward the rolled edge, a soft shade along the fold
    vcolor(blade, lambda i: ["#ffffff", "#f4f4f4", "#e8e8e8", "#e6e6e6", "#f2f2f2", "#fbfbfb", "#d8d8d8"][min(abs(i % n - (n // 2)), 6)])
    m = blade.modifiers.new("thick", "SOLIDIFY")
    m.thickness, m.offset, m.use_even_offset = 0.05, 0.0, False
    apply_modifiers(blade)
    shade(blade, 65)
    parts.append(blade)

    # veins: a midrib inside, and side veins on both faces of the walls
    parts.append(tube([surf(t, 0, 1) + Vector((0, 0, 0.035)) for t in (0.0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 0.95)],
                      [0.035, 0.04, 0.042, 0.04, 0.036, 0.03, 0.022, 0.012], TRIM, "accent", sides=4, caps=False))
    for s in (-1, 1):
        for t in (0.17, 0.35, 0.53, 0.71):
            for off in (-0.036, 0.036) if t in (0.35, 0.53) else (-0.036,):  # inside too, amidships
                path = []
                for k, dt in ((0.3, 0.0), (1.8, 0.045), (3.2, 0.10), (4.5, 0.15)):
                    p, q, t2 = surf(t + dt, k, s), surf(t + dt, k + 0.3, s), surf(t + dt + 0.01, k, s)
                    nrm = (q - p).cross(t2 - p).normalized()
                    if nrm.z < 0:
                        nrm = -nrm
                    path.append(p + nrm * off)
                parts.append(tube(path, [0.028, 0.025, 0.018, 0.008], TRIM, "accent", sides=3, caps=False))

    # a second leaf standing up behind the seat as a back rest, veins facing the chase camera
    stem = spline([(0, 0.56, 0.40), (0, 0.74, 0.70), (0, 0.84, 1.02), (0, 1.02, 1.30)], 3)
    wid = [0.12, 0.25, 0.36, 0.43, 0.39, 0.40, 0.28, 0.24, 0.09, 0.006]

    def face(i, u):
        return stem[i] + Vector((u * wid[i], -0.14 * u * u + 0.03 * abs(u), 0))

    back = [[face(i, u) for u in (-1, -0.55, 0, 0.55, 1)] for i in range(len(stem))]
    o = grid(back, BODY_WHITE, "paint", sharp=60)
    vcolor(o, lambda i: ["#fbfbfb", "#e6e6e6", "#ffffff", "#e6e6e6", "#fbfbfb"][i % 5])
    m = o.modifiers.new("thick", "SOLIDIFY")
    m.thickness, m.offset = 0.05, 0.0
    apply_modifiers(o)
    shade(o, 65)
    parts.append(o)
    lift_off = Vector((0, 0.045, 0))
    parts.append(tube([stem[i] + lift_off for i in (0, 2, 4, 6, 8)], [0.042, 0.038, 0.03, 0.022, 0.008], TRIM, "accent", sides=4, caps=False))
    for i in (1, 3, 5):
        for u in (-1, 1):
            parts.append(tube([stem[i] + lift_off, face(i + 1, u * 0.45) + lift_off, face(i + 2, u * 0.82) + lift_off * 0.8],
                              [0.026, 0.018, 0.006], TRIM, "accent", sides=3, caps=False))

    # two leaf mudguards arching over the rear wheels
    for s in (-1, 1):
        rows, spine = [], []
        for i, (deg, w) in enumerate(zip((35, 58, 80, 102, 124, 147, 166), (0.04, 0.17, 0.22, 0.20, 0.16, 0.09, 0.006))):
            a = math.radians(deg)
            r = 0.50 + 0.012 * i * i / 4
            c = Vector((s * (0.84 + 0.02 * i), 0.80 - math.cos(a) * r, 0.41 + math.sin(a) * r))
            out = Vector((0, -math.cos(a), math.sin(a)))
            rows.append([c + Vector((u * w, 0, 0)) - out * (0.05 * abs(u)) for u in (-1, -0.5, 0, 0.5, 1)])
            spine.append(c + out * 0.02)
        o = grid(rows, BODY_WHITE, "paint", sharp=60)
        vcolor(o, lambda i: ["#ffffff", "#ececec", "#dddddd", "#ececec", "#ffffff"][i % 5])
        m = o.modifiers.new("thick", "SOLIDIFY")
        m.thickness, m.offset = 0.035, 0.0
        apply_modifiers(o)
        shade(o, 65)
        parts.append(o)
        parts.append(tube(spine, [0.022, 0.03, 0.028, 0.024, 0.02, 0.015, 0.006], TRIM, "accent", sides=3, caps=False))
        parts.append(tube([(s * 0.5, 0.55, 0.66), (s * 0.72, 0.52, 0.86)], 0.03, "#7a4f2c", sides=4, caps=False))

    # seat moss and a seed-pod dashboard
    parts.append(rbox((0.56, 0.46, 0.14), (0, 0.22, 0.42), "#8fbf45", bevel=0.065, seg=1, sharp=70))
    parts.append(ball(0.21, (0, -0.62, 0.45), "#f6d868", scale=(1.25, 1.0, 0.75), seg=8, rings=5))
    for s in (-1, 1):
        parts.append(lathe([(0.075, -0.02), (0.055, 0.04), (0, 0.075)], "#fff3b8", seg=6, loc=(s * 0.1, -0.65, 0.57)))

    # the stalk, curling up from the tail
    pts = spline([(0, 1.03, 0.60), (0, 1.22, 0.66), (0, 1.34, 0.82), (0, 1.29, 0.96), (0, 1.19, 0.93), (0, 1.21, 0.85)], 2)
    parts.append(tube(pts, [0.062 - 0.035 * i / (len(pts) - 1) for i in range(len(pts))], "#8a6234", sides=5))

    # twig bumper with forked ends and two leaflets
    bark = "#7a4f2c"
    parts.append(tube(spline([(-0.62, -1.10, 0.43), (-0.3, -1.29, 0.40), (0.05, -1.31, 0.44), (0.34, -1.27, 0.39), (0.63, -1.09, 0.45)], 2), 0.062, bark, sides=6))
    for s in (-1, 1):
        parts.append(tube([(s * 0.34, -1.27, 0.40), (s * 0.48, -1.34, 0.53), (s * 0.52, -1.33, 0.64)], [0.045, 0.03, 0.022], bark, sides=5))
        parts.append(tube([(s * 0.2, -1.29, 0.42), (s * 0.18, -0.98, 0.52)], 0.04, bark, sides=5, caps=False))
        parts.append(ball(0.11, (s * 0.54, -1.33, 0.70), "#a6d64a", scale=(0.8, 0.4, 1.25), seg=6, rings=4))

    # acorn tail lights on twig stalks
    for s in (-1, 1):
        x, y, z = s * 0.46, 1.02, 0.67
        parts.append(tube([(s * 0.30, 0.82, 0.60), (x, y - 0.04, z)], 0.04, bark, sides=5, caps=False))
        parts.append(lathe([(0, -0.02), (0.085, 0.01), (0.13, 0.09), (0.135, 0.17), (0.11, 0.2)], "#ff7a2a", seg=8, loc=(x, y + 0.19, z), axis=(0, -1, 0)))
        parts.append(lathe([(0.15, 0), (0.16, 0.05), (0.11, 0.11), (0.035, 0.135), (0, 0.14)], "#6b4423", seg=8, loc=(x, y + 0.04, z), axis=(0, -1, 0), sharp=30))
        parts.append(tube([(x, y - 0.08, z), (x, y - 0.14, z + 0.06)], 0.025, "#6b4423", sides=4))

    parts += axles(0.72, (-0.82, 0.80), 0.40)
    return join(parts, "body_leaf")


def leaf_kart():
    return [leaf_body()] + wheels("leaf", 0.84, -0.80, 0.80, 0.39, 0.32, 0.41, 0.35), (0, 0.15, 0.55), (0, 1.22, 0.48)


# ------------------------------------------------------------------ Log Racer

def log_body():
    """A hollowed log: ridged bark (team colour), a smooth oval cockpit, growth rings on the cut
    ends, two rope bands, a branch stump and a few mushrooms."""
    parts = []
    A, B, ZC = 0.60, 0.47, 0.72
    ya, yb = -0.68, 0.64  # cockpit opening
    N = 24

    def opening(y):
        u = (y - (ya + yb) / 2) / ((yb - ya) / 2)
        return 1.08 * max(0.0, 1 - u * u) ** 0.42 if abs(u) < 1 else 0.0

    inside = [(ya + yb) / 2 - math.cos(PI * i / 10) * (yb - ya) / 2 for i in range(11)]
    ys = [-1.12, -1.05, -0.88] + inside + [0.82, 0.98, 1.05]

    def grow(y):  # the log is a little fatter at both ends, with a soft lip
        return {0: 0.95, len(ys) - 1: 0.95, 1: 1.035, len(ys) - 2: 1.035}.get(ys.index(y), 1.0)

    def pt(y, th, k):
        return Vector((math.sin(th) * A * k, y, ZC + math.cos(th) * B * k))

    def angle(y, j):
        a = opening(y)
        return a + (2 * PI - 2 * a) * j / N

    def bark_k(y, j):
        ridge = 1.035 if j % 2 else 0.965
        wob = 0.014 * math.sin(j * 2.3 + y * 7.0) + 0.012 * math.sin(j * 5.1 - y * 3.0)
        return (ridge + wob) * grow(y)

    outer = [[pt(y, angle(y, j), bark_k(y, j)) for j in range(N + 1)] for y in ys]
    o = grid(outer, BODY_WHITE, "paint", sharp=55, fix_normals=False)
    if o.data.polygons[N // 2].normal.z > 0:  # middle column of the first strip is underneath
        o.data.flip_normals()
    vcolor(o, lambda i: "#fafafa" if (i % (N + 1)) % 2 else "#a6a6a6")
    shade(o, 55)
    parts.append(o)

    # inner wall and the rounded lip of the opening, both pale wood
    op = inside
    inner = [[pt(y, angle(y, j), 0.79) for j in range(N + 1)] for y in op]
    o = grid(inner, "#c99a62", sharp=60)
    o.data.update()
    top = o.data.polygons[N // 2]
    if (Vector((0, top.center.y, ZC)) - top.center).dot(top.normal) < 0:
        o.data.flip_normals()
    parts.append(o)
    for j in (0, N):
        lip = []
        for y in op:
            a = angle(y, j)
            lip.append([pt(y, a, bark_k(y, j)), pt(y, a, 1.075), pt(y, a, 0.93) + Vector((0, 0, 0.035)), pt(y, a, 0.79)])
        o = grid(lip, "#eccb8e", sharp=55)
        o.data.update()
        if sum((p.normal.z for p in o.data.polygons)) < 0:
            o.data.flip_normals()
        parts.append(o)

    # cut ends: bark edge, pale wood, darker growth rings
    rings = [(0.95, "#8a5a33"), (0.82, "#efd29a"), (0.58, "#b98350"), (0.46, "#f2d8a4"), (0.18, "#b98350"), (0.0, "#b98350")]
    for y, s in ((ys[0], -1), (ys[-1], 1)):
        for (r0, c0), (r1, c1) in zip(rings, rings[1:]):
            k0 = [bark_k(y, j) if r0 > 0.9 else r0 for j in range(N)]
            rows = [[pt(y + s * 0.012 * (1 - r0), 2 * PI * j / N, k0[j]) for j in range(N)],
                    [pt(y + s * 0.012 * (1 - r1), 2 * PI * j / N, r1) for j in range(N)]]
            o = grid(rows, c1 if r0 > 0.9 else c0, closed=True, sharp=30, fix_normals=r1 > 0)
            if r1 == 0:
                bm = bmesh.new()
                bm.from_mesh(o.data)
                bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
                bm.to_mesh(o.data)
                bm.free()
            o.data.update()
            if o.data.polygons[0].normal.y * s < 0:
                o.data.flip_normals()
            parts.append(o)

    # rope bands in the accent colour, ahead of and behind the cockpit
    for y in (-0.87, 0.82):
        rows = [[pt(y + dy, 2 * PI * j / 20, k) for j in range(20)] for dy, k in ((-0.08, 1.0), (-0.035, 1.09), (0.035, 1.09), (0.08, 1.0))]
        parts.append(grid(rows, TRIM, "accent", closed=True, sharp=55))

    # seat cushion
    parts.append(rbox((0.60, 0.46, 0.14), (0, 0.22, 0.56), "#8a4a2c", bevel=0.065, seg=1, sharp=70))
    parts.append(rbox((0.66, 0.12, 0.42), (0, 0.51, 0.80), "#8a4a2c", bevel=0.055, seg=1, sharp=70, rot=(-0.18, 0, 0)))

    def mushroom(x, y, z, s, lean=(0, 0, 1), dots=True):
        up = Vector(lean).normalized()
        base = Vector((x, y, z))
        parts.append(lathe([(0.075 * s, 0), (0.055 * s, 0.09 * s), (0.065 * s, 0.17 * s)], "#f6ead0", seg=7, loc=base, axis=up))
        parts.append(lathe([(0.05 * s, 0.15 * s), (0.19 * s, 0.14 * s), (0.20 * s, 0.19 * s), (0.155 * s, 0.27 * s), (0.08 * s, 0.315 * s), (0, 0.33 * s)],
                           "#e5432f", seg=10, loc=base, axis=up, sharp=50))
        if dots:
            q = Vector((0, 0, 1)).rotation_difference(up)
            for a, rr, h in ((0.2, 0.135, 0.268), (1.9, 0.11, 0.293), (3.4, 0.145, 0.258), (4.9, 0.11, 0.29), (0, 0, 0.325)):
                p = base + q @ Vector((math.cos(a) * rr * s, math.sin(a) * rr * s, h * s))
                n = q @ Vector((math.cos(a) * rr, math.sin(a) * rr, 0.09 if rr else 1))
                parts.append(lathe([(0.042 * s, -0.01 * s), (0, 0.022 * s)], "#fff8ea", seg=6, loc=p, axis=n))

    mushroom(0.05, -0.95, 1.15, 1.25, (0.05, -0.25, 1))
    mushroom(-0.20, -0.82, 1.14, 0.75, (-0.3, 0, 1), dots=False)
    mushroom(-0.50, 0.93, 0.98, 1.0, (-0.6, 0.1, 1))

    # branch stump with a cut top and two leaves
    parts.append(tube([(0.45, 0.72, 0.98), (0.60, 0.77, 1.14), (0.66, 0.79, 1.24)], [0.12, 0.085, 0.075], "#b4b4b4", "paint", sides=8, caps=False))
    parts.append(lathe([(0.075, 0), (0.06, 0.02), (0, 0.025)], "#efd29a", seg=8, loc=(0.66, 0.79, 1.24), axis=(0.5, 0.17, 0.85)))
    for dx, dy, rz in ((0.14, -0.08, -0.5), (0.02, 0.16, 1.1)):
        leaf = ball(0.14, (0, 0, 0), "#7cc74a", scale=(1.25, 0.6, 0.18), seg=8, rings=4)
        leaf.data.transform(Matrix.Translation((0.62 + dx, 0.78 + dy, 1.19)) @ euler((0, -0.45, rz)))
        parts.append(leaf)

    # wooden bumper peg and twin exhaust stubs
    parts.append(tube([(-0.46, -1.20, 0.45), (0.46, -1.20, 0.45)], 0.085, "#b37c46", sides=8))
    for s in (-1, 1):
        parts.append(lathe([(0.088, 0), (0.092, 0.035), (0.06, 0.035)], "#efd29a", seg=8, loc=(s * 0.46, -1.20, 0.45), axis=(s, 0, 0)))
        parts.append(tube([(s * 0.3, -1.19, 0.45), (s * 0.3, -1.0, 0.5)], 0.05, "#b37c46", sides=6, caps=False))
        parts.append(lathe([(0.07, 0), (0.085, 0.2), (0.095, 0.21), (0.06, 0.215), (0.055, 0.1)], "#9c928a", seg=8, loc=(s * 0.23, 1.0, 0.46), axis=(0, 1, 0)))

    parts += axles(0.72, (-0.80, 0.80), 0.42)
    return join(parts, "body_log")


def log_kart():
    return [log_body()] + wheels("log", 0.83, -0.80, 0.80, 0.40, 0.35, 0.42, 0.38), (0, 0.15, 0.78), (0, 1.26, 0.46)


# ------------------------------------------------------------------ Safari Jeep

def jeep_body():
    """A chunky open-top toy jeep: rounded hood, door dips, arched fenders, round headlights,
    a low windscreen, a roll bar and a spare wheel on the back."""
    parts = []
    DARK = "#4a3d36"
    parts.append(rbox((0.94, 2.05, 0.20), (0, -0.02, 0.36), DARK, bevel=0.07, seg=2))

    # hood: narrower and lower toward the nose
    def nose(x, y, z):
        f = 0.5 - y / 0.68  # 0 at the back, 1 at the front
        return (x * (1 - 0.12 * f), y, z - (0.09 * f if z > 0 else 0))
    parts.append(rbox((1.04, 0.68, 0.52), (0, -0.84, 0.68), BODY_WHITE, "paint", bevel=0.17, seg=3, shape=nose))
    parts.append(rbox((0.30, 0.50, 0.05), (0, -0.83, 0.904), TRIM, "accent", bevel=0.02, seg=1, rot=(0.13, 0, 0)))

    # side walls with a low door opening, drawn as one outline and extruded
    outline = [(-0.55, 0.40), (-0.55, 0.96), (-0.37, 0.98), (-0.22, 0.95), (-0.12, 0.80), (0.02, 0.73), (0.24, 0.73),
               (0.36, 0.81), (0.46, 0.96), (0.62, 1.00), (1.00, 0.98), (1.04, 0.86), (1.04, 0.40)]
    for s in (-1, 1):
        n = len(outline)
        verts = [Vector((s * x, y, z)) for x in (0.45, 0.62) for y, z in outline]
        faces = [list(range(n)), list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
        o = mesh(verts, faces, BODY_WHITE, "paint", 50)
        m = o.modifiers.new("round", "BEVEL")
        m.width, m.segments, m.limit_method, m.angle_limit = 0.055, 1, "ANGLE", math.radians(25)
        apply_modifiers(o)
        shade(o, 62)
        parts.append(o)
        # padded trim along the door sill and a round badge on the door
        parts.append(tube([(s * 0.535, -0.22, 0.955), (s * 0.535, -0.10, 0.815), (s * 0.535, 0.03, 0.745), (s * 0.535, 0.23, 0.745),
                           (s * 0.535, 0.35, 0.82), (s * 0.535, 0.46, 0.965)], 0.048, DARK, sides=5))
        parts.append(lathe([(0.15, 0), (0.135, 0.025), (0, 0.032)], TRIM, "accent", 8, (s * 0.615, 0.11, 0.55), (s, 0, 0)))

    parts.append(rbox((1.08, 0.18, 0.56), (0, 0.98, 0.70), BODY_WHITE, "paint", bevel=0.075, seg=2))  # tailgate
    parts.append(rbox((1.04, 0.14, 0.50), (0, -0.50, 0.72), BODY_WHITE, "paint", bevel=0.055, seg=1, sharp=70))  # scuttle

    # arched fenders over all four wheels
    for s in (-1, 1):
        for cy in (-0.82, 0.82):
            rows = []
            for i in range(7):
                a = math.radians(14 + i * (152 / 6))
                sect = [(0.56, 0.485), (0.56, 0.575), (0.66, 0.60), (0.96, 0.585), (1.02, 0.545), (0.99, 0.495)]
                rows.append([Vector((s * x, cy - math.cos(a) * r, 0.42 + math.sin(a) * r)) for x, r in sect])
            o = grid(rows, BODY_WHITE, "paint", closed=True, sharp=55)
            n = 6
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bm.verts.ensure_lookup_table()
            for base, flip in ((0, 1), (6 * n, -1)):
                bm.faces.new([bm.verts[base + i] for i in range(n)][::flip])
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(o.data)
            bm.free()
            paint(o, BODY_WHITE, "paint")
            shade(o, 55)
            parts.append(o)
        parts.append(rbox((0.24, 0.66, 0.08), (s * 0.70, 0.0, 0.40), DARK, bevel=0.03, seg=1))  # running board

    # grille, headlights, bumpers
    parts.append(rbox((0.50, 0.07, 0.30), (0, -1.18, 0.62), TRIM, "accent", bevel=0.03, seg=2))
    for x in (-0.15, -0.05, 0.05, 0.15):
        parts.append(rbox((0.052, 0.03, 0.22), (x, -1.222, 0.62), DARK, bevel=0.012, seg=1))
    for s in (-1, 1):
        parts.append(lathe([(0.15, 0), (0.165, 0.07), (0.14, 0.095), (0.115, 0.085)], TRIM, "accent", 10, (s * 0.37, -1.13, 0.70), (0, -1, 0)))
        parts.append(lathe([(0.117, 0.08), (0.095, 0.115), (0.05, 0.135), (0, 0.14)], "#fff1a0", "fixed", 10, (s * 0.37, -1.13, 0.70), (0, -1, 0), sharp=60))
        parts.append(lathe([(0.03, 0), (0, 0.012)], "#ffffff", seg=6, loc=(s * 0.37 - 0.045, -1.26, 0.745), axis=(0, -1, 0)))
    parts.append(rbox((1.30, 0.17, 0.16), (0, -1.21, 0.40), "#d9d9e0", bevel=0.065, seg=1, sharp=70))
    parts.append(rbox((1.20, 0.15, 0.14), (0, 1.07, 0.42), "#d9d9e0", bevel=0.055, seg=1, sharp=70))

    # windscreen: a fat rounded frame with a low pane
    frame = [(-0.50, -0.49, 0.93), (-0.48, -0.56, 1.22), (-0.42, -0.58, 1.31), (0, -0.59, 1.33), (0.42, -0.58, 1.31), (0.48, -0.56, 1.22), (0.50, -0.49, 0.93)]
    parts.append(tube(spline(frame, 2), 0.048, TRIM, "accent", sides=6, caps=False))
    parts.append(rbox((0.94, 0.03, 0.17), (0, -0.52, 1.05), "#a9def2", bevel=0.01, seg=1, rot=(0.24, 0, 0)))

    # roll bar with two braces down to the tail
    bar = [(-0.51, 0.68, 0.95), (-0.49, 0.73, 1.38), (-0.38, 0.75, 1.51), (0, 0.75, 1.53), (0.38, 0.75, 1.51), (0.49, 0.73, 1.38), (0.51, 0.68, 0.95)]
    parts.append(tube(spline(bar, 2), 0.062, TRIM, "accent", sides=6, caps=False))
    for s in (-1, 1):
        parts.append(tube([(s * 0.46, 0.75, 1.43), (s * 0.52, 1.0, 0.95)], 0.042, TRIM, "accent", sides=6, caps=False))

    # seats
    parts.append(rbox((0.66, 0.48, 0.14), (0, 0.24, 0.52), "#a8602f", bevel=0.065, seg=2))
    parts.append(rbox((0.70, 0.15, 0.50), (0, 0.55, 0.78), "#a8602f", bevel=0.07, seg=2, rot=(-0.16, 0, 0)))

    # spare wheel: tyre, rim, three lugs
    c = (0, 1.16, 0.76)
    parts.append(lathe([(0.19, -0.07), (0.27, -0.10), (0.325, -0.065), (0.34, 0), (0.325, 0.065), (0.27, 0.10), (0.19, 0.08)],
                       "#2a2a32", "fixed", 12, c, (0, 1, 0), sharp=60))
    parts.append(lathe([(0.20, 0.075), (0.17, 0.10), (0.10, 0.075), (0, 0.085)], TRIM, "accent", 12, c, (0, 1, 0), sharp=35))
    for i in range(3):
        a = PI / 2 + i * 2 * PI / 3
        parts.append(lathe([(0.035, 0), (0, 0.025)], DARK, seg=6, loc=(math.cos(a) * 0.075, 1.237, 0.76 + math.sin(a) * 0.075), axis=(0, 1, 0)))

    for s in (-1, 1):  # tail lights and exhaust pipes
        parts.append(lathe([(0.085, 0), (0.08, 0.035), (0.05, 0.06), (0, 0.068)], "#ff4a38", "fixed", 8, (s * 0.43, 1.065, 0.76), (0, 1, 0)))
        parts.append(lathe([(0.055, 0), (0.065, 0.22), (0.075, 0.23), (0.045, 0.235), (0.04, 0.12)], "#9a9298", "fixed", 7, (s * 0.30, 0.96, 0.33), (0, 1, 0)))

    parts += axles(0.72, (-0.82, 0.82), 0.42)
    return join(parts, "body_jeep")


def jeep_kart():
    return [jeep_body()] + wheels("jeep", 0.82, -0.82, 0.82, 0.41, 0.34, 0.42, 0.37), (0, 0.18, 0.62), (0, 1.22, 0.34)


# ------------------------------------------------------------------ finish and export

def compact(path):
    """Shrink the .glb with KHR_mesh_quantization (three.js reads it natively): positions become
    16-bit (scaled back by the node) and normals 8-bit. Colours are left as exported."""
    raw = open(path, "rb").read()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20 + jlen])
    blob = raw[28 + jlen:]
    acc, views = doc["accessors"], doc["bufferViews"]
    kinds = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}
    width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}

    def read(i):
        a, v = acc[i], views[acc[i]["bufferView"]]
        assert "byteStride" not in v
        return np.frombuffer(blob, kinds[a["componentType"]], a["count"] * width[a["type"]],
                             v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(a["count"], -1)

    out, new_views = bytearray(), []

    def write(data, target, stride=None):
        while len(out) % 4:
            out.append(0)
        view = {"buffer": 0, "byteOffset": len(out), "byteLength": data.nbytes, "target": target}
        if stride:
            view["byteStride"] = stride
        new_views.append(view)
        out.extend(data.tobytes())
        return len(new_views) - 1

    data = [read(i) for i in range(len(acc))]
    scales, done = {}, set()
    for m, me in enumerate(doc["meshes"]):
        scales[m] = scale = float(max(np.abs(data[p["attributes"]["POSITION"]]).max() for p in me["primitives"]))
        for prim in me["primitives"]:
            for name, i in list(prim["attributes"].items()) + [("index", prim["indices"])]:
                if i in done:  # the exporter shares identical index lists between meshes
                    assert name == "index"
                    continue
                done.add(i)
                a, d = acc[i], data[i]
                a.pop("byteOffset", None)
                if name in ("POSITION", "NORMAL"):
                    ctype, top, kind = (5122, 32767, np.int16) if name == "POSITION" else (5120, 127, np.int8)
                    q = np.zeros((len(d), 4), kind)  # fourth column is padding
                    q[:, :3] = np.round(np.clip(d / (scale if name == "POSITION" else 1), -1, 1) * top)
                    a.update(componentType=ctype, normalized=True, bufferView=write(q, 34962, q.itemsize * 4))
                    if name == "POSITION":
                        a["min"], a["max"] = q[:, :3].min(axis=0).tolist(), q[:, :3].max(axis=0).tolist()
                else:
                    a["bufferView"] = write(d, 34963 if name == "index" else 34962)
    assert len(done) == len(acc)
    for node in doc["nodes"]:
        if "mesh" in node:
            assert "scale" not in node and "children" not in node
            node["scale"] = [scales[node["mesh"]]] * 3
    while len(out) % 4:
        out.append(0)
    doc.update(bufferViews=new_views, buffers=[{"byteLength": len(out)}],
               extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"])
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text)
        f.write(struct.pack("<I4s", len(out), b"BIN\x00") + bytes(out))
    return os.path.getsize(path)


def gradient(obj, low=0.70, z0=0.25, z1=1.15):
    """Darker toward the ground, full colour higher up."""
    me = obj.data
    layer = me.color_attributes[LAYER]
    for loop in me.loops:
        z = (obj.matrix_world @ me.vertices[loop.vertex_index].co).z
        s = min(1.0, max(0.0, (z - z0) / (z1 - z0)))
        k = low + (1 - low) * s * s * (3 - 2 * s)
        c = layer.data[loop.index].color
        layer.data[loop.index].color = (c[0] * k, c[1] * k, c[2] * k, 1.0)


def build():
    reset()
    everything, table = [], []
    for i, (shape, fn) in enumerate((("leaf", leaf_kart), ("log", log_kart), ("jeep", jeep_kart))):
        objs, seat, exhaust = fn()
        body, wheel_objs = objs[0], objs[1:]
        set_origin(body, (0, 0, 0))
        bpy.context.view_layer.update()
        gradient(body)
        bake_ao([body], strength=0.6, samples=32, distance=0.7)
        # wheels spin, so they only shade themselves
        body.hide_render = True
        for w in wheel_objs:
            for other in wheel_objs:
                other.hide_render = other is not w
            bake_ao([w], strength=0.55, samples=24, distance=0.3)
        for o in objs:
            o.hide_render = False
        markers = [empty("seat_" + shape, seat), empty("exhaust_" + shape, exhaust)]
        everything += objs + markers
        table += [(o.name, tri_count(o)) for o in objs]
        for o in objs + markers:  # park this kart out of the way while the next one bakes
            o.location.x += 100 * (i + 1)
    for i, o in enumerate(everything):
        o.location.x -= 100 * (i // 7 + 1)
    bpy.context.view_layer.update()
    return everything, table


if __name__ == "__main__":
    everything, table = build()
    export_glb(OUT, everything)
    size = compact(OUT)
    print("\n%-18s %6s" % ("name", "tris"))
    for name, n in table:
        print("%-18s %6d%s" % (name, n, "  OVER BUDGET" if n > (3000 if name.startswith("body") else 420) else ""))
    print("karts.glb %d bytes (%.0f KB)" % (size, size / 1024))
