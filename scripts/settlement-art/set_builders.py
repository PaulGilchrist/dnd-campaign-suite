# @maintained-by-ai 2026-12-16
# Settlement art batch — parametric archetype builders (settlement-maps plan
# Phase 1, §9.5 conventions). One builder per registry archetype; each takes
# (art, w, h, M) and builds geometry centered at the origin inside the w×h
# footprint, front/door on +y, z up from 0. Top-down signatures live ABOVE the
# roof plane (chimneys, spires, monitors, towers, wheels, garden props) — a
# roof covers the whole footprint, so anything below eave height is invisible
# from the sprite camera; tint + name label carry same-archetype family
# recognition (the shop family etc.) until the ruling-12 bespoke decision.

from set_helpers import box, cyl, cone, gable_prism


# ── shared parts ────────────────────────────────────────────────────────────

def _chimney(art, M, x, y, top_z, sx=0.42, sy=0.42, base_z=0.3, mat=None):
    h = top_z - base_z
    box(art, 'chimney', x, y, base_z + h / 2, sx, sy, h, mat or M['stone'])
    box(art, 'chimney_cap', x, y, top_z + 0.04, sx + 0.12, sy + 0.12, 0.08, M['trim'])


def _door(art, M, h, width=0.9, y=None):
    yy = (h / 2 - 0.02) if y is None else y
    box(art, 'door', 0, yy, 0.45, width, 0.1, 0.9, M['trim'])


def _sign(art, M, w, h, x=None):
    # Tall post + board that pokes above the eave line: the top-down signature
    # is a small accent tick at a front corner (the board face reads in 3D).
    px = (w / 2 - 0.32) if x is None else x
    py = h / 2 - 0.14
    box(art, 'sign_post', px, py, 0.5, 0.07, 0.07, 1.0, M['trim'])
    box(art, 'sign_board', px, py, 1.12, 0.5, 0.06, 0.34, M['accent'])


def _canopy(art, M, h, cw=1.7, cd=0.6, z=1.0, mat=None):
    box(art, 'canopy', 0, h / 2 - cd / 2 - 0.02, z, cw, cd, 0.07, mat or M['roof'])
    ph = z - 0.07
    box(art, 'canopy_post_l', -cw / 2 + 0.1, h / 2 - 0.14, ph / 2, 0.08, 0.08, ph, M['trim'])
    box(art, 'canopy_post_r', cw / 2 - 0.1, h / 2 - 0.14, ph / 2, 0.08, 0.08, ph, M['trim'])


def gable_shell(art, w, h, M, wall_h=1.05, rh=0.7, door_w=0.9,
                chimney=True, ch_at=None, ch_size=0.42, ch_top=None,
                front_band=0.65):
    """Walls + gable roof (ridge along x) + ridge cap + door (+ chimney).
    The walls AND roof stop `front_band` short of the +y face so the porch/yard
    band is genuinely open — a full-footprint wall slab would swallow every
    yard feature from the top-down camera. The band gets a thin stone yard
    floor so features sit on ground, not on the transparent film."""
    box(art, 'walls', 0, -front_band / 2, wall_h / 2, w, h - front_band, wall_h, M['wall'])
    gable_prism(art, 'roof', 0, -front_band / 2, wall_h, w, h - front_band, rh, M['roof'])
    box(art, 'ridge_cap', 0, -front_band / 2, wall_h + rh + 0.03, w, 0.16, 0.1, M['trim'])
    box(art, 'yard_floor', 0, h / 2 - front_band / 2, 0.03, w, front_band, 0.06, M['stone'])
    _door(art, M, h, door_w)
    if chimney:
        cx, cy = ch_at if ch_at else (-w / 2 + 0.8, h / 6)
        top = ch_top if ch_top else wall_h + rh + 0.38
        _chimney(art, M, cx, cy, top, sx=ch_size, sy=ch_size)


# ── the 22 archetypes ──────────────────────────────────────────────────────

def tavern(art, w, h, M):
    gable_shell(art, w, h, M)
    _canopy(art, M, h, z=1.1)
    _sign(art, M, w, h)


