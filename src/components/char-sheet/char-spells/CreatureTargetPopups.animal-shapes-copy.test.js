// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-29
/**
 * ASLAN-1 (2026-11-29) — CreatureTargetPopups Animal Shapes duration copy.
 * The popup used to hardcode the 2024 face ("No concentration required.
 * Duration: 24 hours.") for EVERY caster; the disk rows diverge BY design
 * (5e spells.json: concentration:true + "Up to 24 hours"; 2024 spells.json:
 * concentration:false + "24 hours" — the same divergence the service lane
 * implements per the owner dual-ruleset ruling, anchored BY-name in
 * animalShapesSpellData.test.js). The copy now rides the CAST ROW the gate
 * machine carries (the dataLoader row for the caster's own rules field).
 * No component-level lane existed for this popup before — this file is it.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { animalShapesPopupDescription } from './CreatureTargetPopups.jsx';

const rowByIndex = (file) =>
  JSON.parse(readFileSync(file, 'utf8')).find(s => s.index === 'animal-shapes');
const ROW_5E = rowByIndex('public/data/spells.json');
const ROW_2024 = rowByIndex('public/data/2024/spells.json');

describe('ASLAN-1 Animal Shapes popup copy — sourced from the disk rows', () => {
  it('disk anchors: the two ruleset rows keep the divergent concentration/duration bytes the copy reads', () => {
    expect(ROW_5E.concentration).toBe(true);
    expect(ROW_5E.duration).toBe('Up to 24 hours');
    expect(ROW_2024.concentration).toBe(false);
    expect(ROW_2024.duration).toBe('24 hours');
  });

  it('5e caster face: "Concentration, up to 24 hours." — never the 2024 no-concentration claim', () => {
    const copy = animalShapesPopupDescription(ROW_5E);
    expect(copy).toContain('Choose any number of willing creatures');
    expect(copy).toContain('Concentration, up to 24 hours.');
    expect(copy).not.toContain('No concentration');
  });

  it('2024 caster face: "No concentration required. Duration: 24 hours." — the retained legacy-true wording', () => {
    const copy = animalShapesPopupDescription(ROW_2024);
    expect(copy).toContain('No concentration required. Duration: 24 hours.');
    expect(copy).not.toContain('Concentration,');
  });

  it('missing/non-string duration byte: LOUD console.error + the duration sentence is DROPPED (no fabricated fallback)', () => {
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
