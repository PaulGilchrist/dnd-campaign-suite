// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Protection-blind picker leaves (backlog 2026-12-03 run AI): the side-effect-
// free mirrors of the Globe/Forcecage/AMF gates that pre-commit picker faces
// read — getWardEffectKeys (candidate-row ward cues) and getCastBlockReason
// (the Magic Missile (Current)-target warning). These leaves NEVER log and
// NEVER write: every refusal row stays owned by the execution gates pinned in
// blockChecks.test.js. Branch order mirrors runCastBlockChecks (Globe →
// Forcecage → AMF) and the description bytes mirror those gates' popup
// sentences, so a picker warning and a post-commit refusal can never read as
// two different rules.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../ui/dataLoader.js', () => ({
  loadSpells: vi.fn(),
}));

vi.mock('../../../../automation/handlers/spells/forcecageHandler.js', () => ({
  isForcecageBlocked: vi.fn(() => false),
  gateForcecageTeleportAttempt: vi.fn(async () => null),
}));

vi.mock('../../../../automation/handlers/spells/mazeHandler.js', () => ({
  isMazeBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/banishmentHandler.js', () => ({
  isBanishmentBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/imprisonmentHandler.js', () => ({
  isImprisonmentBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/windWalkService.js', () => ({
  isWindWalkReverting: vi.fn(() => false),
}));

vi.mock('../../../../automation/common/refusalLog.js', () => ({
  logFeatureRefusal: vi.fn(),
  featureSlug: vi.fn((name) => String(name || 'action')),
}));

vi.mock('../../../../combat/buffs/buffService.js', () => ({
  getActiveBuffs: vi.fn(() => []),
}));

const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { loadSpells } = await import('../../../../ui/dataLoader.js');
const { isForcecageBlocked } = await import('../../../../automation/handlers/spells/forcecageHandler.js');
const { getWardEffectKeys, getCastBlockReason, WARD_EFFECT_KEYS } = await import('./blockChecks.js');

const MM = { name: 'Magic Missile', level: 1 };
const CASTER = 'DivinationWizard';
const TARGET = 'ElderPaladin';

// Disk-faithful Globe row bytes (public/data/spells.json automation block).
const GLOBE_DISK_ROWS = [{ name: 'Globe of Invulnerability', automation: { maxBlockedSpellLevel: 5 } }];

function store(effects) {
  getRuntimeValue.mockImplementation((name, key) =>
    (name === 'campaign' && key === 'targetEffects' ? effects : null));
}

beforeEach(() => {
  vi.clearAllMocks();
  store([]);
  loadSpells.mockResolvedValue(GLOBE_DISK_ROWS);
  isForcecageBlocked.mockReturnValue(false);
});

describe('getWardEffectKeys — candidate-row ward cue read', () => {
  it('returns the ward keys a creature carries, deduped, in registry order', () => {
    store([
      { effect: 'forcecage', target: TARGET, source: CASTER },
      { effect: 'globe_barrier', target: TARGET, source: TARGET },
      { effect: 'globe_barrier', target: TARGET, source: TARGET },
    ]);
    expect(getWardEffectKeys(TARGET)).toEqual(['globe_barrier', 'forcecage']);
    expect(WARD_EFFECT_KEYS).toEqual(['globe_barrier', 'antimagic_field', 'forcecage']);
  });

  it('never leaks other creatures\' wards or non-ward effects', () => {
    store([
      { effect: 'globe_barrier', target: 'SomeoneElse', source: CASTER },
      { effect: 'bless', target: TARGET, source: CASTER },
    ]);
    expect(getWardEffectKeys(TARGET)).toEqual([]);
  });

  it('degrades to no cue on a missing target name or a non-array store', () => {
    expect(getWardEffectKeys('')).toEqual([]);
    expect(getWardEffectKeys(null)).toEqual([]);
    getRuntimeValue.mockReturnValue({});
    expect(getWardEffectKeys(TARGET)).toEqual([]);
  });

  it('reads the campaign targetEffects bucket only (same lane the gates read)', () => {
    store([{ effect: 'antimagic_field', target: TARGET, source: CASTER }]);
    expect(getWardEffectKeys(TARGET)).toEqual(['antimagic_field']);
    expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
    expect(addEntry).not.toHaveBeenCalled();
  });
});