def shop(art, w, h, M):
    gable_shell(art, w, h, M, wall_h=1.0, rh=0.65)
    # Striped awning across the front porch band — 3D legibility (top-down the
    # family reads by tint + label). Hugged to the front edge so the shop
    # family's yard features behind it stay visible from above.
    n = max(4, round((w - 0.5) / 0.32))
    aw = (w - 0.5) / n
    for i in range(n):
        x = -(w - 0.5) / 2 + aw / 2 + i * aw
        mat = M['accent'] if i % 2 == 0 else M['cream']
        box(art, 'awning_%d' % i, x, h / 2 - 0.15, 1.05, aw, 0.3, 0.06, mat)
    _sign(art, M, w, h)


def workshop(art, w, h, M):
    # Forge hall + lean-to shed band on the +x end (inside the footprint);
    # wide dark forge chimney is the top-down signature.
    bw = w - 0.9
    cx = -0.45
    box(art, 'walls', cx, -0.3, 0.52, bw, h - 0.6, 1.04, M['wall'])
    gable_prism(art, 'roof', cx, -0.3, 1.04, bw, h - 0.6, 0.62, M['roof'])
    box(art, 'ridge_cap', cx, -0.3, 1.04 + 0.62 + 0.03, bw, 0.16, 0.1, M['trim'])
    box(art, 'yard_floor', 0, h / 2 - 0.3, 0.03, w, 0.6, 0.06, M['stone'])
    _chimney(art, M, cx - bw / 2 + 0.55, h / 4, 1.04 + 0.62 + 0.5,
             sx=0.7, sy=0.45, mat=M['dark'])
    box(art, 'leanto_roof', w / 2 - 0.45, 0, 0.78, 0.9, h - 0.3, 0.08, M['roof'])
    for i, yy in enumerate((-h / 2 + 0.4, 0, h / 2 - 0.4)):
        box(art, 'leanto_post_%d' % i, w / 2 - 0.12, yy, 0.37, 0.09, 0.09, 0.74, M['trim'])
    _door(art, M, h)
    _sign(art, M, w, h)


def cottage(art, w, h, M):
    # No canopy — the cottage family's yard features (herb rows, laundry)
    # own the open band.
    gable_shell(art, w, h, M, wall_h=0.95, rh=0.85, ch_size=0.3, ch_top=2.1,
                ch_at=(-w / 4, -h / 6))
    _sign(art, M, w, h)


def temple(art, w, h, M):
    # Nave (gable, ridge along x) + half-round apse at the -x end + front bell
    # tower with spire — the top-down signature is the spire dot at the front.
    wh, rh = 1.15, 0.75
    nd = h - 1.2
    box(art, 'walls', 0, -0.6, wh / 2, w - 0.4, nd, wh, M['wall'])
    gable_prism(art, 'roof', 0, -0.9, wh, w - 0.4, nd - 0.6, rh, M['roof'])
    box(art, 'ridge_cap', 0, -0.9, wh + rh + 0.03, w - 0.4, 0.16, 0.1, M['trim'])
    ax = -w / 2 + 0.55
    cyl(art, 'apse', ax, -0.6, wh / 2, r=nd / 2 - 0.15, h=wh, mat=M['wall'])
    cone(art, 'apse_cap', ax, -0.6, wh + 0.15, r=nd / 2 - 0.05, h=0.3, mat=M['roof'])
    ty = h / 2 - 0.7
    box(art, 'tower', 0, ty, (wh + 0.7) / 2, 1.2, 1.3, wh + 0.7, M['wall'])
    cone(art, 'spire', 0, ty, wh + 0.7 + 0.52, r=0.95, h=1.05, mat=M['roof'])
    box(art, 'steps', 0, h / 2 - 0.17, 0.06, 1.5, 0.34, 0.12, M['stone'])
    box(art, 'forecourt', 0, h / 2 - 0.28, 0.03, 2.4, 0.56, 0.06, M['stone'])
    box(art, 'door', 0, h / 2 - 0.06, 0.45, 0.8, 0.1, 0.9, M['trim'])
    _sign(art, M, w, h, x=1.1)


