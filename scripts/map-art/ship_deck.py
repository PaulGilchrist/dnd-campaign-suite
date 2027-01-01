# Underwater-encounters plan Phase 2 — ship-deck sprite (2026-12-31 owner pivot:
# the ship is a Blender-rendered top-down sprite placed on an all-water map).
# Run from the Blender MCP (execute_blender_code):
#   import sys; sys.path.insert(0, '<repo>/scripts/map-art')
#   import ship_deck as S
#   S.build()
#
# v3 (owner 2026-12-31: "bow should be smooth curve ... one side looks like a V,
# the other a jagged V ... how do I know which is the bow"): the hull outline is
# a SMOOTH cosine-interpolated sheer curve (CONCAVE bow taper to a point, BLUNT
# rounded stern) — no stepped silhouette. The ship read comes from the reference
# anatomy: dark hull wale, light catwalk band inside it, transverse frame lines
# across the planking, and unmistakable orientation fittings — BOW left (pointed
# prow + bowsprit + figurehead), STERN right (transom + stern lanterns + tiller +
# raised quarterdeck cabin). Straight top-down ortho, 96 px/cell, transparent
# film. Mirrors src/services/encounters/shipDeckLayout.js (STATIONS, bounds,
# fittings) — change the JS module first, then mirror it here.
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector

REPO = '/Users/paulgilchrist/Source/dnd-campaign-suite'
IMG_DIR = os.path.join(REPO, 'public', 'images', 'maps')
PX_PER_CELL = 96
COLLECTION = 'ShipDeckArt'
# Art bounds (local cells, inclusive) — mirrors shipDeckLayout.SHIP_ART_BOUNDS.
MIN_X, MAX_X, MIN_Y, MAX_Y = -3, 43, -1, 13
CELLS_W = MAX_X - MIN_X + 1   # 47
CELLS_H = MAX_Y - MIN_Y + 1   # 15
CENTERLINE = 6
LENGTH = 42

# Half-beam control stations — mirrors shipDeckLayout.SHIP_HB_STATIONS (concave
# bow, blunt rounded stern).
STATIONS = [
    [0, 0], [1, 0.35], [2, 0.9], [3, 1.6], [4, 2.4], [6, 3.8], [8, 4.8],
    [10, 5.5], [12, 5.9], [16, 6.0], [26, 6.0], [30, 5.9], [33, 5.7],
    [36, 5.3], [38, 4.8], [40, 4.0], [41.5, 2.8], [42, 1.8],
]

# Palette — sRGB hexes; woods get procedural grain ramps (dark->light around the
# base), metals/canvas stay flat.
COLORS = {
    'plank_a': '#8a6f47',
    'plank_b': '#7a5c3a',
    'plank_c': '#96794e',
    'rim': '#6b4f30',
    'walk': '#9a7d52',
    'hull': '#4a3620',
    'rail': '#3d2c18',
    'mast': '#5a4228',
    'sail': '#e8e0d0',
    'rope': '#b09a6a',
    'metal': '#3a3a3a',
    'bronze': '#8a6a3a',
    'foam': '#b9d2dc',
}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(hexc):
    r = srgb_to_linear(int(hexc[1:3], 16) / 255)
    g = srgb_to_linear(int(hexc[3:5], 16) / 255)
    b = srgb_to_linear(int(hexc[5:7], 16) / 255)
    return (r, g, b, 1.0)


def make_mat(name, color, rough=0.85):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = hex_to_linear(color if isinstance(color, str) else color[0])
    bsdf.inputs['Roughness'].default_value = rough
    return mat


