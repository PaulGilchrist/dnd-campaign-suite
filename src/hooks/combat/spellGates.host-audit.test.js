// Gate-picker host-audit guard (improvement backlog, 2026-11-30).
//
// WHY: bug-wind-walk-spells-tab-picker-never-renders — gateWindWalk wrote
// pendingWindWalk into a per-hook-instance store NO host read (two stacked
// layers: useSpellMetamagicFlow/index.js never re-exposed the trio, AND the
// Spells-tab host never destructured/rendered it). The cast vanished silently.
// Every future gate producer that ships without a renderer re-runs that exact
// silent-swallow face, so this guard enumerates the producers DYNAMICALLY —
// there is no hand-maintained key snapshot anywhere in this file (the
// returnValue.test.js PENDING_GETTERS list predated windWalk/trueSeeing and
// stayed green through the outage; that is the failure mode being retired).
//
// HOW producers are enumerated (AC2):
//   1. getGateSpellNames() exports the live spellGateMap registry.
//   2. Each gate is EXECUTED via tryGateSpell against a permissive fixture
//      (mocked combat summary with present creatures, humanoid + beast monster
//      rows, ally list, equipment) and a RECORDING cfSetPending. The recorded
//      pending keys are the proven producer set — a new gate that sets a
//      pending is picked up with zero test edits.
//
// WHAT COUNTS AS "RENDERED ON A HOST" (AC1/AC3 definitions):
//   * pendingStates authority: buildPendingStates is probed with
//     getPending = key => key, yielding the canonical pendingKey → pendingToken
//     map (e.g. 'prismatic_spray' → 'pendingPrismaticSpray').
//   * Flow layer (BOTH hosts read through it): the rendered hook's return
//     object literally carries `pending<Token>` plus the confirm/skip runner
//     names (default handle<Token>Confirm/Skip; the HANDLER_ALIASES table
//     documents the irregular spell lanes). This is the layer whose drop
//     silently undefined'd BOTH hosts in the Wind Walk bug.
//   * Spells-tab host (the sheet's full popup host): every producer token
//     appears in CharSpells.jsx (the useSpellMetamagicFlow destructure/prop-
//     pass text) AND as a live renderer guard in one of the three char-spells
//     popup files — `pending<Token>` (direct) or `flow<Pascal>` (renamed
//     destructure) in CreatureTargetPopups/TargetSpellPopups/SpellTargetPopups
//     source. A token referenced only by a comment cannot realistically match
//     both shapes in the popup spec maps. The single exempt lane is
//     SPELLS_TAB_EXEMPT below (row never lists on this tab — must instead
//     prove the full CharActions chain).
//   * CharActions host (its casting-lane SUBSET): the supported set is read
//     DYNAMICALLY from CharActionSpellPopups.jsx — every `actionPending<Pascal>`
//     prop the popups file references must have the complete live chain:
//     CharActions.jsx destructures `pending<Pascal>: actionPending<Pascal>`,
//     passes the prop `actionPending<Pascal>={actionPending<Pascal>}`, the flow
//     exposes pending<Pascal> + runners, and pending<Pascal> maps back to a
//     LIVE gate producer (no renderer pointing at a producerless pending).
//     CharActions honestly gates only the subset of gated spells its Actions-
//     tab lane surfaces (ally/touch pickers + Greater Restoration + Magic
//     Missile) — the guard pins THAT set's integrity dynamically, while the
//     Spells-tab host (the sheet's full popup host) must cover EVERY producer.
//
// Host source is read via Vite `?raw` imports (pure text — no component
// execution, no react-refresh export added to a component file).

import { describe, it, expect, vi, beforeAll } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { tryGateSpell, getGateSpellNames } from './spellGates.js';
import spells5e from '../../../public/data/spells.json';
import { buildPendingStates } from './useSpellMetamagicFlow/pendingStates.js';

import charSpellsSrc from '../../components/char-sheet/char-spells/CharSpells.jsx?raw';
import creatureTargetPopupsSrc from '../../components/char-sheet/char-spells/CreatureTargetPopups.jsx?raw';
import targetSpellPopupsSrc from '../../components/char-sheet/char-spells/TargetSpellPopups.jsx?raw';
import spellTargetPopupsSrc from '../../components/char-sheet/char-spells/SpellTargetPopups.jsx?raw';
import charActionsSrc from '../../components/char-sheet/CharActions.jsx?raw';
import charActionSpellPopupsSrc from '../../components/char-sheet/CharActionSpellPopups.jsx?raw';

