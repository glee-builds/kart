"""Builds the savanna scenery for the "rich look" test: rich/models/savanna.glb.

One function per model. Every model has its origin on the ground at its base centre and one
material, "fixed". Run with no arguments (bpy module, or blender -b -P).
"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from mathutils import Vector, noise

OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "rich", "models", "savanna.glb"))


# ---------------------------------------------------------------- shared shapes

def mesh_obj(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def mix(a, b, t):
    """Blend two '#hex' or linear colours."""
    a = hex_rgb(a) if isinstance(a, str) else a
    b = hex_rgb(b) if isinstance(b, str) else b
    t = min(1.0, max(0.0, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def tube(name, points, radii, sides, cap=True):
    """A tapered tube along a polyline: trunks and branches."""
    pts = [Vector(p) for p in points]
    verts, faces = [], []
    ref = Vector((1, 0, 0))
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if i == 0 and p.z <= 0.001:
            d = Vector((0, 0, 1))  # the foot stays level on the ground
        u = (ref - d * ref.dot(d)).normalized()
        v = d.cross(u)
        ref = u
        for k in range(sides):
            a = math.tau * k / sides
            verts.append(p + (u * math.cos(a) + v * math.sin(a)) * radii[i])
    for i in range(len(pts) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    if cap:
        tip = len(verts)
        verts.append(pts[-1] + (pts[-1] - pts[-2]).normalized() * radii[-1] * 0.5)
        base = (len(pts) - 1) * sides
        faces += [(base + k, base + (k + 1) % sides, tip) for k in range(sides)]
    return mesh_obj(name, verts, faces)


def pad(centre, rx, ry, top, under, sides, seed, lump=0.12):
    """A flat leaf pad: domed lumpy top, scalloped rim, soft shallow underside. 10 * sides triangles."""
    rnd = random.Random(seed)
    cx, cy, cz = centre
    # (radius fraction, height, half-step turn)
    rings = [(0.55, top * 0.88, 0), (0.86, top * 0.56, 1), (1.0, top * 0.08, 0), (0.93, -under * 0.55, 0), (0.64, -under, 1)]
    verts = [(cx, cy, cz + top)]
    for r, h, half in rings:
        for k in range(sides):
            a = math.tau * (k + 0.5 * half) / sides
            scallop = (0.055 if k % 2 else -0.055) if r > 0.9 else 0.0
            if r == 0.93:
                s_prev = verts[-sides]  # tuck the lower lip in under the rim vertex above it
                verts.append((cx + (s_prev[0] - cx) * 0.93, cy + (s_prev[1] - cy) * 0.93, cz + h))
                continue
            s = r * (1 + scallop + rnd.uniform(-lump, lump) * (1.0 if r > 0.8 else 0.5))
            z = h + rnd.uniform(-lump, lump) * top * (0.9 if r < 0.95 else 0.6)
            verts.append((cx + math.cos(a) * rx * s, cy + math.sin(a) * ry * s, cz + z))
    bottom = len(verts)
    verts.append((cx, cy, cz - under * 0.45))
    faces = [(0, 1 + k, 1 + (k + 1) % sides) for k in range(sides)]
    for i in range(4):
        a0, b0 = 1 + i * sides, 1 + (i + 1) * sides
        turn = rings[i + 1][2] - rings[i][2]  # +1 the next ring leads by half a step, -1 it trails
        for k in range(sides):
            n = (k + 1) % sides
            if turn >= 0:
                faces += [(a0 + k, b0 + k, a0 + n), (a0 + n, b0 + k, b0 + n)]
            else:
                faces += [(a0 + k, b0 + n, a0 + n), (a0 + k, b0 + k, b0 + n)]
    last = 1 + 4 * sides
    faces += [(last + (k + 1) % sides, last + k, bottom) for k in range(sides)]
    return mesh_obj("pad", verts, faces)


def leaf_pad(centre, rx, ry, top, under, sides, seed, greens=("#3c6b30", "#6fa43a", "#9ac943"), lump=0.12):
    o = pad(centre, rx, ry, top, under, sides, seed, lump)
    paint(o, greens[1])
    smooth(o, 75)
    cz = centre[2]
    low, mid, high = greens

    def col(p, n):
        h = (p.z - cz) / top
        if h < -0.05:
            return mix(low, mid, 0.4)
        c = mix(mid, high, (h - 0.1) * 1.15)
        c = mix(low, c, 0.55 + h * 1.6)
        # soft patches so a pad is not one flat sheet of colour
        k = 1 + 0.16 * noise.noise(p * 0.9 + Vector((seed, 0, 0)))
        return tuple(x * k for x in c)
    paint_by(o, col)
    return o


def icosphere(radius, subdiv, loc=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.select_set(False)
    return o


def displace(obj, amount, freq, seed):
    """Push vertices along their normals with smooth noise."""
    me = obj.data
    normals = [v.normal.copy() for v in me.vertices]
    off = Vector((seed * 7.3, seed * 3.1, seed * 5.7))
    for v, n in zip(me.vertices, normals):
        v.co += n * amount * noise.noise(v.co * freq + off)
    me.update()


def cut_ground(obj):
    """Slice off everything below the ground and leave the underside open."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0),
                           plane_no=(0, 0, 1), clear_inner=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.02)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def decimate_to(obj, budget):
    """Collapse edges until the mesh has at most `budget` triangles."""
    target = budget
    base = obj.data.copy()
    while True:
        obj.data = base.copy()
        n = tri_count(obj)
        m = obj.modifiers.new("d", "DECIMATE")
        m.ratio = min(1.0, target / n)
        m.use_collapse_triangulate = True
        apply_modifiers(obj)
        if tri_count(obj) <= budget:
            return obj
        target -= 4


