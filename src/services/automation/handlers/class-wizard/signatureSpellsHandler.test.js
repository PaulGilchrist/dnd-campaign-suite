// @maintained-by-ai 2026-10-15
// signatureSpellsHandler unit tests — class-wizard lane.
// Deterministic contract tests over handle/onSignatureSpellsSelected (both live: automation/index.js
// dispatch + CharSpecialActions.jsx confirm handler). Runtime access is routed by exact key (never
// positional chains). Class E #1201/S180 LANDED: the orphan `onSignatureSpellsCast` export is
// DELETED — re-traced 100% dead at current bytes (zero production callers: the module's only
// importers are automation/index.js [handle → signature_spells dispatch] + CharSpecialActions.jsx
// [onSignatureSpellsSelected]; the real cast flow stamps SignatureSpells_<spell>_used via
// spellPreparationService.js, covered by its own suites). Its test block was already removed in
// the 2026-10-15 suite trim — zero pins died with the export.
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

  describe('no selection yet', () => {
    it('returns modal with level 3 spell options', async () => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({ SignatureSpells_selection: undefined });
      dataLoader.loadSpells.mockResolvedValue(level3SpellData);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('signatureSpells');
      expect(result.payload.level3Options).toEqual(['Fireball', 'Counterspell', 'Haste', 'Animate Dead']);
      expect(result.payload.selectedSpells).toEqual([]);
      expect(result.payload.action).toBe(action);
      expect(result.payload.playerStats).toBe(ps);
      expect(result.payload.campaignName).toBe(campaignName);
    });

    it('returns info popup when no level 3 spells available', async () => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({ SignatureSpells_selection: undefined });
      dataLoader.loadSpells.mockResolvedValue([
        { name: 'Magic Missile', level: 1 },
        { name: 'Levitate', level: 2 },
      ]);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Signature Spells');
      expect(result.payload.description).toBe('No level 3 spells available.');
    });

    it.each([
      ['5e', '5e'],
      [undefined, '2024'],
      [null, '2024'],
    ])('loads spells for ruleset "%s" → expects "%s"', async (rules, expectedRuleset) => {
      const action = makeAction();
      const ps = makePlayerStats({ rules });

      routeRuntime({ SignatureSpells_selection: undefined });
      dataLoader.loadSpells.mockResolvedValue([]);

      await handle(action, ps, campaignName, null);

      expect(dataLoader.loadSpells).toHaveBeenCalledWith(expectedRuleset);
    });

    it('rejects when loadSpells rejects', async () => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({ SignatureSpells_selection: undefined });
      dataLoader.loadSpells.mockRejectedValueOnce(new Error('Network error'));

      await expect(handle(action, ps, campaignName, null)).rejects.toThrow('Network error');
    });

    it.each([
      [],
      null,
    ])('treats %j selection the same as no selection', async (selectionValue) => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({ SignatureSpells_selection: selectionValue });
      dataLoader.loadSpells.mockResolvedValue(level3SpellData);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('signatureSpells');
      expect(result.payload.selectedSpells).toEqual([]);
    });
  });

  describe('spells already selected', () => {
    it('returns info popup when all spells have been used', async () => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({
        'SignatureSpells_selection': ['Fireball', 'Counterspell'],
        'SignatureSpells_Fireball_used': true,
        'SignatureSpells_Counterspell_used': true,
      });

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('All signature spells have been used. Finish a Short or Long Rest to regain them.');
      expect(result.payload.automation).toBe(action.automation);
      expect(dataLoader.loadSpells).not.toHaveBeenCalled();
    });

    it('returns modal with full payload when at least one spell is still available', async () => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({
        'SignatureSpells_selection': ['Fireball', 'Counterspell'],
        'SignatureSpells_Fireball_used': true,
        'SignatureSpells_Counterspell_used': undefined,
      });
      dataLoader.loadSpells.mockResolvedValue(level3SpellData);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('signatureSpells');
      expect(result.payload.selectedSpells).toEqual(['Fireball', 'Counterspell']);
      expect(result.payload.level3Options).toEqual(['Fireball', 'Counterspell', 'Haste', 'Animate Dead']);
      expect(result.payload.action).toBe(action);
      expect(result.payload.playerStats).toBe(ps);
      expect(result.payload.campaignName).toBe(campaignName);
    });

    it('queries used-key with spaces normalized to underscores', async () => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({
        'SignatureSpells_selection': ['Vicious Mockery', 'Shield'],
        'SignatureSpells_Vicious_Mockery_used': true,
        'SignatureSpells_Shield_used': undefined,
      });
      dataLoader.loadSpells.mockResolvedValue(level3SpellData);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.selectedSpells).toEqual(['Vicious Mockery', 'Shield']);
      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith('TestWizard', 'SignatureSpells_Vicious_Mockery_used', campaignName);
      expect(useRuntimeState.getRuntimeValue).toHaveBeenCalledWith('TestWizard', 'SignatureSpells_Shield_used', campaignName);
    });
  });

  // S164/#1201: the book-gated chooser universe — 2014 "two 3rd-level wizard spells
  // in your spellbook" (explicit class gate) / 2024 "two level 3 spells in your
  // spellbook" (the spellbook is the Wizard's own book). The sibling-filter mirror
  // (SavantHandler idiom) excludes the non-wizard level-3 rows the old all-level-3
  // universe offered (15 such rows in 5e / 20 in 2024 on disk).
  describe('wizard class-gated universe (#1201/S164)', () => {
    it('excludes a level-3 spell whose classes lack Wizard (Call Lightning [Druid])', async () => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({ SignatureSpells_selection: undefined });
      dataLoader.loadSpells.mockResolvedValue(level3SpellData);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.level3Options).not.toContain('Call Lightning');
    });

    it('includes a multi-class level-3 spell that lists Wizard (Animate Dead [Cleric,Wizard])', async () => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({ SignatureSpells_selection: undefined });
      dataLoader.loadSpells.mockResolvedValue(level3SpellData);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.payload.level3Options).toContain('Animate Dead');
    });

    it('refuses with the empty-universe popup when no level-3 spell is a wizard spell', async () => {
      const action = makeAction();
      const ps = makePlayerStats();

      routeRuntime({ SignatureSpells_selection: undefined });
      dataLoader.loadSpells.mockResolvedValue([
        { name: 'Call Lightning', level: 3, classes: ['Druid'] },
        { name: 'Magic Missile', level: 1, classes: ['Wizard'] },
      ]);

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No level 3 spells available.');
    });
  });
});

