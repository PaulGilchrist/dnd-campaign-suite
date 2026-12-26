// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23: 2026-12-23
// S71/#1143 (owner ruling 2026-12-22 #1→(a)): the 5e 'Stoneskin' gate-key
// routing. The book-true one-word 2014 PHB row name must reach gateStoneSkin
// through the SAME canonical key the 2024 two-word 'Stone Skin' uses
// (whitespace-collapsed normalization — spellGates.js normalizeGateKey).
// S126/#1206 (item 16 self-adjudication): the 2024 row's automation block
// mirrors the 5e duration-only TYPELESS shape (#1143's landed treatment —
// same spell, same handler); pin 2 carries the twin-shape falsifier and
// closes #1143's follow-on F2 (the 2024 fall-through's live PFE key).
// Owns: the gate-key matching faces for this lane + the PFE dead-end control
// (#1089's mis-route finding: authoring the 5e automation block ALONE would
// fall through to handleGenericAutomation → protectionFromEnergyHandler → the
// consumer-less 'protectionFromEnergy_target_selection' popup). The confirm
// lane's threading contract (pending.spell.automation?.duration →
// applyStoneSkinHandler, S13/#1089) is pinned in useCustomHandlers.stoneSkin
// .test.js + complex-handlers.test.js; the handler's duration guard in
// stoneSkinHandler.test.js (#1089). Disk rows are the data authority: 5e
// 'Stoneskin' (public/data/spells.json) + 2024 'Stone Skin'
// (public/data/2024/spells.json).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../public/data/spells.json';
import spells2024 from '../../../public/data/2024/spells.json';

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(),
}));

vi.mock('../../services/combat/conditions/deathSaveRules.js', () => ({
  isStable: vi.fn(() => false),
}));

import { tryGateSpell } from './spellGates.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { addEntry } from '../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';

// Data authority: the REAL disk rows — the 5e one-word name carries the
// authored automation duration byte the confirm lane threads (S71), the 2024
// two-word row is the byte-identical control.
const STONESKIN_5E = spells5e.find(s => s.name === 'Stoneskin');
const STONESKIN_2024 = spells2024.find(s => s.name === 'Stone Skin');

function makeCs() {
  return {
    creatures: [
      { name: 'DruidPC', type: 'player' },
      { name: 'Goblin 1', type: 'npc' },
    ],
  };
}

function gate(spellName, spell) {
  const cfSetPending = vi.fn();
  const setPopupHtml = vi.fn();
  const handled = tryGateSpell(spellName, CAMPAIGN, cfSetPending, {
    spell,
    playerStats: { name: 'DruidPC' },
    characters: [],
    setPopupHtml,
  });
  const [pendingKey, pending] = cfSetPending.mock.calls[0] || [];
  return { handled, pendingKey, pending, setPopupHtml };
}

