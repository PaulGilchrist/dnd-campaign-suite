// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// signatureSpellsHandler unit tests — class-wizard lane.
// Deterministic contract tests over handle/onSignatureSpellsSelected (both live:
// automation/index.js dispatch + CharSpecialActions.jsx confirm handler). Runtime
// access is routed by exact key (never positional chains). The orphan
// `onSignatureSpellsCast` export was re-traced 100% dead and deleted (Class E
// #1201) — the real cast flow stamps SignatureSpells_<spell>_used in
// spellPreparationService.js, covered by its own suites.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
  loadSpells: vi.fn(),
  loadWildMagicSurgeTable: vi.fn(async () => []),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, onSignatureSpellsSelected } from './signatureSpellsHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as dataLoader from '../../../ui/dataLoader.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    level: 10,
    rules: '2024',
    ...overrides,
  };
}

function makeAction(overrides = {}) {
  return {
    name: 'Signature Spells',
    description: 'Cast two level 3 spells for free.',
    automation: { type: 'signature_spells' },
    ...overrides,
  };
}

// Disk-true 2024 rows (public/data/2024/spells.json) — the #1201/S164 wizard-universe
// filter consumes `classes`. Animate Dead = multi-class-includes-Wizard INCLUSION
// control; Call Lightning = level-3 NON-wizard EXCLUSION control.
const level3SpellData = [
  { name: 'Fireball', level: 3, casting_time: '1 action', range: '150 ft', description: 'A bright flare', damage: '8d6 fire', classes: ['Sorcerer', 'Wizard'] },
  { name: 'Counterspell', level: 3, casting_time: '1 reaction', range: '60 ft', description: 'Interrupt a spell', damage: null, classes: ['Sorcerer', 'Warlock', 'Wizard'] },
  { name: 'Haste', level: 3, casting_time: '1 action', range: '30 ft', description: 'Increase speed', damage: null, classes: ['Sorcerer', 'Wizard'] },
  { name: 'Animate Dead', level: 3, casting_time: '1 minute', range: '10 feet', description: 'Animate a corpse as undead', damage: null, classes: ['Cleric', 'Wizard'] },
  { name: 'Call Lightning', level: 3, casting_time: '1 action', range: '120 feet', description: 'Call down lightning', damage: '3d10 lightning', classes: ['Druid'] },
];

// Route getRuntimeValue by exact key so call order can never mask key-format regressions.
function routeRuntime(map) {
  useRuntimeState.getRuntimeValue.mockImplementation((_name, key) => map[key]);
}

// ── Tests ──────────────────────────────────────────────────────