def plaza(art, w, h, M):
    # AREA kind — paved ground treatment, never a roofed footprint.
    box(art, 'ground', 0, 0, 0.04, w, h, 0.08, M['pave'])
    cyl(art, 'fountain_base', 0, 0, 0.14, r=0.75, h=0.28, mat=M['stone'])
    cyl(art, 'fountain_water', 0, 0, 0.26, r=0.5, h=0.3, mat=M['water'])
    cyl(art, 'fountain_spout', 0, 0, 0.45, r=0.1, h=0.7, mat=M['stone'])
    spots = [(-w / 2 + 0.8, -h / 2 + 0.8), (0, -h / 2 + 0.7), (w / 2 - 0.8, -h / 2 + 0.8),
             (-w / 2 + 0.8, h / 2 - 0.8), (0, h / 2 - 0.7), (w / 2 - 0.8, h / 2 - 0.8)]
    for i, (sx_, sy_) in enumerate(spots):
        box(art, 'stall_%d' % i, sx_, sy_, 0.3, 0.85, 0.6, 0.6, M['wood'])
        for j in range(3):
            mat = M['accent'] if (i + j) % 2 == 0 else M['cream']
            box(art, 'stall_awning_%d_%d' % (i, j), sx_ - 0.28 + j * 0.28, sy_,
                0.66, 0.28, 0.7, 0.05, mat)
    for i, (tx_, ty_) in enumerate([(-w / 2 + 0.7, 0), (w / 2 - 0.7, 0)]):
        cyl(art, 'tree_trunk_%d' % i, tx_, ty_, 0.35, r=0.09, h=0.7, mat=M['wood'])
        cone(art, 'tree_top_%d' % i, tx_, ty_, 0.95, r=0.45, h=0.75, mat=M['green'])

def hall(art, w, h, M):
    wh, rh = 1.2, 0.8
    gable_shell(art, w, h, M, wall_h=wh, rh=rh, door_w=1.1, chimney=False)
    # Cupola on the ridge + wide front canopy with pediment — civic markers.
    box(art, 'cupola', 0, 0, wh + rh + 0.16, 0.5, 0.5, 0.3, M['wall'])
    cone(art, 'cupola_cap', 0, 0, wh + rh + 0.43, r=0.4, h=0.3, mat=M['roof'])
    box(art, 'canopy', 0, h / 2 - 0.29, wh + 0.05, 3.0, 0.58, 0.08, M['roof'])
    box(art, 'pediment', 0, h / 2 - 0.12, wh + 0.21, 3.2, 0.24, 0.26, M['cream'])
    _sign(art, M, w, h, x=w / 2 - 0.35)


def barracks(art, w, h, M):
    gable_shell(art, w, h, M, wall_h=1.0, rh=0.55, chimney=False, door_w=1.0)
    # Corner watchtower poking above the low roof — the top-down signature.
    tx, ty_ = w / 2 - 0.55, h / 2 - 0.55
    box(art, 'tower', tx, ty_, 0.9, 0.95, 0.95, 1.8, M['wall'])
    cone(art, 'tower_cap', tx, ty_, 1.8 + 0.24, r=0.72, h=0.48, mat=M['roof'])
    _sign(art, M, w, h, x=-w / 2 + 0.35)


def jail(art, w, h, M):
    gable_shell(art, w, h, M, wall_h=1.15, rh=0.5, ch_size=0.22, ch_top=1.9,
                ch_at=(-w / 4, -h / 6))
    # Barred front (3D legibility; top-down the lock tint + small size carry it).
    for i, bx in enumerate((-0.32, -0.11, 0.11, 0.32)):
        box(art, 'bar_%d' % i, bx, h / 2 + 0.04, 0.5, 0.05, 0.05, 1.0, M['dark'])


def stable(art, w, h, M):
    # Deep open-front band (0.9): the stables feature builds the outdoor stall
    # row, water trough and hay in it — the top-down signature.
    wh, rh = 1.15, 0.6
    wall_d = h - 0.9
    box(art, 'walls', 0, -0.45, wh / 2, w, wall_d, wh, M['wall'])
    gable_prism(art, 'roof', 0, -0.45, wh, w, wall_d, rh, M['roof'])
    box(art, 'ridge_cap', 0, -0.45, wh + rh + 0.03, w, 0.16, 0.1, M['trim'])
    box(art, 'yard_floor', 0, h / 2 - 0.45, 0.03, w, 0.9, 0.06, M['stone'])
    cyl(art, 'ridge_vent', 0, -0.45, wh + rh + 0.12, r=0.2, h=0.24, mat=M['wood'])
    cyl(art, 'ridge_vent_cap', 0, -0.45, wh + rh + 0.27, r=0.27, h=0.07, mat=M['trim'])
    _sign(art, M, w, h, x=w / 2 - 0.35)