// ── Shared mocks (isolate the hook + gate import graph) ─────────────────────
// Recipe twin of useSpellMetamagicFlow.returnValue.test.js / .gate.test.js,
// with the creature fixture widened so EVERY gate takes its "targets exist"
// branch under the producer probe: present monsters, a 0-HP dying+dead row
// (Spare the Dying + Revivify), a beast row (Animal Friendship) and an ally
// name (Animal Shapes).

const CS_FIXTURE = {
  creatures: [
    { name: 'Goblin A', type: 'monster' },
    { name: 'Goblin Down', type: 'monster', currentHp: 0, deathSaves: [true, false, null] },
    { name: 'Beast Companion', type: 'monster' },
  ],
};

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn((name) =>
    Promise.resolve({ type: name === 'Beast Companion' ? 'beast' : 'humanoid' })),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => CS_FIXTURE),
  loadCombatSummary: vi.fn(() => Promise.resolve(CS_FIXTURE)),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/automation/index.js', () => ({
  applyAidEffect: vi.fn(),
  applyHeroesFeastEffect: vi.fn(),
  applyLesserRestorationEffect: vi.fn(),
  applyMageArmorEffect: vi.fn(),
  applyProtectionFromEvilAndGood: vi.fn(),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve(null)),
  applyResistanceEffect: vi.fn(),
  executeHandler: vi.fn(() => Promise.resolve(null)),
  confirmGreaterRestoration: vi.fn(),
  applyHolyAuraEffect: vi.fn(() => Promise.resolve(null)),
  applyBaneEffect: vi.fn(),
  applyBlessEffect: vi.fn(),
  applyFaerieFire: vi.fn(() => Promise.resolve(null)),
  applyHaste: vi.fn(),
  applyEnhanceAbilityEffect: vi.fn(() => Promise.resolve(null)),
  applyBarkskinEffect: vi.fn(() => Promise.resolve(null)),
  applyInvisibility: vi.fn(),
  applyGreaterInvisibility: vi.fn(),
  applyFeignDeath: vi.fn(() => Promise.resolve(null)),
  applyLongstriderEffect: vi.fn(() => Promise.resolve(null)),
  applySpareTheDyingEffect: vi.fn(() => Promise.resolve(null)),
  applyPassWithoutTraceEffect: vi.fn(() => Promise.resolve(null)),
  applyBeaconOfHopeEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfLifeEffect: vi.fn(),
  applyAuraOfPurityEffect: vi.fn(),
  applyCircleOfPowerEffect: vi.fn(() => Promise.resolve(null)),
  applyCompulsionEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfVitalityEffect: vi.fn(() => Promise.resolve(null)),
  applyDeathWardEffect: vi.fn(() => Promise.resolve(null)),
  applyHeroism: vi.fn(() => Promise.resolve(null)),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
  handleSanctuary: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/buffs/auraOfLifeHandler.js', async (importActual) => ({
  ...(await importActual()),
  resolveAuraOfLifeParty: vi.fn(() => ['Goblin A']),
}));

vi.mock('../../services/ui/dataLoader.js', async (importActual) => ({
  ...(await importActual()),
  loadEquipment: vi.fn(() => Promise.resolve([])),
}));

vi.mock('../../services/rules/features/greaterRestorationService.js', () => ({
  confirmGreaterRestoration: vi.fn(),
}));

vi.mock('../../services/rules/features/removeCurseService.js', () => ({
  confirmRemoveCurse: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/regenerateService.js', () => ({
  confirmRegenerate: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/foresightService.js', () => ({
  triggerForesight: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/holdMonsterService.js', () => ({
  triggerHoldMonster: vi.fn(),
}));

vi.mock('../../services/rules/features/charmPersonService.js', () => ({
  triggerCharmPerson: vi.fn(),
}));

vi.mock('../../services/rules/features/charmMonsterService.js', () => ({
  triggerCharmMonster: vi.fn(),
}));

vi.mock('../../services/rules/features/banishmentService.js', () => ({
  triggerBanishment: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/faerieFireService.js', () => ({
  triggerFaerieFire: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/healService.js', () => ({
  triggerHeal: vi.fn(),
}));

