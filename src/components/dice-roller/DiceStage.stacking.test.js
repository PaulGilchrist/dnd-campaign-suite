// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:50:52
/* Dice-overlay stacking lock (adapted from dnd-tools' DiceRoller.stacking
 * test): the rolled die must paint ABOVE the sidebar (z-index 100) so it
 * flies over the whole app, and BELOW the modal tier (z-index 1000:
 * .ct-modal-overlay / .modal-shell-overlay) so dialogs cover the die — the
 * same posture dnd-tools shipped (die above content chrome, below modals).
 *
 * jsdom never applies stylesheets, so this locks the contract at the source
 * level (read-the-shipped-artifact pattern, as App.css.test.jsx does). It
 * fails the moment any band it stacks between moves past a dice value. No
 * sibling test owns these bands: App.css.test.jsx only pins the modal
 * overlay >0 and the loading overlay ≥1100; the VictoryBanner modal-tier
 * test reads the modal value for its own banner comparison. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// src/components/dice-roller/ → repo root (three levels up).
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (...parts) => readFileSync(resolve(ROOT, ...parts), 'utf8');

const diceCss = read('src', 'components', 'dice-roller', 'DiceStage.css');
const sidebarCss = read('src', 'components', 'sidebar', 'Sidebar.css');
const appCss = read('src', 'App.css');

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Flat declaration blocks for a selector: the selector must be followed by
// `{` (so `.dice-stage` never matches `.dice-stage-message`), first `}` closes.
const blocksFor = (css, selector) => {
    const pattern = new RegExp(`${escapeRegExp(selector)}\\s*\\{([^}]*)\\}`, 'g');
    return [...css.matchAll(pattern)].map((m) => m[1]);
};

const zIndexBlocks = (css, selector) =>
    blocksFor(css, selector).filter((block) => /z-index\s*:/.test(block));

const shippedZIndex = (blocks) => Number(blocks[0]?.match(/z-index\s*:\s*(\d+)/)?.[1]);

const stageZ = shippedZIndex(zIndexBlocks(diceCss, '.dice-stage'));
const sidebarZ = shippedZIndex(zIndexBlocks(sidebarCss, '.sidebar'));
const ctModalZ = shippedZIndex(zIndexBlocks(appCss, '.ct-container .ct-modal-overlay'));
const modalShellZ = shippedZIndex(zIndexBlocks(appCss, '.modal-shell-overlay'));

describe('dice overlay stacking lock', () => {
    it('the dice stage is a single-declaration, fixed full-window overlay', () => {
        // Exactly one z-index declaration keeps the parsed stageZ unambiguous
        // for the band comparisons below; fixed positioning is the full-window
        // overlay contract the die flying over the app depends on.
        expect(zIndexBlocks(diceCss, '.dice-stage')).toHaveLength(1);
        expect(Number.isInteger(stageZ)).toBe(true);
        expect(
            blocksFor(diceCss, '.dice-stage')[0],
            '.dice-stage must stay position: fixed (full-window overlay)'
        ).toMatch(/position\s*:\s*fixed\s*;/);
    });

    it(`the die (z-index ${stageZ}) paints above the sidebar and below the modal tier`, () => {
        expect(stageZ, `dice stage (${stageZ}) must paint above the sidebar (${sidebarZ})`).toBeGreaterThan(sidebarZ);
        expect(stageZ, `dice stage (${stageZ}) must stay below the ct-modal overlay (${ctModalZ})`).toBeLessThan(ctModalZ);
        expect(stageZ, `dice stage (${stageZ}) must stay below the modal-shell overlay (${modalShellZ})`).toBeLessThan(modalShellZ);
    });

    it('the boundary layers keep their pinned z-index bands', () => {
        // Counter-locks: if these drift, the comparisons above measure a stale
        // band and the dice value must be re-audited deliberately.
        expect(sidebarZ, 'sidebar chrome tier').toBe(100);
        expect(ctModalZ, '.ct-container .ct-modal-overlay tier').toBe(1000);
        expect(modalShellZ, '.modal-shell-overlay tier').toBe(1000);
    });
});