def tower(art, w, h, M):
    # Round wizard tower (cone disc from above) + low flat-roof annex behind.
    cyl(art, 'tower_body', 0, 0.35, 1.0, r=0.8, h=2.0, mat=M['wall'])
    cone(art, 'tower_cone', 0, 0.35, 2.0 + 0.45, r=0.95, h=0.9, mat=M['roof'])
    box(art, 'annex', 0, -h / 2 + 0.5, 0.35, 1.3, 0.9, 0.7, M['wall'])
    box(art, 'annex_roof', 0, -h / 2 + 0.5, 0.74, 1.4, 1.0, 0.08, M['roof'])
    box(art, 'door', 0, 1.12, 0.45, 0.6, 0.12, 0.9, M['trim'])
    _sign(art, M, w, h, x=0.55)


def mill(art, w, h, M):
    # Mill house (gable) + side waterwheel in a channel — the top-down
    # signature is the spoked wheel disc beside the gable.
    import math
    hw = 1.7
    hx = -w / 2 + hw / 2
    box(art, 'walls', hx, 0, 0.52, hw, h - 0.6, 1.04, M['wall'])
    gable_prism(art, 'roof', hx, -0.25, 1.04, hw, h - 1.1, 0.65, M['roof'])
    box(art, 'ridge_cap', hx, -0.25, 1.04 + 0.65 + 0.03, hw, 0.16, 0.1, M['trim'])
    box(art, 'yard_floor', 0.6, h / 2 - 0.15, 0.03, 1.4, 0.3, 0.06, M['stone'])
    _chimney(art, M, hx - 0.4, h / 4, 1.04 + 0.65 + 0.3, sx=0.3, sy=0.3)
    _door(art, M, h - 0.6)
    wx, wy = w / 2 - 0.62, -0.2
    box(art, 'channel', wx, 0.3, 0.05, 0.5, 2.2, 0.1, M['water'])
    cyl(art, 'wheel', wx, wy, 0.26, r=0.58, h=0.12, mat=M['wood'])
    box(art, 'spoke_a', wx, wy, 0.34, 1.05, 0.08, 0.05, M['trim'], rot_z=math.radians(45))
    box(art, 'spoke_b', wx, wy, 0.34, 1.05, 0.08, 0.05, M['trim'], rot_z=math.radians(135))
    cyl(art, 'hub', wx, wy, 0.36, r=0.09, h=0.1, mat=M['dark'])
    _sign(art, M, w, h, x=-w / 2 + 0.35)


def warehouse(art, w, h, M):
    wh, rh = 1.25, 0.5
    gable_shell(art, w, h, M, wall_h=wh, rh=rh, door_w=1.7, chimney=False)
    # Skylight monitor strip along the ridge — the top-down signature.
    box(art, 'monitor', 0, 0, wh + rh * 0.55 + 0.1, w - 1.2, 0.5, 0.2, M['glass'])
    box(art, 'monitor_frame', 0, 0, wh + rh * 0.55 + 0.02, w - 1.1, 0.62, 0.06, M['trim'])
    # Loading dock platform at the front (crates/barrels are the warehouse
    # feature's job — see set_features).
    box(art, 'dock', 0, h / 2 - 0.3, 0.14, w - 1.6, 0.6, 0.28, M['stone'])
    _sign(art, M, w, h, x=w / 2 - 0.35)