describe('signatureSpellsHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens the chooser with the exact wizard-gated level-3 universe', async () => {
    // #1201/S164: both books gate the chooser to wizard level-3 spellbook spells —
    // the exact-array assertion pins the whole gate (Call Lightning [Druid] OUT,
    // Animate Dead [Cleric,Wizard] IN, non-level-3 rows OUT).
    const action = makeAction();
    const ps = makePlayerStats();
    routeRuntime({ SignatureSpells_selection: undefined });
    dataLoader.loadSpells.mockResolvedValue(level3SpellData);

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('signatureSpells');
    expect(result.payload.level3Options).toEqual(['Fireball', 'Counterspell', 'Haste', 'Animate Dead']);
    expect(result.payload.selectedSpells).toEqual([]);
    // Modal data contract consumed by CharSpecialActions / SignatureSpellsModal.
    expect(result.payload.action).toBe(action);
    expect(result.payload.playerStats).toBe(ps);
    expect(result.payload.campaignName).toBe(campaignName);
  });

  it.each([
    ['5e', '5e'],
    [undefined, '2024'],
  ])('passes the character ruleset "%s" to loadSpells (absent → 2024 default)', async (rules, expected) => {
    routeRuntime({ SignatureSpells_selection: undefined });
    dataLoader.loadSpells.mockResolvedValue([]);

    await handle(makeAction(), makePlayerStats({ rules }), campaignName, null);

    expect(dataLoader.loadSpells).toHaveBeenCalledWith(expected);
  });

  it('propagates a loadSpells failure instead of swallowing it', async () => {
    // Fail-loud (B5-13 shape): the dispatcher (automation/index.js) turns a handler
    // rejection into a loud "Failed to execute" popup — the handler must not eat it.
    routeRuntime({ SignatureSpells_selection: undefined });
    dataLoader.loadSpells.mockRejectedValueOnce(new Error('Network error'));

    await expect(handle(makeAction(), makePlayerStats(), campaignName, null)).rejects.toThrow('Network error');
  });

  it('refuses with the empty-universe popup when no level-3 spell is a wizard spell', async () => {
    // Pins both universe filters at once: dropping the level filter would let
    // Magic Missile (wizard, lv1) in; dropping the class gate would let Call
    // Lightning (lv3, Druid) in. Either regression turns this popup into a modal.
    routeRuntime({ SignatureSpells_selection: undefined });
    dataLoader.loadSpells.mockResolvedValue([
      { name: 'Call Lightning', level: 3, classes: ['Druid'] },
      { name: 'Magic Missile', level: 1, classes: ['Wizard'] },
    ]);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('No level 3 spells available.');
  });

  it('returns the all-used popup, resolving multi-word used keys with underscores', async () => {
    // The used-key format is the runtime-store contract shared with
    // spellPreparationService (`SignatureSpells_<name with _>_used`). Routing the
    // underscored keys pins the space→underscore normalization BEHAVIORALLY: if it
    // regressed, the lookups would miss and this popup would degrade into a modal.
    const action = makeAction();
    routeRuntime({
      SignatureSpells_selection: ['Gaseous Form', 'Vampiric Touch'],
      SignatureSpells_Gaseous_Form_used: true,
      SignatureSpells_Vampiric_Touch_used: true,
    });

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('All signature spells have been used. Finish a Short or Long Rest to regain them.');
    expect(result.payload.automation).toBe(action.automation);
    expect(dataLoader.loadSpells).not.toHaveBeenCalled();
  });

  it('reopens the modal with the saved selection while a spell remains available', async () => {
    // Fireball used, Counterspell not → modal (not the all-used popup), carrying
    // the saved pair plus the freshly loaded chooser universe.
    routeRuntime({
      SignatureSpells_selection: ['Fireball', 'Counterspell'],
      SignatureSpells_Fireball_used: true,
    });
    dataLoader.loadSpells.mockResolvedValue(level3SpellData);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('signatureSpells');
    expect(result.payload.selectedSpells).toEqual(['Fireball', 'Counterspell']);
    expect(result.payload.level3Options).toEqual(['Fireball', 'Counterspell', 'Haste', 'Animate Dead']);
  });
});

describe('signatureSpellsHandler.onSignatureSpellsSelected', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('saves an in-universe pair and returns the confirmation popup', async () => {
    dataLoader.loadSpells.mockResolvedValue(level3SpellData);
    const action = makeAction();

    const result = await onSignatureSpellsSelected(action, makePlayerStats(), campaignName, 'Fireball', 'Counterspell');

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe(
      'Signature Spells: You can now cast <b>Fireball</b> and <b>Counterspell</b> once at level 3 without expending a spell slot. Recharges on a Short or Long Rest.'
    );
    expect(result.payload.automation).toBe(action.automation);
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestWizard', 'SignatureSpells_selection', ['Fireball', 'Counterspell'], campaignName, true,
    );
  });

  it('clears the selection when the clear button passes (null, null)', async () => {
    // SignatureSpellsModal.handleClear → onConfirm(null, null); the '' select
    // placeholder takes the identical falsy branch.
    const result = await onSignatureSpellsSelected(makeAction(), makePlayerStats(), campaignName, null, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Signature Spells selection cleared.');
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestWizard', 'SignatureSpells_selection', null, campaignName, true,
    );
  });

  it.each([
    ['', 'Counterspell'],
    ['Fireball', ''],
    ['Fireball', 'Fireball'],
  ])('refuses an incomplete or duplicated pair ("%s", "%s") with zero writes', async (spell1, spell2) => {
    // '' is the modal's "-- Select --" placeholder value; a single-slot null is
    // unreachable from the only caller (the clear button passes BOTH nulls).
    const result = await onSignatureSpellsSelected(makeAction(), makePlayerStats(), campaignName, spell1, spell2);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Two different level 3 spells must be selected.');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('refuses a level-3 non-wizard name with a loud error and zero writes (#1217/S181)', async () => {
    // Validate-first universe guard (B5-13 shape): a stale store selection (spells.json
    // drift) or a programmatic caller can carry names OUTSIDE the wizard level-3
    // universe; re-confirming must not launder them back into state. The in-universe
    // save test above is the control.
    dataLoader.loadSpells.mockResolvedValue(level3SpellData);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await onSignatureSpellsSelected(makeAction(), makePlayerStats(), campaignName, 'Fireball', 'Call Lightning');

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Signature spells must be level 3 wizard spells from your spellbook. The selection was not saved.');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Call Lightning'));
    errorSpy.mockRestore();
  });
});
