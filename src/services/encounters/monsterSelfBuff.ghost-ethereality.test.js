// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0780: Ghost "Ethereality" — rides the MA-0655/0658 monster_self_buff
// seam: automation:{type:"monster_self_buff", effect:"ethereal", rounds:4800}
// (8 hours, §37 hours×600 rounds-clock — seam-enforced, never wall-clock).
// RAW Ethereality has NO uses limit → no uses/maxUses authored → the MA-0020
// gate is honestly null (§57); the already-active te latch in the REAL
// targetEffects store is the only gate.
//
// LANE OWNERSHIP: this file owns (1) the ghost card disk pin — exact full
// keyset, At Will, MA-0020 gate honestly null ON THE REAL ROW (the gate
// truth-table owner uses synthetic rows), one self-buff row per card;
// (2) the ghost-legit prose branch of the shared ethereal grant note
// (#1145): subject "ghost" + "Border Ethereal" boundary + visibility clause
// derived from THIS row's own description — the only lane whose disk text
// trips the border branch; and (3) the `ethereality_refused` slug (§278,
// action-name-derived) + the ghost's cast-face record (the base census at
// monsterSelfBuff.test.js delegates ghost/Ethereality's exact record to
// this lane). Seam mechanics are NOT re-driven here — te stamp bytes,
// merged rounds:4800 clock (until:'rest'), zero-write census, PC decoy,
// popup copy are pinned byte-identically on the SAME effect key by the
// succubus/incubus twin
// (monsterSelfBuff.succubus-incubus-etherealness.test.js); grant/refusal row
// stamps (type/characterName/abilityName) → imp/twin/base pins on the shared
// builder; the row predicate + rounds read →
// press 1's return contract. te `ethereal` registry bytes → golden owner
// targetEffectDefinitions.test.js:111. Chip arming →
// MonsterAction.self-buff.test.jsx:58. Ender consumer →
// monsterSelfBuff.test.js.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  isMonsterSelfBuffRow,
  resolveMonsterSelfBuffRow,
} from './monsterSelfBuff.js';
import { monsterAbilitySaveUsesGate } from './monsterAbilityUses.js';
import monstersData from '../../../public/data/monsters.json';

const { store, logs } = vi.hoisted(() => ({ store: {}, logs: [] }));
// B4-5e: the cast-event record the proceeding press stamps (the ghost row is
// a CAST face — "The ghost casts the <strong>Ethereality</strong> spell"; see
// monsterSelfBuff.js stampSelfBuffCastFace).
const CAST_KEY = 'campaign|lastSpellCast|test-campaign';

// Store-faithful runtime (#1137): plain KV semantics only — the REAL
// registerTargetEffect/getActiveTargetEffect from targetEffectDefinitions.js
// run on top of it, so the already-active latch is store-backed, not an
// injected fixture (#949).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (scope, key, campaign) => store[`${scope}|${key}|${campaign}`],
  setRuntimeValue: (scope, key, value, campaign) => {
    store[`${scope}|${key}|${campaign}`] = value;
    return Promise.resolve();
  },
  getAllStoreKeys: () => [],
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: (campaign, entry) => {
    logs.push(entry);
    return Promise.resolve();
  },
}));
// addExpiration: the merged-clock stamp contract is owned by the
// succubus/incubus twin (same effect key, same rounds:4800) and the
// expirationQueue consumer lane; no-op here keeps the real queue out.
vi.mock('../../services/rules/effects/expirations.js', () => ({
  addExpiration: () => {},
  KEY: 'pendingExpirations',
}));

const ghost = monstersData.find(m => m.index === 'ghost');
const ETHEREALITY_ROW = ghost.actions.find(a => a.name === 'Ethereality');
const ETH_REAL_DESC = "The ghost casts the <strong>Ethereality</strong> spell, requiring no spell components and using Charisma as the spellcasting ability. The ghost is visible on the Material Plane while on the Border Ethereal and vice versa, but it can't affect or be affected by anything on the other plane.";

beforeEach(() => {
  Object.keys(store).forEach(k => delete store[k]);
  logs.length = 0;
});