describe('signatureSpellsHandler.onSignatureSpellsSelected', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('saves two different spells and returns confirmation', async () => {
    const action = makeAction();
    const ps = makePlayerStats();
    // S181/#1217: the universe guard reads the wizard level-3 universe — the
    // in-universe pair (Fireball + Counterspell, both disk-true wizard lv3 rows)
    // passes it and still saves.
    dataLoader.loadSpells.mockResolvedValue(level3SpellData);

    const result = await onSignatureSpellsSelected(action, ps, campaignName, 'Fireball', 'Counterspell');

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe(
      'Signature Spells: You can now cast <b>Fireball</b> and <b>Counterspell</b> once at level 3 without expending a spell slot. Recharges on a Short or Long Rest.'
    );
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestWizard', 'SignatureSpells_selection', ['Fireball', 'Counterspell'], campaignName, true,
    );
    expect(result.payload.automation).toBe(action.automation);
  });

  it.each([
    [null, null],
    ['', ''],
  ])('clears selection when both spells are %j', async (spell1, spell2) => {
    const action = makeAction();
    const ps = makePlayerStats();

    const result = await onSignatureSpellsSelected(action, ps, campaignName, spell1, spell2);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe('Signature Spells selection cleared.');
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestWizard', 'SignatureSpells_selection', null, campaignName, true,
    );
  });

  it.each([
    [null, 'Counterspell'],
    ['', 'Counterspell'],
    ['Fireball', null],
    ['Fireball', ''],
    ['Fireball', 'Fireball'],
  ])('rejects when spell1="%s" and spell2="%s"', async (spell1, spell2) => {
    const action = makeAction();
    const ps = makePlayerStats();

    const result = await onSignatureSpellsSelected(action, ps, campaignName, spell1, spell2);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toBe('Two different level 3 spells must be selected.');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // S181/#1217: the validate-first universe guard (B5-13 shape) — the modal selects
  // can only offer the gated level3Options names, but a stale store selection
  // (spells.json drift) or a programmatic caller can carry names OUTSIDE the
  // wizard level-3 universe. The guard refuses LOUDLY with ZERO writes — the
  // in-universe save test above is the control.
  describe('wizard level-3 universe guard (#1217/S181)', () => {
    it('refuses a level-3 non-wizard name in slot 2 (Call Lightning [Druid]) — zero writes + loud error', async () => {
      const action = makeAction();
      const ps = makePlayerStats();
      dataLoader.loadSpells.mockResolvedValue(level3SpellData);
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await onSignatureSpellsSelected(action, ps, campaignName, 'Fireball', 'Call Lightning');

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('Signature spells must be level 3 wizard spells from your spellbook. The selection was not saved.');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Call Lightning'));
      errorSpy.mockRestore();
    });

    it('refuses a name absent from the spell catalog entirely in slot 1 — zero writes + loud error', async () => {
      const action = makeAction();
      const ps = makePlayerStats();
      dataLoader.loadSpells.mockResolvedValue(level3SpellData);
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await onSignatureSpellsSelected(action, ps, campaignName, 'Power Word Kill', 'Fireball');

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('Signature spells must be level 3 wizard spells from your spellbook. The selection was not saved.');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Power Word Kill'));
      errorSpy.mockRestore();
    });
  });
});
