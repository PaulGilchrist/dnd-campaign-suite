# Underwater-encounters plan Phase 1 — sea-item sprite batch (2026-12-31).
# Run from the Blender MCP (execute_blender_code):
#   import sys; sys.path.insert(0, '<repo>/scripts/item-art')
#   import sea_items as S
#   S.build_all(['kelp', 'coral', 'seaStack', 'wreck', 'debris'])
#
# Style contract (matched to the existing public/images/items/ sprites, e.g.
# tree.png / boulder.png / bush.png): low-poly flat-shaded faceted primitives,
# near-top-down ortho camera with a slight tilt (the tree's trunk shows at the
# bottom edge — same read here), 288x288 transparent PNG, ONE per type. Colors
# go through srgb_to_linear (Base Color is linear; hex is sRGB) or the render
# washes out — the contact-sheet lesson of 2026-12-31.
import math
import os
import sys

import bpy
import bmesh
from mathutils import Euler, Vector

REPO = '/Users/paulgilchrist/Source/dnd-campaign-suite'
IMG_DIR = os.path.join(REPO, 'public', 'images', 'items')
RES = 288
COLLECTION = 'SeaItemArt'
ORTHO_SCALE = 4.2          # one item per frame, ~3-unit subjects + margin
TILT_DEG = 20              # slight tilt from straight-down (matches tree.png read)

sys.path.insert(0, os.path.join(REPO, 'scripts', 'settlement-art'))
from set_helpers import uv_all  # noqa: E402  (shared UV helper)

# Palette — flat low-poly sRGB hexes (converted to linear at material build).
COLORS = {
    'kelp_dark': '#2e5e3a', 'kelp_mid': '#35683f', 'kelp_light': '#3f7a4a',
    'coral_red': '#c8503f', 'coral_orange': '#d8763f', 'coral_pink': '#c86a8a',
    'coral_purple': '#8a5a9a',
    'rock': '#8a8578', 'rock_dark': '#6e6a5e',
    'wood': '#7a5c3a', 'wood_dark': '#5a4228', 'wood_light': '#8f6f47',
}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(hexc):
    r = srgb_to_linear(int(hexc[1:3], 16) / 255)
    g = srgb_to_linear(int(hexc[3:5], 16) / 255)
    b = srgb_to_linear(int(hexc[5:7], 16) / 255)
    return (r, g, b, 1.0)


