// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:52:50
/**
 * Pass-through + placement contract for the victory banner (EN backlog
 * 2026-11-08, hardened by the EP backlog 2026-11-08).
 *
 * History: the full-screen scrim first ate the board's Next → click (fixed by
 * scrim pointer-events:none); the centered card then ate the FIRST click on
 * the fresh board's Clear / + NPC row (dismiss-eats-a-click — Playwright had
 * to retry). Both lanes are now closed together:
 *
 *  - Placement: the banner container aligns `flex-start` with a vh
 *    `padding-top`, so the card rides an upper band of the viewport — never
 *    centered over mid/lower content like the .combat-controls row.
 *  - Capture: NEITHER the scrim NOR the card body intercepts clicks
 *    (both declare `pointer-events: none`); the only capture targets are the
 *    explicit dismiss controls — the corner × (`.victory-close`) and the
 *    Continue button (`.victory-dismiss`) — which re-enable `pointer-events:
 *    auto`. A first click aimed anywhere else lands on whatever is beneath.
 *  - Handler contract: no click handler on the scrim OR the card; only the
 *    two buttons fire onDismiss.
 *
 * jsdom does not apply external stylesheets, so the pointer-events /
 * placement contract is pinned by parsing Initiative.css directly (house
 * pattern from CreatureBadge.test); the handler + render lanes run for real
 * in the DOM. Line COPY is deliberately NOT re-pinned here — byte-exact copy
 * lives in victoryLines.test.js by convention, and the DOM wiring below only
 * proves the component renders every line the builder produces. The dismiss
 * ACTION end-to-end (stamp + persist) is pinned in Initiative.tv.test.jsx.
 * Z-tier contract lives separately in VictoryBanner.modal-tier.test.jsx
 * (banner stays at 150).
 */

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen, fireEvent } from '@testing-library/react';
import VictoryBanner from './VictoryBanner.jsx';
import { buildVictoryLines } from './victoryLines.js';

const SRC_DIR = dirname(fileURLToPath(import.meta.url));

/** Read a stylesheet and strip /* ... *\/ comments before parsing. */
const readCss = (file) => readFileSync(join(SRC_DIR, file), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '');

const css = readCss('Initiative.css');

function parseRule(selector) {
  const norm = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const re = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'i');
  const match = css.match(re);
  if (!match) return null;
  const props = {};
  for (const decl of match[1].split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    props[decl.slice(0, colon).trim().toLowerCase()] = norm(decl.slice(colon + 1));
  }
  return props;
}

const peOf = (selector) => {
  const props = parseRule(selector);
  expect(props, `${selector} rule not found in Initiative.css`).not.toBeNull();
  return props['pointer-events'];
};

// Clean victory face: one foe killed, three heroes standing.
const RESULT = { stamp: 42, rounds: 2, foes: 1, defeated: 1, survivors: 3, partySize: 3, wipe: false };

const renderBanner = (onDismiss = vi.fn()) => {
  const { container } = render(<VictoryBanner visible result={RESULT} onDismiss={onDismiss} />);
  return { container, onDismiss };
};

describe('victory banner never captures clicks outside its dismiss buttons', () => {
  it('scrim and card pass clicks through; only the × and Continue buttons capture', () => {
    // The whole capture surface in one contract: the overlay layers let the
    // first click fall through to the board beneath; the two explicit dismiss
    // controls are the ONLY things that re-enable pointer events.
    expect(peOf('.initiative .victory-banner')).toBe('none');
    expect(peOf('.initiative .victory-card')).toBe('none');
    expect(peOf('.initiative .victory-close')).toBe('auto');
    expect(peOf('.initiative .victory-dismiss')).toBe('auto');
  });

  it('scrim and card clicks never dismiss; only the explicit buttons do', () => {
    const { container, onDismiss } = renderBanner();
    const scrim = container.querySelector('.victory-banner');
    const card = container.querySelector('.victory-card');

    // A first click aimed through the overlay (scrim or card body) must land
    // on the board underneath — no handler attached up there at all.
    fireEvent.click(scrim);
    fireEvent.click(card);
    expect(onDismiss).not.toHaveBeenCalled();

    // Explicit dismissal: corner × and Continue each fire onDismiss once.
    fireEvent.click(screen.getByRole('button', { name: /dismiss victory banner/i }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
});

describe('victory banner card rides an upper band of the viewport', () => {
  it('banner aligns flex-start with a positive vh top-padding band (never centered)', () => {
    const banner = parseRule('.initiative .victory-banner');
    expect(banner, '.initiative .victory-banner rule not found in Initiative.css').not.toBeNull();
    expect(banner['align-items']).toBe('flex-start');

    // A vh top offset — never a 0-height pin, never mid/lower viewport where
    // the card would cover the .combat-controls row.
    const padding = banner['padding-top'];
    expect(padding, 'banner needs a vh top offset, not a 0-height pin').toMatch(/^\d+(\.\d+)?vh$/);
    expect(parseFloat(padding)).toBeGreaterThan(0);
    expect(parseFloat(padding)).toBeLessThan(50); // stays above mid-viewport
  });
});

describe('victory banner display', () => {
  it('renders the status banner with the title and every line the builder produces', () => {
    const { container } = renderBanner();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('Victory!')).toBeInTheDocument();

    // DOM wiring only — byte-exact copy is pinned in victoryLines.test.js.
    // The component must render every builder line, in order, nothing dropped.
    const rendered = [...container.querySelectorAll('.victory-line')].map((el) => el.textContent);
    expect(rendered).toEqual(buildVictoryLines(RESULT));
  });

  it('renders nothing when hidden or unstamped', () => {
    const { container } = render(<VictoryBanner visible={false} result={RESULT} onDismiss={() => {}} />);
    expect(container.querySelector('.victory-banner')).toBeNull();
    const { container: empty } = render(<VictoryBanner visible result={null} onDismiss={() => {}} />);
    expect(empty.querySelector('.victory-banner')).toBeNull();
  });
});