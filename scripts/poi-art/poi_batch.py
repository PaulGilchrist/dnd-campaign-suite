# 2026-12-27 POI expansion — outdoor POI art batch (hermit, lair).
# Run from the Blender MCP (execute_blender_code):
#   import sys; sys.path.insert(0, '<repo>/scripts/poi-art')
#   import poi_batch as P
#   P.build('hermit'); P.build('lair')
#
# Style contract (matched to the existing public/images/pois/ sprites, e.g.
# camp.png / cavern.png): low-poly isometric diorama on a round ground disc,
# 384×384 transparent PNG, one bespoke GLB per type in public/models/pois/
# (the 3D loader normalises span to POI_MODEL_SPAN, so scene units are free —
# we build at ~1 unit = 1 settlement cell for consistency). Every new POI has
# its OWN silhouette family (owner: unique look vs. the existing POIs).
# Primitive/material helpers are shared with the settlement-art batch; only
# the camera, disc, and per-type scenes live here.
import math
import os
import sys

import bpy
import bmesh
from mathutils import Euler, Vector

REPO = '/Users/paulgilchrist/Source/dnd-campaign-suite'
IMG_DIR = os.path.join(REPO, 'public', 'images', 'pois')
GLB_DIR = os.path.join(REPO, 'public', 'models', 'pois')
RES = 384
COLLECTION = 'PoiArt'

sys.path.insert(0, os.path.join(REPO, 'scripts', 'settlement-art'))
from set_helpers import make_mat, uv_all, hex_to_linear  # noqa: E402

# Palette — flat low-poly colours, no textures (the pois/ sprites carry none).
COLORS = {
    'disc_grass': '#96906b', 'disc_rock': '#7a6f5f',
    'wood': '#8b6f47', 'wood_dark': '#6b5340', 'turf': '#5f7a4e',
    'herb': '#4e6b3e', 'stone': '#8a8378', 'stone_dark': '#5d564c',
    'dark': '#14141a', 'bone': '#e8e0c8', 'mound': '#6f6252',
    'door': '#4a3626', 'smoke': '#b8b8b8',
}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def make_mat_poi(name, hexcolor, rough=0.9):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = hex_to_linear(hexcolor)
    bsdf.inputs['Roughness'].default_value = rough
    return mat


def build_mats():
    return {slot: make_mat_poi('poi_' + slot, color)
            for slot, color in COLORS.items()}