def graveyard(art, w, h, M):
    # AREA kind — burial ground: crypt at the back, headstone rows, cross.
    box(art, 'ground', 0, 0, 0.04, w, h, 0.08, M['pave'])
    cw, cd = 1.3, 1.0
    cy_ = -h / 2 + cd / 2 + 0.25
    box(art, 'crypt_walls', 0, cy_, 0.4, cw, cd, 0.8, M['stone'])
    gable_prism(art, 'crypt_roof', 0, cy_, 0.8, cw, cd, 0.4, M['dark'])
    box(art, 'crypt_door', 0, cy_ + cd / 2 - 0.02, 0.3, 0.4, 0.08, 0.6, M['dark'])
    for r in range(3):
        yy = -h / 2 + 1.9 + r * 0.75
        for c in range(4):
            xx = -w / 2 + 1.0 + c * ((w - 2.0) / 3)
            box(art, 'headstone_%d_%d' % (r, c), xx, yy, 0.24, 0.3, 0.14, 0.44, M['stone'])
    box(art, 'mound', 0, h / 2 - 0.95, 0.1, 0.9, 0.7, 0.2, M['green'])
    box(art, 'cross_v', 0, h / 2 - 0.95, 0.55, 0.14, 0.14, 0.9, M['stone'])
    box(art, 'cross_h', 0, h / 2 - 0.95, 0.62, 0.55, 0.12, 0.13, M['stone'])
    cyl(art, 'dead_trunk', -w / 2 + 0.55, h / 2 - 0.55, 0.5, r=0.08, h=1.0, mat=M['wood'])
    box(art, 'dead_arm_1', -w / 2 + 0.75, h / 2 - 0.55, 0.85, 0.4, 0.06, 0.06, M['wood'], rot_z=0.4)
    box(art, 'dead_arm_2', -w / 2 + 0.4, h / 2 - 0.35, 0.95, 0.35, 0.06, 0.06, M['wood'], rot_z=-0.7)


def manor(art, w, h, M):
    wh, rh = 1.25, 0.8
    # Main block (back-left, ridge along x) + wing (front-right) + formal garden.
    mw, md = w - 2.0, h - 1.4
    mx, my = -w / 2 + mw / 2, -0.45
    box(art, 'main_walls', mx, my, wh / 2, mw, md, wh, M['wall'])
    gable_prism(art, 'main_roof', mx, my - 0.25, wh, mw, md - 0.5, rh, M['roof'])
    box(art, 'main_cap', mx, my - 0.25, wh + rh + 0.03, mw, 0.16, 0.1, M['trim'])
    _chimney(art, M, mx - mw / 2 + 0.5, my + md / 4, wh + rh + 0.35, sx=0.4)
    box(art, 'door', mx, my + md / 2 - 0.02, 0.45, 1.0, 0.1, 0.9, M['trim'])
    box(art, 'canopy', mx, my + md / 2 - 0.25, 1.05, 1.3, 0.5, 0.07, M['roof'])
    box(art, 'wing_walls', w / 2 - 0.9, -0.9, wh * 0.45, 1.8, 1.7, wh * 0.9, M['wall'])
    gable_prism(art, 'wing_roof', w / 2 - 0.9, -1.1, wh * 0.9, 1.8, 1.3, 0.6, M['roof'])
    box(art, 'wing_cap', w / 2 - 0.9, -1.1, wh * 0.9 + 0.6 + 0.03, 1.8, 0.14, 0.09, M['trim'])
    box(art, 'garden', -0.7, 1.35, 0.05, w - 1.6, 1.0, 0.1, M['green'])
    box(art, 'hedge', -0.7, 1.83, 0.12, w - 1.6, 0.14, 0.24, M['green'])
    box(art, 'path', mx, 1.0, 0.06, 0.5, 0.7, 0.12, M['stone'])
    _sign(art, M, w, h, x=w / 2 - 0.9)


def generic(art, w, h, M):
    gable_shell(art, w, h, M)
    _sign(art, M, w, h)


# ── the 2026-12-27 expansion archetypes (one bespoke family per type) ──────

