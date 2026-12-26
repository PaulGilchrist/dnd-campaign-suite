// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-234 regression — spellPreparationService._ritualOnly CONSUME lane (2024 Barbarian
// Path of the Wild Heart: Nature Speaker / Animal Speaker unlimited slotless rituals).
// Reported bug (git 493a84d34, VERBATIM): "Commune with Nature consumed a slot and used
// Intelligence; added ritual-only free-cast path with Wisdom override" — pre-fix, the
// stamped rows fell to the base-payment ladder (slot charged, panel ability used).
//
// THE LANE IN ONE SENTENCE: a spell row stamped _ritualOnly by the producer authorizes a
// free cast on its stamp alone (NOT the spell name, NOT the disk ritual flag), pays
// NOTHING (the slot ladder is never consulted), writes NO counter (the feature text
// "but only as a Ritual" carries no uses limit — unlimited), and logs one exact
// ability_use row per cast naming the granting feature.
//
// LANE BOUNDARIES — siblings own these faces, cited not re-pinned here:
//   producer stamp bytes (casting_time:'Ritual' + _ritualOnly + _ritualFeature + Wisdom)
//     ........ spellCalc2024-wildheart-rituals.test.js
//   _telekineticMasterFreeCast twin of the SAME auth check (unstamped fall-through face)
//     ........ isFreeCastAuthorized.test.js gate #2
//   degenerate-sheet auth guard (panel-less stats -> false, no throw)
//     ........ uncovered.isFreeCastAuthorized.test.js 'degenerate sheet'
//   NR free-cast contrast lane (own counter writes + own log row; addEntry exact-of-1
//     kills the always-on ritual-log arm) ... uncovered.prepareSpellCast.test.js D2
//   slot payment ladder (parameterized pay/deny table) ... resource-flow.test.js
//   Ritual Adept (CLA-299) / Quick Ritual (FT-068) ... ritualAdept / quickRitual siblings
//   popup UI face ........................ SpellDetailPopup.ritualCast.test.jsx
//
// DISK EVIDENCE — fixture rows ARE disk rows; the loaders below drift-throw:
//   2024/classes.json 'Path of the Wild Heart': spell_casting_ability 'Wisdom';
//   major.spells = Speak with Animals lv1 / Beast Sense lv2 / Commune with Nature lv10;
//   features Nature Speaker lv10 + Animal Speaker lv3 ("...but only as a Ritual[s].
//   Wisdom is your spellcasting ability for it/them.") — no uses word anywhere = unlimited.
//   2024/spells.json: the three granted spells are ritual:true with '... or Ritual'
//   casting times (the producer rewrites casting_time to bare 'Ritual'); control row
//   Animal Friendship lv1 ritual:false. 5e rows are never used — the stamp producer is
//   spellCalc2024-only.
//
// MOCK CENSUS (exact-of-N): the service imports 9 modules — 6 mocked (every stateful/IO
//   one: useRuntimeState, combatData, concentrationService, storage, logService,
//   metamagicRules); 3 REAL and pure (castingTimeUtils, classFeatures, subraceSpellGrants
//   — no store/IO/clock access). The unit under test is never mocked. Stamped fixture
//   bytes mirror stampWildHeartRituals (spellCalc2024.js) field-for-field; the ONLY
//   authoring site is stampedRow() below.
//
// KILL MATRIX (function names — line numbers drift; "auth test" / "consume test" are
// the two cases below, in order):
//   delete/flip FREE_CAST_CHECKS #2 (_ritualOnly auth check) .... auth test fails both faces
//   authorize by spell name or by the disk ritual flag instead of the stamp
//     .......... auth test unstamped-Commune deny fails (Commune IS ritual:true on disk)
//   reorder the consumeSpellResource free branch after the base-slot ladder
//     .......... consume test slot-read/write silence fails
//   add any once-per-day counter to the ritual consume arm ... consume test write-silence fails
//   drop the _ritualFeature read / edit the note literal ...... consume test exact-log rows fail
//   always-on ritual log arm in consumeFreeCast ............... sibling D2 (addEntry exact-of-1)
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';
import spells2024 from '../../../../public/data/2024/spells.json';
import classes2024 from '../../../../public/data/2024/classes.json';

// ---------------------------------------------------------------------------
// Static mocks — exact-of-6 IO imports of spellPreparationService (header census).
// The useRuntimeState factory mirrors the service's import surface exactly
// (getRuntimeValue, setRuntimeValue, claimOncePerRoundLatch — the last is never
// reached by this lane, but an incomplete factory would surface as a confusing
// "not a function" TypeError the moment a future case touches it).
// ---------------------------------------------------------------------------

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn(() => undefined);
  const claimOncePerRoundLatch = vi.fn();
  return { setRuntimeValue, getRuntimeValue, claimOncePerRoundLatch };
});

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  addConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

// ---------------------------------------------------------------------------
// Imports after mocks
// ---------------------------------------------------------------------------

