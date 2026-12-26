// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
/**
 * Contract tests for the character-sheet surface-ink split
 * (bug-lighttheme-sheet-contrast-invisible-band-values, 2026-12-03).
 *
 * The explicit LIGHT theme pairs --color-header with the pale band green
 * rgb(123,200,123) — the correct ink ON the deep-green band but 1.7–2.0:1 on
 * the sheet's white/#eee/#e9ecef page surfaces (name heading, `b` stat
 * labels, table headers), while the always-dark `.spell-abilities` band
 * painted its inherited values (#222 via --color-main) at 1.17:1.
 *
 * The cure follows the F1 two-token law (see the [data-theme="light"] block
 * comment in index.css) with the HandoutPreview.css per-surface re-scope
 * pattern:
 *  - `.char-sheet` (page surface) re-scopes --color-header to
 *    --color-section-heading (deep green, ~9:1 on #fff);
 *  - `.char-spells .spell-abilities` (band, dark in BOTH themes) rides
 *    --color-band-heading for its inherited value ink and re-scopes
 *    --color-header back so the band's `b` labels/slot fills keep the pale
 *    pairing;
 *  - `.char-spells .table-spells th` sits on the re-backgrounded #eee row
 *    face → page ink;
 *  - the global `thead` (its background IS the band token) rides
 *    --color-band-heading;
 *  - penalized stats on the band carry the dark face's #ff6b6b pairing
 *    (screen only) because light's #c62828 is 2.4:1 on the band.
 *
 * Parsed, not rendered: jsdom never applies component CSS, so — same as
 * index.css.test.jsx — these pins read the stylesheet text.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Read a stylesheet and strip /* ... *\/ comments before parsing. */
const readCss = (rel) => readFileSync(join(SRC_DIR, rel), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');

const indexCss = readCss('index.css');
const appCss = readCss('App.css');
const sheetCss = readCss('components/char-sheet/CharSheet.css');
const spellsCss = readCss('components/char-sheet/char-spells/CharSpells.css');
const summaryCss = readCss('components/char-sheet/char-summary/CharSummary.css');
const gmCss = readCss('components/gm-screen/GMScreen.css');
const mapsCss = readCss('components/maps-manager/MapsManager.css');
const helpCss = readCss('components/HelpDrawer/HelpDrawer.css');
const ebCss = readCss('components/encounter/EncounterBuilder.css');
const aiCss = readCss('components/campaign-admin/AiRefereeSection.css');

const normalize = (s) => s.trim().replace(/\s+/g, ' ');

/** First top-level-looking rule body for `selector`, as a decl map. */
function declsFor(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(^|\\})\\s*${escaped}\\s*\\{([^{}]*)\\}`, 'm'));
  if (!match) return null;
  const props = {};
  for (const decl of match[2].split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    props[decl.slice(0, colon).trim().toLowerCase()] = normalize(decl.slice(colon + 1)).toLowerCase();
  }
  return props;
}

/** Extract a whole flat token block (e.g. `:root {`) as a decl map. */
function tokenBlock(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^{}]*)\\}`));
  if (!match) return null;
  const props = {};
  for (const decl of match[1].split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    props[decl.slice(0, colon).trim().toLowerCase()] = normalize(decl.slice(colon + 1)).toLowerCase();
  }
  return props;
}

/** #rgb / #rrggbb / rgb(r, g, b) → [r, g, b]; null otherwise. */
function parseColor(value) {
  if (!value) return null;
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const digits = hex[1];
    const expanded = digits.length === 3 ? digits.split('').map((c) => c + c).join('') : digits;
    return [0, 2, 4].map((i) => parseInt(expanded.slice(i, i + 2), 16));
  }
  const rgb = value.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  if (rgb) return [1, 2, 3].map((i) => Number(rgb[i]));
  return null;
}