def arena(art, w, h, M):
    # AREA kind — sand-floored fighting pit ringed by three rising seat tiers
    # (innermost highest, the colosseum read from above); entrance gaps on the
    # +y/-y sides with gate posts and banners.
    import math
    box(art, 'ground', 0, 0, 0.04, w, h, 0.08, M['pave'])
    cyl(art, 'pit_floor', 0, 0, 0.1, r=1.15, h=0.12, mat=M['grain'])
    rings = [(1.5, 0.6, 15), (1.95, 0.42, 18), (2.4, 0.24, 21)]
    for ri, (rad, bh, count) in enumerate(rings):
        arc = 2 * math.pi * rad / count * 0.75
        for i in range(count):
            a = 2 * math.pi * (i + ri * 0.5) / count
            deg = math.degrees(a) % 360
            if 65 < deg < 115 or 245 < deg < 295:  # the two entrance gaps
                continue
            box(art, 'seat_%d_%d' % (ri, i),
                rad * math.cos(a), rad * math.sin(a), bh / 2 + 0.08,
                arc, 0.32, bh, M['stone'], rot_z=a + math.pi / 2)
    for i, sy in enumerate((h / 2 - 0.3, -h / 2 + 0.3)):
        for j, sx in enumerate((-0.55, 0.55)):
            box(art, 'gate_post_%d_%d' % (i, j), sx, sy, 0.45, 0.14, 0.14, 0.8, M['trim'])
        box(art, 'banner_%d' % i, 0, sy, 0.72, 0.8, 0.06, 0.3, M['accent'])
    box(art, 'bone_a', 0.4, 0.3, 0.18, 0.3, 0.08, 0.06, M['cream'], rot_z=0.5)
    box(art, 'bone_b', -0.5, -0.2, 0.18, 0.26, 0.08, 0.06, M['cream'], rot_z=-0.9)


def bank(art, w, h, M):
    # Classical stone bank: flat roof with a cornice ring, front colonnade
    # under a pediment, dark vault door, round glass "vault eye" on the roof —
    # the top-down signature is the glass eye + column dots.
    ww, dd = w - 0.8, h - 0.9
    cy_ = -0.25
    box(art, 'walls', 0, cy_, 0.6, ww, dd, 1.2, M['wall'])
    box(art, 'cornice', 0, cy_, 1.24, ww + 0.2, dd + 0.2, 0.08, M['stone'])
    box(art, 'roof_slab', 0, cy_, 1.32, ww, dd, 0.08, M['roof'])
    cyl(art, 'sky_ring', 0, cy_, 1.4, r=0.42, h=0.1, mat=M['stone'])
    cyl(art, 'sky_glass', 0, cy_, 1.46, r=0.3, h=0.06, mat=M['glass'])
    gable_prism(art, 'pediment', 0, h / 2 - 0.45, 1.2, ww, 0.7, 0.35, M['cream'])
    for i in range(4):
        x = -ww / 2 + 0.35 + i * ((ww - 0.7) / 3)
        cyl(art, 'column_%d' % i, x, h / 2 - 0.35, 0.6, r=0.11, h=1.2, mat=M['cream'])
    box(art, 'yard_floor', 0, h / 2 - 0.35, 0.03, w, 0.7, 0.06, M['stone'])
    box(art, 'steps', 0, h / 2 - 0.18, 0.08, 1.6, 0.42, 0.1, M['stone'])
    box(art, 'vault_door', 0, cy_ + dd / 2 - 0.02, 0.45, 0.7, 0.1, 0.9, M['dark'])


def fountain(art, w, h, M):
    # AREA kind — ornate two-tier fountain: octagonal basin, pedestal, upper
    # bowl and spout on a paved plaza, lamp posts at the four corners.
    box(art, 'paving', 0, 0, 0.04, w, h, 0.08, M['pave'])
    cyl(art, 'basin', 0, 0, 0.2, r=1.05, h=0.32, mat=M['stone'], verts=8)
    cyl(art, 'basin_water', 0, 0, 0.34, r=0.88, h=0.1, mat=M['water'], verts=8)
    cyl(art, 'pedestal', 0, 0, 0.55, r=0.22, h=0.5, mat=M['stone'])
    cyl(art, 'bowl', 0, 0, 0.84, r=0.45, h=0.14, mat=M['stone'], verts=8)
    cyl(art, 'bowl_water', 0, 0, 0.92, r=0.36, h=0.06, mat=M['water'], verts=8)
    cone(art, 'spout', 0, 0, 1.1, r=0.12, h=0.35, mat=M['water'])
    for i, (lx, ly) in enumerate(((-1, -1), (-1, 1), (1, -1), (1, 1))):
        x, y = lx * (w / 2 - 0.35), ly * (h / 2 - 0.35)
        cyl(art, 'lamp_post_%d' % i, x, y, 0.35, r=0.05, h=0.62, mat=M['trim'])
        cyl(art, 'lamp_%d' % i, x, y, 0.72, r=0.09, h=0.14, mat=M['ember'])