describe('S71/#1143 — 5e Stoneskin gate-key routing (owner ruling #1→(a))', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue(makeCs());
  });

  it('routes the book-true one-word 5e row name to gateStoneSkin with the disk row threaded', () => {
    const { handled, pendingKey, pending } = gate('Stoneskin', STONESKIN_5E);

    expect(handled).toBe(true);
    expect(pendingKey).toBe('stoneSkin');
    expect(pending.spell).toBe(STONESKIN_5E);
    expect(pending.spellName).toBe('Stoneskin');
    expect(pending.spellLevel).toBe(4);
    expect(pending.range).toBe('Touch');
    // The confirm lane (handleStoneSkinConfirm) reads
    // pending.spell.automation?.duration off this pending — the byte the
    // handler's #1089 guard validates and the buff row + backstop clock
    // consume (clauseDurationClock: 'Up to 1 hour' → 600 rounds/'rest').
    expect(pending.spell.automation.duration).toBe('Up to 1 hour');
  });

  it('routes the 2024 two-word row name through the SAME canonical key (byte-identical control)', () => {
    const { handled, pendingKey, pending } = gate('Stone Skin', STONESKIN_2024);

    expect(handled).toBe(true);
    expect(pendingKey).toBe('stoneSkin');
    expect(pending.spell).toBe(STONESKIN_2024);
    expect(pending.spellName).toBe('Stone Skin');
    expect(pending.spell.automation.duration).toBe('Concentration, up to 1 hour');

    // S126/#1206 — the #1143 pin-5 falsifier re-run against the 2024 face
    // (strongest form: the same-spell twin behaves as the 5e row does). The
    // 2024 block is DURATION-ONLY TYPELESS — the SAME shape as the 5e twin
    // (#1143). handleGenericAutomation's type gate (triggerSpells.js:515
    // `spell.automation?.type && ...`) DECLINES the row, so even the
    // no-target fall-through can NEVER dispatch it to
    // protectionFromEnergyHandler → the consumer-less
    // 'protectionFromEnergy_target_selection' popup. #1143's follow-on F2
    // (the 2024 fall-through carrying a live PFE dispatch key) is CLOSED by
    // this mirror: the key is gone and the 2024 lane is immune by
    // construction exactly as the 5e lane is.
    expect(STONESKIN_2024.automation.type).toBeUndefined();
    expect(Object.keys(STONESKIN_2024.automation)).toEqual(['duration']);
  });

  it('the matching is NORMALIZATION, not a two-name allowlist (case/whitespace variants route identically)', () => {
    for (const spelling of ['stoneskin', 'STONE SKIN', 'Stone  Skin']) {
      const { handled, pendingKey } = gate(spelling, STONESKIN_5E);
      expect(handled, spelling).toBe(true);
      expect(pendingKey, spelling).toBe('stoneSkin');
    }
  });

  it('a corrupt row (no range) still refuses loudly at the gate — zero pending, refusal popup + audit row (pin [3])', () => {
    const corrupt = { ...STONESKIN_5E };
    delete corrupt.range;
    const { handled, pendingKey, setPopupHtml } = gate('Stoneskin', corrupt);

    // The #1110 validate-first face: handled = refused, never a fall-through.
    expect(handled).toBe(true);
    expect(pendingKey).toBeUndefined();
    expect(setPopupHtml).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'automation_info' })
    );
    expect(addEntry).toHaveBeenCalledWith(
      CAMPAIGN,
      expect.objectContaining({ reason: 'range_missing' })
    );
  });

  it('the cast is handled AT THE GATE and the block carries no dispatch type — the PFE dead-end is unreachable (pin [4])', () => {
    const { handled, pendingKey } = gate('Stoneskin', STONESKIN_5E);
    // handled:true → gateMetamagic stops; handleGenericAutomation (the lane
    // that would dispatch automation.type → protectionFromEnergyHandler)
    // never sees the row while the board has creatures.
    expect(handled).toBe(true);
    expect(pendingKey).toBe('stoneSkin');

    // Data-shape truth: the authored 5e block carries NO automation.type —
    // handleGenericAutomation's gate (triggerSpells.js:509
    // `spell.automation?.type && ...`) declines the row, so even the
    // no-target fall-through can NEVER dispatch it to any handler: the
    // consumer-less protectionFromEnergy_target_selection popup
    // (protectionFromEnergyHandler.js:116 — zero UI consumers) is
    // structurally unreachable from this row. The ONLY field is duration —
    // the one byte the handler consumes through the confirm lane (pin [5]:
    // no dead fields).
    expect(STONESKIN_5E.automation.type).toBeUndefined();
    expect(Object.keys(STONESKIN_5E.automation)).toEqual(['duration']);
  });

  it('an empty board declines honestly (handled:false — the fall-through shape is unchanged)', () => {
    getCombatSummary.mockReturnValue({ creatures: [] });
    const { handled, pendingKey } = gate('Stoneskin', STONESKIN_5E);
    expect(handled).toBe(false);
    expect(pendingKey).toBeUndefined();
  });
});