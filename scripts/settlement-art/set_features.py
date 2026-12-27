# @maintained-by-ai 2026-12-16
# Settlement art batch — per-type yard features (owner ruling 2026-12-16:
# "each building as identifiable as possible… from the top they do not all
# look the same"). A feature runs AFTER its archetype's geometry, in the same
# art collection, and dispatches by TYPE id (set_batch.FEATURES) — families
# (shop, cottage, hall, warehouse…) share an archetype but not a silhouette.
#
# Placement law: the top-down camera sees only what clears the roof plane or
# sits in the uncovered front band, so every feature lives in the porch/yard
# band (y ≈ h/2 − 0.55) or above the eave line. The GLB export skips these
# (type_id=None) — a shared archetype GLB stays pure; Phase 5 may re-add the
# yard props per type at scene time.

from set_helpers import box, cyl, cone


def _band(h, depth=0.55):
    """Y center of the uncovered front band."""
    return h / 2 - depth / 2 - 0.05


def inn(art, M, w, h):
    y = _band(h)
    cyl(art, 'barrel', -w / 4, y, 0.22, r=0.16, h=0.44, mat=M['wood'])
    cyl(art, 'barrel_rim', -w / 4, y, 0.3, r=0.17, h=0.06, mat=M['trim'])
    cyl(art, 'barrel_b', -w / 4 - 0.36, y + 0.12, 0.22, r=0.16, h=0.44, mat=M['wood'])
    box(art, 'trough', w / 4, y, 0.1, 0.9, 0.26, 0.2, M['wood'])
    box(art, 'trough_water', w / 4, y, 0.18, 0.78, 0.16, 0.06, M['water'])


def general_store(art, M, w, h):
    y = h / 2 - 0.45  # behind the front-edge awning, clear of it from above
    box(art, 'crate_a', -w / 4 + 0.1, y, 0.2, 0.4, 0.4, 0.4, M['wood'])
    box(art, 'crate_b', -w / 4 + 0.55, y + 0.05, 0.15, 0.3, 0.3, 0.3, M['wood'])
    cyl(art, 'barrel', w / 4 - 0.2, y, 0.22, r=0.16, h=0.44, mat=M['wood'])


def blacksmith(art, M, w, h):
    # Open forge yard: soot-ringed fire pit with bright embers, anvil, quench
    # barrel, scrap pile — the ring is DARK so the ember reads on any tint.
    # All props stay left of the lean-to (x < 0.6) so its roof never hides them.
    y = _band(h)
    cyl(art, 'forge_ring', -1.05, y, 0.14, r=0.32, h=0.28, mat=M['dark'])
    cyl(art, 'forge_ember', -1.05, y, 0.27, r=0.24, h=0.12, mat=M['ember'])
    cyl(art, 'forge_core', -1.05, y, 0.32, r=0.11, h=0.08, mat=M['dark'])
    box(art, 'anvil', -0.45, y, 0.14, 0.3, 0.16, 0.28, M['dark'])
    cyl(art, 'quench', 0.1, y, 0.2, r=0.16, h=0.4, mat=M['wood'])
    cyl(art, 'quench_water', 0.1, y, 0.38, r=0.13, h=0.06, mat=M['water'])
    box(art, 'scrap', 0.42, y - 0.08, 0.11, 0.34, 0.28, 0.22, M['stone'])


def alchemist(art, M, w, h):
    # Tilled herb rows — the apothecary's garden.
    y = _band(h)
    box(art, 'herb_plot', 0, y, 0.06, w - 0.8, 0.5, 0.12, M['green'])
    for i in range(3):
        box(art, 'herb_row_%d' % i, 0, y - 0.15 + i * 0.15, 0.13,
            w - 0.95, 0.06, 0.05, M['dark'])


def town_hall(art, M, w, h):
    y = _band(h)
    px = w / 2 - 0.5
    cyl(art, 'flag_pole', px, y, 0.7, r=0.04, h=1.4, mat=M['trim'])
    box(art, 'flag', px + 0.28, y, 1.25, 0.56, 0.05, 0.3, M['accent'])