describe('getCastBlockReason — pre-commit gate mirror', () => {
  it('answers null on every missing byte (spell name / caster / target)', async () => {
    store([{ effect: 'globe_barrier', target: TARGET, source: TARGET }]);
    expect(await getCastBlockReason(null, CASTER, TARGET)).toBeNull();
    expect(await getCastBlockReason({ level: 1 }, CASTER, TARGET)).toBeNull();
    expect(await getCastBlockReason(MM, '', TARGET)).toBeNull();
    expect(await getCastBlockReason(MM, CASTER, null)).toBeNull();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('Globe: lv1 cast from outside at a warded target mirrors the gate popup bytes', async () => {
    store([{ effect: 'globe_barrier', target: TARGET, source: TARGET }]);
    expect(await getCastBlockReason(MM, CASTER, TARGET)).toEqual({
      effect: 'globe_barrier',
      name: 'Globe of Invulnerability',
      description: 'Magic Missile (level 1) is blocked by Globe of Invulnerability protecting ElderPaladin.',
    });
    // The threshold is the DISK read, consulted on the block branch only.
    expect(loadSpells).toHaveBeenCalledTimes(1);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('Globe: lv6 upcast passes (threshold rung), and a caster inside a globe passes', async () => {
    store([{ effect: 'globe_barrier', target: TARGET, source: TARGET }]);
    const upcastMM = { name: 'Magic Missile', level: 1, upcastLevel: 6 };
    expect(await getCastBlockReason(upcastMM, CASTER, TARGET)).toBeNull();
    store([
      { effect: 'globe_barrier', target: TARGET, source: TARGET },
      { effect: 'globe_barrier', target: CASTER, source: CASTER },
    ]);
    expect(await getCastBlockReason(MM, CASTER, TARGET)).toBeNull();
  });

  it('Forcecage: opposite sides own the branch with the gate sentence bytes', async () => {
    store([{ effect: 'forcecage', target: TARGET, source: TARGET }]);
    isForcecageBlocked.mockReturnValue(true);
    expect(await getCastBlockReason(MM, CASTER, TARGET)).toEqual({
      effect: 'forcecage',
      name: 'Forcecage',
      description: 'Magic Missile is blocked by Forcecage. DivinationWizard and ElderPaladin are on opposite sides of the prison, and no attack, spell, or effect can pass through it.',
    });
    expect(isForcecageBlocked).toHaveBeenCalledWith(CASTER, TARGET);
  });

  it('Globe branches before Forcecage before AMF (runCastBlockChecks order)', async () => {
    store([
      { effect: 'globe_barrier', target: TARGET, source: TARGET },
      { effect: 'forcecage', target: TARGET, source: TARGET },
      { effect: 'antimagic_field', target: TARGET, source: TARGET },
    ]);
    isForcecageBlocked.mockReturnValue(true);
    expect((await getCastBlockReason(MM, CASTER, TARGET)).effect).toBe('globe_barrier');
    // Globe stops blocking at lv6 → Forcecage takes the branch, AMF never consulted.
    const upcastMM = { name: 'Magic Missile', level: 1, upcastLevel: 6 };
    expect((await getCastBlockReason(upcastMM, CASTER, TARGET)).effect).toBe('forcecage');
    isForcecageBlocked.mockReturnValue(false);
    expect((await getCastBlockReason(upcastMM, CASTER, TARGET)).effect).toBe('antimagic_field');
  });

  it('AMF: caster-side reads affecting-<caster>, target-side reads protecting-<target>', async () => {
    store([{ effect: 'antimagic_field', target: CASTER, source: 'HexWarlock' }]);
    expect(await getCastBlockReason(MM, CASTER, TARGET)).toEqual({
      effect: 'antimagic_field',
      name: 'Antimagic Field',
      description: 'Magic Missile is blocked by Antimagic Field affecting DivinationWizard.',
    });
    store([{ effect: 'antimagic_field', target: TARGET, source: 'HexWarlock' }]);
    expect(await getCastBlockReason(MM, CASTER, TARGET)).toEqual({
      effect: 'antimagic_field',
      name: 'Antimagic Field',
      description: 'Magic Missile is blocked by Antimagic Field protecting ElderPaladin.',
    });
  });

  it('unprotected cast answers null without touching the disk threshold', async () => {
    store([{ effect: 'bless', target: TARGET, source: CASTER }]);
    expect(await getCastBlockReason(MM, CASTER, TARGET)).toBeNull();
    expect(loadSpells).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('cantrip marker (baseLevel 0) is the cast level, not the damage rung', async () => {
    store([{ effect: 'globe_barrier', target: TARGET, source: TARGET }]);
    const fireBolt = { name: 'Fire Bolt', level: 17, baseLevel: 0 };
    const reason = await getCastBlockReason(fireBolt, CASTER, TARGET);
    expect(reason.description).toBe('Fire Bolt (level 0) is blocked by Globe of Invulnerability protecting ElderPaladin.');
  });
});
