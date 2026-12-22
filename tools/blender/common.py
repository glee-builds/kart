"""Shared helpers for the scripts that build Safari Sprint's "rich look" models in Blender.

Run a script with Blender's Python module (pip install bpy) or with `blender -b -P script.py`.
Conventions every model follows (src/render/rich.js relies on them):
  - Blender is Z up; the exporter turns that into the game's Y up. The FRONT of a kart or
    driver points along Blender -Y (that becomes the game's +z). Metres.
  - All colour lives in one vertex colour layer called "Col": base colour times baked
    ambient occlusion. No textures.
  - Material name says how the game treats the colour: "fixed" is used as it is; "paint" is
    multiplied by the racer's team colour; "accent" by the racer's pale accent colour.
    Paint and accent parts are authored near white so the team colour shows.
"""
import bpy, bmesh, math, os
import numpy as np

LAYER = "Col"


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = 24
    return s


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    """'#rrggbb' (sRGB, as in the game's code) -> linear (r, g, b)."""
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def material(name):
    """One of the three shared materials; shows the vertex colours in preview renders."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = LAYER
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.6
    return m


def paint(obj, color, mat="fixed"):
    """Give the whole object one base colour ('#hex' or linear rgb) and one material."""
    rgb = hex_rgb(color) if isinstance(color, str) else tuple(color)
    me = obj.data
    layer = me.color_attributes.get(LAYER) or me.color_attributes.new(LAYER, "FLOAT_COLOR", "CORNER")
    n = len(layer.data)
    layer.data.foreach_set("color", np.tile(np.array([*rgb, 1.0], dtype=np.float32), n))
    me.color_attributes.active_color = layer
    me.color_attributes.render_color_index = me.color_attributes.find(LAYER)
    me.materials.clear()
    me.materials.append(material(mat))
    return obj


def paint_by(obj, fn):
    """Colour per face corner: fn(world_position, world_normal) -> '#hex' or linear rgb.
    Use for gradients (a darker foot, a paler crest) and patterns (spots, stripes)."""
    me = obj.data
    layer = me.color_attributes.get(LAYER) or me.color_attributes.new(LAYER, "FLOAT_COLOR", "CORNER")
    mw = obj.matrix_world
    nm = mw.to_3x3().inverted().transposed()
    for loop in me.loops:
        v = me.vertices[loop.vertex_index]
        c = fn(mw @ v.co, (nm @ v.normal).normalized())
        rgb = hex_rgb(c) if isinstance(c, str) else tuple(c)
        layer.data[loop.index].color = (*rgb, 1.0)
    me.color_attributes.active_color = layer
    return obj


def smooth(obj, angle=None):
    """Smooth shading. With `angle` (degrees), edges sharper than that stay crisp."""
    for p in obj.data.polygons:
        p.use_smooth = True
    if angle is not None:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
        obj.select_set(False)
    return obj


def apply_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.select_set(False)
    return obj


def join(objs, name):
    """Join meshes into one object called `name` (materials are kept per face)."""
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        apply_modifiers(o)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = name
    out.data.name = name
    out.select_set(False)
    return out


def set_origin(obj, xyz):
    """Move the object's origin to a world point without moving its shape, and apply rotation and scale."""
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    cur = bpy.context.scene.cursor
    cur.location = xyz
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    obj.select_set(False)
    return obj


def bake_ao(objs, strength=0.75, samples=24, distance=1.5):
    """Darken the vertex colours of `objs` by ambient occlusion. Every visible object in the scene
    casts, so bake while the parts of one model stand together and other models are hidden or far away.
    strength 0 = no darkening, 1 = full."""
    s = bpy.context.scene
    s.cycles.samples = samples
    if s.world is None:
        s.world = bpy.data.worlds.new("w")
    s.world.light_settings.distance = distance
    for obj in objs:
        me = obj.data
        col = me.color_attributes[LAYER]
        n = len(col.data)
        base = np.empty(n * 4, dtype=np.float32)
        col.data.foreach_get("color", base)
        ao = me.color_attributes.new("ao_tmp", "FLOAT_COLOR", "CORNER")
        me.color_attributes.active_color = ao
        for o in bpy.context.selected_objects:
            o.select_set(False)
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        got = np.empty(n * 4, dtype=np.float32)
        ao.data.foreach_get("color", got)
        me.color_attributes.remove(me.color_attributes["ao_tmp"])
        col = me.color_attributes[LAYER]
        k = (1 - strength) + strength * got.reshape(-1, 4)[:, :3].mean(axis=1, keepdims=True)
        out = base.reshape(-1, 4)
        out[:, :3] *= k
        col.data.foreach_set("color", out.ravel())
        me.color_attributes.active_color = col
        me.color_attributes.render_color_index = me.color_attributes.find(LAYER)
        obj.select_set(False)


def empty(name, xyz):
    """A marker (a seat, an exhaust). Exported as a node with only a position."""
    e = bpy.data.objects.new(name, None)
    e.location = xyz
    bpy.context.scene.collection.objects.link(e)
    return e


def tri_count(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def export_glb(path, objs):
    """Write the named objects (meshes and markers) to one .glb, vertex colours included."""
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
        export_texcoords=False, export_normals=True, export_materials="EXPORT", export_animations=False,
        export_cameras=False, export_lights=False, export_extras=False,
    )
    for o in objs:
        o.select_set(False)
    return os.path.getsize(path)


def render_preview(path, look_at=(0, 0, 1), distance=8, azimuth=200, elevation=18, size=(640, 480), samples=16, ground=True):
    """A quick picture for checking a model by eye (not used by the game). azimuth 180 looks at the
    FRONT of a kart (camera on the -Y side); 0 is from behind, like the chase camera."""
    s = bpy.context.scene
    s.cycles.samples = samples
    s.render.resolution_x, s.render.resolution_y = size
    s.render.filepath = path
    if s.world is None:
        s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.55, 0.75, 0.95, 1)
    bg.inputs[1].default_value = 0.9
    tmp = []
    if ground:
        bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.01))
        g = bpy.context.active_object
        paint(g, "#c9a24a")
        tmp.append(g)
    sun = bpy.data.objects.new("pv_sun", bpy.data.lights.new("pv_sun", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    s.collection.objects.link(sun)
    tmp.append(sun)
    cam = bpy.data.objects.new("pv_cam", bpy.data.cameras.new("pv_cam"))
    cam.data.lens = 50
    az, el = math.radians(azimuth), math.radians(elevation)
    # azimuth 0: camera behind the model (on +Y), looking toward -Y
    cam.location = (look_at[0] + math.sin(az) * distance * math.cos(el), look_at[1] + math.cos(az) * distance * math.cos(el), look_at[2] + math.sin(el) * distance)
    s.collection.objects.link(cam)
    tmp.append(cam)
    tgt = bpy.data.objects.new("pv_tgt", None)
    tgt.location = look_at
    s.collection.objects.link(tgt)
    tmp.append(tgt)
    c = cam.constraints.new("TRACK_TO")
    c.target = tgt
    c.track_axis = "TRACK_NEGATIVE_Z"
    c.up_axis = "UP_Y"
    s.camera = cam
    bpy.ops.render.render(write_still=True)
    for o in tmp:
        bpy.data.objects.remove(o, do_unlink=True)
