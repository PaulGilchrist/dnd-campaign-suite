// @maintained-by-ai 2026-12-11
// LANE — applyDamageToTarget base lane: entry guards, rawDamage admission gate,
// player + monster HP bookkeeping canon, computedStats/static defenses,
// damage-triggered condition removal (#1207 merged-write canon + domination guard),
// drop-to-0 death-save handling, hp_change log + threshold bytes, concentration
// DC recalculation canon, and the projectedWardDamage RECORD seam (sibling lanes
// applyDamage.buffs/epitome/spellResistance/stormborn delegate it here).
// Owned elsewhere, never re-driven here:
//   - generic arithmetic CANON → applyDamage.helpers.test.js
//   - NPC concentration auto-roll (fail + pass golden bytes) → applyDamage.npcConcentrationAdvanced.test.js
//   - player concentration prompt payload + Relentless Hunter exemption → applyDamage.relentlessHunter.test.js
//   - buff/aura/chooser/silence/dc-'full'/dominate repeat-save/hypnotic/zero-HP-feature seams → their lanes
//   - Projected Ward reaction CLICK producer (arms arcaneWardActive/arcaneWardHp) → arcaneWardHandler.test.js
// Honest note (#1185 FIXED): applyDamage.js passes campaignName to getRuntimeValue
// like its siblings for arity CONSISTENCY only — getRuntimeValue is arity-2
// (useRuntimeState.js:63), the 3rd arg is structurally discarded store-wide;
// true campaign isolation is deferred infra #1520. Parity-by-code-review;
// arg-shape pinned in applyDamage.auraWarding.test.js T1b.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (hoisted by vitest) ───────────────────

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationRules.js', () => ({
  rollConcentrationSave: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({ default: { guid: vi.fn(() => 'test-guid-001') } }));

vi.mock('../../automation/handlers/spells/tashasLaughterHandler.js', () => ({
  processTashasLaughterRepeatSave: vi.fn(),
  handle: vi.fn(),
}));

vi.mock('./rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 30),
}));

// ── Imports ─────────────────────────────────────────────────────

import { applyDamageToTarget, recordProjectedWardDamage } from './applyDamage.js';
import { rollD20 } from '../../dice/diceRoller.js';

import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { sendDeathSavePrompt, sendConcentrationPrompt } from '../../combat/conditions/savePromptService.js';
import storage from '../../ui/storage.js';

// ── Globals / helpers ──────────────────────────────────────────

const CAMPAIGN = 'TestCampaign';

global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));

function makeCs(creature) {
  return { round: 1, creatures: [creature] };
}

function makeCreature(name, over = {}) {
  return {
    name,
    type: 'player',
    maxHp: 45,
    currentHp: 30,
    resistances: [],
    immunities: [],
    conditions: [],
    template: [],
    concentration: null,
    saveBonuses: {},
    ...over,
  };
}

function makeMonster(name, over = {}) {
  return { ...makeCreature(name, over), type: over.type || 'monster' };
}

function makeCharacter(name, extra = {}) {
  return {
    name,
    computedStats: {
      resistances: [],
      immunities: [],
      class_levels: [],
      equipment: [],
      characterAdvancement: [],
      allFeatures: [],
      ...extra,
    },
  };
}

// Runtime store stub keyed `${name}.${key}` (#1057/#1186): reads and writes mirror
// one Map so multi-apply sequences and absence checks are observable. Unlisted keys
// return undefined — every consumer guards them (|| [], Array.isArray, ?? 0).
function stubStore(initial = {}) {
  const store = new Map(Object.entries(initial));
  getRuntimeValue.mockImplementation((name, key) => store.get(`${name}.${key}`));
  setRuntimeValue.mockImplementation((name, key, value) => { store.set(`${name}.${key}`, value); });
  return store;
}

function applyDamage(cs, targetName, rawDamage, damageTypes, options = {}) {
  return applyDamageToTarget(cs, targetName, rawDamage, damageTypes, {
    campaignName: CAMPAIGN,
    characters: [makeCharacter(targetName)],
    ...options,
  });
}

function logPosts() {
  return global.fetch.mock.calls
    .filter(c => String(c[0]).includes('/log'))
    .map(c => JSON.parse(c[1].body));
}

function hpLog(name) {
  return logPosts().find(b => b.type === 'hp_change' && b.targetName === name);
}

function conditionLogs() {
  return logPosts().filter(b => b.type === 'condition');
}

// ── Tests ───────────────────────────────────────────────────────