def barracks(art, M, w, h):
    # Archery butts lined across the front yard.
    y = _band(h)
    for i in range(3):
        x = -0.8 + i * 0.8
        box(art, 'butt_%d' % i, x, y, 0.24, 0.34, 0.16, 0.48, M['grain'])
        box(art, 'butt_strap_%d' % i, x, y, 0.49, 0.36, 0.08, 0.04, M['trim'])


def jail(art, M, w, h):
    # Holding cage: dark floor with light stone bars.
    y = _band(h)
    box(art, 'cage_floor', 0, y, 0.06, 0.8, 0.5, 0.12, M['dark'])
    for i in range(4):
        box(art, 'cage_bar_%d' % i, -0.3 + i * 0.2, y, 0.2, 0.05, 0.5, 0.28, M['stone'])


def stables(art, M, w, h):
    # Open stall row: dividers across the deep band + water trough + hay.
    y = h / 2 - 0.45
    for i in range(4):
        px = -w / 2 + 0.3 + i * ((w - 0.6) / 3)
        box(art, 'stall_div_%d' % i, px, y, 0.3, 0.08, 0.8, 0.6, M['wood'])
    box(art, 'trough', -w / 4, h / 2 - 0.2, 0.1, 0.9, 0.26, 0.2, M['wood'])
    box(art, 'trough_water', -w / 4, h / 2 - 0.2, 0.18, 0.78, 0.16, 0.06, M['water'])
    box(art, 'hay', w / 4, y, 0.2, 0.7, 0.6, 0.4, M['grain'])


def arcane_shop(art, M, w, h):
    # Runic circles on the annex roof (the ground yard is too tight at 2×3).
    y = -h / 2 + 0.5
    cyl(art, 'rune_ring', 0, y, 0.8, r=0.42, h=0.05, mat=M['accent'])
    cyl(art, 'rune_inner', 0, y, 0.84, r=0.3, h=0.05, mat=M['dark'])
    cyl(art, 'rune_core', 0, y, 0.88, r=0.12, h=0.05, mat=M['accent'])


def healer(art, M, w, h):
    # Laundry line with hanging linen + wash tub.
    y = _band(h)
    box(art, 'line_post_l', -w / 4, y, 0.4, 0.06, 0.06, 0.8, M['trim'])
    box(art, 'line_post_r', w / 4, y, 0.4, 0.06, 0.06, 0.8, M['trim'])
    box(art, 'line', 0, y, 0.72, w / 2, 0.03, 0.03, M['trim'])
    for i in range(3):
        box(art, 'linen_%d' % i, -w / 4 + 0.25 + i * 0.3, y, 0.55,
            0.22, 0.04, 0.3, M['cream'])
    box(art, 'tub', w / 4 - 0.15, y + 0.1, 0.14, 0.4, 0.3, 0.28, M['wood'])
    box(art, 'tub_water', w / 4 - 0.15, y + 0.1, 0.26, 0.3, 0.2, 0.06, M['water'])


def bakery(art, M, w, h):
    # Dome oven with a dark mouth + bread rack out front (behind the awning).
    y = h / 2 - 0.45
    cyl(art, 'oven_dome', -w / 4, y, 0.25, r=0.34, h=0.5, mat=M['stone'])
    cyl(art, 'oven_mouth', -w / 4, y + 0.2, 0.18, r=0.1, h=0.2, mat=M['dark'])
    box(art, 'bread_rack', w / 4, y, 0.16, 0.7, 0.3, 0.08, M['wood'])
    for i in range(3):
        box(art, 'loaf_%d' % i, w / 4 - 0.22 + i * 0.22, y, 0.24,
            0.16, 0.2, 0.08, M['grain'])