vi.mock('../../services/rules/features/healingWordService.js', () => ({
  triggerHealingWord: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/revivifyService.js', () => ({
  triggerRevivify: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
  applyPolymorph: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({
  applyAnimalShapes: vi.fn(() => Promise.resolve({ ok: false })),
}));

vi.mock('../../services/automation/handlers/spells/truePolymorphService.js', () => ({
  applyTruePolymorph: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn(() => ['goblin a']),
}));

global.fetch = vi.fn(() =>
  Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ creatures: [] }),
    text: () => Promise.resolve(''),
  })
);

// ── Dynamic producer probe ────────────────────────────────────────────────────

// gateMetamagic-level fixture: every gate reads its targets from the mocked
// combat summary, so one spell shape drives them all. automation.maxTargets
// pre-empts the heroesFeast disk-hole console.error; upcast bytes are absent
// so extractMaxTargets honestly returns null and the gates fall to defaults.
// Run-BK 2026-12-06: Magic Missile carries its canonical disk damage rows —
// gateMagicMissile derives dart totals from damage_at_slot_level (loud throw
// without them, by design).
const MM_DAMAGE = spells5e.find(s => s.name === 'Magic Missile').damage;

function probeSpell(name) {
  return {
    name,
    level: 1,
    casting_time: '1 Action',
    range: '30 feet',
    automation: { maxTargets: 12 },
    ...(name.toLowerCase() === 'magic missile' ? { damage: MM_DAMAGE } : {}),
  };
}

// gateMageArmor sets its pending inside an async helper (microtask chain);
// drain the microtask queue before reading the recorder.
async function flushMicrotasks() {
  for (let i = 0; i < 50; i++) await Promise.resolve();
}

async function collectGateProductions() {
  const productions = new Map(); // gate spell name → recorded pending keys
  for (const spellName of getGateSpellNames()) {
    const recorded = [];
    tryGateSpell(spellName, 'TestCampaign', (key) => recorded.push(key), {
      spell: probeSpell(spellName),
      playerStats: { name: 'TestSorcerer', class: { name: 'Sorcerer' }, level: 5 },
      characters: [],
      isSorcerer: true,
      metaCtx: {},
      setPopupHtml: vi.fn(),
    });
    await flushMicrotasks();
    productions.set(spellName, recorded);
  }
  return productions;
}

// Irregular spell lanes whose runner names deviate from the
// handle<Token>Confirm / handle<Token>Skip default — each entry names the
// REAL flow exports carrying that pending's confirm/skip seam.
const HANDLER_ALIASES = {
  // Shapechange has no flow runners: the chooser confirm is built LOCALLY in
  // CreatureTargetPopups.jsx (confirmShapechangeTransform) and the cancel is
  // a local no-op — pendingShapechange is still flow-exposed and host-rendered.
  Shapechange: [],
  AnimalShapes: ['handleAnimalShapesTargetConfirm', 'handleAnimalShapesSkip'],
  TruePolymorph: ['handleTruePolymorphTargetConfirm', 'handleTruePolymorphSkip'],
  Resistance: ['handleResistanceTargetSelect', 'handleResistanceSkip'],
  ProtectionFromEnergy: ['handleProtectionFromEnergyTargetSelect', 'handleProtectionFromEnergySkip'],
};

// Pendings the flow core owns outside the gate-map producer family (set by
// useSpellMetamagicGates itself, rendered by both hosts' metamagic hosts).
const CORE_PENDING_KEYS = new Set(['metamagic', 'multiTarget']);

// Producers whose spell row never reaches the Spells-tab table, so the
// char-spells popup host legitimately renders no picker for them. An
// exemption is only honored while the key simultaneously passes the FULL
// CharActions-host chain test below — a gate can escape Spells-tab coverage
// only by proving a live renderer on the host its row actually casts from
// (this is what separates `aid` from a Wind Walk-style hole).
// aid: casting_time "1 Action" + heal_at_slot_level byte → getActionSpellNames
// (spellSectionUtils.js) routes the row into the Actions section and
// getExcludedSpellNames drops it from the CharSpells table; the gated cast
// entry is the CharActions ALLY_SELECTION_MODAL_SPECS "Cast Aid" picker.
const SPELLS_TAB_EXEMPT = {
  aid: 'Actions-section-only row — live on the CharActions host instead (enforced below)',
};

const SPELL_TAB_POPUP_SOURCES = {
  'CreatureTargetPopups.jsx': creatureTargetPopupsSrc,
  'TargetSpellPopups.jsx': targetSpellPopupsSrc,
  'SpellTargetPopups.jsx': spellTargetPopupsSrc,
};