def remesh(obj, voxel):
    m = obj.modifiers.new("r", "REMESH")
    m.mode = "VOXEL"
    m.voxel_size = voxel
    return apply_modifiers(obj)


def colours_of(obj):
    col = obj.data.color_attributes[LAYER]
    a = np.empty(len(col.data) * 4, dtype=np.float32)
    col.data.foreach_get("color", a)
    return a.reshape(-1, 4)


def shade(obj, strength=0.7, distance=1.5, floor=0.55):
    """bake_ao with the ground as a caster, never darker than `floor` (buried vertices of
    overlapping parts would otherwise smear black into what shows)."""
    base = colours_of(obj).copy()
    g = mesh_obj("ao_ground", [(-30, -30, -0.12), (30, -30, -0.12), (30, 30, -0.12), (-30, 30, -0.12)], [(0, 1, 2, 3)])
    bake_ao([obj], strength=strength, samples=48, distance=distance)
    bpy.data.objects.remove(g, do_unlink=True)
    out = colours_of(obj)
    out[:, :3] = np.maximum(out[:, :3], base[:, :3] * floor)
    obj.data.color_attributes[LAYER].data.foreach_set("color", out.ravel())


def finish(parts, name):
    o = join(parts, name)
    set_origin(o, (0, 0, 0))
    return o


# ---------------------------------------------------------------- the models

def bark(o, dark, light, height, seed):
    """Trunk colour: dark at the foot, lighter higher up, with vertical streaks."""
    def col(p, n):
        c = mix(dark, light, 0.15 + p.z / height)
        k = 1 + 0.22 * noise.noise(Vector((p.x * 2.6 + seed, p.y * 2.6, p.z * 0.35)))
        return tuple(x * k for x in c)
    paint(o, light)
    paint_by(o, col)


def acacia():
    wood = [
        tube("trunk", [(0, 0, 0), (0.05, 0, 0.45), (0.45, 0.05, 1.5), (0.62, 0, 2.5), (0.45, 0, 3.0)],
             [0.62, 0.42, 0.33, 0.31, 0.27], 8, cap=False),
        tube("left", [(0.55, 0, 2.65), (-0.15, 0, 3.7), (-1.05, -0.2, 4.6), (-1.5, -0.3, 5.9)], [0.27, 0.22, 0.17, 0.1], 7),
        tube("right", [(0.55, 0, 2.6), (1.35, 0.2, 3.55), (2.2, 0.4, 4.2), (2.75, 0.55, 5.1)], [0.25, 0.2, 0.15, 0.09], 7),
        tube("middle", [(-0.1, 0, 3.6), (0.45, -0.5, 4.7), (0.75, -0.9, 6.0)], [0.16, 0.12, 0.08], 6),
        tube("spur", [(-1.0, -0.2, 4.55), (-2.2, 0.35, 5.1), (-2.7, 0.6, 5.85)], [0.12, 0.09, 0.06], 6),
    ]
    for i, o in enumerate(wood):
        bark(o, "#4a3120", "#80593a", 5.0, i)
        smooth(o, 60)
    pads = [
        leaf_pad((-0.6, -0.1, 6.0), 3.5, 3.2, 0.75, 0.26, 22, 1),
        leaf_pad((1.5, -1.1, 5.85), 2.5, 2.2, 0.6, 0.22, 18, 2, ("#376530", "#5f9634", "#86b940")),
        leaf_pad((-2.6, 0.9, 5.8), 2.1, 2.0, 0.55, 0.22, 16, 3, ("#376530", "#659c36", "#8fc040")),
        leaf_pad((0.0, 0.5, 6.42), 2.3, 2.1, 0.5, 0.2, 18, 4, ("#4a7c34", "#86b940", "#aed24c")),
        leaf_pad((2.95, 0.7, 5.0), 1.75, 1.65, 0.52, 0.2, 16, 5, ("#376530", "#6fa43a", "#93c241")),
    ]
    o = finish(wood + pads, "acacia")
    shade(o, strength=0.6, distance=1.4, floor=0.58)
    return o


