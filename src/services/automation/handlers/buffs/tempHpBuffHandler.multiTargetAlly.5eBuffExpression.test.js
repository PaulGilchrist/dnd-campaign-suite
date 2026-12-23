// @maintained-by-ai 2026-12-18 — fixpass#758 (backlog :376, gated ruling
// test-maintain-gated.md:143 "RULED — FIX THE CODE"): the multiTargetAlly
// lane must resolve the 5e Inspiring Leader row's OWN buffExpression
// ("level + CHA modifier") — the code reads the row's field, never a second
// hardcoded formula. The discriminating face is a WIS>CHA 5e character: the
// pre-fix lane granted the hardcoded 2024 level + max(CHA,WIS); the fixed
// lane grants level + CHA modifier EXACTLY. REAL engine on the DISK row's
// bytes (mock precedent: bareLaneDiskRows.test.js — the sibling contract
// lane's MOCKED pins live in tempHpBuffHandler.multiTargetAlly.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

// Real expression engine — NOT a stub: the pin's whole point is that the
// DISK row's buffExpression string resolves through buildDiceTokenPairs →
// evaluateAutoExpression to the 5e formula's amount.
vi.mock('../../../combat/automation/automationService.js', async () => {
  const real = await import('../../../combat/automation/automationExpressions.js');
  return { evaluateAutoExpression: real.evaluateAutoExpression };
});

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

import { handle } from './tempHpBuffHandler.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import feats5e from '../../../../../public/data/feats.json';

// Disk-row census (same finder discipline as bareLaneDiskRows.test.js): the
// 5e IL row is the ONLY feats.json row with index 'inspiring-leader'.
const ilRow = feats5e.find(f => f.index === 'inspiring-leader');

// WIS > CHA discriminating face: CHA +2 (score 14), WIS +5 (score 20),
// level 7. The 5e formula (the row's buffExpression) grants 7 + 2 = 9; the
// pre-fix hardcoded 2024 fallback would grant 7 + max(2, 5) = 12.
function makeFiveELeaderStats() {
  return {
    name: 'FiveELeader',
    level: 7,
    abilities: [
      { name: 'Charisma', score: 14, bonus: 2 },
      { name: 'Wisdom', score: 20, bonus: 5 },
    ],
  };
}

const CAMPAIGN = 'TestCampaign';

describe('multiTargetAlly lane — 5e Inspiring Leader buffExpression (fixpass#758)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('census: the 5e disk row carries buffExpression "level + CHA modifier", NO tempHpExpression, the multiTargetAlly routing marker, the includesSelf targeting marker, and the book\'s 10-minute casting face with NO action-economy marker', () => {
    expect(ilRow).toBeDefined();
    expect(ilRow.automation.buffExpression).toBe('level + CHA modifier');
    expect(ilRow.automation.tempHpExpression).toBeUndefined();
    // Owner ruling 2026-12-19 Q5 (D=Y, cold-disk): the marker the multi-target
    // lane dispatches on (tempHpBuffHandler.js:43 — temp HP to up to six allies
    // per the row's own targets: 6) is authored into the disk row. The 2024 IL
    // row carries the identical marker shape (2024/feats.json inspiring-leader).
    expect(ilRow.automation.multiTargetAlly).toBe(true);
    // fixpass#1272 (queue S231 face a — Class B marker-only authoring,
    // committed d7bb78695): the 2014 book grants "(which can include yourself)"
    // (PHB p.167 — web-verified 2026-12-23: dnd5e.wikidot.com, aidedd.org),
    // the 2024 sibling authors the marker, and the marker's only reader is the
    // descriptive info-builder passthrough (automationInfoBuilder/temp.js:79 —
    // zero behavioral consumers; the caster's self-grant is structural via the
    // confirm merged write). Marker accuracy, pinned against the disk row.
    expect(ilRow.automation.includesSelf).toBe(true);
    // S238 (fixpass#1272 follow-on — Class B book-verify, 2026-12-23): the 2014
    // book's activation face is "You can spend 10 minutes inspiring your
    // companions, shoring up their resolve to fight" (PHB p.167 — verbatim on
    // archive.org's PHB full-text scan, dnd5e.wikidot.com, aidedd.org,
    // assortedmeeples.com) — NO action economy. The row's pre-fix casting_time
    // '1 action' + action 'action' contradicted the book (and the row's OWN
    // description); corrected to the book token (spells.json ritual '10 minutes'
    // precedent) and the action marker deleted. Deletion is behavior-neutral —
    // census: the rules.js feat categorizer reads casting_time only;
    // classifyBucket's ACTION_BUCKET has no 'action' key (it fell through to
    // casting_time anyway); Fleet Step arms on 'bonus_action' only. The 2024
    // twin keeps 'passive' — the 2024 book states NO time/action face
    // (dnd2024.wikidot.com, aidedd.org, roll20.net; PHB 2024 p.204).
    expect(ilRow.automation.casting_time).toBe('10 minutes');
    expect(ilRow.automation.action).toBeUndefined();
  });

  // The lane dispatches on auto.multiTargetAlly (handle :43). Owner ruling
  // 2026-12-19 Q5 (D=Y, cold-disk) AUTHORED the marker into the disk row's
  // automation, so the pin feeds the row's OWN automation bytes through the lane
  // un-synthesized — the AMOUNT resolution is tested against the row's OWN field.
  it('grants level + CHA modifier EXACTLY (WIS>CHA face) — the row\'s field through the REAL engine, not the 2024 max(CHA,WIS)', async () => {
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'FiveELeader' }] });

    const result = await handle(
      {
        name: ilRow.name,
        featName: ilRow.name,
        automation: ilRow.automation,
      },
      makeFiveELeaderStats(),
      CAMPAIGN,
    );

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('bolsteringPerformanceTarget');
    // 7 + CHA(+2) = 9 — NOT 7 + max(2, 5) = 12 (the pre-fix hardcoded face)
    expect(result.payload.tempHp).toBe(9);
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // fixpass#1262 (B5-13 / charter Class A) — THE 5e FALSIFIER: the hardcoded
  // level + max(CHA,WIS) fallback is RETIRED. A row whose face is ABSENT
  // (no buffExpression, no tempHpExpression — the corrupt/edited-row face the
  // pre-#758 lane silently fed with the 2024 formula) must refuse LOUDLY:
  // console.error at the resolver + the caller's "Could not calculate" popup,
  // ZERO writes. The WIS>CHA face is the discriminator: the pre-#1262
  // fallback granted 7 + max(2, 5) = 12 — the 2024 formula's temp HP to a 5e
  // cast — in a modal; a mutant that restores the fallback reddens this pin.
  it('refuses loudly when the row carries NO readable expression — never fabricates the 2024 level + max(CHA,WIS) for a 5e cast', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'FiveELeader' }] });

    const corruptAutomation = { ...ilRow.automation };
    delete corruptAutomation.buffExpression;
    delete corruptAutomation.tempHpExpression;

    const result = await handle(
      {
        name: ilRow.name,
        featName: ilRow.name,
        automation: corruptAutomation,
      },
      makeFiveELeaderStats(),
      CAMPAIGN,
    );

    expect(result.type).toBe('popup');
    expect(result.modalName).toBeUndefined();
    expect(result.payload.description).toBe('Inspiring Leader: Could not calculate temp HP.');
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('neither buffExpression nor tempHpExpression'),
      'Inspiring Leader',
    );
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});