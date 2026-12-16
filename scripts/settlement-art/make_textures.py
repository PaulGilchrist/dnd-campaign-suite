# @maintained-by-ai 2026-12-16
# Settlement art batch — script-generated tileable texture set (owner ruling
# 2026-12-16: textures over flat colors). Runs INSIDE Blender (numpy is
# bundled) via the MCP: `import make_textures; make_textures.make_all()`.
#
# Design law: every texture averages ~1.0 (base gray 255, pattern draws DOWN
# from it) because materials MULTIPLY map × color — the registry tints stay
# authoritative for sprite/board color, the texture only adds detail. The
# glTF exporter discards procedural nodes, so these baked PNGs are the only
# route; they live under scripts/settlement-art/textures/ (build inputs —
# embedded into the GLBs on export, never served to the app).
import os

import numpy as np

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'textures')
SIZE = 512


def _blur(a, r):
    """Wrap-around box blur (tileable) via shifted accumulation."""
    out = np.zeros_like(a)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out += np.roll(np.roll(a, dy, 0), dx, 1)
    return out / ((2 * r + 1) ** 2)


def _grid_masks():
    """(yy, xx) index grids broadcast to full (SIZE, SIZE) shape."""
    yy = np.broadcast_to(np.arange(SIZE)[:, None], (SIZE, SIZE))
    xx = np.broadcast_to(np.arange(SIZE)[None, :], (SIZE, SIZE))
    return yy, xx


def shingles():
    """Roof shingle courses: half-offset rows, per-shingle tone, dark seams."""
    rng = np.random.default_rng(11)
    row_h, sh_w = 32, 64
    rows, cols = SIZE // row_h, SIZE // sh_w
    g = rng.random((rows, cols))
    tone = np.empty((rows, cols))
    for r in range(rows):
        tone[r] = np.roll(g[r], cols // 2 if r % 2 else 0)
    a = 0.88 + 0.12 * np.repeat(np.repeat(tone, row_h, 0), sh_w, 1)
    yy, xx = _grid_masks()
    a[(yy % row_h) < 2] *= 0.72                      # course seam
    a[((xx + (yy // row_h) * (sh_w // 2)) % sh_w) < 2] *= 0.8   # shingle edges
    hi = (yy % row_h) == 2
    a[hi] = np.minimum(1.0, a[hi] * 1.05)
    return np.clip(a, 0, 1)


def plaster():
    """Wall plaster: multi-octave mottle, near-white so tints stay true."""
    rng = np.random.default_rng(7)
    a = np.zeros((SIZE, SIZE))
    for cells, w in ((8, 0.5), (16, 0.3), (32, 0.2)):
        g = rng.random((cells, cells))
        a += w * np.repeat(np.repeat(g, SIZE // cells, 0), SIZE // cells, 1)
    a = _blur(a, 2)
    span = a.max() - a.min()
    return 0.94 + 0.06 * (a - a.min()) / span


def planks():
    """Timber planks: per-plank tone, dark gaps, fine speckle (trim/wood)."""
    rng = np.random.default_rng(3)
    pw = 64
    cols = SIZE // pw
    tone = np.repeat(np.repeat(rng.random((1, cols)), SIZE, 0), pw, 1)
    a = 0.88 + 0.10 * tone - rng.random((SIZE, SIZE)) * 0.06
    xx = _grid_masks()[1]
    a[(xx % pw) < 2] *= 0.75
    return np.clip(a, 0, 1)


def stone():
    """Stone courses: offset blocks, per-block tone, mortar lines."""
    rng = np.random.default_rng(5)
    ch, bw = 32, 64
    rows, cols = SIZE // ch, SIZE // bw
    g = rng.random((rows, cols))
    tone = np.empty((rows, cols))
    for r in range(rows):
        tone[r] = np.roll(g[r], cols // 2 if r % 2 else 0)
    a = 0.88 + 0.10 * np.repeat(np.repeat(tone, ch, 0), bw, 1)
    yy, xx = _grid_masks()
    a[(yy % ch) < 2] *= 0.78
    a[((xx + (yy // ch) * (bw // 2)) % bw) < 2] *= 0.82
    return np.clip(a, 0, 1)


def paving():
    """Paving squares for plaza/yard grounds: jittered slabs + speckle."""
    rng = np.random.default_rng(13)
    s = 64
    n = SIZE // s
    g = rng.random((n, n))
    a = 0.88 + 0.10 * np.repeat(np.repeat(g, s, 0), s, 1)
    a += (_blur(rng.random((SIZE, SIZE)), 1) - 0.5) * 0.08
    yy, xx = _grid_masks()
    a[(xx % s) < 2] *= 0.8
    a[(yy % s) < 2] *= 0.8
    return np.clip(a, 0, 1)


def save(name, arr):
    import bpy
    img = bpy.data.images.new(name, SIZE, SIZE, alpha=True)
    img.colorspace_settings.name = 'sRGB'
    rgba = np.empty((SIZE, SIZE, 4), dtype=np.float32)
    rgba[..., :3] = arr[..., None]
    rgba[..., 3] = 1.0
    img.pixels.foreach_set(rgba.ravel())
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name + '.png')
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    return path


def make_all():
    return {n: save(n, f()) for n, f in (
        ('shingles', shingles), ('plaster', plaster), ('planks', planks),
        ('stone', stone), ('paving', paving))}