describe('applyDamageToTarget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch.mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
  });

  it('returns null at every entry guard without touching the store or the log', async () => {
    const cs = makeCs(makeMonster('Orc'));
    expect(await applyDamage(null, 'Orc', 5, ['Bludgeoning'])).toBeNull();
    expect(await applyDamage(undefined, 'Orc', 5, ['Bludgeoning'])).toBeNull();
    expect(await applyDamage(cs, 'MissingTarget', 5, ['Slashing'])).toBeNull();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  // DAMAGE-LANE ADMISSION LAW (#1229 fix#113-upstream, owner lane): applyDamage.js
  // isUsableRawDamage admits NON-NEGATIVE FINITE NUMBERS ONLY, loud-refuse shape
  // mirrors wardingBondService.js:36-43. PRE-FIX captures (live probe, pre-fix
  // bytes !isNaN(x) && x != null): monster -10 RAISED HP 30->40, player -10 RAISED
  // store 25->35, hp_change log rode delta:+10 isHealing:false; '5' returned
  // finalDamage:'5' (string) and leaked into campaign lastAttack.actualDamage
  // concatenated ('-1057' captured); Infinity admitted, instant-killed (30->0).
  // The refusal loop below also pins the standing invariant: target HP NEVER
  // increases through the damage lane — every hostile arm lands at-or-below oldHp.
  describe('rawDamage admission gate (finite non-negative numbers only)', () => {
    it('REFUSES LOUD every non-admitted rawDamage — negatives (both lanes), numeric strings, garbage: null, zero writes, HP never raised', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const orc = makeMonster('Orc', { currentHp: 30 });
        const al = makeCreature('Alchemist', { currentHp: 25 });
        const store = stubStore({ 'Alchemist.currentHitPoints': 25, 'Alchemist.hitPoints': 25 });
        const refusals = [
          [-10, 'negative damage is not damage'],
          ['-10', 'finite numbers only'],
          ['5', 'finite numbers only'], // census: no legit string wire at this seam — refuse, never coerce-fold
          [NaN, 'finite numbers only'],
          [null, 'finite numbers only'],
          [undefined, 'finite numbers only'],
          [Infinity, 'finite numbers only'],
          [-Infinity, 'finite numbers only'],
          [{}, 'finite numbers only'],
          [[], 'finite numbers only'],
          [true, 'finite numbers only'],
        ];
        for (const [raw, message] of refusals) {
          expect(await applyDamage(makeCs(orc), 'Orc', raw, ['Slashing'])).toBeNull();
          expect(await applyDamage(makeCs(al), 'Alchemist', raw, ['Slashing'])).toBeNull();
          expect(errSpy).toHaveBeenCalledWith(expect.stringContaining(message));
        }
        // HP never raised in either lane; every refusal is write-free and log-free.
        expect(orc.currentHp).toBe(30);
        expect(store.get('Alchemist.currentHitPoints')).toBe(25);
        expect(errSpy).toHaveBeenCalledTimes(refusals.length * 2);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(global.fetch).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    it('positive numbers and the zero/-0 contract stay admitted verbatim (MA-1400 zero-damage riders)', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const orc = makeMonster('Orc', { currentHp: 30 });
        const hit = await applyDamage(makeCs(orc), 'Orc', 8, ['Slashing']);
        expect(hit).toMatchObject({ finalDamage: 8, oldHp: 30, newHp: 22 });

        const zero = await applyDamage(makeCs(orc), 'Orc', 0, ['Slashing']);
        expect(zero).not.toBeNull();
        expect(zero.finalDamage).toBe(0);
        expect(orc.currentHp).toBe(22);

        const negZero = await applyDamage(makeCs(orc), 'Orc', -0, ['Slashing']);
        expect(negZero).not.toBeNull();
        expect(orc.currentHp).toBe(22);

        expect(errSpy).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  it('applies player damage: result shape, runtime HP write, summary event, and full hp_change log bytes', async () => {
    // maxHp 45 on the creature vs 30 in the runtime store: the log must read
    // hitPoints from the runtime store, not the creature object.
    const alchemist = makeCreature('Alchemist', { currentHp: 25 });
    stubStore({ 'Alchemist.currentHitPoints': 25, 'Alchemist.hitPoints': 30 });
    let dispatched = false;
    window.addEventListener('combat-summary-updated', () => { dispatched = true; });

    const result = await applyDamage(makeCs(alchemist), 'Alchemist', 8, ['Slashing']);

    expect(result).toMatchObject({ finalDamage: 8, oldHp: 25, newHp: 17, damageReduced: false, damageReducedByFeature: 0 });
    expect(setRuntimeValue).toHaveBeenCalledWith('Alchemist', 'currentHitPoints', 17, CAMPAIGN);
    expect(dispatched).toBe(true);
    expect(hpLog('Alchemist')).toEqual({
      type: 'hp_change', targetName: 'Alchemist', delta: -8, currentHp: 17, maxHp: 30,
      isHealing: false, isUnconscious: false, isPlayer: true,
      // POST-lane audit text stamped by logService (server gate companion)
      message: 'Alchemist takes 8 damage (17/30 HP)',
    });
    expect(sendConcentrationPrompt).not.toHaveBeenCalled();
    expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Alchemist', 'deathSaves', expect.anything(), CAMPAIGN);
  });

  it('resolves player defenses from computedStats — resistance halves with floor, immunity zeroes and suppresses the hp_change log (delta 0)', async () => {
    const goliath = makeCreature('Goliath', { currentHp: 30 });
    const store = stubStore({ 'Goliath.currentHitPoints': 30, 'Goliath.hitPoints': 30 });
    const resistant = await applyDamage(makeCs(goliath), 'Goliath', 7, ['Cold'], {
      characters: [makeCharacter('Goliath', { resistances: ['cold'] })],
    });
    expect(resistant.finalDamage).toBe(3);
    expect(resistant.damageReduced).toBe(true);
    expect(store.get('Goliath.currentHitPoints')).toBe(27);

    vi.clearAllMocks();
    const celestial = makeCreature('Celestial', { currentHp: 30 });
    stubStore({ 'Celestial.currentHitPoints': 30, 'Celestial.hitPoints': 30 });
    const immune = await applyDamage(makeCs(celestial), 'Celestial', 15, ['Fire'], {
      characters: [makeCharacter('Celestial', { immunities: ['fire'] })],
    });
    expect(immune.finalDamage).toBe(0);
    expect(immune.damageReduced).toBe(true);
    expect(immune.newHp).toBe(30);
    expect(hpLog('Celestial')).toBeUndefined();
  });

  it('applies static resistances/immunities to monsters and mutates combatSummary.currentHp — never the player runtime HP store', async () => {
    const orc = makeMonster('Orc', { maxHp: 20, currentHp: 20, resistances: ['fire'] });
    stubStore();
    const resistant = await applyDamage(makeCs(orc), 'Orc', 9, ['Fire']);
    expect(resistant.finalDamage).toBe(4);
    expect(resistant.oldHp).toBe(20);
    expect(resistant.newHp).toBe(16);
    expect(orc.currentHp).toBe(16);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Orc', 'currentHitPoints', expect.anything(), CAMPAIGN);
    expect(hpLog('Orc')).toEqual({
      type: 'hp_change', targetName: 'Orc', delta: -4, currentHp: 16, maxHp: 20,
      isHealing: false, isUnconscious: false,
      message: 'Orc takes 4 damage (16/20 HP)',
    });

    vi.clearAllMocks();
    const skeleton = makeMonster('Skeleton', { maxHp: 20, currentHp: 20, immunities: ['necrotic'] });
    stubStore();
    const immune = await applyDamage(makeCs(skeleton), 'Skeleton', 15, ['Necrotic']);
    expect(immune.finalDamage).toBe(0);
    expect(immune.damageReduced).toBe(true);
    expect(skeleton.currentHp).toBe(20);
    expect(hpLog('Skeleton')).toBeUndefined();
  });

  // MIGRATED 2026-12-08 (bug-thin-bucket-player-damage-silently-lost): the old pin
  // locked the bare throw for ANY missing runtime currentHitPoints. A thin bucket is
  // now resolved via the row/max anchor fallback (full legs pinned in
  // applyDamage.thinBucket.test.js) — the throw survives ONLY for the true data hole
  // where no source carries HP truth, and it is no longer silent: a damage_refused
  // log row commits before the rejection, while zero HP writes and zero hp_change
  // rows stay the fail-closed face.
  it('throws for a true HP data hole (no bucket current, no bucket max, no row HP) — after recording a visible damage_refused row', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const hole = makeCreature('Monk', { currentHp: null, maxHp: null });
      stubStore();
      await expect(applyDamage(makeCs(hole), 'Monk', 5, ['Bludgeoning'], { attackerName: 'Goblin' }))
        .rejects.toThrow('currentHitPoints not found for "Monk"');
      // No HP truth was fabricated and none was written to the victim bucket.
      expect(setRuntimeValue).not.toHaveBeenCalledWith('Monk', 'currentHitPoints', expect.anything(), CAMPAIGN);
      const posts = logPosts();
      expect(posts.some(b => b.type === 'hp_change')).toBe(false);
      expect(posts.find(b => b.automationType === 'damage_refused')).toEqual(
        expect.objectContaining({ type: 'automation', automationType: 'damage_refused', characterName: 'Monk', sourceName: 'Goblin' }),
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it('removes Frightened/Charmed on real damage with reason bytes per lane, preserving other conditions', async () => {
    // player: uppercase 'Frightened' stripped (case-insensitive match), 'poisoned' preserved
    const ranger = makeCreature('Ranger', { currentHp: 20 });
    let store = stubStore({ 'Ranger.currentHitPoints': 20, 'Ranger.hitPoints': 30, 'Ranger.activeConditions': ['Frightened', 'poisoned'] });
    await applyDamage(makeCs(ranger), 'Ranger', 5, ['Bludgeoning']);
    expect(setRuntimeValue).toHaveBeenCalledWith('Ranger', 'activeConditions', ['poisoned'], CAMPAIGN);
    expect(store.get('Ranger.activeConditions')).toEqual(['poisoned']);
    const frightLog = conditionLogs().find(b => b.condition === 'Frightened');
    expect(frightLog).toEqual(expect.objectContaining({ type: 'condition', action: 'removed', characterName: 'Ranger', reason: 'took damage' }));
    expect(conditionLogs().some(b => b.condition === 'Charmed')).toBe(false);

    // monster: 'charmed' stripped ('poisoned' preserved); NPC charm reason byte differs.
    // Single-condition arms only here — the frightened+charmed COEXIST arm (former
    // #1207 resurrect defect, FIXED by the fix#27 §39 merged write at
    // removeCombatConditionsOnDamage) is pinned in its own it() below.
    vi.clearAllMocks();
    const wolf = makeMonster('Wolf', { maxHp: 10, currentHp: 10 });
    store = stubStore({ 'Wolf.activeConditions': ['charmed', 'poisoned'] });
    await applyDamage(makeCs(wolf), 'Wolf', 3, ['Piercing']);
    expect(store.get('Wolf.activeConditions')).toEqual(['poisoned']);
    const charmLog = conditionLogs().find(b => b.condition === 'Charmed');
    expect(charmLog).toEqual(expect.objectContaining({ action: 'removed', characterName: 'Wolf', reason: 'took damage (Charm)' }));

    // player charm reason byte differs from the NPC lane ('(Friends)')
    vi.clearAllMocks();
    const bard = makeCreature('Bard', { currentHp: 20 });
    store = stubStore({ 'Bard.currentHitPoints': 20, 'Bard.hitPoints': 30, 'Bard.activeConditions': ['charmed'] });
    await applyDamage(makeCs(bard), 'Bard', 4, ['Force']);
    expect(store.get('Bard.activeConditions')).toEqual([]);
    expect(conditionLogs().find(b => b.condition === 'Charmed')).toEqual(
      expect.objectContaining({ characterName: 'Bard', reason: 'took damage (Friends)' }),
    );
  });

  it('#1207 coexist: one hit breaking frightened AND charmed lands ONE merged write — neither condition resurrects', async () => {
    // fix#27 §39 canon (mirrors useInitiativeEffects.js / concentrationService.js):
    // both removals accumulate off the SINGLE snapshot read into ONE
    // activeConditions write. Pre-fix bytes: the frightened-write put
    // ['charmed','poisoned'] down, then the charmed-write re-filtered the SAME
    // stale snapshot and wrote ['Frightened','poisoned'] last — resurrecting
    // Frightened (last-writer-wins on stale base, found live by falsifier).
    // #1348 distinguishable fixture: fresh name/bytes vs sibling arms (Ranger/Wolf/Bard/Frosty).
    vi.clearAllMocks();
    const ghast = makeMonster('Ghast', { maxHp: 26, currentHp: 26 });
    const store = stubStore({
      'Ghast.currentHitPoints': 26,
      'Ghast.hitPoints': 26,
      'Ghast.activeConditions': ['Frightened', 'charmed', 'poisoned'],
    });

    await applyDamage(makeCs(ghast), 'Ghast', 7, ['Slashing']);

    // Exactly ONE condition-array write, fully filtered by both keys — byte-exact tuple.
    const conditionWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
    expect(conditionWrites).toEqual([['Ghast', 'activeConditions', ['poisoned'], CAMPAIGN]]);
    // Read-your-write parity on the Map-backed stub (#1517-faithful): final store byte
    // contains NEITHER broken condition — no resurrection.
    expect(store.get('Ghast.activeConditions')).toEqual(['poisoned']);
    expect(store.get('Ghast.activeConditions')).not.toContain('Frightened');
    expect(store.get('Ghast.activeConditions')).not.toContain('charmed');
    // Per-condition removal logs stay SEPARATE facts (per-condition keys, honest split),
    // in the source's frightened-then-charmed decision order.
    const logs = conditionLogs();
    expect(logs).toEqual([
      expect.objectContaining({ type: 'condition', action: 'removed', characterName: 'Ghast', condition: 'Frightened', reason: 'took damage' }),
      expect.objectContaining({ type: 'condition', action: 'removed', characterName: 'Ghast', condition: 'Charmed', reason: 'took damage (Charm)' }),
    ]);
  });

  it('#1207 dominated coexist: frightened strips (charmed arm guarded off) — single write, charmed retained', async () => {
    // The !domination guard is UNTOUCHED by the merge: a dominated target takes
    // the repeat-save lane for its charm (SP-037 — the repeat-save mechanics live
    // in applyDamage.dominateRepeat.test.js), but damage still ends Frightened
    // unconditionally. The merged write must carry the frighten strip ALONE —
    // 'charmed' survives verbatim in the written bytes.
    vi.clearAllMocks();
    const domina = makeCreature('Domina', { concentration: { id: 'c1', spell: 'Dominate Person', dc: null } });
    const crawler = makeMonster('Crawler', { maxHp: 22, currentHp: 22 });
    const store = stubStore({
      'Crawler.currentHitPoints': 22,
      'Crawler.activeConditions': ['frightened', 'charmed'],
      'Domina.pendingExpirations': [{ target: 'Crawler', effects: [{ type: 'dominated' }] }],
    });
    rollD20.mockReturnValue(2); // repeat WIS save vs DC 17 fails — domination latches

    await applyDamage({ round: 1, creatures: [domina, crawler] }, 'Crawler', 4, ['Bludgeoning'], {
      characters: [makeCharacter('Crawler'), { name: 'Domina', computedStats: { spellAbilities: { saveDc: 17 } } }],
    });

    const conditionWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
    expect(conditionWrites).toEqual([['Crawler', 'activeConditions', ['charmed'], CAMPAIGN]]);
    expect(store.get('Crawler.activeConditions')).toEqual(['charmed']);
    expect(conditionLogs().map(b => [b.condition, b.action])).toEqual([['Frightened', 'removed']]);
  });

  it('suppresses every damage-triggered effect when immunity zeroes the hit', async () => {
    const frosty = makeCreature('Frosty', { currentHp: 30, concentration: { spell: 'Haste', dc: 17 } });
    const store = stubStore({
      'Frosty.currentHitPoints': 30,
      'Frosty.hitPoints': 30,
      'Frosty.activeConditions': ['frightened'],
    });

    const result = await applyDamage(makeCs(frosty), 'Frosty', 5, ['Cold'], {
      characters: [makeCharacter('Frosty', { immunities: ['cold'] })],
    });

    expect(result.finalDamage).toBe(0);
    expect(result.damageReduced).toBe(true);
    expect(result.newHp).toBe(30);
    expect(store.get('Frosty.activeConditions')).toEqual(['frightened']);
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Frosty', 'activeConditions', expect.anything(), CAMPAIGN);
    expect(sendConcentrationPrompt).not.toHaveBeenCalled();
    expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    expect(frosty.concentration.dc).toBe(17);
    expect(hpLog('Frosty')).toBeUndefined();
  });

  it('drops a player to 0: HP clamps to 0, death prompt fires, deathSaves/deathFailures reset, log says dead', async () => {
    const fighter = makeCreature('Fighter', { currentHp: 5 });
    stubStore({ 'Fighter.currentHitPoints': 5, 'Fighter.hitPoints': 30 });

    const result = await applyDamage(makeCs(fighter), 'Fighter', 10, ['Slashing']);

    expect(result.newHp).toBe(0);
    expect(setRuntimeValue).toHaveBeenCalledWith('Fighter', 'currentHitPoints', 0, CAMPAIGN);
    expect(sendDeathSavePrompt).toHaveBeenCalledWith(CAMPAIGN, { promptId: 'test-guid-001', targetName: 'Fighter' });
    expect(setRuntimeValue).toHaveBeenCalledWith('Fighter', 'deathSaves', [false, false, false], CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledWith('Fighter', 'deathFailures', [false, false, false], CAMPAIGN);
    expect(hpLog('Fighter')).toEqual({
      type: 'hp_change', targetName: 'Fighter', delta: -5, currentHp: 0, maxHp: 30,
      isHealing: false, isUnconscious: true, threshold: 'dead', isPlayer: true,
      message: 'Fighter takes 5 damage (0/30 HP) — falls unconscious',
    });

    // already at 0: the HP write still happens, but prompt/deathSaves/log stay silent
    vi.clearAllMocks();
    const wounded = makeCreature('Wounded', { currentHp: 0 });
    stubStore({ 'Wounded.currentHitPoints': 0, 'Wounded.hitPoints': 30 });
    await applyDamage(makeCs(wounded), 'Wounded', 5, ['Slashing']);
    expect(setRuntimeValue).toHaveBeenCalledWith('Wounded', 'currentHitPoints', 0, CAMPAIGN);
    expect(sendDeathSavePrompt).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalledWith('Wounded', 'deathSaves', expect.anything(), CAMPAIGN);
    expect(hpLog('Wounded')).toBeUndefined();
  });

  it('stamps threshold "bloodied" only on the crossing hit and omits threshold entirely once already bloodied', async () => {
    const orc = makeMonster('Orc', { maxHp: 40, currentHp: 30 });
    stubStore();
    await applyDamage(makeCs(orc), 'Orc', 15, ['Slashing']);
    expect(hpLog('Orc')).toEqual({
      type: 'hp_change', targetName: 'Orc', delta: -15, currentHp: 15, maxHp: 40,
      isHealing: false, isUnconscious: false, threshold: 'bloodied',
      message: 'Orc takes 15 damage (15/40 HP) — Bloodied',
    });

    vi.clearAllMocks();
    const goblin = makeMonster('Goblin', { maxHp: 10, currentHp: 3 });
    stubStore();
    await applyDamage(makeCs(goblin), 'Goblin', 2, ['Slashing']);
    expect(hpLog('Goblin')).toEqual({
      type: 'hp_change', targetName: 'Goblin', delta: -2, currentHp: 1, maxHp: 10,
      isHealing: false, isUnconscious: false,
      message: 'Goblin takes 2 damage (1/10 HP)',
    });
  });

  it('recalculates concentration DC on damage — halves, clamps at 10, honors concentrationTotalDamage, and skipConcentration stays silent', async () => {
    // halve: dc 10 → 15 on 30 damage; the queued prompt carries the RECALCULATED dc
    const wizard = makeCreature('Wizard', { currentHp: 40, concentration: { spell: 'Haste', dc: 10 } });
    stubStore({ 'Wizard.currentHitPoints': 40, 'Wizard.hitPoints': 40 });
    await applyDamage(makeCs(wizard), 'Wizard', 30, ['Slashing']);
    expect(wizard.concentration.dc).toBe(15);
    expect(sendConcentrationPrompt).toHaveBeenCalledWith(CAMPAIGN, {
      promptId: 'test-guid-001', targetName: 'Wizard', spellName: 'Haste', dc: 15, attackerName: null,
    });

    // clamp: dc 17 → 10 (floor(8/2)=4 clamped to the 10 minimum)
    vi.clearAllMocks();
    const druid = makeCreature('Druid', { currentHp: 20, concentration: { spell: 'Speak with Animals', dc: 17 } });
    stubStore({ 'Druid.currentHitPoints': 20, 'Druid.hitPoints': 20 });
    await applyDamage(makeCs(druid), 'Druid', 8, ['Slashing']);
    expect(druid.concentration.dc).toBe(10);

    // sequence override: actual damage 4 but accumulated total 30 → dc from the total
    vi.clearAllMocks();
    const cleric = makeCreature('Cleric', { currentHp: 40, concentration: { spell: 'Spirit Guardians', dc: 10 } });
    stubStore({ 'Cleric.currentHitPoints': 40, 'Cleric.hitPoints': 40 });
    await applyDamage(makeCs(cleric), 'Cleric', 4, ['Slashing'], { concentrationTotalDamage: 30 });
    expect(cleric.concentration.dc).toBe(15);

    // skipConcentration: dc untouched, no prompt — but damage still lands
    vi.clearAllMocks();
    const barbarian = makeCreature('Barbarian', { currentHp: 20, concentration: { spell: 'Haste', dc: 17 } });
    stubStore({ 'Barbarian.currentHitPoints': 20, 'Barbarian.hitPoints': 20 });
    await applyDamage(makeCs(barbarian), 'Barbarian', 8, ['Slashing'], { skipConcentration: true });
    expect(barbarian.concentration.dc).toBe(17);
    expect(sendConcentrationPrompt).not.toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith('Barbarian', 'currentHitPoints', 12, CAMPAIGN);
  });

  describe('Projected Ward recent-damage writer', () => {
    it('records projectedWardDamage on a damaged non-warden player and accumulates same-attacker sequence damage', async () => {
      const store = stubStore({ 'HexWarlock.currentHitPoints': 73, 'HexWarlock.hitPoints': 73 });
      const cs = makeCs(makeCreature('HexWarlock', { currentHp: 73 }));
      await applyDamage(cs, 'HexWarlock', 7, ['Slashing'], { attackerName: 'Wight 1' });
      expect(store.get('HexWarlock.projectedWardDamage')).toEqual(expect.objectContaining({
        rawDamage: 7, damageType: 'Slashing', attackerName: 'Wight 1',
      }));
      // Multi-part sequence: the secondary hit accumulates onto the prior record.
      await applyDamage(cs, 'HexWarlock', 6, ['Necrotic'], { attackerName: 'Wight 1' });
      expect(store.get('HexWarlock.projectedWardDamage').rawDamage).toBe(13);
      expect(store.get('HexWarlock.currentHitPoints')).toBe(60);
    });

    it('does not record projectedWardDamage for an active warden (self-absorbed), zero damage, or monster targets', async () => {
      // warden: damage flow continues past the guard, no record
      const wardenStore = stubStore({
        'DivinationWizard.currentHitPoints': 73,
        'DivinationWizard.hitPoints': 73,
        'DivinationWizard.arcaneWardActive': true,
      });
      await applyDamage(makeCs(makeCreature('DivinationWizard', { currentHp: 73 })), 'DivinationWizard', 10, ['Necrotic'], { attackerName: 'Wight 1' });
      expect(wardenStore.has('DivinationWizard.projectedWardDamage')).toBe(false);
      expect(wardenStore.get('DivinationWizard.currentHitPoints')).toBe(63);

      // zero damage
      const zeroStore = stubStore({ 'HexWarlock.currentHitPoints': 73, 'HexWarlock.hitPoints': 73 });
      await applyDamage(makeCs(makeCreature('HexWarlock', { currentHp: 73 })), 'HexWarlock', 0, ['Slashing'], { attackerName: 'Wight 1' });
      expect(zeroStore.has('HexWarlock.projectedWardDamage')).toBe(false);

      // monster target
      const monsterStore = stubStore();
      const wight = makeMonster('Wight 1', { maxHp: 55, currentHp: 55 });
      await applyDamage(makeCs(wight), 'Wight 1', 12, ['Slashing'], { attackerName: 'HexWarlock' });
      expect(monsterStore.has('Wight 1.projectedWardDamage')).toBe(false);
      expect(wight.currentHp).toBe(43);
    });

    // NaN-GATE family WRITER-SIDE corrupt-face pins (fixpass⚠#367-filed
    // remainder; family idiom per the applyDamage.buffs.test.js #371 pins).
    // Leg (a) end-to-end: a corrupt prevRecord in the STORE poisons the
    // same-sequence accumulation `Number(prevRecord.rawDamage || 0)` — pre-fix
    // the guard-free writer recorded `actual + Infinity` = Infinity (poisoning
    // every subsequent accumulation) or Number('abc') = NaN onto disk. The
    // corrupt face + a stamped lastAttack (isSecondary = primaryDamage != null)
    // make the next hit a same-sequence accumulation from the same attacker.
    it.each([
      ['an infinite number', Infinity],
      ['a negative infinite number', -Infinity],
      ['a non-numeric string', 'abc'],
      ['an object', {}],
    ])('refuses accumulation loudly and skips the record when the prevRecord rawDamage is %s', async (_label, corrupt) => {
      const store = stubStore({
        'HexWarlock.currentHitPoints': 73,
        'HexWarlock.hitPoints': 73,
        'HexWarlock.projectedWardDamage': { rawDamage: corrupt, attackerName: 'Wight 1' },
        'campaign.lastAttack': { primaryDamage: 7 },
      });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await applyDamage(makeCs(makeCreature('HexWarlock', { currentHp: 73 })), 'HexWarlock', 5, ['Slashing'], { attackerName: 'Wight 1' });

        // Exact loud refusal naming the defect + holder.
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(
          '[applyDamage] Refusing projected-ward accumulation — stored projectedWardDamage.rawDamage is not a finite number:',
          'HexWarlock', corrupt,
        );
        // Zero-write census on the projectedWardDamage setter: SKIP — the corrupt
        // record STAYS untouched (no overwrite-repair; the handler's #366 reader
        // refusal remains the defense on the surviving corrupt face).
        const wardWrites = setRuntimeValue.mock.calls.filter(c => c[0] === 'HexWarlock' && c[1] === 'projectedWardDamage');
        expect(wardWrites.length).toBe(0);
        expect(store.get('HexWarlock.projectedWardDamage')).toEqual({ rawDamage: corrupt, attackerName: 'Wight 1' });
        // The damage lane is unaffected by the writer skip (skip is record-only).
        expect(store.get('HexWarlock.currentHitPoints')).toBe(68);
      } finally {
        errSpy.mockRestore();
      }
    });

    // Leg (a) per the read: a NaN prevRecord is FALSY and coerces to 0 through
    // the `|| 0` leg — it cannot poison the accumulation; the record rewrites
    // finite (actualDamageTaken + 0). Pinned so the squash stays honest: the
    // writer authors NO non-finite from it (a literal-NaN record on disk was
    // only authorable by the pre-fix leg (b), now guarded too).
    it('rewrites the record finite when the prevRecord rawDamage is a literal NaN (falsy → the || 0 leg)', async () => {
      const store = stubStore({
        'HexWarlock.currentHitPoints': 73,
        'HexWarlock.hitPoints': 73,
        'HexWarlock.projectedWardDamage': { rawDamage: NaN, attackerName: 'Wight 1' },
        'campaign.lastAttack': { primaryDamage: 7 },
      });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await applyDamage(makeCs(makeCreature('HexWarlock', { currentHp: 73 })), 'HexWarlock', 5, ['Slashing'], { attackerName: 'Wight 1' });
        expect(store.get('HexWarlock.projectedWardDamage').rawDamage).toBe(5);
        expect(errSpy).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    // Leg (b) — the NaN admission gate: `actualDamageTaken <= 0` does NOT fire
    // for NaN (`NaN <= 0` is false), so pre-fix a NaN actualDamageTaken recorded
    // `rawDamage: NaN` (benign at the handler seam — NaN is falsy → the no-damage
    // path — but NON-FINITE on disk/store). The face is UNREACHABLE end-to-end
    // under the current bytes (isUsableRawDamage gates rawDamage; hpNumber
    // validates oldHp; the absorb lanes gate NaN with `> 0`/#371), so the
    // choke-point guard is pinned through the exported writer directly. The
    // downstream no-record consequence is the handler's first-class no-damage
    // path (arcaneWardHandler.test.js — fence, unmodified).
    it.each([
      ['a literal NaN', NaN],
      ['an infinite number', Infinity],
      ['a negative infinite number', -Infinity],
    ])('refuses to record non-finite actualDamageTaken (%s) — loud console.error, zero writes', (_label, corrupt) => {
      const store = stubStore();
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        recordProjectedWardDamage({
          creature: { name: 'HexWarlock' },
          actualDamageTaken: corrupt,
          isSecondary: false,
          attackerName: 'Wight 1',
          damageTypes: ['Slashing'],
          campaignName: CAMPAIGN,
        });
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(
          '[applyDamage] Refusing projected-ward record — actualDamageTaken is not a finite number:',
          'HexWarlock', corrupt,
        );
        // Zero-write census: NO projectedWardDamage record written — the ward lane
        // sees no record = its no-damage path (decision-neutral).
        const wardWrites = setRuntimeValue.mock.calls.filter(c => c[0] === 'HexWarlock' && c[1] === 'projectedWardDamage');
        expect(wardWrites.length).toBe(0);
        expect(store.has('HexWarlock.projectedWardDamage')).toBe(false);
      } finally {
        errSpy.mockRestore();
      }
    });

    // Finite-face insurance for the direct lane: the export + the historical
    // write path stay verbatim (the end-to-end finite pins above cover the
    // pipeline; this pins the seam itself).
    it('records a finite actualDamageTaken verbatim through the direct lane', () => {
      const store = stubStore();
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        recordProjectedWardDamage({
          creature: { name: 'HexWarlock' },
          actualDamageTaken: 5,
          isSecondary: false,
          attackerName: 'Wight 1',
          damageTypes: ['Slashing'],
          campaignName: CAMPAIGN,
        });
        expect(store.get('HexWarlock.projectedWardDamage')).toEqual(expect.objectContaining({
          rawDamage: 5, damageType: 'Slashing', attackerName: 'Wight 1',
        }));
        expect(errSpy).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  // NaN-GATE family READ-SIDE corrupt-face pins (fixpass#395 — the #384
  // poison-leg monster twin: same holder, same raw face, same re-stamp shape).
  // applyCreatureHpDamage read combatSummary currentHp RAW and re-stamped
  // Math.max(0, oldHp − damage) — a free-write-lane 'abc'/NaN/Infinity face
  // re-stamped NaN onto the entry, echoed to every client by the combatSummary
  // persist lane. Landed idiom: refuse at the read — loud console.error, the
  // leg's own null refusal, the lane stops downstream (entry-admission null
  // contract); the entry keeps its corrupt byte, never re-stamped NaN.
  describe('monster-leg corrupt currentHp face (fixpass#395)', () => {
    it.each([
      ['a non-numeric string', 'abc'],
      ['a literal NaN', NaN],
      ['an infinite number', Infinity],
      ['a negative infinite number', -Infinity],
      ['an object', {}],
    ])('refuses loudly and stops the lane when currentHp is %s — corrupt byte kept, zero downstream writes/rows/dispatch', async (_label, corrupt) => {
      const store = stubStore();
      const wight = makeMonster('Wight 1', { maxHp: 55, currentHp: corrupt });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await applyDamage(makeCs(wight), 'Wight 1', 10, ['Slashing'], { attackerName: 'HexWarlock' });

        // The lane refuses with the entry-admission null contract.
        expect(result).toBeNull();
        // Exact loud refusal naming the defect + holder + stored face.
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith(
          '[applyDamage] Refusing HP damage — combatSummary currentHp is not a finite number:',
          'Wight 1', corrupt,
        );
        // ZERO-write census: the entry keeps its corrupt byte (never re-stamped
        // NaN); the leg wrote no HP, death-save, ward or temp-HP key.
        expect(wight.currentHp).toBe(corrupt);
        const monsterWrites = setRuntimeValue.mock.calls.filter(c => c[0] === 'Wight 1');
        expect(monsterWrites.length).toBe(0);
        // The combatSummary persist lane never ran — the corrupt face is never
        // re-echoed to the server/SSE.
        expect(storage.set).not.toHaveBeenCalledWith('combatSummary', expect.anything(), expect.anything());
        // Family law: console-only on corrupt faces — NO hp_change row, no
        // damage_refused row, no death-save prompt (every downstream leg stopped).
        expect(hpLog('Wight 1')).toBeUndefined();
        expect(logPosts().some(b => b.automationType === 'damage_refused')).toBe(false);
        expect(sendDeathSavePrompt).not.toHaveBeenCalled();
        // Upstream legs DID run (the poison-twin "caller's legs still run"
        // mirror): the campaign lastAttack stamp predates the HP leg.
        expect(store.get('campaign.lastAttack')).toBeDefined();
      } finally {
        errSpy.mockRestore();
      }
    });

    // Finite + numeric-string faces ride the historical re-stamp untouched —
    // '30' − 10 = 20 before and after (the Number() coercion is arithmetic-only
    // downstream: the hp_change payload never serializes oldHp).
    it('numeric-string currentHp face rides the historical re-stamp untouched', async () => {
      stubStore();
      const wight = makeMonster('Wight 1', { maxHp: 55, currentHp: '30' });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await applyDamage(makeCs(wight), 'Wight 1', 10, ['Slashing'], { attackerName: 'HexWarlock' });
        expect(result).toMatchObject({ oldHp: 30, newHp: 20 });
        expect(wight.currentHp).toBe(20);
        expect(errSpy).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    // The `?? 0` default leg's verdict on absent/null faces (the poison-twin
    // semantics): undefined coerces to 0 — damage applies against 0 and floors
    // (finite; pre-fix the raw read wrote NaN via undefined − 10). null coerces
    // to 0 both ways (null − 10 → −10 → floor 0 before and after).
    it('absent (undefined) and null currentHp faces coerce to 0 — finite floored writes, no refusal', async () => {
      stubStore();
      const absent = makeMonster('Wight 1', { maxHp: 55 });
      delete absent.currentHp;
      const nul = makeMonster('Wight 2', { maxHp: 55, currentHp: null });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await applyDamage(makeCs(absent), 'Wight 1', 10, ['Slashing']);
        expect(result).toMatchObject({ oldHp: 0, newHp: 0 });
        expect(absent.currentHp).toBe(0);

        const result2 = await applyDamage(makeCs(nul), 'Wight 2', 10, ['Slashing']);
        expect(result2).toMatchObject({ oldHp: 0, newHp: 0 });
        expect(nul.currentHp).toBe(0);
        expect(errSpy).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });
});