def make_mat(name, hexcolor, rough=0.9):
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
    return {slot: make_mat('sea_' + slot, color) for slot, color in COLORS.items()}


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
    scene objects must never render into a sprite frame."""
    keep = set(o.name for o in bpy.data.collections[COLLECTION].objects)
    for o in bpy.data.objects:
        if o.name not in keep and not o.name.startswith('sea_'):
            o.hide_render = True


def link(obj, mat, art):
    obj.data.materials.append(mat)
    art.objects.link(obj)
    return obj


def ico(art, name, cx, cy, cz, r, mat, jit=0.0, seed=1, squash=1.0, subdiv=1):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        if jit:
            n = (math.sin(x * 37 + y * 41 + z * 53 + seed) * 43758.5453) % 1.0
            k = 1 - jit + jit * n
            x, y, z = x * k, y * k, z * k * squash
        v.co = (x + cx, y + cy, z + cz)
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new(name, mesh), mat, art)


def cone(art, name, cx, cy, cz, r, h, mat, segs=6, r2=0.02, tiltx=0.0, tilty=0.0, rotz=0.0):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r, radius2=r2, depth=h)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z + h / 2
        if rotz:
            c, s = math.cos(rotz), math.sin(rotz)
            x, y = x * c - y * s, x * s + y * c
        if tiltx:
            y, z = y * math.cos(tiltx) - z * math.sin(tiltx), y * math.sin(tiltx) + z * math.cos(tiltx)
        if tilty:
            x, z = x * math.cos(tilty) + z * math.sin(tilty), -x * math.sin(tilty) + z * math.cos(tilty)
        v.co = (x + cx, y + cy, z + cz)
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new(name, mesh), mat, art)


def box(art, name, cx, cy, cz, sx, sy, sz, mat, rotz=0.0, rotx=0.0):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        x, y, z = v.co.x * sx, v.co.y * sy, v.co.z * sz
        if rotx:
            y, z = y * math.cos(rotx) - z * math.sin(rotx), y * math.sin(rotx) + z * math.cos(rotx)
        if rotz:
            c, s = math.cos(rotz), math.sin(rotz)
            x, y = x * c - y * s, x * s + y * c
        v.co = (x + cx, y + cy, z + cz)
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new(name, mesh), mat, art)


# ── per-type scenes (centered at origin, ground at z=0) ─────────────────────

def _kelp(art, M):
    # A holdfast with LONG overlapping fronds splaying outward — from above the
    # read is a full flowing cluster of blades (kelp, not a spiky succulent):
    # an outer layer of long hard-leaned fronds + an inner upright layer so the
    # cluster fills in and overlaps.
    ico(art, 'kelp_holdfast', 0, 0, 0.12, 0.36, M['kelp_dark'], jit=0.3, seed=3, squash=0.6)
    slots = ['kelp_dark', 'kelp_mid', 'kelp_light']
    for i in range(9):
        a = i / 9 * 2 * math.pi
        h = 2.2 + (i % 3) * 0.3
        lean = 0.34 + (i % 2) * 0.1
        tx, ty = math.cos(a), math.sin(a)
        cone(art, 'kelp_frond_%d' % i, tx * 0.22, ty * 0.22, 0.1, 0.2, h,
             M[slots[i % 3]], segs=5, r2=0.03, tiltx=ty * lean, tilty=-tx * lean)
    for i in range(5):
        a = i / 5 * 2 * math.pi + 0.35
        h = 1.5 + (i % 2) * 0.2
        tx, ty = math.cos(a), math.sin(a)
        cone(art, 'kelp_inner_%d' % i, tx * 0.1, ty * 0.1, 0.1, 0.15, h,
             M['kelp_light'], segs=5, r2=0.03, tiltx=ty * 0.16, tilty=-tx * 0.16)


def _coral(art, M):
    # Brain-coral blobs + staghorn branches on a small rock base — the colorful
    # cluster (a bush's silhouette family, but saturated and angular).
    ico(art, 'coral_base', 0, 0, 0.12, 0.5, M['rock_dark'], jit=0.35, seed=5, squash=0.5)
    blobs = [
        (0.0, 0.0, 0.55, 0.62, 'coral_red'), (0.75, 0.45, 0.42, 0.44, 'coral_orange'),
        (-0.65, 0.5, 0.4, 0.4, 'coral_pink'), (0.25, -0.75, 0.38, 0.38, 'coral_orange'),
        (-0.6, -0.5, 0.34, 0.34, 'coral_purple'),
    ]
    for i, (bx, by, bz, br, slot) in enumerate(blobs):
        ico(art, 'coral_blob_%d' % i, bx, by, bz, br, M[slot], jit=0.3, seed=7 + i * 4, squash=0.85)
    branches = [
        (-0.3, -0.2, 0.9, 'coral_pink', 0.35, 0.0), (0.5, 0.1, 0.8, 'coral_red', -0.3, 0.3),
        (0.1, 0.6, 0.75, 'coral_purple', 0.3, -0.3),
    ]
    for i, (bx, by, h, slot, tl, tt) in enumerate(branches):
        cone(art, 'coral_branch_%d' % i, bx, by, 0.2, 0.11, h, M[slot], segs=5,
             tiltx=tl, tilty=tt)


def _seastack(art, M):
    # A jagged rock column rising from a rock base — the hard outcrop. From
    # above+tilt you see the angular mass and the column's side (a sea stack,
    # not a flat boulder): taller and sharper than boulder.png.
    ico(art, 'ss_base_a', -0.4, 0.2, 0.3, 0.7, M['rock'], jit=0.45, seed=11, squash=0.6)
    ico(art, 'ss_base_b', 0.5, -0.3, 0.25, 0.55, M['rock_dark'], jit=0.45, seed=17, squash=0.6)
    cone(art, 'ss_column', 0.1, 0.0, 0.3, 0.55, 2.1, M['rock'], segs=6, r2=0.3,
         tiltx=0.06, tilty=0.05)
    ico(art, 'ss_column_cap', 0.22, 0.1, 2.3, 0.34, M['rock_dark'], jit=0.4, seed=23, squash=0.8)
    ico(art, 'ss_chip', 0.9, 0.5, 0.15, 0.28, M['rock'], jit=0.4, seed=29, squash=0.7)


def _wreck(art, M):
    # A broken hull: keel + two side strakes forming a U channel, rib arches
    # (crossed legs = an inverted-V rib cage) straddling it, and a SNAPPED mast
    # lying diagonally ACROSS the hull so it reads as one wrecked vessel, not a
    # ladder with a floating stick.
    rotz = 0.25
    px, py = -math.sin(rotz), math.cos(rotz)   # unit perpendicular to the keel
    box(art, 'wreck_keel', 0, 0, 0.16, 2.6, 0.24, 0.2, M['wood_dark'], rotz=rotz)
    for s in (1, -1):
        box(art, 'wreck_strake_%d' % (s > 0), s * 0.52 * px, s * 0.52 * py, 0.34,
            2.2, 0.16, 0.14, M['wood'], rotz=rotz, rotx=s * 0.35)
    # rib arches: two crossed legs per station read as an arch from the side
    for i, t in enumerate((-0.85, 0.0, 0.85)):
        cx, cy = t * math.cos(rotz), t * math.sin(rotz)
        box(art, 'wreck_rib_a_%d' % i, cx, cy, 0.5, 0.12, 0.12, 0.85, M['wood'], rotz=rotz, rotx=0.55)
        box(art, 'wreck_rib_b_%d' % i, cx, cy, 0.5, 0.12, 0.12, 0.85, M['wood_dark'], rotz=rotz, rotx=-0.55)
    # snapped mast lying across the hull (one end resting on the strakes)
    cone(art, 'wreck_mast', 0.15, 0.1, 0.42, 0.09, 2.1, M['wood_dark'], segs=6,
         r2=0.06, tiltx=1.3, tilty=0.15, rotz=rotz + 0.7)
    # a loose plank scattered clear of the hull
    box(art, 'wreck_loose', -1.15, -0.65, 0.1, 1.0, 0.18, 0.1, M['wood_light'], rotz=-0.7)


def _debris(art, M):
    # Small scatter — shells/rubble chips + two seaweed blades. Flavor filler
    # for the seabed; deliberately tiny so it reads as ground detail.
    ico(art, 'deb_chip_a', -0.5, 0.3, 0.1, 0.22, M['rock'], jit=0.4, seed=31, squash=0.6)
    ico(art, 'deb_chip_b', 0.4, -0.4, 0.08, 0.18, M['rock_dark'], jit=0.4, seed=37, squash=0.6)
    ico(art, 'deb_shell', 0.1, 0.5, 0.08, 0.16, M['wood_light'], jit=0.3, seed=41, squash=0.5)
    cone(art, 'deb_weed_a', -0.2, -0.2, 0.05, 0.07, 0.7, M['kelp_mid'], segs=5, tiltx=0.3, tilty=0.1)
    cone(art, 'deb_weed_b', 0.5, 0.2, 0.05, 0.06, 0.55, M['kelp_light'], segs=5, tiltx=-0.2, tilty=0.3)


BUILDERS = {'kelp': _kelp, 'coral': _coral, 'seaStack': _seastack, 'wreck': _wreck, 'debris': _debris}


def render_topdown(path):
    """Near-top-down ortho frame matched to the existing items/ sprites: ~20°
    tilt from straight-down, transparent film, 288x288."""
    scene = bpy.context.scene
    for nm in ('sea_cam', 'sea_sun'):
        old = bpy.data.objects.get(nm)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)
    cd = bpy.data.cameras.new('sea_cam')
    cd.type = 'ORTHO'
    cd.ortho_scale = ORTHO_SCALE
    cam = bpy.data.objects.new('sea_cam', cd)
    rot = (math.radians(TILT_DEG), 0, 0)
    cam.rotation_euler = rot
    cam.location = Euler(rot).to_matrix() @ Vector((0, 0, 20))
    scene.collection.objects.link(cam)
    scene.camera = cam
    sd = bpy.data.lights.new('sea_sun', type='SUN')
    sd.energy = 3.0
    sd.angle = math.radians(15)
    sun = bpy.data.objects.new('sea_sun', sd)
    sun.location = (0, 0, 8)
    sun.rotation_euler = (math.radians(-25), 0, math.radians(30))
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


def build(type_id):
    if type_id not in BUILDERS:
        raise KeyError('unknown sea-item type: %s' % type_id)
    art = art_collection()
    M = build_mats()
    BUILDERS[type_id](art, M)
    hide_everything_else()
    uv_all(art)
    png = render_topdown(os.path.join(IMG_DIR, type_id + '.png'))
    return {'type': type_id, 'png': png}


def build_all(ids):
    return [build(t) for t in ids]