def wood_mat(name, base):
    """Procedural wood grain: a WAVE texture banded ACROSS the plank (grain
    streaks run fore-aft, along +X) drives a LOW-CONTRAST dark->light ramp
    around the base hue — straight grain, not camo (owner: the wavy tiger
    stripes read as noise, not planking)."""
    mat = make_mat(name, base)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'Y'
    wave.inputs['Scale'].default_value = 12.0
    wave.inputs['Distortion'].default_value = 0.8
    wave.inputs['Detail'].default_value = 1.5
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.2
    ramp.color_ramp.elements[0].color = hex_to_linear(mix_hex(base, '#000000', 0.22))
    ramp.color_ramp.elements[1].position = 0.8
    ramp.color_ramp.elements[1].color = hex_to_linear(mix_hex(base, '#ffffff', 0.14))
    nt.links.new(wave.outputs['Color'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def mix_hex(hexa, hexb, t):
    """Numeric sRGB mix of two hexes (ramp endpoints around a base hue)."""
    ra, ga, ba = int(hexa[1:3], 16), int(hexa[3:5], 16), int(hexa[5:7], 16)
    rb, gb, bb = int(hexb[1:3], 16), int(hexb[3:5], 16), int(hexb[5:7], 16)
    return '#%02x%02x%02x' % (
        round(ra + (rb - ra) * t), round(ga + (gb - ga) * t), round(ba + (bb - ba) * t))


def build_mats():
    M = {}
    for slot, val in COLORS.items():
        if isinstance(val, tuple):
            M[slot] = wood_mat('ship_' + slot, val[0])
        else:
            M[slot] = make_mat('ship_' + slot, val, rough=0.6 if slot == 'metal' else 0.85)
    return M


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
    keep = set(o.name for o in bpy.data.collections[COLLECTION].objects)
    for o in bpy.data.objects:
        if o.name not in keep and not o.name.startswith('ship_'):
            o.hide_render = True


def link(obj, mat, art):
    obj.data.materials.append(mat)
    art.objects.link(obj)
    return obj


def half_beam(x):
    s = STATIONS
    if x <= s[0][0]:
        return s[0][1]
    if x >= s[-1][0]:
        return s[-1][1]
    for i in range(len(s) - 1):
        x0, h0 = s[i]
        x1, h1 = s[i + 1]
        if x0 <= x <= x1:
            t = (x - x0) / (x1 - x0)
            u = (1 - math.cos(t * math.pi)) / 2
            return h0 + (h1 - h0) * u
    return s[-1][1]


def outline(inset=0.0, step=0.25):
    """Smooth hull loop (top edge bow->stern, transom cap, bottom edge
    stern->bow), inset inward by `inset` cells; samples where the inset would
    pinch closed are dropped."""
    xs = [i * step for i in range(int(LENGTH / step) + 1)]
    xs = [x for x in xs if half_beam(x) - inset > 0.06]
    top = [(x, CENTERLINE + half_beam(x) - inset) for x in xs]
    bottom = [(x, CENTERLINE - half_beam(x) + inset) for x in reversed(xs)]
    if inset <= 0:
        top.append((LENGTH + 1, CENTERLINE + half_beam(LENGTH) - 0.5))
        bottom.append((LENGTH + 1, CENTERLINE - half_beam(LENGTH) + 0.5))
        top.append((0, CENTERLINE))
    return top + bottom


def outline_scaled(k, step=0.25):
    """The hull outline at beam SCALE k (k=1 full beam, k=0.62 the waterline):
    a real hull tapers INWARD toward the water and flares out to the deck edge
    (owner 2026-12-31: "sit higher out of the water ... taller overall for the
    outer hull, tapering inward as it gets closer to the water")."""
    xs = [i * step for i in range(int(LENGTH / step) + 1) if half_beam(i * step) * k > 0.02]
    return ([(x, CENTERLINE + half_beam(x) * k) for x in xs]
            + [(x, CENTERLINE - half_beam(x) * k) for x in reversed(xs)])


def hull_loft(art, name, mat, rings):
    """The hull body as a lofted shell through horizontal beam-scale rings
    ([(k, z), ...] waterline-to-keel): keel narrow and BELOW the water plane,
    waterline ring at ~62% beam, full-beam wale at deck height — the flare and
    freeboard a real hull shows. Quads between rings (no concave n-gons); the
    keel is fanned from its centroid."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    loops = []
    for k, z in rings:
        pts = outline_scaled(k)
        loops.append([bm.verts.new((x, y, z)) for x, y in pts])
    n = min(len(l) for l in loops)
    for a, b in zip(loops, loops[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([a[i], a[j], b[j], b[i]])
    keel = loops[-1]
    cx = sum(v.co.x for v in keel) / len(keel)
    cy = sum(v.co.y for v in keel) / len(keel)
    cv = bm.verts.new((cx, cy, rings[-1][1]))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([keel[j], keel[i], cv])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new(name, mesh), mat, art)


def loft_solid(art, name, inset, z0, z1, mat):
    """A hull-shaped solid built as an explicit QUAD LOFT between the top and
    bottom sheer edges (plus bow-tip triangle and stern cap) — NO concave
    n-gon faces: a single 300+ vert n-gon tessellates into dark sliver
    triangles fanning from the sharp bow vertex. Quads tessellate cleanly."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    xs = [i * 0.25 for i in range(int(LENGTH / 0.25) + 1) if half_beam(i * 0.25) - inset > 0.02]
    ty = lambda x: CENTERLINE + half_beam(x) - inset
    by = lambda x: CENTERLINE - half_beam(x) + inset
    vt = [bm.verts.new((x, ty(x), z1)) for x in xs]
    vb = [bm.verts.new((x, by(x), z1)) for x in xs]
    tip = bm.verts.new((xs[0] - 0.25, CENTERLINE, z1))
    capx = xs[-1] + 0.6
    caph = max(0.05, half_beam(xs[-1]) - inset - 0.4)
    vc_t = bm.verts.new((capx, CENTERLINE + caph, z1))
    vc_b = bm.verts.new((capx, CENTERLINE - caph, z1))
    faces = [bm.faces.new([tip, vt[0], vb[0]])]
    for i in range(len(xs) - 1):
        faces.append(bm.faces.new([vt[i], vt[i + 1], vb[i + 1], vb[i]]))
    faces.append(bm.faces.new([vt[-1], vc_t, vc_b, vb[-1]]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ret = bmesh.ops.extrude_face_region(bm, geom=faces)
    down = [v for v in ret['geom'] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, z0 - z1), verts=down)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new(name, mesh), mat, art)


def ring_band(art, name, outer, inner, z0, z1, mat):
    """A flat solid band between two closed loops (the catwalk walkway). The
    loops MUST share their x-samples (build via outline_pair) — pairing
    misaligned loops twists sliver quads across the deck."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    n = min(len(outer), len(inner))
    vo = [bm.verts.new((x, y, z0)) for x, y in outer[:n]]
    vb = [bm.verts.new((x, y, z1)) for x, y in outer[:n]]
    vi = [bm.verts.new((x, y, z0)) for x, y in inner[:n]]
    vj = [bm.verts.new((x, y, z1)) for x, y in inner[:n]]
    for i in range(n):
        k = (i + 1) % n
        bm.faces.new([vo[i], vo[k], vb[k], vb[i]])
        bm.faces.new([vi[k], vi[i], vj[i], vj[k]])
        bm.faces.new([vb[i], vb[k], vj[k], vj[i]])
        bm.faces.new([vo[k], vo[i], vi[i], vi[k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new(name, mesh), mat, art)


def build_rail(art, M):
    """The gunwale: a continuous raised band hugging the hull outline, built
    from the ALIGNED inset loops (a beveled poly-curve tube tessellates dark
    sliver triangles across the deck — learned the hard way 2026-12-31)."""
    r_out, r_in = outline_pair(0.02, 0.30)
    return ring_band(art, 'ship_rail', r_out, r_in, 0.55, 1.05, M['rail'])


def box(art, name, x0, x1, y0, y1, z0, z1, mat):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = (x0 + (v.co.x + 0.5) * (x1 - x0),
                y0 + (v.co.y + 0.5) * (y1 - y0),
                z0 + (v.co.z + 0.5) * (z1 - z0))
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new(name, mesh), mat, art)


def cyl(art, name, cx, cy, cz, r, length, mat, segs=10, axis='z', r2=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r, radius2=(r if r2 is None else r2), depth=length)
    for v in bm.verts:
        ox, oy, oz = v.co.x, v.co.y, v.co.z
        if axis == 'z':
            v.co = (ox + cx, oy + cy, oz + cz)
        else:
            v.co = (ox + cx, oz + cy, oy + cz)
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new(name, mesh), mat, art)


def ico(art, name, cx, cy, cz, r, mat, squash=1.0):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
    for v in bm.verts:
        v.co = (v.co.x + cx, v.co.y + cy, v.co.z * squash + cz)
    bm.to_mesh(mesh)
    bm.free()
    return link(bpy.data.objects.new(name, mesh), mat, art)


def outline_pair(inset_outer, inset_inner, step=0.25):
    """Two inset loops (outer band edge, inner band edge) sampled from the SAME
    x-list, so ring_band's index pairing stays aligned (misaligned loops twist
    sliver quads across the deck)."""
    xs = [i * step for i in range(int(LENGTH / step) + 1)
          if half_beam(i * step) - inset_inner > 0.06]
    outer = ([(x, CENTERLINE + half_beam(x) - inset_outer) for x in xs]
             + [(x, CENTERLINE - half_beam(x) + inset_outer) for x in reversed(xs)])
    inner = ([(x, CENTERLINE + half_beam(x) - inset_inner) for x in xs]
             + [(x, CENTERLINE - half_beam(x) + inset_inner) for x in reversed(xs)])
    return outer, inner


def export_glb(path):
    """Export the ship collection as a GLB for the 3D lane (the sprite is the
    top-down render of the SAME model — model once, sprite for 2D, GLB for 3D).
    Procedural wave-grain ramps do not survive glTF; the 3D read comes from the
    geometry + flat base tones there."""
    art = bpy.data.collections[COLLECTION]
    bpy.ops.object.select_all(action='DESELECT')
    for o in art.objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = art.objects[0]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True,
                              export_format='GLB', export_apply=True)
    return path


def build(quiet=False):
    art = art_collection()
    M = build_mats()

    # Foam surf ring just OUTSIDE the max-beam edge: from straight above the
    # flare overhangs the true waterline, so a waterline-hugging collar would be
    # hidden — the visible surf sits at the hull's widest point.
    fo, fi = outline_scaled(1.12), outline_scaled(1.0)
    ring_band(art, 'ship_foam', fo, fi, 0.0, 0.04, M['foam'])
    # Hull body: the tapered loft — keel narrow BELOW the water plane, waterline
    # at 62% beam, full-beam wale at deck height (the flare). Wale at 1.15 =
    # DOUBLE the freeboard (owner 2026-12-31: "hull still needs more height
    # (like double current)") — a real warship rides high out of the water.
    hull_loft(art, 'ship_hull', M['hull'], [(1.0, 2.3), (0.62, 0.0), (0.45, -1.8)])
    # Catwalk band: the LIGHT plank walkway inside the gunwale (distinct tone +
    # a 0.04 step above the deck so the boundary reads crisp).
    cat_out, cat_in = outline_pair(0.18, 0.95)
    ring_band(art, 'ship_catwalk', cat_out, cat_in, 0.56, 0.72, M['walk'])
    # Main deck planking inside the catwalk.
    loft_solid(art, 'ship_deck', 0.95, 0.56, 0.68, M['plank_b'])

    # Plank seam lines (lengthwise) + transverse frame lines (the ship
    # construction read) across the deck.
    for b in range(1, 12):
        k = max(b - CENTERLINE, CENTERLINE + 1 - b) + 0.95
        xs = [i * 0.5 for i in range(int(LENGTH / 0.5) + 1) if half_beam(i * 0.5) >= k]
        if len(xs) < 2:
            continue
        box(art, 'ship_seam_%d' % b, xs[0] + 0.3, xs[-1] - 0.3, b - 0.03, b + 0.03,
            0.68, 0.70, M['rail'])
    for fx in range(4, 42, 4):
        hw = half_beam(fx) - 1.05
        if hw < 0.4:
            continue
        box(art, 'ship_frame_%d' % fx, fx - 0.06, fx + 0.06, CENTERLINE - hw, CENTERLINE + hw,
            0.68, 0.71, M['rail'])

    # GUNWALE rail tube around the whole outline.
    build_rail(art, M)

    # ── BOW cues (left): bowsprit spar + bronze figurehead ──
    box(art, 'ship_bowsprit', -3.0, 0.8, CENTERLINE - 0.10, CENTERLINE + 0.10, 0.90, 1.10, M['mast'])
    ico(art, 'ship_figurehead', 0.25, CENTERLINE, 1.05, 0.38, M['bronze'], squash=0.8)
    box(art, 'ship_figurehead_arm', 0.6, 1.6, CENTERLINE - 0.34, CENTERLINE - 0.20, 0.95, 1.12, M['bronze'])

    # ── Masts + yards + furled sails + straps + rope coils ──
    for mx, mh, my in ((14, 11.0, 7.0), (26, 14.0, 9.0)):
        cyl(art, 'ship_mast_%d' % mx, mx + 0.5, CENTERLINE, 0.6 + mh / 2, 0.30, mh, M['mast'], r2=0.18)
        cyl(art, 'ship_nest_%d' % mx, mx + 0.5, CENTERLINE, 0.6 + mh - 0.9, 0.45, 0.35, M['plank_b'])
        box(art, 'ship_yard_%d' % mx, mx + 0.40, mx + 0.60, -0.50, 12.50, my - 0.30, my - 0.12, M['rail'])
        cyl(art, 'ship_sail_%d' % mx, mx + 0.5, CENTERLINE, my - 0.10, 0.28, 8.00, M['sail'], axis='y')
        cyl(art, 'ship_sail_end_a_%d' % mx, mx + 0.5, CENTERLINE - 3.4, my - 0.10, 0.25, 1.30, M['sail'], axis='y')
        cyl(art, 'ship_sail_end_b_%d' % mx, mx + 0.5, CENTERLINE + 3.4, my - 0.10, 0.25, 1.30, M['sail'], axis='y')
        for i, sy in enumerate((CENTERLINE - 2.4, CENTERLINE + 2.4)):
            box(art, 'ship_strap_%d_%d' % (mx, i), mx + 0.18, mx + 0.82, sy, sy + 0.16, my + 0.18, my + 0.30, M['rope'])
        cyl(art, 'ship_rope_%d' % mx, mx + 1.20, CENTERLINE + 0.9, 0.66, 0.24, 0.14, M['rope'])

    # ── Cargo hatch: recess + coaming + lattice grating amidships ──
    box(art, 'ship_hatch_recess', 18.10, 21.90, 5.10, 7.90, 0.50, 0.64, M['rail'])
    box(art, 'ship_hatch_coam_n', 18.00, 22.00, 7.90, 8.06, 0.64, 0.80, M['rim'])
    box(art, 'ship_hatch_coam_s', 18.00, 22.00, 4.94, 5.10, 0.64, 0.80, M['rim'])
    for i in range(5):
        box(art, 'ship_hatch_bar_x%d' % i, 18.15, 21.85, 5.30 + i * 0.52, 5.42 + i * 0.52, 0.64, 0.74, M['plank_c'])
    for i in range(4):
        box(art, 'ship_hatch_bar_y%d' % i, 18.50 + i * 0.85, 18.62 + i * 0.85, 5.15, 7.85, 0.64, 0.74, M['plank_c'])

    # ── Helm: ring + hub + spokes ──
    cyl(art, 'ship_helm_ring', 29.5, CENTERLINE, 0.71, 0.90, 0.18, M['rail'], segs=14)
    cyl(art, 'ship_helm_hub', 29.5, CENTERLINE, 0.74, 0.36, 0.24, M['bronze'], segs=8)
    for a in (0.0, math.pi / 2):
        dx, dy = math.cos(a) * 0.86, math.sin(a) * 0.86
        box(art, 'ship_helm_spoke_%d' % int(a * 100), 29.5 - dx - 0.06, 29.5 + dx + 0.06,
            CENTERLINE - dy - 0.06, CENTERLINE + dy + 0.06, 0.80, 0.92, M['mast'])

    # ── Stair blocks, crates, hooped barrels, capstan, anchor ──
    for i, (sx, sy) in enumerate(((12, 3), (12, 9), (24, 3), (24, 9))):
        box(art, 'ship_stair_a%d' % i, sx + 0.10, sx + 0.90, sy + 0.10, sy + 0.90, 0.60, 0.78, M['plank_b'])
        box(art, 'ship_stair_b%d' % i, sx + 0.24, sx + 0.76, sy + 0.24, sy + 0.76, 0.78, 0.92, M['plank_a'])
        box(art, 'ship_stair_c%d' % i, sx + 0.38, sx + 0.62, sy + 0.38, sy + 0.62, 0.92, 1.04, M['plank_c'])
    for i, (cx, cy) in enumerate(((16, 9), (22, 3))):
        box(art, 'ship_crate_%d' % i, cx + 0.16, cx + 0.84, cy + 0.16, cy + 0.84, 0.60, 1.22, M['plank_c'])
        box(art, 'ship_crate_lid_%d' % i, cx + 0.12, cx + 0.88, cy + 0.12, cy + 0.88, 1.22, 1.30, M['plank_b'])
    for i, (cx, cy) in enumerate(((14, 3), (26, 9))):
        cyl(art, 'ship_barrel_%d' % i, cx + 0.5, cy + 0.5, 0.90, 0.32, 0.60, M['hull'])
        cyl(art, 'ship_hoop_lo_%d' % i, cx + 0.5, cy + 0.5, 0.76, 0.345, 0.07, M['metal'])
        cyl(art, 'ship_hoop_hi_%d' % i, cx + 0.5, cy + 0.5, 1.04, 0.345, 0.07, M['metal'])
        cyl(art, 'ship_barrel_top_%d' % i, cx + 0.5, cy + 0.5, 1.22, 0.26, 0.06, M['plank_b'])
    cyl(art, 'ship_capstan', 27.5, 4.5, 0.85, 0.40, 0.50, M['plank_b'])
    box(art, 'ship_capstan_bar_x', 26.95, 28.05, 4.40, 4.60, 1.10, 1.20, M['mast'])
    box(art, 'ship_capstan_bar_y', 27.40, 27.60, 3.95, 5.05, 1.10, 1.20, M['mast'])
    box(art, 'ship_anchor_shank', 4.90, 5.10, 6.80, 7.60, 0.62, 0.78, M['metal'])
    box(art, 'ship_anchor_arms', 4.50, 5.50, 7.40, 7.58, 0.62, 0.76, M['metal'])

    # ── STERN cues (right): raised quarterdeck cabin + railing + tiller +
    #    stern lanterns on the transom ──
    box(art, 'ship_cabin', 33.5, 37.5, 4.60, 7.40, 0.67, 0.95, M['plank_c'])
    box(art, 'ship_cabin_roof_hatch', 34.8, 36.2, 5.40, 6.60, 0.95, 1.10, M['plank_b'])
    box(art, 'ship_cabin_rail_n', 33.4, 37.6, 7.44, 7.60, 0.95, 1.25, M['rail'])
    box(art, 'ship_cabin_rail_s', 33.4, 37.6, 4.40, 4.56, 0.95, 1.25, M['rail'])
    box(art, 'ship_cabin_rail_fwd', 33.4, 33.56, 4.40, 7.60, 0.95, 1.25, M['rail'])
    box(art, 'ship_cabin_rail_aft', 37.44, 37.60, 4.40, 7.60, 0.95, 1.25, M['rail'])
    box(art, 'ship_tiller', 29.9, 33.4, CENTERLINE - 0.09, CENTERLINE + 0.09, 0.90, 1.06, M['mast'])
    for i, ly in enumerate((4.9, 7.1)):
        cyl(art, 'ship_lantern_%d' % i, 41.2, ly, 1.20, 0.16, 0.45, M['bronze'], segs=8)
        cyl(art, 'ship_lantern_glass_%d' % i, 41.2, ly, 1.47, 0.12, 0.12, M['sail'], segs=8)

    # ── Guns along the catwalk band ──
    for x in (8, 12, 16, 20, 24, 28, 32, 36):
        hb = half_beam(x + 0.5)
        if hb < 3:
            continue
        for s in (-1, 1):
            yc = CENTERLINE + s * (hb - 0.55)
            box(art, 'ship_gun_%d_%d' % (x, s), x + 0.28, x + 0.72, yc - 0.20, yc + 0.20, 0.67, 0.97, M['metal'])
            by0, by1 = (yc + 0.10, yc + 0.65) if s > 0 else (yc - 0.65, yc - 0.10)
            box(art, 'ship_gun_barrel_%d_%d' % (x, s), x + 0.42, x + 0.58, by0, by1, 0.80, 0.94, M['metal'])

    # The deck stack rides a root empty: the doubled-again freeboard hull's wale
    # sits at 2.3, so catwalk/deck/rails/fittings/masts all lift onto the new
    # deck line (hull + foam stay at the waterline).
    root = bpy.data.objects.new('ship_root', None)
    art.objects.link(root)
    root.location = (0, 0, 1.75)
    for o in list(art.objects):
        if o is root or o.name in ('ship_hull', 'ship_foam'):
            continue
        o.parent = root

    hide_everything_else()
    sys.path.insert(0, os.path.join(REPO, 'scripts', 'settlement-art'))
    try:
        from set_helpers import uv_all
        uv_all(art)
    except ImportError:
        pass

    # Straight top-down ortho frame over the art bounds.
    scene = bpy.context.scene
    for nm in ('ship_cam', 'ship_sun'):
        old = bpy.data.objects.get(nm)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)
    cd = bpy.data.cameras.new('ship_cam')
    cd.type = 'ORTHO'
    cd.ortho_scale = CELLS_W + 0.6
    cam = bpy.data.objects.new('ship_cam', cd)
    cam.location = Vector(((MIN_X + MAX_X + 1) / 2, (MIN_Y + MAX_Y + 1) / 2, 20))
    scene.collection.objects.link(cam)
    scene.camera = cam
    sd = bpy.data.lights.new('ship_sun', type='SUN')
    sd.energy = 2.2
    sd.angle = math.radians(12)
    sun = bpy.data.objects.new('ship_sun', sd)
    sun.location = (0, 0, 8)
    sun.rotation_euler = (math.radians(-20), 0, math.radians(25))
    scene.collection.objects.link(sun)
    bg = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.62, 0.64, 0.68, 1.0)
    bg.inputs['Strength'].default_value = 0.55
    engines = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = next(e for e in engines if 'EEVEE' in e)
    scene.render.resolution_x = CELLS_W * PX_PER_CELL
    scene.render.resolution_y = CELLS_H * PX_PER_CELL
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    try:
        scene.view_settings.view_transform = 'Standard'
    except TypeError:
        pass
    os.makedirs(IMG_DIR, exist_ok=True)
    path = os.path.join(IMG_DIR, 'ship-sloop.png')
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return {'png': path, 'objects': len(art.objects)}