/** WCAG 2.1 contrast ratio between two parsed colors. */
function contrast(a, b) {
  const lum = ([r, g, b_]) => {
    const lin = (c) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b_);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function expectPairReadable(tokens, inkToken, bgToken, label, floor = 4.5) {
  const ink = parseColor(tokens[inkToken]);
  const bg = parseColor(tokens[bgToken]);
  expect(ink, `${label}: ${inkToken} must be a parseable color`).not.toBeNull();
  expect(bg, `${label}: ${bgToken} must be a parseable color`).not.toBeNull();
  const ratio = contrast(ink, bg);
  expect(
    ratio,
    `${label}: ${inkToken} on ${bgToken} is ${ratio.toFixed(2)}:1 (needs ≥ ${floor}:1)`
  ).toBeGreaterThanOrEqual(floor);
}

describe('character-sheet surface-ink split (band vs page, light-theme contrast bug)', () => {
  it('re-scopes --color-header to the page-heading token on the sheet', () => {
    const rule = declsFor(sheetCss, '.char-sheet');
    expect(rule, '.char-sheet rule must exist in CharSheet.css').not.toBeNull();
    expect(rule['--color-header']).toBe('var(--color-section-heading)');
    expect(JSON.stringify(rule)).not.toContain('!important');
  });

  it('rides the always-dark spells band on the band-ink pairing', () => {
    const rule = declsFor(spellsCss, '.char-spells .spell-abilities');
    expect(rule, '.spell-abilities rule must exist in CharSpells.css').not.toBeNull();
    // Values/slot numbers inherit `color` — never the page ink --color-main.
    expect(rule['color']).toBe('var(--color-band-heading)');
    // b labels / Spells h4 / slot fills resolve --color-header to band ink
    // even inside the sheet's page-surface re-scope.
    expect(rule['--color-header']).toBe('var(--color-band-heading)');
    expect(rule['background-color']).toBe('var(--background-color-header)');
  });

  it('paints the spells-table head (re-backgrounded #eee rows) with page ink', () => {
    const rule = declsFor(spellsCss, '.char-spells .table-spells th');
    expect(rule, '.table-spells th rule must exist in CharSpells.css').not.toBeNull();
    expect(rule['color']).toBe('var(--color-section-heading)');
  });

  it('rides the global thead (band background) on the band-ink token', () => {
    const rule = declsFor(indexCss, 'thead');
    expect(rule, 'thead rule must exist in index.css').not.toBeNull();
    expect(rule['background-color']).toBe('var(--background-color-header)');
    expect(rule['color']).toBe('var(--color-band-heading)');
  });

  it('carries the dark-face #ff6b6b red for penalized stats on the band (screen)', () => {
    const match = spellsCss.match(
      /@media screen\s*\{[^{}]*\.char-spells \.spell-abilities \.stat--penalized\s*\{([^{}]*)\}/
    );
    expect(match, 'band red override must live inside @media screen').not.toBeNull();
    expect(normalize(match[1]).toLowerCase()).toContain('color: #ff6b6b');
    // 2.5:1 census floor against BOTH shipped band backgrounds.
    const lightBand = parseColor('rgb(9, 54, 19)'); // [data-theme=light] --background-color-header
    const darkBand = parseColor('#0c481a'); // :root --background-color-header
    expect(contrast(parseColor('#ff6b6b'), lightBand)).toBeGreaterThanOrEqual(2.5);
    expect(contrast(parseColor('#ff6b6b'), darkBand)).toBeGreaterThanOrEqual(2.5);
  });

  it('keeps the portent hover an accent fill, not the re-scoped heading token', () => {
    const rule = declsFor(summaryCss, '.portent-die-btn:hover');
    expect(rule, '.portent-die-btn:hover rule must exist in CharSummary.css').not.toBeNull();
    // A deep page-heading fill would strand the --color-header-inner legend.
    expect(rule['background-color']).toBe('var(--color-primary)');
  });

  it('resolves the split to WCAG-readable pairs on every shipped face', () => {
    const systemLight = indexCss.match(/body:not\(\[data-theme\]\)\s*\{([^{}]*)\}/);
    const faces = [
      ['dark :root', tokenBlock(indexCss, ':root')],
      ['explicit light', tokenBlock(indexCss, '[data-theme="light"]')],
      ['system-light fallback', systemLight && parseDecls(systemLight[1])],
    ];
    function parseDecls(body) {
      const props = {};
      for (const decl of body.split(';')) {
        const colon = decl.indexOf(':');
        if (colon === -1) continue;
        props[decl.slice(0, colon).trim().toLowerCase()] = normalize(decl.slice(colon + 1)).toLowerCase();
      }
      return props;
    }
    for (const [label, tokens] of faces) {
      expect(tokens, `${label} token block must exist`).not.toBeNull();
      // Band ink on the band (unchanged F1 contract).
      expectPairReadable(tokens, '--color-band-heading', '--background-color-header', `${label} band pair`);
      // Page-surface ink after the sheet re-scope: card/page stripes, tag
      // chips and the modal shells (--background-color-header-inner).
      expectPairReadable(tokens, '--color-section-heading', '--background-color-main', `${label} page ink on main`);
      expectPairReadable(tokens, '--color-section-heading', '--background-color-body', `${label} page ink on body`);
      expectPairReadable(tokens, '--color-section-heading', '--background-color-tag', `${label} page ink on tag`);
      expectPairReadable(tokens, '--color-section-heading', '--background-color-header-inner', `${label} page ink on modal shell`);
    }
  });

  it('keeps the paper face black (print token block pins both heading tokens)', () => {
    expect(indexCss).toMatch(/@media print\s*\{[\s\S]*?--color-section-heading:\s*black/);
    expect(indexCss).toMatch(/@media print\s*\{[\s\S]*?--color-band-heading:\s*black/);
  });

  it('documents why the re-scope exists: raw light --color-header is NOT page-safe', () => {
    // The pale band green staying band-only is the law these pins guard; if
    // the light token ever darkens, the sheet re-scope becomes redundant —
    // update the split deliberately, not silently.
    const light = tokenBlock(indexCss, '[data-theme="light"]');
    const paleOnWhite = contrast(parseColor(light['--color-header']), parseColor(light['--background-color-main']));
    expect(paleOnWhite, 'light --color-header must stay the band-only pale face (<2.5:1 on white)').toBeLessThan(2.5);
  });
});

/**
 * Sibling-view port (bug-lighttheme-sibling-views-contrast-pale-green,
 * 2026-12-03): the run-AH census found the same sheet defect in ALL 16
 * other views/drawers — the global `b`/`h1–h6` pale light `--color-header`
 * on white/#f9f9f9 page surfaces at 1.92–2.02:1. The shipped F1 pattern
 * ports outward: re-scope at the shared kit container (App.css) and at the
 * three bespoke view roots that are NOT ct-containers (GM Screen, Maps
 * Manager, Help drawer); the one always-dark band face inside those scopes
 * (`.gm-party-table thead`) re-scopes back to the band ink, exactly like the
 * global `thead` rule and `.spell-abilities`. Secondary accent family: the
 * #4CAF50-on-light-gray chip pairs ride theme-aware tokens, and the AI
 * badge chips get the shipped QuestStatusPill `[data-theme="light"]`
 * light-face idiom (dark keeps its GitHub palette byte-identically).
 */
describe('sibling-view page-surface ink (shared scope beyond the sheet)', () => {
  const PAGE_RESCOPES = [
    ['kit container (App.css)', appCss, '.ct-container'],
    ['GM Screen root (GMScreen.css)', gmCss, '.gm-screen-view'],
    ['Maps Manager root (MapsManager.css)', mapsCss, '.maps-manager'],
    ['Help drawer root (HelpDrawer.css)', helpCss, '.help-drawer'],
  ];
  for (const [label, css, selector] of PAGE_RESCOPES) {
    it(`re-scopes --color-header to the page-heading token at ${selector}`, () => {
      const rule = declsFor(css, selector);
      expect(rule, `${selector} rule must exist in ${label}`).not.toBeNull();
      expect(rule['--color-header']).toBe('var(--color-section-heading)');
      expect(JSON.stringify(rule)).not.toContain('!important');
    });
  }

  it('re-scopes the GM party-table band (always-dark) back to the band ink', () => {
    // The ONLY band face inside a re-scoped page root that consumes
    // --color-header; mirrors the global `thead` pairing in index.css.
    const rule = declsFor(gmCss, '.gm-party-table thead');
    expect(rule, '.gm-party-table thead rule must exist in GMScreen.css').not.toBeNull();
    expect(rule['background-color']).toBe('var(--background-color-header)');
    expect(rule['color']).toBe('var(--color-band-heading)');
  });

  it('keeps every other --color-header consumer in the re-scoped roots page-safe', () => {
    // Census witness: these are the rules whose ink run AH measured at
    // 1.92–2.02:1 on white/#f9f9f9/#eee faces. They resolve --color-header
    // through the re-scope (no per-selector overrides) — a band background
    // added to any of them would silently strand dark ink on dark.
    const pageFaces = [
      [gmCss, '.gm-toolbar h2'],
      [gmCss, '.gm-section-title'],
      [gmCss, '.gm-combat-header'],
      [gmCss, '.gm-ref-group > summary'],
      [helpCss, '.help-drawer-head h3'],
      [helpCss, '.help-drawer-sections summary'],
      [mapsCss, '.maps-manager-modal p strong'],
    ];
    for (const [css, selector] of pageFaces) {
      const rule = declsFor(css, selector);
      expect(rule, `${selector} rule must exist`).not.toBeNull();
      expect(rule['color'], `${selector} must ride --color-header`).toBe('var(--color-header)');
    }
  });

  it('rides the accent chip pairs on the theme-aware success token', () => {
    // Light #4CAF50 (--color-primary) measured 2.40:1 on #eee
    // (.gm-save-proficient) and 2.34:1 on #e9ecef (.party-member-level).
    const gmRule = declsFor(gmCss, '.gm-save-proficient');
    expect(gmRule, '.gm-save-proficient rule must exist in GMScreen.css').not.toBeNull();
    expect(gmRule['color']).toBe('var(--color-success)');
    const ebRule = declsFor(ebCss, '.encounter-builder .party-member-level');
    expect(ebRule, '.party-member-level rule must exist in EncounterBuilder.css').not.toBeNull();
    expect(ebRule['color']).toBe('var(--color-success)');

    const light = tokenBlock(indexCss, '[data-theme="light"]');
    const dark = tokenBlock(indexCss, ':root');
    // Dark face byte-identical to the old pairing (success === primary).
    expect(dark['--color-success']).toBe(dark['--color-primary']);
    // Light face clears the 2.5:1 census floor on both shipped chip backs.
    const ink = parseColor(light['--color-success']);
    expect(contrast(ink, parseColor(light['--background-color-body']))).toBeGreaterThanOrEqual(2.5);
    expect(contrast(ink, parseColor(light['--background-color-tag']))).toBeGreaterThanOrEqual(2.5);
  });

  it('gives the AI status chips a readable light face (dark palette kept)', () => {
    // The witnessed face: .ai-badge--off #8b949e on the 18%-tinted chip over
    // the light #f9f9f9 console card at 2.48:1; the on/down siblings share
    // the GitHub-palette defect (1.97–2.4:1).
    const light = tokenBlock(indexCss, '[data-theme="light"]');
    const card = parseColor(light['--background-color-card']);
    const chip = (rgb, a) => rgb.map((v) => v * a + card[0] * (1 - a));
    const lightFaces = [
      ['--on', [46, 160, 67], 'var(--color-success)'],
      ['--off', [139, 148, 158], 'var(--color-disabled-text)'],
      ['--down', [218, 54, 51], 'var(--color-error-light)'],
    ];
    for (const [tier, chipRgb, expected] of lightFaces) {
      const override = declsFor(aiCss, `[data-theme="light"] .ai-referee-section .ai-badge${tier}`);
      expect(override, `light override for .ai-badge${tier} must exist`).not.toBeNull();
      expect(override['color']).toBe(expected);
      const ink = parseColor(light[expected.match(/var\((--[\w-]+)\)/)[1]]);
      expect(ink, `${expected} must be a parseable light token`).not.toBeNull();
      expect(
        contrast(ink, chip(chipRgb, 0.18)),
        `.ai-badge${tier} light ink on the tinted chip must clear 2.5:1`
      ).toBeGreaterThanOrEqual(2.5);
      // Dark theme rides the untouched GitHub-palette base rule.
      const base = declsFor(aiCss, `.ai-referee-section .ai-badge${tier}`);
      expect(base, `base .ai-badge${tier} rule must exist`).not.toBeNull();
    }
    expect(declsFor(aiCss, '.ai-referee-section .ai-badge--off')['color']).toBe('#8b949e');
  });
});
