// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:57:02
/**
 * Z-order tier contract for the victory banner (bug-victory-banner-above-
 * confirm-dialogs, 2026-11-08).
 *
 * The banner used to mount at z-index 1300 — ABOVE the shared modal tier
 * (`modal-shell-overlay` at 1000). While an undismissed banner was up, its
 * centered `.victory-card` sat over any later-opened confirmation dialog and
 * silently intercepted the dialog's own confirm button (Playwright hit-test:
 * `victory-card … intercepts pointer events` on "Yes, Clear Board"; the first
 * click only dismissed the banner). 29e67520e made the SCRIM click-through,
 * but the card lane above modals stayed open.
 *
 * Locked here: the banner lives on its own ambient tier — above the page
 * chrome (highest fixed z 100: sidebar / party inventory) but BELOW every
 * dialog tier, so nothing the user must click can ever end up under the
 * celebration card. The two dialog selectors pin the minimal bracketing
 * pair: the LOWEST dialog tier (popup / sheet sub-modals, 200) and the tier
 * the bug actually violated (modal shell, 1000); any tier above 1000 (e.g.
 * adjudication prompts 2000+) is implied by the modal-shell check. jsdom does
 * not apply external stylesheets, so the CSS is parsed directly (house
 * pattern from VictoryBanner.no-capture.test).
 */

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC_DIR = dirname(fileURLToPath(import.meta.url));

/** Read a stylesheet relative to src/ and strip /* ... *\/ comments. */
const readCss = (relPath) =>
  readFileSync(join(SRC_DIR, '..', '..', relPath), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');

function parseRule(css, selector) {
  const re = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'i');
  const match = css.match(re);
  if (!match) return null;
  const props = {};
  for (const decl of match[1].split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    props[decl.slice(0, colon).trim().toLowerCase()] = decl.slice(colon + 1).trim().toLowerCase();
  }
  return props;
}

const initiativeCss = readCss('components/initiative/Initiative.css');
const appCss = readCss('App.css');
const popupCss = readCss('components/common/popup.css');
const sidebarCss = readCss('components/sidebar/Sidebar.css');

const zOf = (props, where) => {
  expect(props, `${where} rule not found`).not.toBeNull();
  const z = Number(props['z-index']);
  expect(Number.isFinite(z), `${where} has no numeric z-index`).toBe(true);
  return z;
};

describe('victory banner lives in its ambient tier slot', () => {
  const bannerZ = zOf(parseRule(initiativeCss, '.initiative .victory-banner'), 'victory-banner');

  it('sits below every dialog tier — the lowest (popup overlay) and the modal shell', () => {
    // Regression lock: the banner used to mount at 1300, above the 1000
    // modal tier, and its card swallowed a confirm dialog's button.
    const popupZ = zOf(parseRule(popupCss, '.popup-overlay'), 'popup-overlay');
    const modalZ = zOf(parseRule(appCss, '.modal-shell-overlay'), 'modal-shell-overlay');
    expect(bannerZ, `banner (${bannerZ}) must sit below popup-overlay (${popupZ})`).toBeLessThan(popupZ);
    expect(bannerZ, `banner (${bannerZ}) must sit below modal-shell-overlay (${modalZ})`).toBeLessThan(modalZ);
  });

  it('still rides above the page chrome (sidebar is the highest fixed chrome)', () => {
    // The floor of the slot: the celebration must stay visible over the app,
    // never sink under fixed chrome.
    const sidebarZ = zOf(parseRule(sidebarCss, '.sidebar'), 'sidebar');
    expect(bannerZ, `banner (${bannerZ}) must sit above sidebar (${sidebarZ})`).toBeGreaterThan(sidebarZ);
  });
});