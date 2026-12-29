// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 23:34:44
// 2026-12-24 audit+trim pass (consolidations, no coverage loss):
//  (1) four per-class disk-proficiency getClass pins → one it.each;
//  (2) two order-grant tests → one it.each, negative legs upgraded to REAL
//      wrong-order values (Thaumaturge/Magician, cf. spellCalc2024.js:627/631);
//  (3) getMartialArtsDie refusal faces (5 + the fractional face) → one 6-face
//      test with the per-call count + message pin;
//  (4) ~20 scattered 'missing class_levels/class' default tests → one
//      defensive-defaults table (getMonkFeatures stays separate: its refusal
//      logs loudly and needs its own spy);
//  (5) Sorcerer sorcery_points + metamagic ladders → one FULL-SHAPE it.each
//      (stronger: every row now pins maxInnateSorcery/creatingSpellSlotCosts);
//  (6) Moon negative legs (raw subclass shape / other major) merged — same
//      false branch of the isMoonDruid gate;
//  (7) major-merge present/null legs merged — both arms of the `if (major)`;
//  (8) getRogueFeatures expertise pair merged (passthrough + [] default);
//  (9) REMOVED the disk-wide short-abbreviation scan: it asserted the SHAPE
//      of classes.json, not module behavior (the converter maps short names
//      when present and keeps originals when not — both shapes are handled);
//  (10) FIXED the getRogueSneakAttack positional-index quirk test, which was
//      NON-discriminating: at level 5 with a level-9 row at index 0, BOTH a
//      positional and a find-by-level impl return {0,6}. The fixture is now
//      level 1, which actually separates the two impls.
//
// Lane: 2024 classRules (this file) — closes the dual-ruleset pair with
// classRules.test.js (5e lane). Owns public/data/2024/classes.json
// (separate disk; dataLoader.getDataPath() routes rules==='2024' here, so
// no cross-lane pin reuse — 5e names/values from the 5e lane are deliberately
// NOT copied: Moon formula pins, Archdruid Infinity, Arcane Ward max are 5e-only).
//
// Cross-file ownership (checked 2026-12-24 before trimming):
//  - rules-proficiencies.implementsOfMercy.test.js explicitly names THIS file
//    as the owner of the lv3 major-feature merge lane.
//  - attackCalc2024.cla225-martial-arts-gate.test.js owns the CONSUMER-side
//    die-refusal guard (attackCalc2024 validates before building expressions);
//    this file owns the service-level getter contract (null + loud log).
//
// Pair closure (handoff from the 5e lane):
//  - 2024 capstone is FINITE: disk Druid L20 wild_shape:4 (no Archdruid
//    Infinity) — pinned verbatim below.
//  - Moon name-mismatch flag does NOT recur: disk majors here are named
//    'Circle of the Moon' verbatim, matching the source formula's key.
//  - No reciprocal rules!=='2024' guards exist in this module — routing is
//    external (rulesFactory.js:33 / rules-core.js:27 `use2024 ? classRules2024
//    : classRules`, classFeatures.js FEATURE_GETTERS dispatch). Pinned honestly
//    as absent.
//
// Production liveness (re-verified 2026-11-27 against current source bytes):
//  - getClass            → rulesFactory.getPlayerStats (rules-core injects the
//                         2024 module; cr.getClass call site is ruleset-agnostic)
//  - getFeatures         → rules/rules-actions.js:55 (via injected classRules)
//  - getMartialArtsDie   → rules/core/attackCalc2024.js:663 (Flurry of Blows dice)
//  - getUnarmoredMovementIncrease → charSummaryCalc.js:75 (sheet)
//  - get*Features (x10)  → classFeatures.js getClassFeatures FEATURE_GETTERS
//                         dispatch → CharClassFeatures.jsx, trackedResources,
//                         automation
//  - getRogueSneakAttack / getDruid* delegators → rulesFactory wrappers (live;
//                         consumers incl. encounter/MonsterCardModal.jsx)
//
// Anti-pattern audit results (canned-vs-disk, 5e-lane block standard):
//  - FIXED canned rows: every { level: N, <field>: X } synthetic progression row
//    in the old file was fabricated and several contradicted disk (e.g. claimed
//    martial_arts_die 6 at L5, disk is 8; sorcery/class channel_divinity 3 at
//    Cleric L5, disk is 2; 'psi' energy type, disk shape is energy_die_type/num).
//    All progression pins below are verbatim /data/2024/classes.json.
//  - FLAG-A (skill path dead vs disk): source reads skill_proficiencies ||
//    skill_proficiencies_choices, but disk uses skill_proficiency_choices for
//    Barbarian/Druid (matches neither field) and every disk string starts with
//    'Choose' (skipped). No disk class ever yields a 'Skill: ' proficiency.
//  - FLAG-B: featureCategories.js getCategories('2024').featuresToIgnore is
//    never consulted by the service-layer addFeatures/categorize path —
//    ignored names ('Fighting Style', 'Extra Attack', 'Druid Subclass'…) still
//    land in specialActions. (UI components — CharActions/CharBonusActions/
//    CharReactions/CharSpecialActions/CharCharacterAdvancement — filter them at
//    RENDER time; the service surface returned here intentionally keeps them.)
//    Pinned as quirk.
//  - FLAG-C (fixpass#935, owner ruling 2026-12-21 THEME 1.3 — FLIPPED):
//    getMartialArtsDie's d4 default was unreachable via disk (2024 Monk rows
//    all carry martial_arts_die and start at d6) AND was never rules-true —
//    the default is DELETED: validate-first refusal (null + loud console.error)
//    on an absent level row or an absent/corrupt die (B1-2 family shape).
//  - FLAG-D: hardcoded, no disk column: Sorcerer metamagic ladder and
//    maxInnateSorcery:2, Paladin auraRange:null, Cleric destroyUndeadCR:null,
//    Bard songOfRestDie:null / subclassMagicalSecrets:0, Warlock arcanum
//    formula (cross-checked honest: disk 'Mystic Arcanum' feature rows appear
//    at exactly L11/13/15/17, matching the >10 / >=11/13/15/17 formula).
//  - Quirks pinned: getRogueSneakAttack/getEldritchInvocations/getCleric-
//    PaladinSorcererBardFeatures use positional [level-1] indexing (not
//    find-by-level); getClass drops the runtime subclass customProp on the
//    resolved major (disk clone wins).
//
// Ladder-trim policy (2026-11-27 audit): it.each levels are kept only where the
// level is discriminating (a bump boundary, a both-sides pair, a plateau cap
// that kills an off-by-one, or the level-1 zero leg). Repeated values on the
// same branch were cut. 2026-12-24 additions: same-branch redundancy is also
// cut inside formulas (Moon [20,6] — same floor branch as [17,5]) and the
// defensive-default faces live in ONE table instead of per-getter blocks.