import { isFreeCastAuthorized, prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

// ---------------------------------------------------------------------------
// Disk loaders — drift-throw, fabrication-ban. Fixture rows ARE disk rows.
// ---------------------------------------------------------------------------

const CAMPAIGN = 'test-campaign';
const CASTER = 'DraconicDragon';

function diskSpell(name, { level, castingTime, ritual, concentration }) {
  const row = spells2024.find(s => s.name === name);
  if (!row) throw new Error(`disk drift: '${name}' absent from public/data/2024/spells.json`);
  if (row.level !== level || row.casting_time !== castingTime || row.ritual !== ritual || row.concentration !== concentration) {
    throw new Error(`disk drift on '${name}': ${JSON.stringify({ level: row.level, casting_time: row.casting_time, ritual: row.ritual, concentration: row.concentration })}`);
  }
  return row;
}

const COMMUNE = diskSpell('Commune with Nature', { level: 5, castingTime: '1 minute or Ritual', ritual: true, concentration: false });
const BEAST_SENSE = diskSpell('Beast Sense', { level: 2, castingTime: 'Action or Ritual', ritual: true, concentration: true });
const SPEAK_ANIMALS = diskSpell('Speak with Animals', { level: 1, castingTime: 'Action or Ritual', ritual: true, concentration: false });
const ANIMAL_FRIENDSHIP = diskSpell('Animal Friendship', { level: 1, castingTime: 'Action', ritual: false, concentration: false });

const DISK_BARBARIAN = classes2024.find(c => c.name === 'Barbarian');
if (!DISK_BARBARIAN) throw new Error('disk drift: Barbarian absent from public/data/2024/classes.json');
const WILD_HEART = DISK_BARBARIAN.majors.find(m => m.name === 'Path of the Wild Heart');
if (!WILD_HEART) throw new Error('disk drift: Path of the Wild Heart absent from public/data/2024/classes.json');
if (WILD_HEART.spell_casting_ability !== 'Wisdom') throw new Error(`disk drift: major spell_casting_ability ${JSON.stringify(WILD_HEART.spell_casting_ability)}`);
const wildHeartFeature = name => WILD_HEART.features.find(f => f.name === name);
const NATURE_SPEAKER = wildHeartFeature('Nature Speaker');
const ANIMAL_SPEAKER = wildHeartFeature('Animal Speaker');
if (!NATURE_SPEAKER || NATURE_SPEAKER.level !== 10 || NATURE_SPEAKER.description !== 'You can cast the Commune with Nature spell but only as a Ritual. Wisdom is your spellcasting ability for it.') {
  throw new Error('disk drift on Nature Speaker row');
}
if (!ANIMAL_SPEAKER || ANIMAL_SPEAKER.level !== 3 || ANIMAL_SPEAKER.description !== 'You can cast the Beast Sense and Speak with Animals spells but only as Rituals. Wisdom is your spellcasting ability for them.') {
  throw new Error('disk drift on Animal Speaker row');
}
// major.spells census: exactly the 3 granted rows, matching the producer stamp map.
if (JSON.stringify(WILD_HEART.spells) !== JSON.stringify([{ name: 'Speak with Animals', level: 1 }, { name: 'Beast Sense', level: 2 }, { name: 'Commune with Nature', level: 10 }])) {
  throw new Error('disk drift on major.spells census');
}

// SERVICE_NOTE (chokepoint): the ONLY authoring site of stamped fixture bytes in this
// file; mirrors stampWildHeartRituals output (spellCalc2024.js) field-for-field.
const RITUAL_FEATURE_BY_SPELL = {
  'Commune with Nature': 'Nature Speaker',
  'Beast Sense': 'Animal Speaker',
  'Speak with Animals': 'Animal Speaker',
};
function stampedRow(base) {
  return { ...base, casting_time: 'Ritual', _ritualOnly: true, _ritualFeature: RITUAL_FEATURE_BY_SPELL[base.name], spellCastingAbility: WILD_HEART.spell_casting_ability };
}

// lv13 Barbarian; panel spellCastingAbility 'Intelligence' reproduces the reported-bug
// caster (git 493a84d34 "used Intelligence") — stamped rows carry Wisdom per disk, and
// the free-cast lane never reads the panel. No spell_slots_* keys in stats: the 2024
// Wild Heart slotless face; the RUNTIME LEDGER (mocked store) owns availability per test.
function makeWildHeartStats({ stamped = true } = {}) {
  return {
    name: CASTER,
    level: 13,
    class: { name: 'Barbarian' },
    spellAbilities: {
      spellCastingAbility: 'Intelligence',
      spells: [stamped ? stampedRow(COMMUNE) : { ...COMMUNE },
        stamped ? stampedRow(BEAST_SENSE) : { ...BEAST_SENSE },
        stamped ? stampedRow(SPEAK_ANIMALS) : { ...SPEAK_ANIMALS },
        { ...ANIMAL_FRIENDSHIP }],
    },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
  };
}

const slotReads = () => getRuntimeValue.mock.calls.filter(([, key]) => /^spell_slots_level_/.test(String(key)));

describe('spellPreparationService — CLA-234 _ritualOnly consume lane (Wild Heart unlimited slotless rituals)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockImplementation(() => undefined);
  });

  it('authorization: all three stamped rows authorize on a slotless caster and are repeat-stable; the UNSTAMPED same spell denies — the stamp, not the spell name or the disk ritual flag, is the grant; read-only (zero writes, zero logs)', () => {
    const stats = makeWildHeartStats();
    expect(isFreeCastAuthorized(CASTER, 'Commune with Nature', 5, stats, CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Beast Sense', 2, stats, CAMPAIGN)).toBe(true);
    expect(isFreeCastAuthorized(CASTER, 'Speak with Animals', 1, stats, CAMPAIGN)).toBe(true);
    // authorization is PURE — repeat is identical (unlimited has nothing to exhaust)
    expect(isFreeCastAuthorized(CASTER, 'Commune with Nature', 5, stats, CAMPAIGN)).toBe(true);
    // the grant is the STAMP, not the name: Commune with Nature is ritual:true on disk,
    // so a name-based or ritual-flag-based "grant" would pass the faces above and fail here
    const unstamped = makeWildHeartStats({ stamped: false });
    expect(isFreeCastAuthorized(CASTER, 'Commune with Nature', 5, unstamped, CAMPAIGN)).toBe(false);
    // a spell outside the grant map denies
    expect(isFreeCastAuthorized(CASTER, 'Animal Friendship', 1, stats, CAMPAIGN)).toBe(false);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('consume: casting TWICE with a slot available in the ledger stays FREE and TOTAL-write-silent (zero slot reads, zero runtime writes) with two exact Speaker logs in cast order — unlimited, slotless, inputs untouched', async () => {
    const stats = makeWildHeartStats();
    const commune = stats.spellAbilities.spells[0];
    const beast = stats.spellAbilities.spells[1];
    const before = cloneDeep({ commune, beast, stats });
    // ledger says a lv5 slot IS available — the pre-fix bug ate it (git 493a84d34)
    getRuntimeValue.mockImplementation((...args) => (args[1] === 'spell_slots_level_5' ? 1 : undefined));

    expect(isFreeCastAuthorized(CASTER, 'Commune with Nature', 5, stats, CAMPAIGN)).toBe(true);
    const r1 = await prepareSpellCast(commune, {}, { playerName: CASTER, playerStats: stats, campaignName: CAMPAIGN, isUpcast: false, freeCastAuthorized: true });
    expect(isFreeCastAuthorized(CASTER, 'Beast Sense', 2, stats, CAMPAIGN)).toBe(true);
    const r2 = await prepareSpellCast(beast, {}, { playerName: CASTER, playerStats: stats, campaignName: CAMPAIGN, isUpcast: false, freeCastAuthorized: true });

    expect(r1.freeCastUsed).toBe(true);
    expect(r1.slotConsumed).toBe(false);
    expect(r2.freeCastUsed).toBe(true);
    expect(r2.slotConsumed).toBe(false);
    // exact result/metaCtx key-sets — no ritualCastUsed (Ritual Adept lane), no quickRitualUsed (Quick Ritual lane)
    expect(Object.keys(r1.metaCtx).sort()).toStrictEqual(['freeCastUsed', 'oldConcentrationSpell', 'shouldSetConcentration', 'slotConsumed']);
    expect(r1.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, freeCastUsed: true, slotConsumed: false });
    // payment ladder NEVER consulted, not merely declined
    expect(slotReads()).toHaveLength(0);
    // UNLIMITED RAW -> TOTAL ledger silence across both casts
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // one ritual log per cast, in cast order, per feature byte
    expect(addEntry.mock.calls).toHaveLength(2);
    expect(addEntry.mock.calls.map(c => c[0])).toStrictEqual([CAMPAIGN, CAMPAIGN]);
    expect(addEntry.mock.calls[0][1]).toStrictEqual({ type: 'ability_use', characterName: CASTER, abilityName: 'Nature Speaker', spellName: 'Commune with Nature', note: 'Cast Commune with Nature as a Ritual — no spell slot consumed.', timestamp: expect.any(Number) });
    expect(addEntry.mock.calls[1][1]).toStrictEqual({ type: 'ability_use', characterName: CASTER, abilityName: 'Animal Speaker', spellName: 'Beast Sense', note: 'Cast Beast Sense as a Ritual — no spell slot consumed.', timestamp: expect.any(Number) });
    // purity: inputs untouched; modifiedSpell is an exact stamped copy (no fabricated keys)
    expect({ commune, beast, stats }).toStrictEqual(before);
    expect(r1.modifiedSpell).toStrictEqual(commune);
  });
});