describe('MA-0780 Ghost Ethereality disk row (by name) — At Will, honestly ungated', () => {
  it('disk row authors the exact full keyset verbatim (no uses/maxUses) → MA-0020 gate null; exactly one self-buff row on the card', () => {
    // Full-row verbatim (#1142 shape, twin-consistent): name/description/
    // spellcasting_ability/automation byte-preserved with NO extra keys —
    // uses/maxUses absent, At Will on this stat block.
    expect(ETHEREALITY_ROW).toEqual({
      name: 'Ethereality',
      description: ETH_REAL_DESC,
      spellcasting_ability: 'Charisma',
      automation: { type: 'monster_self_buff', effect: 'ethereal', rounds: 4800 },
    });
    // Gate-null ON THE REAL ROW (§57): uses/maxUses absent above → the MA-0020
    // gate honestly refuses to manage this row. (The predicate + rounds read
    // are NOT re-asserted here: the verbatim pin + the exactly-once filter
    // below own the predicate, and press 1's rounds:4800 return owns the read.)
    expect(monsterAbilitySaveUsesGate(ETHEREALITY_ROW, {})).toBeNull();
    // Discriminator exactly-once PER CARD (#1086 precedent): the automation
    // rides Ethereality only — the rest of the ghost card stays inert.
    expect(ghost.actions.filter(isMonsterSelfBuffRow).map(a => a.name)).toEqual(['Ethereality']);
  });
});

describe('MA-0780 honest double press — ghost-legit prose + ethereality_refused slug', () => {
  it('press 1 arms te `ethereal` on self with zero spend and logs the ghost-derived Border Ethereal prose; press 2 refuses already_ethereal off the real store latch', async () => {
    const setPopupHtml = vi.fn();
    const press = () => resolveMonsterSelfBuffRow({
      action: ETHEREALITY_ROW,
      monsterName: 'Ghost 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: {},
      deps: {},
    });

    const first = await press();
    expect(first).toEqual({ resolved: true, effectKey: 'ethereal', rounds: 4800, remaining: null, thp: null, allyNames: [] });
    // Ghost-legit verbatim (#1145): the shared ethereal branch derives its
    // prose from this row's own description — this lane is the SOLE owner of
    // the border branch (subject "ghost", "Border Ethereal", visibility
    // clause) and of the `ethereality_refused` latch promise it quotes. (The
    // row-class stamps type/characterName/abilityName are NOT re-asserted:
    // automationType → the census below; the name fields → this description's
    // prefix, built from the same builder params; type:'automation' → imp/
    // twin/base pins on the shared buildSelfBuffGrantLog.)
    expect(logs[0].description).toBe("Ghost 1 Ethereality: te `ethereal` armed on itself for 4800 rounds (8 hours) — the ghost enters the Border Ethereal — visible on the Material Plane while on the Border Ethereal and vice versa; plane interaction (can't affect or be affected by anything on the other plane) is GM-enforced. At Will, no uses limit; a re-cast while ethereal refuses zero-cost via the `ethereality_refused` / already_ethereal latch.");
    // B4-5e: the ghost's Ethereality is a CAST face ("The ghost casts the
    // <strong>Ethereality</strong> spell"), so the proceeding press stamps
    // the campaign lastSpellCast record (#789 shape; cold board cache →
    // round 1) — the row's spell name is the record's spellName.
    expect(store[CAST_KEY]).toEqual({ casterName: 'Ghost 1', spellName: 'Ethereality', round: 1, timestamp: expect.any(Number) });

    // Press 2 — latch read off the REAL store bytes press 1 wrote (#949).
    const second = await press();
    expect(second).toEqual({ resolved: false, reason: 'already-active' });
    // Ghost-only slug (§278): "Ethereality" → ethereality_refused. The
    // automationType map also proves zero ability_use (spend) logs — At
    // Will, zero cost forever.
    expect(logs.map(l => l.automationType)).toEqual(['ethereal_granted', 'ethereality_refused']);
    expect(logs[1].description).toBe('Ghost 1 is already ethereal — Ethereality refused, zero use spent. Refusal reason: already_ethereal.');
  });
});