def baobab():
    sides = 20
    profile = [(0.0, 2.85), (0.35, 2.55), (1.4, 2.45), (3.0, 2.55), (4.8, 2.35), (6.4, 1.9),
               (7.9, 1.45), (9.0, 1.32), (9.7, 1.45), (10.15, 1.15)]
    verts, faces = [], []
    for i, (z, r) in enumerate(profile):
        for k in range(sides):
            a = math.tau * k / sides
            flute = 1 + (0.07 if k % 2 else -0.05) * (1.0 if z < 8.5 else 0.4) + 0.05 * noise.noise(Vector((k * 1.7, z * 0.4, 0)))
            if z < 0.2:
                flute *= 1 + (0.13 if k % 4 == 0 else -0.03)  # root buttresses
            verts.append((math.cos(a) * r * flute, math.sin(a) * r * flute, z))
    for i in range(len(profile) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    tip = len(verts)
    verts.append((0, 0, 10.55))
    base = (len(profile) - 1) * sides
    faces += [(base + k, base + (k + 1) % sides, tip) for k in range(sides)]
    trunk = mesh_obj("trunk", verts, faces)
    paint(trunk, "#a58763")

    def trunk_col(p, n):
        c = mix("#7a5f45", "#a58763", p.z / 3.0)
        c = mix(c, "#bc9c72", (p.z - 4) / 6)
        a = math.atan2(p.y, p.x)
        k = 1 + 0.2 * noise.noise(Vector((a * 4.0, p.z * 0.28, 1.0))) + (0.1 if int(round(a / math.tau * sides)) % 2 else -0.1)
        return tuple(x * k for x in c)
    paint_by(trunk, trunk_col)
    smooth(trunk, 50)
    parts = [trunk]

    rnd = random.Random(11)
    # (heading in degrees, how far out, crown height, crown radius)
    limbs = [(5, 3.7, 11.4, 1.95), (68, 2.9, 12.35, 1.75), (128, 3.9, 11.6, 2.0),
             (190, 3.0, 12.4, 1.8), (248, 3.8, 11.3, 1.9), (308, 3.1, 12.1, 1.85)]
    crowns = []
    for i, (deg, out, z, r) in enumerate(limbs):
        a = math.radians(deg)
        dx, dy = math.cos(a), math.sin(a)
        pts = [(dx * 0.6, dy * 0.6, 9.3), (dx * 1.55, dy * 1.55, 10.3 + rnd.uniform(-0.1, 0.2)), (dx * out, dy * out, z - 0.15)]
        limb = tube("limb", pts, [0.62, 0.34, 0.15], 7)
        bark(limb, "#6c5039", "#b0906a", 9.0, i)
        smooth(limb, 55)
        parts.append(limb)
        crowns.append((dx * out, dy * out, z, r, deg))
    top = tube("limb", [(0, 0, 9.8), (0.25, -0.15, 11.4), (0.4, -0.3, 12.45)], [0.7, 0.36, 0.16], 7)
    bark(top, "#6c5039", "#b0906a", 9.0, 9)
    smooth(top, 55)
    parts.append(top)
    crowns.append((0.4, -0.3, 12.5, 2.0, 40))
    for i, (x, y, z, r, deg) in enumerate(crowns):
        a = math.radians(deg + 75)
        greens = ("#3f6c2e", "#79ab42", "#a3ca4a") if i % 2 == 0 else ("#38652d", "#6b9e3b", "#92bd45")
        parts.append(leaf_pad((x, y, z), r, r * 0.92, 0.85, 0.34, 12, 20 + i, greens, lump=0.2))
        parts.append(leaf_pad((x + math.cos(a) * r * 0.7, y + math.sin(a) * r * 0.7, z + 0.4), r * 0.62, r * 0.62, 0.6, 0.25, 9, 40 + i, greens, lump=0.2))
    o = finish(parts, "baobab")
    shade(o, strength=0.65, distance=2.0, floor=0.55)
    return o


def rock(name, seed, lumps, cuts, budget=150):
    """A boulder: one or more squashed icospheres merged, roughened, then sliced by flat planes."""
    balls = [icosphere(1.0, 4, loc, scale) for loc, scale in lumps]
    o = join(balls, name) if len(balls) > 1 else balls[0]
    if len(balls) > 1:
        remesh(o, 0.07)
    o.name = o.data.name = name
    displace(o, 0.2, 1.3, seed)
    displace(o, 0.07, 3.0, seed + 3)
    me = o.data
    for normal, dist in cuts:
        n = Vector(normal).normalized()
        for v in me.vertices:
            over = v.co.dot(n) - dist
            if over > 0:
                v.co -= n * over
    me.update()
    cut_ground(o)
    decimate_to(o, budget)
    paint(o, "#a89c88")

    def col(p, nrm):
        c = mix("#877a68", "#a89c88", p.z / 0.45)
        c = mix(c, "#cbbd9f", max(0.0, nrm.z) ** 2 * min(1.0, p.z / 0.6))
        k = 1 + 0.13 * noise.noise(p * 2.2 + Vector((seed, 0, 0)))
        return tuple(x * k for x in c)
    paint_by(o, col)
    smooth(o, 32)
    set_origin(o, (0, 0, 0))
    shade(o, strength=0.65, distance=0.8, floor=0.55)
    return o


def rock_a():
    # one broad boulder with a flat tilted top and a split-off face, and a chock stone against it
    return rock("rock_a", 2,
                [((-0.12, 0, 0.28), (0.95, 0.8, 0.82)), ((0.68, -0.3, 0.08), (0.45, 0.45, 0.48))],
                [((0.18, -0.1, 1), 0.84), ((-1, -0.25, 0.3), 0.89), ((0.25, 1, 0.45), 0.73), ((0.55, -0.8, 0.55), 0.86)])


def rock_b():
    # a taller, leaning two-part rock with a sharp shoulder
    return rock("rock_b", 8,
                [((-0.3, 0.05, 0.3), (0.68, 0.7, 0.9)), ((0.42, 0.02, 0.1), (0.7, 0.62, 0.62))],
                [((-0.45, 0.1, 1), 0.88), ((0.5, 0.15, 1), 0.72), ((0.1, -1, 0.25), 0.62), ((-1, 0.3, 0.2), 0.86), ((0.6, 0.8, 0.2), 0.72)])


def mound():
    def spire(cx, cy, profile, seed, sides=18):
        rnd = random.Random(seed)
        verts, faces = [], []
        for z, r, ox, oy in profile:
            for k in range(sides):
                a = math.tau * k / sides
                s = r * (1 + rnd.uniform(-0.04, 0.04) + 0.13 * math.sin(a * 4 + seed + z * 1.6))
                verts.append((cx + ox + math.cos(a) * s, cy + oy + math.sin(a) * s, z))
        for i in range(len(profile) - 1):
            for k in range(sides):
                a, b = i * sides + k, i * sides + (k + 1) % sides
                faces.append((a, b, b + sides, a + sides))
        faces.append(tuple(range(sides - 1, -1, -1)))
        faces.append(tuple(range((len(profile) - 1) * sides, len(profile) * sides)))
        return mesh_obj("spire", verts, faces)

    parts = [
        spire(0, 0, [(-0.2, 1.15, 0, 0), (0.4, 0.82, 0, 0), (0.95, 0.66, 0.02, 0), (1.3, 0.47, 0, 0), (1.75, 0.45, -0.03, 0.02),
                     (2.2, 0.28, 0.04, 0), (2.55, 0.27, 0.08, -0.02), (2.95, 0.13, 0.1, 0)], 1),
        spire(0.48, -0.25, [(-0.2, 0.55, 0, 0), (0.7, 0.34, 0.05, 0), (1.3, 0.25, 0.1, -0.03), (1.85, 0.12, 0.12, -0.03)], 4),
        spire(-1.05, 0.3, [(-0.2, 0.62, 0, 0), (0.35, 0.42, 0, 0), (0.75, 0.25, -0.04, 0), (1.05, 0.13, -0.05, 0)], 7),
    ]
    o = join(parts, "mound")
    remesh(o, 0.07)
    displace(o, 0.07, 2.4, 5)
    cut_ground(o)
    decimate_to(o, 320)
    paint(o, "#b86f45")

    def col(p, n):
        c = mix("#8c4e30", "#b86f45", p.z / 0.9)
        c = mix(c, "#da9260", (p.z - 1.0) / 2.0)
        k = 1 + 0.14 * noise.noise(Vector((p.x * 1.2, p.y * 1.2, p.z * 3.2)))
        return tuple(x * k for x in c)
    paint_by(o, col)
    smooth(o, 75)
    set_origin(o, (0, 0, 0))
    shade(o, strength=0.7, distance=1.0, floor=0.55)
    return o


def bush():
    balls = [icosphere(r, 4, loc, scale) for r, loc, scale in [
        (0.66, (-0.34, 0.02, 0.36), (1.0, 1.0, 0.95)),
        (0.53, (0.53, 0.18, 0.24), (1.0, 1.0, 0.92)),
        (0.45, (0.2, -0.46, 0.18), (1.1, 1.0, 0.9)),
        (0.36, (0.05, 0.52, 0.16), (1.0, 1.0, 0.9)),
    ]]
    o = join(balls, "bush")
    remesh(o, 0.06)
    displace(o, 0.15, 3.4, 3)  # leafy clumps
    cut_ground(o)
    decimate_to(o, 240)
    paint(o, "#6a9a38")

    def col(p, n):
        c = mix("#3f6c2a", "#6a9a38", p.z / 0.45)
        c = mix(c, "#98c34a", (p.z - 0.4) / 0.6 * max(0.0, n.z + 0.3))
        k = 1 + 0.3 * noise.noise(p * 3.4 + Vector((3 * 7.3, 3 * 3.1, 3 * 5.7)))  # clumps light, gaps dark
        return tuple(x * k for x in c)
    paint_by(o, col)
    smooth(o, 80)
    set_origin(o, (0, 0, 0))
    shade(o, strength=0.7, distance=0.7, floor=0.55)
    return o


def tuft():
    """Seven curved open blades, 5 triangles each."""
    verts, faces, heights = [], [], []
    # (heading in degrees, height, how far the tip bends out, shade)
    blades = [(0, 0.82, 0.42, 0), (55, 1.0, 0.2, 1), (102, 0.68, 0.5, 0), (158, 0.9, 0.36, 1),
              (212, 0.74, 0.48, 0), (262, 0.97, 0.28, 1), (312, 0.62, 0.46, 0)]
    kinds = []
    for deg, h, bend, kind in blades:
        a = math.radians(deg)
        out = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-out.y, out.x, 0))
        i0 = len(verts)
        for t, up, w in [(0.0, 0.0, 0.065), (0.2, 0.46, 0.056), (0.52, 0.81, 0.038)]:
            c = out * (0.07 + bend * t) + Vector((0, 0, up * h))
            verts += [c - side * w, c + side * w]
        verts.append(out * (0.07 + bend) + Vector((0, 0, h)))
        # wound so the face normal points outward and up
        faces += [(i0, i0 + 1, i0 + 3, i0 + 2), (i0 + 2, i0 + 3, i0 + 5, i0 + 4), (i0 + 4, i0 + 5, i0 + 6)]
        kinds += [kind] * 7
        heights += [h] * 7
    o = mesh_obj("tuft", verts, faces)
    paint(o, "#d4b252")
    layer = o.data.color_attributes[LAYER]
    for loop in o.data.loops:
        i = loop.vertex_index
        t = o.data.vertices[i].co.z / heights[i]
        lo, mid, hi = ("#8a7030", "#d4b252", "#f0d77c") if kinds[i] else ("#7c6029", "#bd9a3e", "#e2c25c")
        c = mix(lo, mid, t / 0.55) if t < 0.55 else mix(mid, hi, (t - 0.55) / 0.45)
        layer.data[loop.index].color = (*c, 1.0)
    smooth(o)
    set_origin(o, (0, 0, 0))
    return o


def main():
    reset()
    models = []
    for i, make in enumerate([acacia, baobab, rock_a, rock_b, mound, bush, tuft]):
        o = make()
        o.location.x = 100.0 * (i + 1)  # out of the way while the next one bakes
        models.append(o)
    for o in models:
        o.location = (0, 0, 0)
    size = export_glb(OUT, models)
    print("%-8s %9s  %s" % ("name", "triangles", "size x, y, z (m)"))
    for o in models:
        print("%-8s %9d  %s" % (o.name, tri_count(o), " ".join("%.2f" % d for d in o.dimensions)))
    print("wrote %s: %d bytes" % (OUT, size))


main()