import { describe, it, expect, vi } from 'vitest';
import classRules from './classRules2024.js';
import classes2024 from '../../../public/data/2024/classes.json';

const diskClass = (name) => classes2024.find((c) => c.name === name);
const diskLevels = (name) => diskClass(name).class_levels;
const namesIn = (categorized) => [
  ...categorized.actions,
  ...categorized.bonusActions,
  ...categorized.reactions,
  ...categorized.specialActions,
  ...categorized.characterAdvancement,
].map((f) => f.name);

describe('classRules2024 (2024)', () => {
  describe('getClass', () => {
    it('merges disk Wizard verbatim: long saving names kept, major null, majors deleted', () => {
      // disk Wizard saving_throw_proficiencies are already long names;
      // utils.getAbilityLongName('Intelligence') → undefined → original kept.
      const result = classRules.getClass(classes2024, { class: { name: 'Wizard' } });
      expect(result.name).toBe('Wizard');
      expect(result.saving_throw_proficiencies).toEqual(['Intelligence', 'Wisdom']);
      expect(result.major).toBeNull();
      expect(result.majors).toBeUndefined();
      expect(result.class_levels).toHaveLength(20);
    });

    it('converts short names merged in from playerSummary (synthetic wizard-path input)', () => {
      const result = classRules.getClass(classes2024, { class: { name: 'Wizard', saving_throw_proficiencies: ['INT', 'WIS'] } });
      expect(result.saving_throw_proficiencies).toEqual(['Intelligence', 'Wisdom']);
    });

    it.each([
      ['Fighter', ['Simple Weapons', 'Martial Weapons', 'Light Armor', 'Medium Armor', 'Heavy Armor', 'Shields']],
      ['Rogue', ['Simple Weapons', 'Finesse Martial Weapons', 'Light Martial Weapons', 'Light Armor', "Thieves' Tools"]],
      // Monk: armor_training 'None' skipped + Choose-prefixed tools skipped
      ['Monk', ['Simple Weapons', 'Light Martial Weapons']],
      // Druid: 'Light armor and Shields' yields both; Herbalism Kit kept;
      // skill_proficiency_choices (field name mismatch, FLAG-A) ignored
      ['Druid', ['Simple Weapons', 'Light Armor', 'Shields', 'Herbalism Kit']],
    ])('maps disk %s weapon/armor/tool strings verbatim (exact list)', (name, expected) => {
      const result = classRules.getClass(classes2024, { class: { name } });
      expect(result.proficiencies).toEqual(expected);
    });

    it('FLAG-A: no disk class ever emits a Skill: proficiency (all strings Choose-prefixed or field-name mismatch)', () => {
      // Barbarian/Druid store skill_proficiency_choices (matches neither field
      // the module reads); all other disk skill strings start with 'Choose'.
      for (const c of classes2024) {
        const result = classRules.getClass(classes2024, { class: { name: c.name } });
        expect(result.proficiencies.filter((p) => p.startsWith('Skill: '))).toEqual([]);
      }
    });

    it('parses non-Choose skill string and strips " or " inside the last token (synthetic path, quirk)', () => {
      // Synthetic input: no disk string reaches this parser (see FLAG-A).
      // Quirk kept honest: ' or ' is removed (first occurrence only), not
      // split — 'PersuasionReligion'. Full-shape: base Cleric disk profs lead.
      const result = classRules.getClass(classes2024, { class: { name: 'Cleric', skill_proficiencies: 'History, Insight, Medicine, Persuasion or Religion' } });
      expect(result.proficiencies).toEqual([
        'Simple Weapons', 'Light Armor', 'Medium Armor', 'Shields',
        'Skill: History', 'Skill: Insight', 'Skill: Medicine', 'Skill: PersuasionReligion',
      ]);
    });

    it.each([
      ['Cleric', 'divineOrder', 'Protector', ['Martial Weapons', 'Heavy Armor'], 'Thaumaturge'],
      ['Druid', 'primalOrder', 'Warden', ['Martial Weapons', 'Medium Armor'], 'Magician'],
    ])('adds exactly the %s order grants; a REAL wrong-order value adds nothing', (name, orderKey, order, grants, wrongOrder) => {
      const base = classRules.getClass(classes2024, { class: { name } });
      const withOrder = classRules.getClass(classes2024, { class: { name, [orderKey]: order } });
      expect(withOrder.proficiencies).toEqual([...base.proficiencies, ...grants]);
      // negative leg: a real sibling order value (not the granting one) adds nothing
      const wrong = classRules.getClass(classes2024, { class: { name, [orderKey]: wrongOrder } });
      expect(wrong.proficiencies).toEqual(base.proficiencies);
    });

    it('resolves persisted subclass.name against disk majors as a disk clone (Cleric short-ish + Druid 2024 long name; runtime customProp never rides the resolved major — quirk)', () => {
      const lifeDomain = diskClass('Cleric').majors.find((m) => m.name === 'Life Domain');
      const result = classRules.getClass(classes2024, { class: { name: 'Cleric', subclass: { name: 'Life Domain', customProp: 'x' } } });
      expect(result.major).toEqual(lifeDomain); // verbatim disk clone: Disciple of Life, Preserve Life, Blessed Healer, Supreme Healing
      expect(result.major.customProp).toBeUndefined();
      expect(result.majors).toBeUndefined();

      // 2024 disk long name resolves verbatim (no 5e short-name table)
      const land = diskClass('Druid').majors.find((m) => m.name === 'Circle of the Land');
      const druid = classRules.getClass(classes2024, { class: { name: 'Druid', subclass: { name: 'Circle of the Land' } } });
      expect(druid.major).toEqual(land);
    });

    it('creates empty-features major when not found in disk majors', () => {
      const result = classRules.getClass(classes2024, { class: { name: 'Cleric', subclass: { name: 'Nonexistent Domain' } } });
      expect(result.major).toEqual({ name: 'Nonexistent Domain', features: [] });
    });

    it('warns and returns default class_levels when class not found (incl. empty allClasses)', () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(classRules.getClass(classes2024, { class: { name: 'Artificer' } })).toEqual({ class_levels: [] });
      expect(classRules.getClass([], { class: { name: 'Wizard' } })).toEqual({ class_levels: [] });
      expect(consoleWarnSpy).toHaveBeenCalledWith('Could not find class: Artificer');
      consoleWarnSpy.mockRestore();
    });

    it('preserves disk class_levels when playerSummary.class carries its own (source restore-on-merge)', () => {
      const result = classRules.getClass(classes2024, { class: { name: 'Fighter', class_levels: [{ level: 99 }] } });
      expect(result.class_levels).toHaveLength(20);
      expect(result.class_levels[0].level).toBe(1);
    });

    it('throws TypeError when playerSummary.class is null', () => {
      expect(() => classRules.getClass(classes2024, { class: null })).toThrow(TypeError);
    });
  });

  describe('getDruidMaxWildShapeChallengeRating', () => {
    // disk Druid beast_max_cr verbatim (non-Moon path). Kept levels are the
    // L1 zero leg + each bump step (2→0.25, 4→0.5, 8→1 cap entry).
    it.each([
      [1, 0],
      [2, 0.25],
      [4, 0.5],
      [8, 1],
    ])('reads disk beast_max_cr verbatim at level %i', (level, expected) => {
      const playerStats = { class: { name: 'Druid', class_levels: diskLevels('Druid') }, level };
      expect(classRules.getDruidMaxWildShapeChallengeRating(playerStats)).toBe(expected);
    });

    // Moon formula (source: >1 → 1; >5 → floor(level/3)), disk name verbatim.
    // L1 proves the >1 gate stays closed; L2/L6 prove disk is overridden;
    // L17 pins the floor ladder (17/3 = 5.67 → 5 — round/ceil would give 6).
    // (L20 was cut 2026-12-24: same floor branch as L17, adds nothing.)
    it.each([
      [1, 0],   // no override at L1 (disk value 0)
      [2, 1],   // disk 0.25 overridden
      [6, 2],   // disk 1 overridden by floor(6/3)
      [17, 5],
    ])('applies Moon formula over disk at level %i', (level, expected) => {
      const playerStats = {
        class: { name: 'Druid', major: { name: 'Circle of the Moon' }, class_levels: diskLevels('Druid') },
        level,
      };
      expect(classRules.getDruidMaxWildShapeChallengeRating(playerStats)).toBe(expected);
    });

    it('Moon boost requires the RESOLVED major named Circle of the Moon — raw subclass shape or a different major fall back to disk CR', () => {
      // raw persisted subclass never rides the boost channel (resolved
      // class.major is the only channel) — L8 disk CR is 1
      const rawSubclass = { class: { name: 'Druid', subclass: { name: 'Circle of the Moon' }, class_levels: diskLevels('Druid') }, level: 8 };
      expect(classRules.getDruidMaxWildShapeChallengeRating(rawSubclass)).toBe(1);
      // a different resolved major grants nothing
      const stars = { class: { name: 'Druid', major: { name: 'Circle of the Stars' }, class_levels: diskLevels('Druid') }, level: 8 };
      expect(classRules.getDruidMaxWildShapeChallengeRating(stars)).toBe(1);
    });

    it('corrupt row (no beast_max_cr on the level row) → loud console.error + honest zero; a corrupt MOON row still logs but the level-keyed book formula overrides', () => {
      // fixpass#18 family twin shape paired pin: the 2024 disk authors
      // beast_max_cr on EVERY Druid row (20/20, explicit 0 at lv1), so an
      // absent face is a corrupt row — loud console.error + honest zero.
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const corrupt = { class: { name: 'Druid', class_levels: [{ level: 3 }] }, level: 3 };
        expect(classRules.getDruidMaxWildShapeChallengeRating(corrupt)).toBe(0);
        // continuation shape: the Moon override is a BOOK formula keyed on
        // level (not on the field) — a corrupt Moon row logs AND gets floor(6/3)
        const corruptMoon = { class: { name: 'Druid', major: { name: 'Circle of the Moon' }, class_levels: [{ level: 6 }] }, level: 6 };
        expect(classRules.getDruidMaxWildShapeChallengeRating(corruptMoon)).toBe(2);
        expect(errSpy).toHaveBeenCalledTimes(2);
        expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getDruidMaxWildShapeChallengeRating: refusing to fabricate');
        expect(errSpy.mock.calls[1][0]).toContain('[classRules2024] getDruidMaxWildShapeChallengeRating: refusing to fabricate');
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  describe('getDruidWildShapeUses', () => {
    // disk wild_shape verbatim — pair-closure pin: L17 row reaches the FINITE
    // max 4 (no Archdruid Infinity, unlike the 5e lane).
    it.each([
      [1, 0],
      [2, 2],
      [6, 3],
      [17, 4],
    ])('reads disk wild_shape verbatim at level %i', (level, expected) => {
      const playerStats = { class: { name: 'Druid', class_levels: diskLevels('Druid') }, level };
      expect(classRules.getDruidWildShapeUses(playerStats)).toBe(expected);
    });

    it('corrupt row (no wild_shape on the level row) → loud console.error + honest zero', () => {
      // fixpass#18 family twin shape paired pin: the 2024 disk authors
      // wild_shape on EVERY Druid row (20/20, explicit 0 at lv1), so an absent
      // face is a corrupt row — loud console.error + honest zero.
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const playerStats = { class: { name: 'Druid', class_levels: [{ level: 2 }] }, level: 2 };
        expect(classRules.getDruidWildShapeUses(playerStats)).toBe(0);
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getDruidWildShapeUses: refusing to fabricate');
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  describe('getDruidBeastKnownForms', () => {
    it.each([
      [1, 0],
      [2, 4],
      [4, 6],
      [8, 8],
    ])('reads disk beast_known_forms verbatim at level %i', (level, expected) => {
      const playerStats = { class: { name: 'Druid', class_levels: diskLevels('Druid') }, level };
      expect(classRules.getDruidBeastKnownForms(playerStats)).toBe(expected);
    });

    it('corrupt row (no beast_known_forms on the level row) → loud console.error + honest zero', () => {
      // fixpass#18 family twin shape paired pin: the 2024 disk authors
      // beast_known_forms on EVERY Druid row (20/20, explicit 0 at lv1), so an
      // absent face is a corrupt row — loud console.error + honest zero.
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const playerStats = { class: { name: 'Druid', class_levels: [{ level: 4 }] }, level: 4 };
        expect(classRules.getDruidBeastKnownForms(playerStats)).toBe(0);
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getDruidBeastKnownForms: refusing to fabricate');
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  describe('getDruidBeastFlySpeed', () => {
    // disk beast_fly_speed Yes/No verbatim; L7/L8 is the boundary.
    it.each([
      [7, false],
      [8, true],
    ])('reads disk beast_fly_speed verbatim at level %i', (level, expected) => {
      const playerStats = { class: { name: 'Druid', class_levels: diskLevels('Druid') }, level };
      expect(classRules.getDruidBeastFlySpeed(playerStats)).toBe(expected);
    });
  });

  describe('getFeatures', () => {
    it('categorizes disk Fighter L1-L2 by casting time (FLAG-B: featuresToIgnore names still surface in specialActions)', () => {
      const playerStats = { class: { name: 'Fighter', class_levels: diskLevels('Fighter') }, level: 2 };
      const result = classRules.getFeatures(playerStats);
      expect(result.actions.map((f) => f.name)).toEqual(['Action Surge']);
      expect(result.bonusActions.map((f) => f.name)).toEqual(['Second Wind']);
      expect(result.reactions).toEqual([]);
      // 'Fighting Style'/'Weapon Mastery' are in getCategories('2024').featuresToIgnore,
      // which the service-layer categorizer never consults (UI filters at render).
      expect(result.specialActions.map((f) => f.name)).toEqual(['Tactical Mind', 'Fighting Style', 'Weapon Mastery']);
      expect(result.characterAdvancement).toEqual([]);
    });

    it('filters out level rows beyond the player level (Fighter L1 excludes Action Surge)', () => {
      const playerStats = { class: { name: 'Fighter', class_levels: diskLevels('Fighter') }, level: 1 };
      const names = namesIn(classRules.getFeatures(playerStats));
      expect(names).toContain('Second Wind');
      expect(names).not.toContain('Action Surge');
    });

    it('replaces base bonus-action monk features with Heightened versions at level 10, not at 9', () => {
      const statsAt = (level) => ({ class: { name: 'Monk', class_levels: diskLevels('Monk') }, level });
      const l10 = classRules.getFeatures(statsAt(10));
      expect(l10.bonusActions.map((f) => f.name)).toEqual([
        'Heightened Flurry of Blows', 'Heightened Patient Defense', 'Heightened Step of the Wind',
      ]);
      expect(namesIn(l10)).not.toContain('Flurry of Blows');
      // disk L5 Extra Attack has no casting_time and featuresToIgnore is inert (FLAG-B)
      expect(l10.specialActions.map((f) => f.name)).toContain('Extra Attack');

      const l9 = classRules.getFeatures(statsAt(9));
      expect(l9.bonusActions.map((f) => f.name)).toEqual(['Flurry of Blows', 'Patient Defense', 'Step of the Wind']);
      expect(namesIn(l9)).not.toContain('Heightened Flurry of Blows');
    });

    it('replaces Deflect Attacks with Deflect Energy at level 13, not at 12 (reactions from disk)', () => {
      const statsAt = (level) => ({ class: { name: 'Monk', class_levels: diskLevels('Monk') }, level });
      // disk also carries L3 Slow Fall (1 reaction) in both windows — verbatim.
      const l13 = classRules.getFeatures(statsAt(13));
      expect(l13.reactions.map((f) => f.name)).toEqual(['Deflect Energy', 'Slow Fall']);
      expect(namesIn(l13)).not.toContain('Deflect Attacks');

      const l12 = classRules.getFeatures(statsAt(12));
      // addFeatures walks levels high→low: L3 Slow Fall precedes L2 Deflect Attacks.
      expect(l12.reactions.map((f) => f.name)).toEqual(['Slow Fall', 'Deflect Attacks']);
    });

    it('merges disk Circle of the Moon major features filtered by feature.level (level 3); skips them entirely when major is null', () => {
      const withMajor = classRules.getFeatures({
        class: { name: 'Druid', class_levels: diskLevels('Druid'), major: diskClass('Druid').majors.find((m) => m.name === 'Circle of the Moon') },
        level: 3,
      });
      expect(withMajor.bonusActions.map((f) => f.name)).toContain('Wild Shape'); // disk Druid L2
      expect(withMajor.specialActions.map((f) => f.name)).toContain('Circle Forms'); // major @3
      expect(withMajor.specialActions.map((f) => f.name)).toContain('Circle of the Moon Spells'); // major @3
      expect(namesIn(withMajor)).not.toContain('Improved Circle Forms'); // major @6
      expect(namesIn(withMajor)).not.toContain('Lunar Form'); // major @14

      // null-major arm: base features still land, no major features
      const nullMajor = classRules.getFeatures({ class: { name: 'Druid', class_levels: diskLevels('Druid'), major: null }, level: 3 });
      expect(namesIn(nullMajor)).toContain('Wild Shape');
      expect(namesIn(nullMajor)).not.toContain('Circle Forms');
    });

    it('returns empty categories when class_levels is empty', () => {
      const result = classRules.getFeatures({ class: { class_levels: [] }, level: 1 });
      expect(result).toEqual({ actions: [], bonusActions: [], reactions: [], specialActions: [], characterAdvancement: [] });
    });

    it('throws TypeError when playerStats has no class property', () => {
      expect(() => classRules.getFeatures({ level: 1 })).toThrow(TypeError);
    });
  });

  describe('class-specific getters', () => {
    describe('getSecondWind', () => {
      // disk Fighter second_wind verbatim; L3/L4 boundary (2→3), L10 bump to 4.
      it.each([
        [3, 2],
        [4, 3],
        [10, 4],
      ])('reads disk second_wind verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Fighter', class_levels: diskLevels('Fighter') }, level };
        expect(classRules.getSecondWind(playerStats)).toBe(expected);
      });

      it('corrupt row (no second_wind on the level row) → loud console.error + honest zero', () => {
        // fixpass#18 family twin shape paired pin: the 2024 disk authors
        // second_wind on EVERY Fighter row (20/20, starting at 2 — never 0),
        // so an absent face is a corrupt row — loud console.error + honest zero.
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const playerStats = { class: { name: 'Fighter', class_levels: [{ level: 5 }] }, level: 5 };
          expect(classRules.getSecondWind(playerStats)).toBe(0);
          expect(errSpy).toHaveBeenCalledTimes(1);
          expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getSecondWind: refusing to fabricate');
        } finally {
          errSpy.mockRestore();
        }
      });
    });

    describe('getWeaponMastery', () => {
      // disk Fighter weapon_mastery verbatim (bumps at L4, L10, L16)
      it.each([
        [1, 3],
        [4, 4],
        [10, 5],
        [16, 6],
      ])('reads disk weapon_mastery verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Fighter', class_levels: diskLevels('Fighter') }, level };
        expect(classRules.getWeaponMastery(playerStats)).toBe(expected);
      });

      it('corrupt row (no weapon_mastery on the level row) → loud console.error + honest zero', () => {
        // fixpass#18 family twin shape paired pin: the 2024 disk authors
        // weapon_mastery on EVERY Fighter row (20/20, starting at 3 — never 0),
        // so an absent face is a corrupt row — loud console.error + honest zero.
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const playerStats = { class: { name: 'Fighter', class_levels: [{ level: 5 }] }, level: 5 };
          expect(classRules.getWeaponMastery(playerStats)).toBe(0);
          expect(errSpy).toHaveBeenCalledTimes(1);
          expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getWeaponMastery: refusing to fabricate');
        } finally {
          errSpy.mockRestore();
        }
      });
    });

    describe('getMartialArtsDie', () => {
      // disk Monk martial_arts_die verbatim. FLAG-C: disk starts at d6, so the
      // source's d4 default never fires for any disk row (it did not in the old
      // canned test either — corrected there: old file claimed d6 at L5, disk is 8).
      it.each([
        [1, 6],
        [5, 8],
        [11, 10],
        [17, 12],
      ])('reads disk martial_arts_die verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Monk', class_levels: diskLevels('Monk') }, level };
        expect(classRules.getMartialArtsDie(playerStats)).toBe(expected);
      });

      // fixpass#935 (owner ruling 2026-12-21 THEME 1.3 — FLIPPED) + fixpass#1006
      // (ledger #10, Theme-1 die family): the d4 default is DELETED — an absent
      // level row, an absent/corrupt/fractional die is a data defect: validate-first
      // refusal (null + exactly one loud console.error per call). The 2024 disk
      // authors the die on every Monk row (FLAG-C), so no disk arm reaches this face.
      it('validate-first refusal: absent/corrupt/fractional die → null + one loud console.error per call (the d4 default is DELETED)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const faces = [
          { class: { class_levels: [{ level: 5 }] }, level: 5 },                        // field absent on the level row
          { class: {}, level: 5 },                                                        // no class_levels at all
          { class: { class_levels: [{ level: 10, martial_arts_die: 8 }] }, level: 5 },    // no level match
          { class: { class_levels: [{ level: 5, martial_arts_die: 0 }] }, level: 5 },     // corrupt 0-byte die (no d0 exists in RAW)
          { class: { class_levels: [{ level: 5, martial_arts_die: 'abc' }] }, level: 5 }, // corrupt non-numeric die
          { class: { class_levels: [{ level: 5, martial_arts_die: 1.5 }] }, level: 5 },   // fractional die (#1006: isInteger subsumes isFinite — '1d1.5' junk refused)
        ];
        for (const playerStats of faces) {
          expect(classRules.getMartialArtsDie(playerStats)).toBeNull();
        }
        expect(errSpy).toHaveBeenCalledTimes(faces.length);
        expect(String(errSpy.mock.calls[0][0])).toContain('refusing to fabricate a Martial Arts die');
        errSpy.mockRestore();
      });
    });

    describe('getFocusPoints', () => {
      // disk Monk focus_points verbatim (== level from L2)
      it.each([
        [2, 2],
        [20, 20],
      ])('reads disk focus_points verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Monk', class_levels: diskLevels('Monk') }, level };
        expect(classRules.getFocusPoints(playerStats)).toBe(expected);
      });

      it('corrupt row (no focus_points on the level row) → loud console.error + honest zero', () => {
        // fixpass#18 family twin shape paired pin: the 2024 disk authors
        // focus_points on EVERY Monk row (20/20, explicit 0 at lv1), so an
        // absent face is a corrupt row — loud console.error + honest zero.
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const playerStats = { class: { name: 'Monk', class_levels: [{ level: 5 }] }, level: 5 };
          expect(classRules.getFocusPoints(playerStats)).toBe(0);
          expect(errSpy).toHaveBeenCalledTimes(1);
          expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getFocusPoints: refusing to fabricate');
        } finally {
          errSpy.mockRestore();
        }
      });

      it('corrupt-TRUTHY focus_points (non-numeric) → loud console.error + honest zero — never a raw pass-through', () => {
        // fixpass⚠#480 (NaN-GATE family, B5-13): the `== null` gate catches
        // only null/undefined — a corrupt-TRUTHY face slipped through and was
        // returned raw; a downstream spend gate's `<= 0` comparison is FALSE
        // for a non-numeric string → NaN spend write. Validate-first
        // finiteness intercept: loud console.error + honest zero (the
        // absent-face refusal shape), never the raw corrupt value.
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const faces = [
            { class: { name: 'Monk', class_levels: [{ level: 5, focus_points: 'abc' }] }, level: 5 },
            { class: { name: 'Monk', class_levels: [{ level: 5, focus_points: {} }] }, level: 5 },
          ];
          for (const playerStats of faces) {
            expect(classRules.getFocusPoints(playerStats)).toBe(0);
          }
          expect(errSpy).toHaveBeenCalledTimes(faces.length);
          expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getFocusPoints: refusing to fabricate');
          expect(errSpy.mock.calls[0][0]).toContain('authors a non-finite focus_points');
        } finally {
          errSpy.mockRestore();
        }
      });
    });

    describe('getUnarmoredMovementIncrease', () => {
      // disk verbatim; live consumer charSummaryCalc.js:75
      it.each([
        [2, 10],
        [6, 15],
        [10, 20],
        [18, 30],
      ])('reads disk unarmored_movement_increase verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Monk', class_levels: diskLevels('Monk') }, level };
        expect(classRules.getUnarmoredMovementIncrease(playerStats)).toBe(expected);
      });

      it('finds the row BY LEVEL — a level-1 Monk whose only row is labeled level 12 gets the loud honest refusal, never the positional read', () => {
        // fixpass#1259 twin shape (#18 family) paired pin: the 2024 disk authors
        // unarmored_movement_increase on EVERY Monk row (20/20), so an absent
        // face is a corrupt row — loud console.error + honest zero. (An explicit
        // authored 0 — the disk's lv1 face — is NOT corrupt and stays silent.)
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const playerStats = { class: { name: 'Monk', class_levels: [{ level: 12, unarmored_movement_increase: 20 }] }, level: 1 };
          expect(classRules.getUnarmoredMovementIncrease(playerStats)).toBe(0);
          expect(errSpy).toHaveBeenCalledTimes(1);
          expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getUnarmoredMovementIncrease: refusing to fabricate');
        } finally {
          errSpy.mockRestore();
        }
      });
    });

    describe('getFavoredEnemy', () => {
      // disk Ranger favored_enemy verbatim (bumps at L5, L9, L13, L17)
      it.each([
        [1, 2],
        [8, 3],
        [9, 4],
        [13, 5],
        [17, 6],
      ])('reads disk favored_enemy verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Ranger', class_levels: diskLevels('Ranger') }, level };
        expect(classRules.getFavoredEnemy(playerStats)).toBe(expected);
      });

      it('finds the row BY LEVEL — a level-1 Ranger whose only row is labeled level 20 gets the loud honest refusal, never the positional read', () => {
        // fixpass#1259 twin shape (#18 family) paired pin: the 2024 disk authors
        // favored_enemy on EVERY Ranger row (20/20), so an absent face is a
        // corrupt row — loud console.error + honest zero.
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const playerStats = { class: { name: 'Ranger', class_levels: [{ level: 20, favored_enemy: 6 }] }, level: 1 };
          expect(classRules.getFavoredEnemy(playerStats)).toBe(0);
          expect(errSpy).toHaveBeenCalledTimes(1);
          expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getFavoredEnemy: refusing to fabricate');
        } finally {
          errSpy.mockRestore();
        }
      });
    });

    describe('getRogueSneakAttack', () => {
      // disk Rogue sneak_attack_num_d6 verbatim (same ladder as 5e sibling)
      it.each([
        [1, { dice_count: 1, dice_value: 6 }],
        [3, { dice_count: 2, dice_value: 6 }],
        [5, { dice_count: 3, dice_value: 6 }],
        [11, { dice_count: 6, dice_value: 6 }],
        [17, { dice_count: 9, dice_value: 6 }],
        [20, { dice_count: 10, dice_value: 6 }],
      ])('reads disk sneak_attack verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Rogue', class_levels: diskLevels('Rogue') }, level };
        expect(classRules.getRogueSneakAttack(playerStats)).toEqual(expected);
      });

      it('finds the row BY LEVEL — a level-1 character whose only row is labeled level 9 gets the loud honest refusal, never the positional read', () => {
        // fixpass#1259 twin shape (#18 family) paired pin — INVERTED 2026-12-27:
        // this fixture once pinned the RETIRED positional read (index 0 → the
        // level-9 row → a fabricated 5d6 for a level-1 character; the 2026-12-24
        // audit made it discriminating between the two impls). The fleet .find
        // idiom discovers the row BY LEVEL: no level-1 row → loud console.error
        // + honest zero, never fabricated dice.
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const playerStats = { class: { class_levels: [{ level: 9, sneak_attack_num_d6: 5 }] }, level: 1 };
          expect(classRules.getRogueSneakAttack(playerStats)).toEqual({ dice_count: 0, dice_value: 6 });
          expect(errSpy).toHaveBeenCalledTimes(1);
          expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getRogueSneakAttack: refusing to fabricate sneak attack dice');
        } finally {
          errSpy.mockRestore();
        }
      });
    });

    describe('getEldritchInvocations', () => {
      // disk Warlock eldritch_invocations verbatim (same find-by-level access).
      // Canonical invocation ladder for this module — getWarlockFeatures
      // delegates here, so its own ladder census was cut as redundant.
      it.each([
        [1, 1],
        [2, 3],
        [7, 6],
        [12, 8],
        [20, 10],
      ])('reads disk eldritch_invocations verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Warlock', class_levels: diskLevels('Warlock') }, level };
        expect(classRules.getEldritchInvocations(playerStats)).toBe(expected);
      });
    });

    describe('getClericFeatures', () => {
      // disk Cleric channel_divinity verbatim; destroyUndeadCR is hardcoded null
      // (FLAG-D: disk Cleric table has no destroy_undead column at all in 2024).
      it.each([
        [1, { maxChannelDivinity: 0, destroyUndeadCR: null }],
        [2, { maxChannelDivinity: 2, destroyUndeadCR: null }],
        [5, { maxChannelDivinity: 2, destroyUndeadCR: null }], // old canned file claimed 3 here
        [6, { maxChannelDivinity: 3, destroyUndeadCR: null }],
        [18, { maxChannelDivinity: 4, destroyUndeadCR: null }],
      ])('reads disk channel_divinity verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Cleric', class_levels: diskLevels('Cleric') }, level };
        expect(classRules.getClericFeatures(playerStats)).toEqual(expected);
      });
    });

    describe('getDruidFeatures', () => {
      it('aggregates disk L2 row exactly (no-fly)', () => {
        const playerStats = { class: { name: 'Druid', class_levels: diskLevels('Druid') }, level: 2 };
        expect(classRules.getDruidFeatures(playerStats)).toEqual({
          maxWildShapeUses: 2,
          maxWildShapeChallengeRating: 0.25,
          beastKnownForms: 4,
          wildShapeLimitations: 'walk or swim only (no fly)',
        });
      });

      it('aggregates disk L8 row exactly (fly boundary)', () => {
        const playerStats = { class: { name: 'Druid', class_levels: diskLevels('Druid') }, level: 8 };
        expect(classRules.getDruidFeatures(playerStats)).toEqual({
          maxWildShapeUses: 3,
          maxWildShapeChallengeRating: 1,
          beastKnownForms: 8,
          wildShapeLimitations: 'walk, swim, or fly',
        });
      });

      it('routes Moon formula through the aggregate at L20 (finite CR 6, uses 4)', () => {
        const playerStats = {
          class: { name: 'Druid', major: { name: 'Circle of the Moon' }, class_levels: diskLevels('Druid') },
          level: 20,
        };
        expect(classRules.getDruidFeatures(playerStats)).toEqual({
          maxWildShapeUses: 4,
          maxWildShapeChallengeRating: 6, // floor(20/3), disk was 1
          beastKnownForms: 8,
          wildShapeLimitations: 'walk, swim, or fly',
        });
      });
    });

    describe('getPaladinFeatures', () => {
      // disk Paladin channel_divinity verbatim (2024 Paladin gets Channel Oath
      // at L3 — unlike the 5e sibling where the class table has none).
      // FLAG-D: auraRange hardcoded null — disk has no aura column (auras live
      // in oath major features, e.g. Oath of the Ancients L7).
      it.each([
        [3, 2, 0],  // level 3 is NOT >4: extraAttacks 0 even with channel at 2
        [11, 3, 1],
      ])('reads disk channel_divinity verbatim at level %i (full shape pins auraRange:null, extraAttacks formula)', (level, expectedChannel, expectedAttacks) => {
        const playerStats = { class: { name: 'Paladin', class_levels: diskLevels('Paladin') }, level };
        expect(classRules.getPaladinFeatures(playerStats)).toEqual({
          maxChannelDivinity: expectedChannel,
          auraRange: null,
          extraAttacks: expectedAttacks,
        });
      });

      it('extraAttacks boundary: 0 at level 4, 1 at level 5 (Extra Attack disk row is L5)', () => {
        const statsAt = (level) => ({ class: { name: 'Paladin', class_levels: diskLevels('Paladin') }, level });
        expect(classRules.getPaladinFeatures(statsAt(4)).extraAttacks).toBe(0);
        expect(classRules.getPaladinFeatures(statsAt(5)).extraAttacks).toBe(1);
        expect(namesIn(classRules.getFeatures(statsAt(5)))).toContain('Extra Attack');
      });
    });

    describe('getSorcererFeatures', () => {
      // disk Sorcerer sorcery_points (0 at L1, == level after) AND the hardcoded
      // metamagicKnown ladder (FLAG-D: disk has no metamagic column) pinned in
      // ONE full-shape table — every threshold boundary from both sides
      // (2/3, 9/10, 16/17), plus the hardcoded constants on every row.
      it.each([
        [1, 0, 0],
        [2, 2, 0],
        [3, 3, 2],
        [5, 5, 2],
        [9, 9, 2],
        [10, 10, 4],
        [16, 16, 4],
        [17, 17, 6],
        [20, 20, 6],
      ])('level %i: full shape (sorcery_points %i, metamagicKnown %i)', (level, points, metamagic) => {
        const playerStats = { class: { name: 'Sorcerer', class_levels: diskLevels('Sorcerer') }, level };
        expect(classRules.getSorcererFeatures(playerStats)).toEqual({
          maxSorceryPoints: points,
          metamagicKnown: metamagic,
          maxInnateSorcery: 2, // FLAG-D: hardcoded, no disk column
          creatingSpellSlotCosts: [],
        });
      });
    });

    describe('getWarlockFeatures', () => {
      // invocationsKnown is pure delegation to getEldritchInvocations — the
      // ladder census lives there; the delegation is pinned full-shape below
      // (L13 → disk 8).
      it('hasArcanum boundary at level 11 matches disk Mystic Arcanum feature rows', () => {
        const statsAt = (level) => ({ class: { name: 'Warlock', class_levels: diskLevels('Warlock') }, level });
        // formula: >10; disk cross-check: 'Mystic Arcanum' appears at L11, not L10
        const diskHasArcanumRow = (level) => diskLevels('Warlock')[level - 1].features.some((f) => f.name.startsWith('Mystic Arcanum'));
        expect(classRules.getWarlockFeatures(statsAt(10))).toEqual({
          invocationsKnown: 7, // disk L10
          hasArcanum: false,
          arcanumLevels: null,
          arcanums: [],
          invocations: [],
        });
        expect(diskHasArcanumRow(10)).toBe(false);
        expect(classRules.getWarlockFeatures(statsAt(11)).hasArcanum).toBe(true);
        expect(diskHasArcanumRow(11)).toBe(true);
      });

      // FLAG-D: arcanumLevels ladder is source formula (disk exposes only the
      // 'Mystic Arcanum (level N spell)' feature rows, at the same 11/13/15/17 seams).
      it.each([
        [11, { level6: 1, level7: 0, level8: 0, level9: 0 }],
        [13, { level6: 1, level7: 1, level8: 0, level9: 0 }],
        [15, { level6: 1, level7: 1, level8: 1, level9: 0 }],
        [17, { level6: 1, level7: 1, level8: 1, level9: 1 }],
      ])('arcanumLevels ladder at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Warlock', class_levels: diskLevels('Warlock') }, level };
        expect(classRules.getWarlockFeatures(playerStats).arcanumLevels).toEqual(expected);
      });

      it('passes through runtime arcanums/invocations from playerSummary-derived class, delegates invocationsKnown (disk L13 = 8) — no pactBoon key (differs from 5e sibling)', () => {
        const playerStats = {
          class: {
            name: 'Warlock',
            class_levels: diskLevels('Warlock'),
            arcanums: [{ name: 'Foresight', level: 9 }],
            invocations: [{ name: 'Eldritch Sight' }],
          },
          level: 13,
        };
        expect(classRules.getWarlockFeatures(playerStats)).toEqual({
          invocationsKnown: 8, // delegation to disk L13 eldritch_invocations
          hasArcanum: true,
          arcanumLevels: { level6: 1, level7: 1, level8: 0, level9: 0 },
          arcanums: [{ name: 'Foresight', level: 9 }],
          invocations: [{ name: 'Eldritch Sight' }],
        });
      });
    });

    describe('getWizardFeatures', () => {
      // disk Wizard arcane_recovery_levels verbatim (ceil(level/2))
      it.each([
        [1, 1],
        [4, 2],
        [7, 4],
        [20, 10],
      ])('reads disk arcane_recovery_levels verbatim at level %i (full shape)', (level, expected) => {
        const playerStats = { class: { name: 'Wizard', class_levels: diskLevels('Wizard') }, level };
        expect(classRules.getWizardFeatures(playerStats)).toEqual({
          showWizardFeatures: true,
          arcaneRecoveryLevels: expected,
          arcaneWard: false,
        });
      });

      it('detects arcane_ward passives in both type and passive_rule/effect shapes; false when empty or automation absent', () => {
        const base = { class: { name: 'Wizard', class_levels: diskLevels('Wizard') }, level: 7 };
        expect(classRules.getWizardFeatures({ ...base, automation: { passives: [{ type: 'arcane_ward' }] } }).arcaneWard).toBe(true);
        expect(classRules.getWizardFeatures({ ...base, automation: { passives: [{ type: 'passive_rule', effect: 'arcane_ward' }] } }).arcaneWard).toBe(true);
        expect(classRules.getWizardFeatures({ ...base, automation: { passives: [] } }).arcaneWard).toBe(false);
        expect(classRules.getWizardFeatures(base).arcaneWard).toBe(false);
      });

      it('corrupt row (no class_specific.arcane_recovery_levels on the level row) → loud console.error + honest zero in the full shape', () => {
        // fixpass#18 family twin shape paired pin: the 2024 disk authors
        // class_specific.arcane_recovery_levels on EVERY Wizard row (20/20,
        // explicit 1 at lv1), so an absent face is a corrupt row — loud
        // console.error + honest zero (continuation shape: the other aggregate
        // fields are independent).
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const playerStats = { class: { name: 'Wizard', class_levels: [{ level: 7 }] }, level: 7 };
          expect(classRules.getWizardFeatures(playerStats)).toEqual({
            showWizardFeatures: true,
            arcaneRecoveryLevels: 0,
            arcaneWard: false,
          });
          expect(errSpy).toHaveBeenCalledTimes(1);
          expect(errSpy.mock.calls[0][0]).toContain('[classRules2024] getWizardFeatures: refusing to fabricate');
        } finally {
          errSpy.mockRestore();
        }
      });
    });

    describe('getMonkFeatures', () => {
      // disk aggregation via this.* delegators (unlike the 5e sibling's constants)
      it.each([
        [5, { martialArtsDie: 8, unarmoredMovementIncrease: 10, maxFocusPoints: 5 }],
        [18, { martialArtsDie: 12, unarmoredMovementIncrease: 30, maxFocusPoints: 18 }],
      ])('aggregates disk Monk row verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Monk', class_levels: diskLevels('Monk') }, level };
        expect(classRules.getMonkFeatures(playerStats)).toEqual({ ...expected, wisdomBonus: 0 });
      });

      // fixpass#935 (owner ruling 2026-12-21 THEME 1.3): getMartialArtsDie's d4
      // default is deleted — the delegator passes the validate-first refusal
      // null through; the other fields keep their 0 defaults. Migrated with the
      // #18-family twin shape: getUnarmoredMovementIncrease AND getFocusPoints
      // are now loud too on a missing class_levels row, so the aggregate logs
      // THREE times (die + movement + focus).
      it('refuses honestly when class_levels is missing — the die is null, the other fields keep their 0 defaults', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(classRules.getMonkFeatures({ class: {}, level: 5 })).toEqual({
          martialArtsDie: null,
          unarmoredMovementIncrease: 0,
          maxFocusPoints: 0,
          wisdomBonus: 0,
        });
        expect(errSpy).toHaveBeenCalledTimes(3);
        expect(String(errSpy.mock.calls[0][0])).toContain('getMartialArtsDie: refusing to fabricate');
        expect(String(errSpy.mock.calls[1][0])).toContain('getUnarmoredMovementIncrease: refusing to fabricate');
        expect(String(errSpy.mock.calls[2][0])).toContain('getFocusPoints: refusing to fabricate');
        errSpy.mockRestore();
      });
    });

    describe('getRangerFeatures', () => {
      // disk Ranger verbatim at the two-field seam: favored_enemy 2→3 at L5
      // (deeper ladder owned by getFavoredEnemy), extraAttacks 0→1 at L5.
      it.each([
        [4, { favoredEnemies: 2, extraAttacks: 0 }],
        [5, { favoredEnemies: 3, extraAttacks: 1 }],
      ])('reads disk Ranger values verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Ranger', class_levels: diskLevels('Ranger') }, level };
        expect(classRules.getRangerFeatures(playerStats)).toEqual(expected);
      });
    });

    describe('getRogueFeatures', () => {
      it('delegates sneak attack to disk rows, passes through runtime expertise, and defaults expertise to []', () => {
        const statsAt = (level) => ({ class: { name: 'Rogue', class_levels: diskLevels('Rogue') }, level });
        expect(classRules.getRogueFeatures({ ...statsAt(7), expertise: ['Stealth', 'Persuasion'] })).toEqual({
          sneakAttack: { dice_count: 4, dice_value: 6 }, // disk L7
          expertise: ['Stealth', 'Persuasion'],
        });
        // expertise not persisted → [] (never undefined)
        expect(classRules.getRogueFeatures(statsAt(5))).toEqual({ sneakAttack: { dice_count: 3, dice_value: 6 }, expertise: [] });
      });
    });

    describe('getBardFeatures', () => {
      // disk Bard bardic_die verbatim
      it.each([
        [1, 6],
        [5, 8],
        [10, 10],
        [15, 12],
      ])('reads disk bardic_die verbatim at level %i', (level, expected) => {
        const playerStats = { class: { name: 'Bard', class_levels: diskLevels('Bard') }, level };
        expect(classRules.getBardFeatures(playerStats).bardicDie).toBe(expected);
      });

      it('reads disk class_specific.magical_secrets (only cs row is L10) and hardcoded 2024 constants (FLAG-D: disk has no song_of_rest column)', () => {
        const statsAt = (level) => ({ class: { name: 'Bard', class_levels: diskLevels('Bard') }, level });
        // disk Bard class_specific exists ONLY at L10 {magical_secrets: 2}
        expect(classRules.getBardFeatures(statsAt(10))).toEqual({
          bardicDie: 10,
          songOfRestDie: null,
          magicalSecrets: 2,
          subclassMagicalSecrets: 0, // source: 2024 has no subclass Additional Magical Secrets
        });
        expect(classRules.getBardFeatures(statsAt(9)).magicalSecrets).toBeNull();
      });
    });
  });

  // Consolidated 2026-12-24: every getter's defensive face when class_levels or
  // class is missing — 0/false for scalars, documented default shapes for
  // aggregates. Replaces ~20 one-line per-getter tests. getMonkFeatures is NOT
  // here: its refusal logs loudly (pinned with its own spy in its describe).
  describe('defensive defaults', () => {
    it.each([
      ['getDruidMaxWildShapeChallengeRating', { class: { name: 'Druid' }, level: 3 }, 0],
      ['getDruidWildShapeUses', { class: { name: 'Druid' }, level: 3 }, 0],
      ['getDruidWildShapeUses', {}, 0],
      ['getDruidBeastKnownForms', { class: { name: 'Druid' }, level: 3 }, 0],
      ['getDruidBeastFlySpeed', { class: { name: 'Druid' }, level: 8 }, false],
      ['getSecondWind', { class: { name: 'Fighter' }, level: 5 }, 0],
      ['getWeaponMastery', { class: { name: 'Fighter' }, level: 5 }, 0],
      ['getFocusPoints', { class: { name: 'Monk' }, level: 5 }, 0],
      ['getUnarmoredMovementIncrease', { class: { name: 'Monk' }, level: 5 }, 0],
      ['getFavoredEnemy', { class: { name: 'Ranger' }, level: 5 }, 0],
      ['getRogueSneakAttack', {}, { dice_count: 0, dice_value: 6 }],
      ['getEldritchInvocations', { class: { name: 'Warlock' }, level: 5 }, 0],
      ['getClericFeatures', {}, { maxChannelDivinity: 0, destroyUndeadCR: null }],
      ['getDruidFeatures', { class: { name: 'Druid' }, level: 3 }, {
        maxWildShapeUses: 0,
        maxWildShapeChallengeRating: 0,
        beastKnownForms: 0,
        wildShapeLimitations: 'walk or swim only (no fly)',
      }],
      ['getPaladinFeatures', { class: {}, level: 5 }, { maxChannelDivinity: 0, auraRange: null, extraAttacks: 1 }],
      ['getSorcererFeatures', { class: {}, level: 5 }, {
        maxSorceryPoints: 0,
        metamagicKnown: 2, // level-based formula still fires (>=3) without any disk row
        maxInnateSorcery: 2,
        creatingSpellSlotCosts: [],
      }],
      ['getWarlockFeatures', {}, { invocationsKnown: 0, hasArcanum: false, arcanumLevels: null, arcanums: [], invocations: [] }],
      ['getRangerFeatures', { class: {}, level: 5 }, { favoredEnemies: 0, extraAttacks: 1 }],
      ['getRogueFeatures', {}, { sneakAttack: { dice_count: 0, dice_value: 6 }, expertise: [] }],
      ['getBardFeatures', { class: {}, level: 10 }, { bardicDie: 0, songOfRestDie: null, magicalSecrets: null, subclassMagicalSecrets: 0 }],
    ])('%s returns its honest default when class_levels/class is missing', (getter, playerStats, expected) => {
      expect(classRules[getter](playerStats)).toEqual(expected);
    });
  });
});
