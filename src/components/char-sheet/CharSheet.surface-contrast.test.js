// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:39:56
/**
 * Contract tests for the light-theme surface-ink split (F1 two-token law):
 *
 *  - bug-lighttheme-sheet-contrast-invisible-band-values (2026-12-03): the
 *    explicit LIGHT theme pairs --color-header with the pale band green
 *    rgb(123,200,123) — the correct ink ON the deep-green band but 1.7–2.0:1
 *    on the sheet's white/#eee/#e9ecef page surfaces (name heading, `b` stat
 *    labels, table headers), while the always-dark `.spell-abilities` band
 *    painted its inherited values (#222 via --color-main) at 1.17:1.
 *  - bug-lighttheme-sibling-views-contrast-pale-green (2026-12-03): the
 *    run-AH census found the same pale-green defect in ALL 16 other
 *    views/drawers; the cure ports outward to the kit container and the
 *    three bespoke view roots that are NOT .ct-containers.
 *
 * The cure (one law, five page-surface roots): every page root re-scopes
 * --color-header to --color-section-heading (deep green, ~9:1 on #fff);
 * every always-dark band face (.spell-abilities, the global thead,
 * .gm-party-table thead) rides --color-band-heading — re-scoping
 * --color-header back where it sits inside a re-scoped root — so band
 * labels/slot fills keep the pale pairing. Secondary faces: the band's
 * screen-only penalized red (#ff6b6b), the accent chips (--color-success)
 * and the AI status chips (light-face tokens) each ride theme-aware tokens.
 *
 * Division of labour: index.css.test.jsx owns the TOKEN contract (the band
 * and page heading inks clearing 4.5:1 on --background-color-header /
 * --background-color-main for all three theme faces). This file owns the
 * SURFACE WIRING (which rules resolve which token) plus the OTHER page
 * faces the re-scoped ink lands on (body/tag/modal-shell), the screen-only
 * band red, and the print face.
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
  return parseDecls(match[2]);
}

/** Extract a whole flat token block (e.g. `:root {`) as a decl map. */
function tokenBlock(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^{}]*)\\}`));
  if (!match) return null;
  return parseDecls(match[1]);
}

function parseDecls(body) {
  const props = {};
  for (const decl of body.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    props[decl.slice(0, colon).trim().toLowerCase()] = normalize(decl.slice(colon + 1)).toLowerCase();
  }
  return props;
}

/** Body of the first `@media <query>` block, brace-matched (nested rules OK); null if absent. */
function mediaBlock(css, query) {
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const open = css.match(new RegExp(`@media\\s+${escaped}\\s*\\{`));
  if (!open) return null;
  let depth = 1;
  let i = open.index + open[0].length;
  while (i < css.length && depth > 0) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') depth--;
    i++;
  }
  return depth === 0 ? css.slice(open.index + open[0].length, i - 1) : null;
}

/** A theme token block from index.css, asserted present. */
function themeBlock(selector) {
  const block = tokenBlock(indexCss, selector);
  expect(block, `${selector} token block must exist in index.css`).not.toBeNull();
  return block;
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

describe('surface-ink split: page roots re-scope, bands ride band ink (light-theme contrast fix)', () => {
  it('re-scopes --color-header to the page-heading token at every page-surface root', () => {
    // One law, five page-surface roots: the sheet root (the original bug) plus
    // the kit container and the three bespoke roots the sibling-view census
    // ported the cure to (they are NOT .ct-containers, so each re-scopes itself).
    const pageRescopes = [
      ['sheet page surface (CharSheet.css)', sheetCss, '.char-sheet'],
      ['kit container (App.css)', appCss, '.ct-container'],
      ['GM Screen root (GMScreen.css)', gmCss, '.gm-screen-view'],
      ['Maps Manager root (MapsManager.css)', mapsCss, '.maps-manager'],
      ['Help drawer root (HelpDrawer.css)', helpCss, '.help-drawer'],
    ];
    for (const [label, css, selector] of pageRescopes) {
      const rule = declsFor(css, selector);
      expect(rule, `${selector} rule must exist in ${label}`).not.toBeNull();
      expect(rule['--color-header'], `${selector} must re-scope --color-header`).toBe('var(--color-section-heading)');
      expect(JSON.stringify(rule), `${selector} must not force the re-scope with !important`).not.toContain('!important');
    }
  });

  it('splits the spells-section ink: band rides the band pairing, table head rides page ink', () => {
    const band = declsFor(spellsCss, '.char-spells .spell-abilities');
    expect(band, '.spell-abilities rule must exist in CharSpells.css').not.toBeNull();
    // Values/slot numbers inherit `color` — never the page ink --color-main.
    expect(band['color']).toBe('var(--color-band-heading)');
    // b labels / Spells h4 / slot fills resolve --color-header to band ink
    // even inside the sheet's page-surface re-scope.
    expect(band['--color-header']).toBe('var(--color-band-heading)');
    expect(band['background-color']).toBe('var(--background-color-header)');
    // The table head sits on the re-backgrounded #eee row face → page ink.
    const head = declsFor(spellsCss, '.char-spells .table-spells th');
    expect(head, '.table-spells th rule must exist in CharSpells.css').not.toBeNull();
    expect(head['color']).toBe('var(--color-section-heading)');
  });

  it('rides the always-dark band table heads on the band-ink pairing', () => {
    // The always-dark band faces that ARE table heads ride the band pairing;
    // .gm-party-table thead sits inside a re-scoped root, so it re-scopes back
    // explicitly — exactly like .spell-abilities and the global thead rule.
    const bandHeads = [
      ['global thead (index.css)', indexCss, 'thead'],
      ['GM party table (GMScreen.css)', gmCss, '.gm-party-table thead'],
    ];
    for (const [label, css, selector] of bandHeads) {
      const rule = declsFor(css, selector);
      expect(rule, `${selector} rule must exist in ${label}`).not.toBeNull();
      expect(rule['background-color'], `${selector} band fill`).toBe('var(--background-color-header)');
      expect(rule['color'], `${selector} band ink`).toBe('var(--color-band-heading)');
    }
  });

  it('carries the dark-face #ff6b6b red for penalized stats on the band (screen)', () => {
    const screenBlock = mediaBlock(spellsCss, 'screen');
    expect(screenBlock, '@media screen block must exist in CharSpells.css').not.toBeNull();
    const rule = declsFor(screenBlock, '.char-spells .spell-abilities .stat--penalized');
    expect(rule, 'band red override must live inside @media screen').not.toBeNull();
    expect(rule['color']).toBe('#ff6b6b');
    // 2.5:1 census floor against BOTH shipped band backgrounds, derived from
    // the theme tokens (light #093613, dark #0c481a) — never re-hardcoded.
    const lightBand = parseColor(themeBlock('[data-theme="light"]')['--background-color-header']);
    const darkBand = parseColor(themeBlock(':root')['--background-color-header']);
    expect(contrast(parseColor('#ff6b6b'), lightBand)).toBeGreaterThanOrEqual(2.5);
    expect(contrast(parseColor('#ff6b6b'), darkBand)).toBeGreaterThanOrEqual(2.5);
  });

  it('keeps the portent hover an accent fill, not the re-scoped heading token', () => {
    const rule = declsFor(summaryCss, '.portent-die-btn:hover');
    expect(rule, '.portent-die-btn:hover rule must exist in CharSummary.css').not.toBeNull();
    // A deep page-heading fill would strand the --color-header-inner legend.
    expect(rule['background-color']).toBe('var(--color-primary)');
  });

  it('resolves the page ink to WCAG-readable pairs on every shipped face', () => {
    const faces = [
      ['dark :root', themeBlock(':root')],
      ['explicit light', themeBlock('[data-theme="light"]')],
      ['system-light fallback', themeBlock('body:not([data-theme])')],
    ];
    for (const [label, tokens] of faces) {
      // Band-ink-on-band and page-ink-on-main are the F1 TOKEN contract,
      // pinned at 4.5:1 for all three faces in index.css.test.jsx — this
      // file owns the OTHER page faces the re-scoped ink lands on (card/page
      // stripes, tag chips and the modal shells).
      expectPairReadable(tokens, '--color-section-heading', '--background-color-body', `${label} page ink on body`);
      expectPairReadable(tokens, '--color-section-heading', '--background-color-tag', `${label} page ink on tag`);
      expectPairReadable(tokens, '--color-section-heading', '--background-color-header-inner', `${label} page ink on modal shell`);
    }
  });

  it('keeps the paper face black (print block pins both heading tokens)', () => {
    const printBlock = mediaBlock(indexCss, 'print');
    expect(printBlock, '@media print block must exist in index.css').not.toBeNull();
    const printRoot = declsFor(printBlock, ':root');
    expect(printRoot, '@media print must contain a :root token block').not.toBeNull();
    expect(printRoot['--color-section-heading']).toBe('black');
    expect(printRoot['--color-band-heading']).toBe('black');
  });

  it('keeps raw light --color-header band-only pale (<2.5:1 on white) — the premise the page re-scopes guard', () => {
    // The pale band green staying band-only is the law these pins guard; if
    // the light token ever darkens, the sheet re-scope becomes redundant —
    // update the split deliberately, not silently.
    const light = themeBlock('[data-theme="light"]');
    const paleOnWhite = contrast(parseColor(light['--color-header']), parseColor(light['--background-color-main']));
    expect(paleOnWhite, 'light --color-header must stay the band-only pale face (<2.5:1 on white)').toBeLessThan(2.5);
  });
});

describe('sibling-view contrast port (census witnesses, accent + AI chips)', () => {
  it('keeps every audited --color-header consumer in the re-scoped roots page-safe', () => {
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
      // The witnessed failure mode is a FACE change, not just an ink change:
      // a self-painted background on any witness would put the re-scoped ink
      // on an unmeasured face — the pin must see it, not wave it through.
      expect(rule['background-color'], `${selector} must not paint its own background`).toBeUndefined();
      expect(rule['background'], `${selector} must not paint its own background`).toBeUndefined();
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

    const light = themeBlock('[data-theme="light"]');
    const dark = themeBlock(':root');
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
    const light = themeBlock('[data-theme="light"]');
    const card = parseColor(light['--background-color-card']);
    expect(card, 'light --background-color-card must be a parseable color').not.toBeNull();
    const tiers = [
      ['--on', 'var(--color-success)', '#3fb950'],
      ['--off', 'var(--color-disabled-text)', '#8b949e'],
      ['--down', 'var(--color-error-light)', '#f85149'],
    ];
    for (const [tier, lightToken, darkInk] of tiers) {
      // Dark rides the untouched GitHub-palette base rule — byte-identical.
      const base = declsFor(aiCss, `.ai-referee-section .ai-badge${tier}`);
      expect(base, `base .ai-badge${tier} rule must exist`).not.toBeNull();
      expect(base['color'], `.ai-badge${tier} dark ink must stay the GitHub palette`).toBe(darkInk);
      // The light override changes COLOR only; the chip back stays the base
      // rule's rgba tint — derive it from the stylesheet, never re-hardcode.
      expect(base['background'], `.ai-badge${tier} base rule must declare its tint`).toBeDefined();
      const tint = base['background'].match(/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/);
      expect(tint, `.ai-badge${tier} base background must be an rgba tint`).not.toBeNull();
      const override = declsFor(aiCss, `[data-theme="light"] .ai-referee-section .ai-badge${tier}`);
      expect(override, `light override for .ai-badge${tier} must exist`).not.toBeNull();
      expect(override['color']).toBe(lightToken);
      const ink = parseColor(light[lightToken.match(/var\((--[\w-]+)\)/)[1]]);
      expect(ink, `${lightToken} must be a parseable light token`).not.toBeNull();
      const alpha = Number(tint[4]);
      const chip = [1, 2, 3].map((i) => Number(tint[i]) * alpha + card[i - 1] * (1 - alpha));
      expect(
        contrast(ink, chip),
        `.ai-badge${tier} light ink on the tinted chip must clear 2.5:1`
      ).toBeGreaterThanOrEqual(2.5);
    }
  });
});