def library(art, w, h, M):
    # Scriptorium: wide gable hall with a ridge glass monitor (reading light),
    # columned porch, and a corner turret with spire — the top-down signature
    # is the glass strip + turret cone.
    wh, rh = 1.1, 0.7
    gable_shell(art, w, h, M, wall_h=wh, rh=rh, door_w=0.9, chimney=False)
    box(art, 'monitor', 0, -0.325, wh + rh * 0.55 + 0.06, w - 1.4, 0.5, 0.18, M['glass'])
    box(art, 'monitor_frame', 0, -0.325, wh + rh * 0.55 - 0.02, w - 1.3, 0.62, 0.06, M['trim'])
    for i, x in enumerate((-0.7, 0.7)):
        cyl(art, 'porch_col_%d' % i, x, h / 2 - 0.25, 0.55, r=0.09, h=1.1, mat=M['cream'])
    box(art, 'porch_roof', 0, h / 2 - 0.25, 1.16, 1.9, 0.55, 0.07, M['roof'])
    tx, ty_ = -w / 2 + 0.45, -h / 2 + 0.45
    cyl(art, 'turret', tx, ty_, 0.75, r=0.4, h=1.5, mat=M['wall'])
    cone(art, 'turret_cap', tx, ty_, 1.8, r=0.5, h=0.6, mat=M['roof'])


def seat_of_power(art, w, h, M):
    # Fortress keep: tall central block with glowing rune seams on all four
    # faces, four corner turrets with spires, pennant on top — the top-down
    # signature is the crown ring + four spire dots.
    keep = 2.0
    box(art, 'keep', 0, 0, 1.1, keep, keep, 2.2, M['wall'])
    box(art, 'keep_crown', 0, 0, 2.26, keep + 0.25, keep + 0.25, 0.12, M['stone'])
    box(art, 'keep_top', 0, 0, 2.42, keep - 0.3, keep - 0.3, 0.2, M['roof'])
    box(art, 'rune_s', 0, keep / 2 + 0.02, 1.1, 0.14, 0.05, 1.6, M['rune'])
    box(art, 'rune_n', 0, -keep / 2 - 0.02, 1.1, 0.14, 0.05, 1.6, M['rune'])
    box(art, 'rune_e', keep / 2 + 0.02, 0, 1.1, 0.05, 0.14, 1.6, M['rune'])
    box(art, 'rune_w', -keep / 2 - 0.02, 0, 1.1, 0.05, 0.14, 1.6, M['rune'])
    for i, (tx, ty_) in enumerate(((-1, -1), (-1, 1), (1, -1), (1, 1))):
        x, y = tx * (w / 2 - 0.45), ty_ * (h / 2 - 0.45)
        cyl(art, 'turret_%d' % i, x, y, 1.3, r=0.35, h=2.6, mat=M['wall'])
        cone(art, 'spire_%d' % i, x, y, 3.05, r=0.45, h=0.9, mat=M['roof'])
    box(art, 'door', 0, keep / 2 - 0.02, 0.45, 0.7, 0.1, 0.9, M['dark'])
    box(art, 'steps', 0, keep / 2 + 0.3, 0.06, 1.2, 0.5, 0.12, M['stone'])
    cyl(art, 'pole', 0, 0, 2.92, r=0.04, h=0.8, mat=M['trim'])
    box(art, 'pennant', 0.25, 0, 3.1, 0.5, 0.05, 0.28, M['accent'])


def well(art, w, h, M):
    # AREA kind — circular stone well: ring wall with water inside, tiny gable
    # cover roof on two posts. From above the roof slab + ring shoulders read.
    cyl(art, 'pad', 0, 0, 0.04, r=0.92, h=0.08, mat=M['pave'])
    cyl(art, 'ring', 0, 0, 0.28, r=0.5, h=0.44, mat=M['stone'])
    cyl(art, 'water', 0, 0, 0.46, r=0.34, h=0.06, mat=M['water'])
    for i, x in enumerate((-0.42, 0.42)):
        box(art, 'post_%d' % i, x, 0, 0.85, 0.09, 0.09, 0.9, M['wood'])
    gable_prism(art, 'roof', 0, 0, 1.28, 1.1, 0.75, 0.3, M['roof'])
    box(art, 'bucket', 0, 0.28, 0.62, 0.16, 0.16, 0.18, M['wood'])