def butcher(art, M, w, h):
    # Chopping block + meat-hook rack (behind the front-edge awning).
    y = h / 2 - 0.45
    box(art, 'block', -w / 4, y, 0.16, 0.4, 0.34, 0.32, M['wood'])
    box(art, 'block_top', -w / 4, y, 0.34, 0.44, 0.38, 0.06, M['cream'])
    box(art, 'rack_line', w / 4, y, 0.6, 0.05, 0.5, 0.05, M['trim'])
    for i in range(3):
        box(art, 'hook_%d' % i, w / 4, y - 0.16 + i * 0.16, 0.5,
            0.04, 0.04, 0.16, M['dark'])


def tailor(art, M, w, h):
    # Cloth bolts on the porch, alternating the type tint for color.
    y = h / 2 - 0.45
    for i in range(4):
        mat = M['roof'] if i % 2 == 0 else M['cream']
        box(art, 'bolt_%d' % i, -w / 3 + i * 0.22, y, 0.12,
            0.16, 0.44, 0.2, mat)


def warehouse(art, M, w, h):
    # Crates stacked beside the big dock door, barrel at the side.
    y = _band(h)
    box(art, 'crate_a', -w / 4 - 0.1, y, 0.2, 0.4, 0.4, 0.4, M['wood'])
    box(art, 'crate_b', -w / 4 - 0.55, y + 0.08, 0.15, 0.3, 0.3, 0.3, M['wood'])
    box(art, 'crate_c', w / 4 + 0.1, y, 0.2, 0.4, 0.4, 0.4, M['wood'])
    cyl(art, 'barrel_1', w / 4 + 0.55, y, 0.22, r=0.16, h=0.44, mat=M['wood'])


def granary(art, M, w, h):
    # Unloaded grain piles waiting for the mill.
    y = _band(h)
    cone(art, 'grain_pile_a', -w / 4 + 0.1, y, 0.28, r=0.38, h=0.56, mat=M['grain'])
    cone(art, 'grain_pile_b', w / 4 - 0.1, y - 0.05, 0.19, r=0.26, h=0.38, mat=M['grain'])
    box(art, 'scoop', 0, y + 0.1, 0.08, 0.3, 0.12, 0.06, M['wood'])


def guildhall(art, M, w, h):
    # Training dummy in the yard.
    y = _band(h)
    cyl(art, 'dummy_base', 0, y, 0.06, r=0.3, h=0.12, mat=M['stone'])
    box(art, 'dummy_post', 0, y, 0.5, 0.1, 0.1, 0.9, M['wood'])
    box(art, 'dummy_arms', 0, y, 0.7, 0.8, 0.08, 0.08, M['wood'])
    cyl(art, 'dummy_head', 0, y, 1.05, r=0.12, h=0.2, mat=M['grain'])


def noble_estate(art, M, w, h):
    # Fountain in the formal garden (garden center from the manor builder).
    cyl(art, 'gfountain_base', -0.7, 1.35, 0.12, r=0.35, h=0.24, mat=M['stone'])
    cyl(art, 'gfountain_water', -0.7, 1.35, 0.22, r=0.24, h=0.12, mat=M['water'])
    cyl(art, 'gfountain_spout', -0.7, 1.35, 0.34, r=0.05, h=0.3, mat=M['stone'])


def thieves_hideout(art, M, w, h):
    # Cellar hatch with rims + step — the "legitimate front" hides this.
    y = h / 2 - 0.45
    box(art, 'cellar_hatch', -w / 4, y, 0.08, 0.5, 0.4, 0.16, M['dark'])
    box(art, 'hatch_rim_l', -w / 4 - 0.28, y, 0.1, 0.06, 0.44, 0.2, M['trim'])
    box(art, 'hatch_rim_r', -w / 4 + 0.28, y, 0.1, 0.06, 0.44, 0.2, M['trim'])
    box(art, 'step_1', -w / 4, y + 0.26, 0.05, 0.4, 0.12, 0.1, M['stone'])


