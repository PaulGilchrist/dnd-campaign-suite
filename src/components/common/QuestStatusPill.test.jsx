// @maintained-by-ai 2026-11-26
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import QuestStatusPill from './QuestStatusPill.jsx';

// Stylelint-style cascade pins (index.css.test.jsx pattern): jsdom never
// applies component CSS, so the dark-first/light-context split is pinned by
// parsing the stylesheet's rule structure directly.

const STATUS_TIERS = ['active', 'completed', 'failed'];

const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'QuestStatusPill.css'),
  'utf-8'
).replace(/\/\*[\s\S]*?\*\//g, '');

/** Declarations of every rule whose selector list contains `selector`. */
function declsFor(selector) {
  const target = selector.toLowerCase();
  const found = [];
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = rule.exec(css)) !== null) {
    const parts = match[1].split(',').map(p => p.trim().toLowerCase());
    if (parts.includes(target)) found.push(match[2].toLowerCase());
  }
  return found;
}

// The display canon itself (QUEST_STATUSES / normalizeQuestStatus /
// questStatusLabel) is pinned at its strongest site in
// src/components/quest-board/questBoardData.test.js; these tests cover only
// what the pill uniquely owns: the shared chip markup and questStatusClass.

describe('QuestStatusPill', () => {
  it('renders the shared chip for a known status: base + tier class, status text, title', () => {
    render(<QuestStatusPill status="completed" />);
    const pill = screen.getByTitle('completed');
    expect(pill).toHaveClass('quest-status-pill', 'quest-status-pill--completed');
    expect(pill).toHaveTextContent(/^completed$/);
  });

  it('falls back to the active chip and never leaks an unknown or missing raw status', () => {
    const { rerender } = render(<QuestStatusPill status="archived" />);
    const pill = screen.getByTitle('active');
    expect(pill).toHaveClass('quest-status-pill', 'quest-status-pill--active');
    expect(pill).toHaveTextContent(/^active$/);
    expect(screen.queryByText('archived')).toBeNull();

    rerender(<QuestStatusPill />);
    expect(screen.getByTitle('active')).toHaveClass('quest-status-pill--active');
    expect(screen.getByText('active')).toBeInTheDocument();
  });
});

// Owner dark-theme audit 2026-12-02: the pastel hexes were light-only pastes
// rendering near-white chips on the dark quest board. The stylesheet must
// publish a low-alpha rgba dark-first chip as the DEFAULT face, with the
// pastes scoped to the light contexts ([data-theme="light"] and the always-
// white .handout-page paper — the pill prints via QuestBoardHandout.jsx).
describe('QuestStatusPill.css dark-first cascade', () => {
  const LIGHT_PASTES = {
    active: ['#d1fae5', '#065f46', '#34d399'],
    completed: ['#dbeafe', '#1e40af', '#60a5fa'],
    failed: ['#fee2e2', '#991b1b', '#f87171'],
  };

  // Hue 400-tones (#34d399/#60a5fa/#f87171) are shared by both faces — the
  // CreatureBadge idiom paints them as ink on dark — so the ban targets the
  // pastel background + dark-on-light ink hexes only.
  const PASTES_BANNED_ON_DARK = {
    active: ['#d1fae5', '#065f46'],
    completed: ['#dbeafe', '#1e40af'],
    failed: ['#fee2e2', '#991b1b'],
  };

  it.each(STATUS_TIERS)('default %s chip is a low-alpha rgba tint, never a pastel hex', tier => {
    const blocks = declsFor(`.quest-status-pill--${tier}`);
    expect(blocks.length).toBe(1);
    const [decls] = blocks;
    const bg = decls.match(/background-color:\s*([^;]+)/)[1].trim();
    expect(bg, `${tier} default background must be rgba(...)`).toMatch(/^rgba\(/);
    for (const hex of PASTES_BANNED_ON_DARK[tier]) {
      expect(decls.includes(hex), `${tier} default face must not paste ${hex}`).toBe(false);
    }
  });

  it.each(STATUS_TIERS)('%s pastel face is scoped to the light theme', tier => {
    const blocks = declsFor(`[data-theme="light"] .quest-status-pill--${tier}`);
    expect(blocks.length, `one [data-theme="light"] rule must exist for ${tier}`).toBe(1);
    for (const hex of LIGHT_PASTES[tier]) {
      expect(blocks[0].includes(hex), `light ${tier} face must keep ${hex}`).toBe(true);
    }
  });

  it.each(STATUS_TIERS)('%s pastel face is scoped to the handout paper', tier => {
    const blocks = declsFor(`.handout-page .quest-status-pill--${tier}`);
    expect(blocks.length, `.handout-page rule must exist for ${tier}`).toBe(1);
    for (const hex of LIGHT_PASTES[tier]) {
      expect(blocks[0].includes(hex), `paper ${tier} face must keep ${hex}`).toBe(true);
    }
  });

  it('keeps the pastel selectors paired so paper and light theme share one rule', () => {
    for (const tier of STATUS_TIERS) {
      // Comma-grouped: both contexts live in a single rule (no duplicated pastes).
      expect(declsFor(`[data-theme="light"] .quest-status-pill--${tier}`).length).toBe(1);
      expect(declsFor(`.handout-page .quest-status-pill--${tier}`).length).toBe(1);
    }
  });

  it('styles live in the component sheet with no inline-style or !important escape hatches', () => {
    expect(css.includes('!important')).toBe(false);
    expect(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'QuestStatusPill.jsx'), 'utf-8')
      .includes('style=')).toBe(false);
  });
});