describe('gate-picker host audit — every gate producer reaches a live renderer', () => {
  /** @type {Map<string, string[]>} spell name → pending keys it set under probe */
  let productions;
  /** @type {Set<string>} every pending key any gate sets */
  let producerKeys;
  /** @type {Map<string, string>} pending key → pendingToken (from pendingStates) */
  let tokenByKey;
  /** @type {Map<string, string>} pendingToken → pending key */
  let keyByToken;
  /** @type {Record<string, unknown>} rendered useSpellMetamagicFlow return */
  let flowShape;

  beforeAll(async () => {
    productions = await collectGateProductions();
    producerKeys = new Set([...productions.values()].flat());

    tokenByKey = new Map();
    keyByToken = new Map();
    for (const [token, key] of Object.entries(buildPendingStates((key) => key))) {
      tokenByKey.set(key, token);
      keyByToken.set(token, key);
    }

    const { result } = renderHook(() =>
      useSpellMetamagicFlow({
        playerStats: { name: 'TestSorcerer', class: { name: 'Sorcerer' }, level: 5 },
        campaignName: 'TestCampaign',
        onExecute: vi.fn(),
      })
    );
    flowShape = result.current;
  });

  it('probe integrity: every registered gate arms exactly one pending under the fixture', () => {
    // A gate that arms NOTHING under the permissive fixture either (a) needs
    // the probe fixture widened (e.g. a new target-eligibility screen) or
    // (b) is a refusal-only lane — in both cases the host audit below would
    // silently skip its key, so the probe itself must stay total.
    const offenders = [...productions.entries()]
      .filter(([, keys]) => keys.length !== 1)
      .map(([name, keys]) => `"${name}" armed ${JSON.stringify(keys)}`);
    expect(
      offenders,
      `gate producer probe must arm exactly one pending per gate: ${offenders.join('; ')}`
    ).toEqual([]);
  });

  it('pendingStates carries a getter for every gate producer key (and no producerless pendings)', () => {
    const missing = [...producerKeys].filter((key) => !tokenByKey.has(key));
    expect(
      missing,
      `gate producer keys with no buildPendingStates getter (the pending can never reach a host): ${missing.join(', ')}`
    ).toEqual([]);

    // The shieldOfFaith disposition (2026-11-30 host audit): a getter with no
    // producer is dead wiring — removed per the no-legacy policy. This pin
    // stops the family re-accumulating.
    const producerless = [...tokenByKey.keys()].filter((key) => !producerKeys.has(key) && !CORE_PENDING_KEYS.has(key));
    expect(
      producerless,
      `pendingStates getters with NO spellGates producer (dead pendings): ${producerless.join(', ')}`
    ).toEqual([]);
  });

  it('the flow composition hook re-exposes pending + runners for every producer key (index.js drop-layer)', () => {
    const failures = [];
    for (const key of producerKeys) {
      const token = tokenByKey.get(key);
      const pascal = token.slice('pending'.length);
      if (!(token in flowShape)) {
        failures.push(`${key} → ${token}: not returned by useSpellMetamagicFlow (index.js re-exposure dropped — hosts destructure undefined)`);
        continue;
      }
      for (const handler of HANDLER_ALIASES[pascal] || [`handle${pascal}Confirm`, `handle${pascal}Skip`]) {
        if (typeof flowShape[handler] !== 'function') {
          failures.push(`${key} → ${handler}: not a function on the flow return (dead confirm/skip runner)`);
        }
      }
    }
    expect(failures, `flow-layer wiring gaps:\n${failures.join('\n')}`).toEqual([]);
  });

  it('Spells-tab host: every producer key is destructured by CharSpells and guarded by a popup renderer', () => {
    const failures = [];
    for (const key of producerKeys) {
      if (SPELLS_TAB_EXEMPT[key]) continue;
      const token = tokenByKey.get(key);
      const pascal = token.slice('pending'.length);
      if (!new RegExp(`\\b${token}\\b`).test(charSpellsSrc)) {
        failures.push(`${key}: CharSpells.jsx never destructures/passes ${token} (pending never mounted)`);
        continue;
      }
      const renderer = Object.entries(SPELL_TAB_POPUP_SOURCES).find(([, src]) =>
        new RegExp(`\\b${token}\\b|\\bflow${pascal}\\b`).test(src));
      if (!renderer) {
        failures.push(`${key}: no renderer guard for ${token}/flow${pascal} in any char-spells popup file (silent-swallow face)`);
      }
      for (const handler of HANDLER_ALIASES[pascal] || []) {
        if (!new RegExp(`\\b${handler}\\b`).test(charSpellsSrc)) {
          failures.push(`${key}: CharSpells.jsx never wires ${handler} (renderer would mount an undefined runner)`);
        }
      }
    }
    expect(failures, `Spells-tab host gaps:\n${failures.join('\n')}`).toEqual([]);
  });

  it('CharActions host: every actionPending renderer it registers has a complete live chain', () => {
    // Dynamic supported set = every actionPending<Pascal> the popups file
    // reads (ALLY_SELECTION_MODAL_SPECS, TOUCH_TARGET_MODAL_SPECS and the
    // dedicated GreaterRestoration/MagicMissile hosts). Metamagic is the flow
    // core lane (pendingMetamagic via ActionMetamagicHost), not a gate
    // producer — documented exclusion.
    const pascales = new Set();
    for (const match of charActionSpellPopupsSrc.matchAll(/\bactionPending([A-Za-z]+)\b/g)) {
      pascales.add(match[1]);
    }
    pascales.delete('Metamagic');

    const failures = [];
    for (const pascal of pascales) {
      const token = `pending${pascal}`;
      const key = keyByToken.get(token);
      if (key === undefined) {
        failures.push(`actionPending${pascal}: no buildPendingStates getter for ${token}`);
        continue;
      }
      if (!producerKeys.has(key)) {
        failures.push(`actionPending${pascal}: ${token} has no spellGates producer (dead renderer — remove it or add the gate)`);
        continue;
      }
      if (!charActionsSrc.includes(`pending${pascal}: actionPending${pascal}`)) {
        failures.push(`${key}: CharActions.jsx never destructures pending${pascal} as actionPending${pascal}`);
      }
      if (!charActionsSrc.includes(`actionPending${pascal}={actionPending${pascal}}`)) {
        failures.push(`${key}: CharActions.jsx never passes actionPending${pascal} to CharActionSpellPopups`);
      }
      if (!(token in flowShape)) {
        failures.push(`${key}: ${token} not returned by useSpellMetamagicFlow (CharActions destructure is undefined)`);
      }
      for (const handler of HANDLER_ALIASES[pascal] || [`handle${pascal}Confirm`, `handle${pascal}Skip`]) {
        if (typeof flowShape[handler] !== 'function') {
          failures.push(`${key}: ${handler} not a function on the flow return`);
        }
      }
    }

    // The honoring half of SPELLS_TAB_EXEMPT: a key may skip Spells-tab
    // coverage ONLY by proving a registered renderer on this host — an
    // exemption without a renderer anywhere is the silent-swallow bug.
    for (const exemptKey of Object.keys(SPELLS_TAB_EXEMPT)) {
      const token = tokenByKey.get(exemptKey);
      const pascal = token ? token.slice('pending'.length) : null;
      if (!pascal || !pascales.has(pascal)) {
        failures.push(`Spells-tab exemption "${exemptKey}" (${SPELLS_TAB_EXEMPT[exemptKey]}) is NOT wired on the CharActions host — no host renders the pending, remove the gate or add a renderer`);
      }
    }
    expect(failures, `CharActions host chain gaps:\n${failures.join('\n')}`).toEqual([]);
  });

  it('the Wind Walk trio (regression pin for the filed bug) is live end-to-end', () => {
    // The exact dead key from bug-wind-walk-spells-tab-picker-never-renders:
    // producer gateWindWalk → pendingStates getter → flow return → CharSpells
    // destructure → LATE_CREATURE_POPUP_RENDERERS guard.
    expect(productions.get('wind walk')).toEqual(['windWalk']);
    expect(tokenByKey.get('windWalk')).toBe('pendingWindWalk');
    expect(flowShape).toHaveProperty('pendingWindWalk');
    expect(typeof flowShape.handleWindWalkConfirm).toBe('function');
    expect(typeof flowShape.handleWindWalkSkip).toBe('function');
    expect(charSpellsSrc).toMatch(/\bpendingWindWalk\b/);
    expect(creatureTargetPopupsSrc).toMatch(/\bh\.pendingWindWalk\b/);
    expect(charActionsSrc).toContain('pendingWindWalk: actionPendingWindWalk');
    expect(charActionSpellPopupsSrc).toMatch(/pending: 'actionPendingWindWalk'/);
  });
});