def art_collection():
    scene = bpy.context.scene
    art = bpy.data.collections.get(COLLECTION)
    if art is None:
        art = bpy.data.collections.new(COLLECTION)
        scene.collection.children.link(art)
    for o in list(art.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    return art


def hide_everything_else():
    """Recursive hide (the settlement batch's startup-Cube lesson): the user's
    scene objects must never render into a POI sprite frame."""
    keep = set(o.name for o in bpy.data.collections[COLLECTION].objects)
    for o in bpy.data.objects:
        if o.name not in keep and not o.name.startswith('poi_'):
            o.hide_render = True


def box(art, name, cx, cy, cz, sx, sy, sz, mat, rot_z=0.0):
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


def cyl(art, name, cx, cy, cz, r, h, mat, verts=24, r2=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=r, radius2=(r if r2 is None else r2), depth=h)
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


def cone(art, name, cx, cy, cz, r, h, mat, verts=7):
    return cyl(art, name, cx, cy, cz, r, h, mat, verts=verts, r2=0.001)


# ── shared diorama furniture ────────────────────────────────────────────────

def disc(art, M, color_slot, r=2.6):
    cyl(art, 'disc', 0, 0, -0.15, r=r, h=0.3, mat=M[color_slot], verts=32)


def _dead_tree(art, M, x, y, s=1.0):
    cyl(art, 'trunk', x, y, 0.8 * s, r=0.12 * s, h=1.6 * s, mat=M['wood_dark'], verts=7)
    box(art, 'branch_a', x + 0.3 * s, y, 1.2 * s, 0.7 * s, 0.09 * s, 0.09 * s,
        M['wood_dark'], rot_z=0.5)
    box(art, 'branch_b', x - 0.25 * s, y + 0.1 * s, 1.45 * s, 0.6 * s, 0.08 * s,
        0.08 * s, M['wood_dark'], rot_z=-0.8)


# ── per-type scenes ──────────────────────────────────────────────────────────

def _hermit(art, M):
    # Crooked hovel with a TURF roof (the druid read) + dead tree + woodpile +
    # herb patch — no tents, no fire, no palm (camp's silhouette family).
    # The iso camera sits at the +x/-y corner (58°/45° euler), so the door
    # and the yard props face that way — the camp sprite's near-side staging.
    disc(art, M, 'disc_grass')
    box(art, 'hut', -0.4, -0.3, 0.5, 1.6, 1.4, 1.0, M['wood'], rot_z=0.16)
    cone(art, 'turf_roof', -0.4, -0.3, 1.35, r=1.35, h=0.75, mat=M['turf'], verts=8)
    box(art, 'door', 0.13, -0.83, 0.38, 0.42, 0.1, 0.76, M['door'], rot_z=0.785)
    box(art, 'chimney', -0.95, -0.7, 1.55, 0.28, 0.28, 0.9, M['stone'])
    box(art, 'smoke_puff', -0.95, -0.7, 2.25, 0.22, 0.22, 0.22, M['smoke'])
    _dead_tree(art, M, 1.5, 0.5)
    for i in range(3):
        box(art, 'log_%d' % i, -1.1 + i * 0.06, -1.4 + i * 0.16, 0.12 + (i % 2) * 0.22,
            0.7, 0.16, 0.16, M['wood_dark'], rot_z=0.3 + i * 0.2)
    box(art, 'herb_plot', 1.1, -1.4, 0.05, 0.9, 0.8, 0.1, M['herb'])
    for i in range(3):
        cone(art, 'herb_%d' % i, 0.85 + i * 0.25, -1.4, 0.25, r=0.12, h=0.3,
             mat=M['herb'], verts=5)
    for i, (sx, sy) in enumerate(((0.5, -1.1), (0.75, -1.5), (1.0, -1.9))):
        cyl(art, 'step_%d' % i, sx, sy, 0.03, r=0.14, h=0.06, mat=M['stone'], verts=7)


def _lair(art, M):
    # Faceted earth mound with a dark den mouth framed by bone tusks, rib
    # scatter and rock chips — the cavern is a smooth rock dome with crystals;
    # this one is an earthen BARROW with bones (its own family). The mouth
    # faces the iso camera's +x/+y corner and is EMBEDDED in the slope.
    disc(art, M, 'disc_rock')
    cone(art, 'mound', 0, -0.4, 0.9, r=2.0, h=1.8, mat=M['mound'], verts=7)
    cone(art, 'mound_step', -0.9, 0.2, 0.35, r=0.9, h=0.7, mat=M['mound'], verts=6)
    # The mouth STANDS at the mound's foot on the +x/-y camera side (the
    # cavern sprite's staging — a buried mouth reads as a notch, not a den).
    box(art, 'den_mouth', 1.34, -1.74, 0.45, 0.9, 0.45, 0.9, M['dark'], rot_z=0.785)
    cone(art, 'tusk_l', 1.7, -1.4, 0.3, r=0.13, h=0.6, mat=M['bone'], verts=6)
    cone(art, 'tusk_r', 1.0, -2.1, 0.3, r=0.13, h=0.6, mat=M['bone'], verts=6)
    for i, (bx, by, br) in enumerate(((0.4, -1.7, 0.6), (-0.6, -1.4, -0.9), (-1.4, -0.6, -0.3))):
        box(art, 'rib_%d' % i, bx, by, 0.08, 0.55, 0.1, 0.08, M['bone'], rot_z=br)
    box(art, 'skull', 1.9, -0.9, 0.14, 0.34, 0.42, 0.28, M['bone'], rot_z=-0.785)
    for i, (rx, ry, rr) in enumerate(((-1.9, 0.6, 0.2), (0.6, 1.6, -0.5), (-1.2, 1.5, 0.9))):
        box(art, 'rock_%d' % i, rx, ry, 0.1, 0.3, 0.26, 0.2, M['stone_dark'], rot_z=rr)


BUILDERS = {'hermit': _hermit, 'lair': _lair}


def render_iso(path):
    """Isometric ortho frame matched to the existing pois/ sprites: ~30°
    elevation, 45° azimuth, transparent film, 384×384."""
    scene = bpy.context.scene
    for nm in ('poi_cam', 'poi_sun'):
        old = bpy.data.objects.get(nm)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)
    cd = bpy.data.cameras.new('poi_cam')
    cd.type = 'ORTHO'
    cd.ortho_scale = 7.4
    cam = bpy.data.objects.new('poi_cam', cd)
    rot = (math.radians(58), 0, math.radians(45))
    cam.rotation_euler = rot
    cam.location = Euler(rot).to_matrix() @ Vector((0, 0, 20))
    scene.collection.objects.link(cam)
    scene.camera = cam
    sd = bpy.data.lights.new('poi_sun', type='SUN')
    sd.energy = 3.0
    sd.angle = math.radians(15)
    sun = bpy.data.objects.new('poi_sun', sd)
    sun.location = (0, 0, 8)
    sun.rotation_euler = (math.radians(-30), 0, math.radians(30))
    scene.collection.objects.link(sun)
    bg = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.62, 0.64, 0.68, 1.0)
    bg.inputs['Strength'].default_value = 0.85
    engines = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = next(e for e in engines if 'EEVEE' in e)
    scene.render.resolution_x = RES
    scene.render.resolution_y = RES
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
    art = bpy.data.collections[COLLECTION]
    meshes = [o for o in art.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError('%s art is empty — nothing to export' % name)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    os.makedirs(GLB_DIR, exist_ok=True)
    path = os.path.join(GLB_DIR, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB')
    return {'path': path, 'bytes': os.path.getsize(path), 'objects': len(meshes)}


def build(type_id):
    if type_id not in BUILDERS:
        raise KeyError('unknown POI type: %s' % type_id)
    art = art_collection()
    M = build_mats()
    BUILDERS[type_id](art, M)
    hide_everything_else()
    uv_all(art)
    png = render_iso(os.path.join(IMG_DIR, type_id + '.png'))
    glb = export_glb(type_id)
    return {'type': type_id, 'png': png, 'glb': glb}


def build_all(ids):
    return [build(t) for t in ids]