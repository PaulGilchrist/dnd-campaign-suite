// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:01:09
/**
 * ASLAN-1 — CreatureTargetPopups Animal Shapes duration copy.
 * The popup used to hardcode the 2024 face ("No concentration required.
 * Duration: 24 hours.") for EVERY caster; the disk rows diverge BY design
 * (5e spells.json: concentration:true + "Up to 24 hours"; 2024 spells.json:
 * concentration:false + "24 hours"). The copy rides the CAST ROW the gate
 * machine carries (the dataLoader row for the caster's own rules field).
 *
 * Coverage map (no duplicates elsewhere):
 * - the disk row BYTES per ruleset are pinned in animalShapesSpellData.test.js
 *   (service lane, anchored BY-name) — not re-pinned here;
 * - the LAZY description wiring (idle render must not false-fire the data-hole
 *   console.error) is pinned in CreatureTargetPopups.idle-render.test.jsx.
 * This file pins the pure copy contract: per-ruleset face + data-hole refusal.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { animalShapesPopupDescription } from './CreatureTargetPopups.jsx';

const rowByIndex = (file) =>
  JSON.parse(readFileSync(file, 'utf8')).find(s => s.index === 'animal-shapes');
const ROW_5E = rowByIndex('public/data/spells.json');
const ROW_2024 = rowByIndex('public/data/2024/spells.json');

describe('ASLAN-1 Animal Shapes popup copy — sourced from the cast row', () => {
  it.each([
    ['5e', ROW_5E, 'Concentration, up to 24 hours.', 'No concentration'],
    ['2024', ROW_2024, 'No concentration required. Duration: 24 hours.', 'Concentration,'],
  ])('%s caster face: the row-driven duration sentence, never the other face', (_rules, row, sentence, forbidden) => {
    const copy = animalShapesPopupDescription(row);
    expect(copy).toContain('Choose any number of willing creatures');
    expect(copy).toContain(sentence);
    expect(copy).not.toContain(forbidden);
  });

  it('data hole (missing/non-string/empty duration): LOUD console.error + duration sentence DROPPED — no fabricated fallback', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const spell of [undefined, {}, { name: 'Animal Shapes', duration: '' }, { name: 'Animal Shapes', duration: 24 }]) {
      const copy = animalShapesPopupDescription(spell);
      expect(copy).toContain('Choose any number of willing creatures');
      expect(copy).not.toMatch(/hours|Concentration/i);
    }
    expect(errSpy).toHaveBeenCalledWith(
      '[CreatureTargetPopups] Animal Shapes cast row carries no authored string duration — dropping the duration copy (ASLAN-1: never a fabricated fallback)',
      expect.objectContaining({ spellName: 'Animal Shapes' }),
    );
    expect(errSpy).toHaveBeenCalledTimes(4);
    errSpy.mockRestore();
  });
});