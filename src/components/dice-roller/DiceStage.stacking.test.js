// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* Dice-overlay stacking lock (adapted from dnd-tools' DiceRoller.stacking
 * test): the rolled die must paint ABOVE the sidebar (z-index 100) so it
 * flies over the whole app, and BELOW the modal tier (z-index 1000:
 * .ct-modal-overlay / .modal-shell-overlay) so dialogs cover the die — the
 * same posture dnd-tools shipped (die above content chrome, below modals).
 *
 * jsdom never applies stylesheets, so this locks the contract at the source
 * level (read-the-shipped-artifact pattern). It fails the moment any of the
 * bands it stacks between moves past a dice value. */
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

describe('the dice stage declares exactly one z-index and stays a fixed overlay', () => {
    it('DiceStage.css declares z-index exactly once for .dice-stage', () => {
        expect(zIndexBlocks(diceCss, '.dice-stage')).toHaveLength(1);
        expect(Number.isInteger(stageZ)).toBe(true);
    });

    it('.dice-stage stays position: fixed (full-window overlay)', () => {
        expect(
            blocksFor(diceCss, '.dice-stage')[0],
            '.dice-stage must stay position: fixed (full-window overlay)'
        ).toMatch(/position\s*:\s*fixed\s*;/);
    });
});

describe('dice overlay stacks above the sidebar and below the modal tier', () => {
    it(`.dice-stage (z-index ${stageZ}) paints above the sidebar (${sidebarZ})`, () => {
        expect(stageZ).toBeGreaterThan(sidebarZ);
    });

    it(`.dice-stage (z-index ${stageZ}) stays below the ct-modal overlay (${ctModalZ})`, () => {
        expect(stageZ).toBeLessThan(ctModalZ);
    });

    it(`.dice-stage (z-index ${stageZ}) stays below the modal-shell overlay (${modalShellZ})`, () => {
        expect(stageZ).toBeLessThan(modalShellZ);
    });
});

describe('the layers the dice stacks between keep their contract', () => {
    // Counter-locks: if these drift, the comparisons above measure a stale
    // band and the dice value must be re-audited deliberately.
    it('the sidebar keeps its z-index 100', () => {
        expect(sidebarZ).toBe(100);
    });

    it('the modal tier keeps its z-index 1000', () => {
        expect(ctModalZ).toBe(1000);
        expect(modalShellZ).toBe(1000);
    });
});