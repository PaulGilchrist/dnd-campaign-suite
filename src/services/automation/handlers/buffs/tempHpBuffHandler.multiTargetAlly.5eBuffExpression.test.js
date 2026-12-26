// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Owns the multiTargetAlly lane's DISK-ROW coverage (delegated here by
// tempHpBuffHandler.multiTargetAlly.test.js and bareLaneDiskRows.test.js): the
// 5e Inspiring Leader row's OWN buffExpression ("level + CHA modifier") must
// resolve through the REAL engine — the code carries NO second formula
// (fixpass#758) — and an absent row face must refuse loudly, never fabricate
// the retired 2024 level + max(CHA,WIS) fallback (fixpass#1262, B5-13/Class A).
// Discriminating face: a WIS>CHA 5e character — the pre-fix hardcoded lane
// granted 7 + max(2,5) = 12; the fixed lane grants 7 + 2 = 9 EXACTLY. Real
// engine on the DISK row's bytes (mock precedent: bareLaneDiskRows.test.js;
// the lane's MOCKED contract pins live in tempHpBuffHandler.multiTargetAlly.test.js).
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

// Disk-row finder: the 5e IL row is the ONLY feats.json row with index
// 'inspiring-leader' (uniqueness asserted below — the census is only
// meaningful against a single row).
const ilRows = feats5e.filter(f => f.index === 'inspiring-leader');
const ilRow = ilRows[0];

// WIS > CHA discriminating face: CHA +2 (score 14), WIS +5 (score 20), level 7.
// The 5e formula (the row's buffExpression) grants 7 + 2 = 9; the pre-fix
// hardcoded 2024 fallback would grant 7 + max(2, 5) = 12.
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

  it('census: the 5e disk row is the book face — buffExpression "level + CHA modifier" (no tempHpExpression), the multiTargetAlly routing marker, 6 targets within 30 ft, includesSelf, and the 10-minute casting face with no action marker', () => {
    expect(ilRows).toHaveLength(1);
    expect(ilRow).toBeDefined();
    // fixpass#758: the lane resolves the row's OWN buffExpression
    // (resolveInspiringLeaderTempHp) — the code carries no second formula.
    expect(ilRow.automation.buffExpression).toBe('level + CHA modifier');
    expect(ilRow.automation.tempHpExpression).toBeUndefined();
    // Owner ruling 2026-12-19 Q5 (D=Y, cold-disk): the routing marker the
    // lane dispatches on (handle()'s multiTargetAlly branch) is authored into
    // the disk row. The 2024 twin carries the identical marker shape.
    expect(ilRow.automation.multiTargetAlly).toBe(true);
    // fixpass#1272 (queue S231 face a — Class B marker-only authoring):
    // "(which can include yourself)" (PHB p.167); the marker's only reader is
    // the descriptive info-builder passthrough (automationInfoBuilder/temp.js)
    // — zero behavioral consumers, so this is a marker-accuracy pin.
    expect(ilRow.automation.includesSelf).toBe(true);
    // The lane's confirm-side consumption surface: "choose up to six friendly
    // creatures ... within 30 feet of you" (PHB p.167). Pinned HERE because
    // the sibling range-gate/clamp pins synthesize their own action rows and
    // never read this disk row — without this, a disk edit to targets/range
    // would redden nothing.
    expect(ilRow.automation.targets).toBe(6);
    expect(ilRow.automation.range).toBe('30 ft');
    // S238 (fixpass#1272 follow-on — Class B book-verify): the 2014 book's
    // activation face is "You can spend 10 minutes inspiring your companions"
    // (PHB p.167) — NO action economy; the pre-fix '1 action' casting_time +
    // action marker contradicted the book and were corrected (deletion is
    // behavior-neutral — the feat categorizer reads casting_time only, and
    // classifyBucket's ACTION_BUCKET has no 'action' key). The 2024 twin keeps
    // 'passive' — the 2024 book states NO time/action face.
    expect(ilRow.automation.casting_time).toBe('10 minutes');
    expect(ilRow.automation.action).toBeUndefined();
  });

  // Owner ruling 2026-12-19 Q5 (D=Y, cold-disk) AUTHORED the multiTargetAlly
  // marker into the disk row's automation, so this pin feeds the row's OWN
  // automation bytes through the lane un-synthesized — the AMOUNT resolution
  // is tested against the row's OWN field through the REAL engine.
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
  // level + max(CHA,WIS) fallback is RETIRED. A row whose face is ABSENT (no
  // buffExpression, no tempHpExpression — the corrupt/edited-row face the
  // pre-#758 lane silently fed with the 2024 formula) must refuse LOUDLY:
  // console.error at the resolver + the caller's "Could not calculate" popup,
  // ZERO writes, refused BEFORE the combat context is fetched. The WIS>CHA
  // face is the discriminator: the pre-#1262 fallback granted 7 + max(2,5) = 12
  // in a modal — a mutant that restores the fallback reddens this pin.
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