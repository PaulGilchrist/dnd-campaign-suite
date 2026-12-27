# @maintained-by-ai 2026-12-16
# Settlement art batch — shared helpers (settlement-maps plan §9.5/§9.6).
# Runs INSIDE the owner's Blender via the Blender MCP (execute_blender_code);
# imported by set_batch.py. Conventions (plan §9.5, proven by the rotation
# proof): 1 cell = 1 unit; footprint w along +x, h along +y; door/front on
# +y; origin at the footprint center; z up from 0. The top-down ORTHO camera
# with a (0,0,pi) roll puts world +y (the door) at the image BOTTOM = board
# south. Everything a sprite shows stays INSIDE the w×h frame — the board
# stretches each PNG across exactly the footprint, so any overhang clips.
import bpy
import bmesh
import math
import os

REPO = '/Users/paulgilchrist/Source/dnd-campaign-suite'
IMG_DIR = os.path.join(REPO, 'public', 'images', 'settlements')
GLB_DIR = os.path.join(REPO, 'public', 'models', 'settlements')
PX_PER_CELL = 128  # PNG resolution = w*128 × h*128 → the footprint aspect exactly


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(h):
    h = h.lstrip('#')
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


def make_mat(name, hexcolor, rough=0.85, map_path=None, repeat=1.0):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = hex_to_linear(hexcolor)
    bsdf.inputs['Roughness'].default_value = rough
    if map_path:
        # Image texture MULTIPLIES into Base Color (the map averages ~1.0, so
        # the hex tint stays authoritative): UV → Mapping(repeat) → image →
        # Mix(multiply, A=tint) → Base Color. A direct tex→BaseColor link
        # would REPLACE the tint with the grey pattern (the wash-out bug).
        nt = mat.node_tree
        img = bpy.data.images.load(map_path, check_existing=True)
        coord = nt.nodes.new('ShaderNodeTexCoord')
        mapping = nt.nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (repeat, repeat, repeat)
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        tex.extension = 'REPEAT'
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0
        mix.inputs[6].default_value = hex_to_linear(hexcolor)
        nt.links.new(coord.outputs['UV'], mapping.inputs['Vector'])
        nt.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
        nt.links.new(tex.outputs['Color'], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    return mat


def uv_all(art):
    """Project UVs onto every art mesh — bmesh primitives ship WITHOUT a UV
    layer and glTF textures need channel 0 (Blender 5.2 dropped the
    uv_cube_project op, so the dominant-axis projection is done by hand).
    Scale 1.0 = 1 UV unit per world unit; per-slot tiling is tuned by the
    Mapping repeat in make_mat."""
    for o in art.objects:
        if o.type != 'MESH':
            continue
        me = o.data
        if not me.uv_layers:
            me.uv_layers.new(name='UVMap')
        uv = me.uv_layers.active.data
        for poly in me.polygons:
            n = poly.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            for li in poly.loop_indices:
                v = me.vertices[me.loops[li].vertex_index].co
                if ax == 2:
                    u, w = v.x, v.y
                elif ax == 1:
                    u, w = v.x, v.z
                else:
                    u, w = v.y, v.z
                uv[li].uv = (u, w)


def art_collection():
    """The SettlementArt collection, wiped clean (idempotent re-runs)."""
    scene = bpy.context.scene
    art = bpy.data.collections.get('SettlementArt')
    if art is None:
        art = bpy.data.collections.new('SettlementArt')
        scene.collection.children.link(art)
    for o in list(art.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    return art


def hide_startup():
    """The user's startup Cube/Light/Camera must never render into a sprite;
    hide every object that is not part of the art batch. The walk is RECURSIVE
    (2026-12-27 fix): the batch run showed the startup Cube nested in a child
    collection slipped past a root-level-only walk and rendered as a white
    square into every sprite frame."""
    art = bpy.data.collections.get('SettlementArt')
    keep = set(o.name for o in art.objects) if art else set()
    for o in bpy.data.objects:
        if o.name not in keep and not o.name.startswith('st_'):
            o.hide_render = True


def box(art, name, cx, cy, cz, sx, sy, sz, mat, rot_z=0.0):
    """Axis-aligned box centered at (cx,cy,cz) with full extents sx,sy,sz;
    rot_z spins it about its own center (spokes, arms, awning slats)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        x, y, z = v.co.x * sx, v.co.y * sy, v.co.z * sz
        if rot_z:
            c, s = math.cos(rot_z), math.sin(rot_z)
            x, y = x * c - y * s, x * s + y * c
        v.co = (x + cx, y + cy, z + cz)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    art.objects.link(obj)
    return obj


def cyl(art, name, cx, cy, cz, r, h, mat, verts=24):
    """Vertical cylinder, base at cz - h/2, top at cz + h/2."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=r, radius2=r, depth=h)
    for v in bm.verts:
        v.co.x += cx
        v.co.y += cy
        v.co.z += cz
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    art.objects.link(obj)
    return obj


def cone(art, name, cx, cy, cz, r, h, mat, verts=24):
    """Cone/spire, base at cz - h/2, apex at cz + h/2."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=r, radius2=0.001, depth=h)
    for v in bm.verts:
        v.co.x += cx
        v.co.y += cy
        v.co.z += cz
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    art.objects.link(obj)
    return obj


def gable_prism(art, name, cx, cy, z0, w, d, rh, mat):
    """Gable roof prism: eave rect w×d at z0, ridge running ALONG x at z0+rh."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    hw, hd = w / 2.0, d / 2.0
    vs = {}

    def v(x, y, z):
        key = (round(x, 4), round(y, 4), round(z, 4))
        if key not in vs:
            vs[key] = bm.verts.new((cx + x, cy + y, z0 + z))
        return vs[key]

    a = v(-hw, -hd, 0)
    b = v(hw, -hd, 0)
    c = v(hw, hd, 0)
    d_ = v(-hw, hd, 0)
    e = v(-hw, 0, rh)
    f = v(hw, 0, rh)
    bm.faces.new((a, b, f, e))   # south slope (-y)
    bm.faces.new((d_, c, f, e))  # north slope (+y)
    bm.faces.new((a, d_, e))     # -x gable end
    bm.faces.new((b, c, f))      # +x gable end
    bm.faces.new((a, b, c, d_))  # soffit
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    art.objects.link(obj)
    return obj


def render_ortho(w, h, path):
    """Top-down ortho flatten of whatever is in the scene at the proven §9.5
    settings: camera (0,0,pi) roll over the origin, high sun, Standard view
    transform (assigned via try/except — the type-level enum under-reports),
    transparent film, resolution = the footprint aspect exactly."""
    scene = bpy.context.scene
    for nm in ('st_cam', 'st_sun'):
        old = bpy.data.objects.get(nm)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)
    cd = bpy.data.cameras.new('st_cam')
    cd.type = 'ORTHO'
    # Margin so the building sits ON its lot (footprint) instead of touching
    # every frame edge — corners then read as true transparent film (alpha 0).
    cd.ortho_scale = max(w, h) * 1.16
    cam = bpy.data.objects.new('st_cam', cd)
    cam.location = (0, 0, 12)
    cam.rotation_euler = (0, 0, math.pi)
    scene.collection.objects.link(cam)
    scene.camera = cam
    sd = bpy.data.lights.new('st_sun', type='SUN')
    sd.energy = 2.6
    sd.angle = math.radians(20)
    sun = bpy.data.objects.new('st_sun', sd)
    sun.location = (0, 0, 8)
    sun.rotation_euler = (math.radians(-26), 0, math.radians(15))
    scene.collection.objects.link(sun)
    bg = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.62, 0.64, 0.68, 1.0)
    bg.inputs['Strength'].default_value = 0.85
    engines = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = next(e for e in engines if 'EEVEE' in e)
    scene.render.resolution_x = round(w * PX_PER_CELL)
    scene.render.resolution_y = round(h * PX_PER_CELL)
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    try:
        scene.view_settings.view_transform = 'Standard'
    except TypeError:
        pass
    os.makedirs(os.path.dirname(path), exist_ok=True)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def export_glb(name):
    """Export the current SettlementArt contents as a GLB. Per owner ruling 12
    the batch exports ONE GLB PER BUILDING TYPE (tint + yard features baked
    in) — `name` is the type id. Phase 5 loads `<typeId>.glb` at the type's
    exact footprint; no scene-time tinting, no length-axis stretching."""
    art = bpy.data.collections['SettlementArt']
    meshes = [o for o in art.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError('SettlementArt is empty — nothing to export')
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    os.makedirs(GLB_DIR, exist_ok=True)
    path = os.path.join(GLB_DIR, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB')
    return {'path': path, 'bytes': os.path.getsize(path), 'objects': len(meshes)}


def alpha_check(path):
    """Corner alpha must be 0.0 (transparent film) and the center 1.0 (opaque)
    — the proof sprite's sanity pin, per type."""
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = img.pixels  # flat RGBA, row 0 = image BOTTOM

    def at(x, y):
        row = h - 1 - y
        return round(px[(row * w + x) * 4 + 3], 3)

    out = {'size': [w, h], 'tl': at(2, 2), 'tr': at(w - 3, 2),
           'bl': at(2, h - 3), 'center': at(w // 2, h // 2)}
    bpy.data.images.remove(img)
    return out