def temple(art, M, w, h):
    # Braziers flanking the steps — two ember dots read from above.
    y = h / 2 - 0.3
    for i, x in enumerate((-0.75, 0.75)):
        cyl(art, 'brazier_post_%d' % i, x, y, 0.15, r=0.06, h=0.3, mat=M['trim'])
        cyl(art, 'brazier_bowl_%d' % i, x, y, 0.32, r=0.12, h=0.1, mat=M['stone'])
        cyl(art, 'brazier_ember_%d' % i, x, y, 0.38, r=0.07, h=0.06, mat=M['ember'])


def mill(art, M, w, h):
    # Grain sacks waiting by the mill door (in the open yard strip).
    y = h / 2 - 0.2
    box(art, 'sack_a', w / 4 - 0.2, y, 0.12, 0.3, 0.24, 0.24, M['grain'])
    box(art, 'sack_b', w / 4 + 0.15, y + 0.06, 0.1, 0.26, 0.2, 0.2, M['grain'])


def cemetery(art, M, w, h):
    # Wrought-iron perimeter fence — the dark outline reads from above.
    fy = h / 2 - 0.15
    fx = w / 2 - 0.15
    box(art, 'fence_front', 0, fy, 0.1, w - 0.3, 0.06, 0.12, M['dark'])
    box(art, 'fence_back', 0, -fy, 0.1, w - 0.3, 0.06, 0.12, M['dark'])
    box(art, 'fence_left', -fx, 0, 0.1, 0.06, h - 0.3, 0.12, M['dark'])
    box(art, 'fence_right', fx, 0, 0.1, 0.06, h - 0.3, 0.12, M['dark'])
    for i in range(4):
        x = -fx + i * (2 * fx / 3)
        box(art, 'fence_post_f_%d' % i, x, fy, 0.16, 0.08, 0.08, 0.3, M['dark'])
        box(art, 'fence_post_b_%d' % i, x, -fy, 0.16, 0.08, 0.08, 0.3, M['dark'])


def library(art, M, w, h):
    # Book cart with rolled scrolls + a delivery crate on the porch band.
    y = _band(h)
    box(art, 'cart', -w / 4, y, 0.16, 0.5, 0.3, 0.2, M['wood'])
    for i in range(3):
        cyl(art, 'scroll_%d' % i, -w / 4 - 0.15 + i * 0.15, y, 0.42,
            r=0.045, h=0.3, mat=M['cream'])
    box(art, 'scroll_crate', w / 4, y, 0.14, 0.36, 0.3, 0.28, M['wood'])
    box(art, 'scroll_crate_top', w / 4, y, 0.3, 0.3, 0.24, 0.06, M['grain'])


def bank(art, M, w, h):
    # Coin chest + stone bench in the entry forecourt.
    y = _band(h)
    box(art, 'chest', -w / 4, y, 0.16, 0.4, 0.28, 0.24, M['accent'])
    box(art, 'chest_lid', -w / 4, y, 0.31, 0.42, 0.3, 0.06, M['trim'])
    box(art, 'bench', w / 4, y, 0.1, 0.5, 0.2, 0.12, M['stone'])


# type id → feature. Types absent here keep their archetype's own signature
# (plaza fountain+stalls, generic shell) — every other type adds a yard.
FEATURES = {
    'inn': inn,
    'general_store': general_store,
    'blacksmith': blacksmith,
    'alchemist': alchemist,
    'temple': temple,
    'town_hall': town_hall,
    'barracks': barracks,
    'jail': jail,
    'stables': stables,
    'arcane_shop': arcane_shop,
    'healer': healer,
    'bakery': bakery,
    'butcher': butcher,
    'tailor': tailor,
    'mill': mill,
    'warehouse': warehouse,
    'granary': granary,
    'guildhall': guildhall,
    'cemetery': cemetery,
    'noble_estate': noble_estate,
    'thieves_hideout': thieves_hideout,
    # 2026-12-27 expansion — the two gable-style types get yard features;
    # arena/fountain/well/seat_of_power signatures live in their builders.
    'library': library,
    'bank': bank,
}