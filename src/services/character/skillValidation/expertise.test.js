// @maintained-by-ai 2026-10-16
// skillValidation SUBDIR lane (#2059): INTERNAL exports of expertise.js —
// parseClassExpertiseSkillList colon-pool parsing + the classExpertiseSkillLists
// restricted-list gate of getExpertiseLimits. Cited homes, never re-pinned here:
// façade class totals/denial messages & subclass-container wiring → skillValidation.expertise.test.js
// (#2056); all feat-granted expertise → skillValidation-feats.test.js (#2054).
// Fixtures are VERBATIM disk rows from public/data/2024/classes.json and
// public/data/classes.json (flat-vs-subdir naming-collision rename deferred per
// #2055 — both lanes complementary, kept).
// Idiom per #2055: resetAllMocks-beforeEach + safe defaults, so a forgotten override
// degrades to "no class data" instead of leaking the previous test's fixture.
// #2059-correction follow-up: the synthetic "prefers feature_specific.expertise.skills"
// pin (flag #1916) retired WITH the code — disk census re-confirmed both feature-level
// .expertise reads were dead (key exists only on class_levels CONTAINERS as
// {count, prerequisite}; .skills never appears under it in either ruleset).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { getExpertiseLimits, parseClassExpertiseSkillList } from './expertise.js';

vi.mock('../../ui/dataLoader.js', () => ({
  fetchClassData: vi.fn(),
  loadFeatData: vi.fn(),
}));

import { fetchClassData, loadFeatData } from '../../ui/dataLoader.js';

const disk2024 = JSON.parse(readFileSync('public/data/2024/classes.json', 'utf8'));
const disk5e = JSON.parse(readFileSync('public/data/classes.json', 'utf8'));
const diskClass = (name) => disk2024.find((c) => c.name === name);
const diskFeature = (className, level, featName) =>
  diskClass(className).class_levels.find((l) => l.level === level)
    .features.find((f) => f.name === featName);

// Verbatim disk rows (no invented feature shapes).
const SCHOLAR = diskFeature('Wizard', 2, 'Scholar'); // colon pool: six skills
const ROGUE_EXPERTISE_LV6 = diskFeature('Rogue', 6, 'Expertise'); // unrestricted grant
const INFILTRATION_EXPERTISE = diskClass('Rogue').majors
  .find((m) => m.name === 'Assassin').features.find((f) => f.level === 9); // passive_rule only

beforeEach(() => {
  vi.resetAllMocks();
  fetchClassData.mockResolvedValue(null); // safe default: graceful "no class data" denial
  loadFeatData.mockResolvedValue([]);
});

describe('parseClassExpertiseSkillList', () => {
  it('parses the colon skill pool from the disk Wizard Scholar row; null for grants without a pool', () => {
    expect(SCHOLAR.description).toContain('Choose one of the following skills in which you have proficiency:');
    expect(parseClassExpertiseSkillList(SCHOLAR)).toEqual(['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion']);

    // Expertise mentioned but unrestricted (verbatim disk Bard rows): no "following skills:" pool → null.
    expect(parseClassExpertiseSkillList(diskFeature('Bard', 2, 'Expertise'))).toBeNull();
    expect(parseClassExpertiseSkillList(diskFeature('Bard', 9, 'Expertise'))).toBeNull();

    // No expertise keyword at all → null before the pool regex even runs (verbatim disk row).
    expect(parseClassExpertiseSkillList(diskFeature('Wizard', 1, 'Ritual Adept'))).toBeNull();
  });
});

describe('getExpertiseLimits classExpertiseSkillLists gate', () => {
  it('gates 2024 Wizard to the six Scholar skills at lv2, silent at lv1 (verbatim disk class data)', async () => {
    fetchClassData.mockResolvedValue(diskClass('Wizard'));

    const lv1 = await getExpertiseLimits({ rules: '2024', class: { name: 'Wizard' }, level: 1 }, []);
    expect(lv1).toMatchObject({ allowed: false, count: 0, classExpertiseSkillLists: null });

    const lv2 = await getExpertiseLimits({ rules: '2024', class: { name: 'Wizard' }, level: 2 }, []);
    expect(lv2).toMatchObject({
      allowed: true,
      count: 1,
      classCount: 1,
      featCount: 0,
      classExpertiseSkillLists: [['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion']],
    });
    expect(lv2.details).toBe('Wizard can have expertise in 1 skill(s) at level 2. Class expertise is limited to: Arcana, History, Investigation, Medicine, Nature, Religion');
  });

  it('disables the gate when any class source is unrestricted: disk Bard, and restricted+unrestricted mixes', async () => {
    // Verbatim disk Bard: both Expertise rows (lv2, lv9) are unrestricted choice-of-your's.
    fetchClassData.mockResolvedValue(diskClass('Bard'));
    const bard = await getExpertiseLimits({ rules: '2024', class: { name: 'Bard' }, level: 9 }, []);
    expect(bard).toMatchObject({ allowed: true, classCount: 4, classExpertiseSkillLists: null });

    // One restricted pool + one unrestricted grant in the same class → gate opens wide.
    // (Synthetic placement of verbatim disk rows; no disk Wizard ships lv10 Expertise.)
    fetchClassData.mockResolvedValue({
      class_levels: [
        { level: 2, features: [SCHOLAR] },
        { level: 10, features: [ROGUE_EXPERTISE_LV6] },
      ],
    });
    const mixed = await getExpertiseLimits({ rules: '2024', class: { name: 'Wizard' }, level: 20 }, []);
    expect(mixed).toMatchObject({ classCount: 3, classExpertiseSkillLists: null });
  });

  it('collects restricted lists from 2024 majors, honoring the feature-level and major-name gates', async () => {
    // No disk major grants expertise today (Wizard majors are spellbook Savants), so this
    // wires verbatim disk rows under real disk major names — pinned for future data,
    // placement synthetic. Diviner holds an unrestricted decoy that must not be collected
    // when Abjurer is selected, and a non-matching major name collects nothing.
    fetchClassData.mockResolvedValue({
      class_levels: [{ level: 1, features: [] }],
      majors: [
        { name: 'Abjurer', features: [SCHOLAR] },
        { name: 'Diviner', features: [ROGUE_EXPERTISE_LV6] },
      ],
    });
    const form = (subclass, level) => ({ rules: '2024', class: { name: 'Wizard', subclass: { name: subclass } }, level });

    const gated = await getExpertiseLimits(form('Abjurer', 2), []);
    expect(gated).toMatchObject({ allowed: true, classCount: 1, classExpertiseSkillLists: [['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion']] });

    // Majors feature-level gate: lv2 Scholar is not consumed at level 1.
    expect(await getExpertiseLimits(form('Abjurer', 1), [])).toMatchObject({ count: 0, classExpertiseSkillLists: null });

    // Major-name gate: selected subclass with no matching major entry collects nothing.
    expect(await getExpertiseLimits(form('Transmuter', 20), [])).toMatchObject({ count: 0, classExpertiseSkillLists: null });
  });

  it('gate is null without a selected class (never fetching) or without class data', async () => {
    const noClass = await getExpertiseLimits({ rules: '2024', level: 1 }, []);
    expect(noClass).toMatchObject({ allowed: false, count: 0, classExpertiseSkillLists: null });
    expect(fetchClassData).not.toHaveBeenCalled();

    // fetchClassData default-resolves null (see beforeEach safe default).
    const noData = await getExpertiseLimits({ rules: '2024', class: { name: 'Wizard' }, level: 20 }, []);
    expect(noData).toMatchObject({ allowed: false, count: 0, classExpertiseSkillLists: null });
  });

  it('FIXED: disk lv9 "Infiltration Expertise" (automation-only row) grants no expertise to 2024 Assassin', async () => {
    // countExpertiseFromFeature's name-branch now credits only rows carrying a real
    // grant shape (proficiency_choices, feature_specific.expertise_options, or a
    // 2024 class_feature type). Disk lv9 Infiltration Expertise is automation-only
    // (passive_rule mimicry/roving_aim) and grants NO expertise slot, so the honest
    // Assassin classCount stays 4 (lv1+lv6 Expertise) from lv9 through lv20.
    fetchClassData.mockResolvedValue(diskClass('Rogue'));
    const assassinAt = (level) =>
      getExpertiseLimits({ rules: '2024', class: { name: 'Rogue', subclass: { name: 'Assassin' } }, level }, []);

    // Row bytes proving the gate keys on disk truth, not a name blocklist.
    expect(INFILTRATION_EXPERTISE.name).toBe('Infiltration Expertise');
    expect(INFILTRATION_EXPERTISE.automation).toEqual({ type: 'passive_rule', effect: 'roving_aim' });
    expect(INFILTRATION_EXPERTISE.proficiency_choices).toBeUndefined();
    expect(INFILTRATION_EXPERTISE.feature_specific).toBeUndefined();
    expect(INFILTRATION_EXPERTISE.type).toBeUndefined();
    expect(parseClassExpertiseSkillList(INFILTRATION_EXPERTISE)).toBeNull();

    const honest = (level) => ({
      allowed: true,
      count: 4,
      classCount: 4,
      featCount: 0,
      classExpertiseSkillLists: null,
      featExpertiseSkillLists: null,
      details: `Rogue can have expertise in 4 skill(s) at level ${level}`,
    });
    expect(await assassinAt(8)).toEqual(honest(8)); // lv1+lv6 Expertise only
    expect(await assassinAt(9)).toEqual(honest(9)); // phantom +2 gone (was 6)
    expect(await assassinAt(20)).toEqual(honest(20)); // lv13/lv17 automation rows add 0
  });

  it('FIXED (5e subclass lane): same disk phantom row under Rogue > Assassin grants 0', async () => {
    // public/data/classes.json ships the byte-twin passive_rule row in the 5e
    // subclass class_levels lane (consumeExpertiseFromSubclasses), never pinned
    // before the fix — it inflated 5e Assassin 4 → 6 from lv9 exactly like 2024.
    const rogue5e = disk5e.find((c) => c.name === 'Rogue');
    const infiltration5e = rogue5e.subclasses.find((s) => s.name === 'Assassin').class_levels
      .find((l) => l.level === 9).features.find((f) => f.name === 'Infiltration Expertise');
    expect(infiltration5e.automation).toEqual({ type: 'passive_rule', effect: 'roving_aim' });
    expect(infiltration5e.proficiency_choices).toBeUndefined();
    expect(infiltration5e.feature_specific).toBeUndefined();
    expect(infiltration5e.type).toBeUndefined();

    fetchClassData.mockResolvedValue(rogue5e);
    const assassinAt = (level) =>
      getExpertiseLimits({ rules: '5e', class: { name: 'Rogue', subclass: { name: 'Assassin' } }, level }, []);

    expect(await assassinAt(8)).toMatchObject({ classCount: 4 }); // lv1+lv6 expertise_options rows
    expect(await assassinAt(9)).toMatchObject({ classCount: 4 }); // was 6 — phantom +2 gone
    expect(await assassinAt(20)).toMatchObject({ classCount: 4 });
  });

  it('genuine lv9 grants that carry a disk grant shape still count (class_feature, expertise_options, proficiency_choices)', async () => {
    // Verbatim disk rows, placement synthetic (no disk class ships these at lv9):
    // the gate must not clip honest grants.
    const rangerExpertise2024 = diskFeature('Ranger', 9, 'Expertise'); // type: 'class_feature'
    const bardExpertise5e = disk5e.find((c) => c.name === 'Bard').class_levels
      .find((l) => l.level === 3).features.find((f) => f.name === 'Expertise'); // feature_specific.expertise_options
    expect(bardExpertise5e.feature_specific.expertise_options.choose).toBe(2);

    // 2024 class_feature row consumed through the majors lane under the real Assassin name.
    fetchClassData.mockResolvedValue({
      class_levels: [{ level: 1, features: [] }],
      majors: [{ name: 'Assassin', features: [rangerExpertise2024] }],
    });
    const via2024Major = await getExpertiseLimits(
      { rules: '2024', class: { name: 'Rogue', subclass: { name: 'Assassin' } }, level: 9 }, [],
    );
    expect(via2024Major).toMatchObject({ classCount: 2 });

    // 5e expertise_options row consumed through the subclass class_levels lane.
    fetchClassData.mockResolvedValue({
      class_levels: [{ level: 1, features: [] }],
      subclasses: [{ name: 'Assassin', class_levels: [{ level: 9, features: [bardExpertise5e] }] }],
    });
    const via5eSubclass = await getExpertiseLimits(
      { rules: '5e', class: { name: 'Rogue', subclass: { name: 'Assassin' } }, level: 9 }, [],
    );
    expect(via5eSubclass).toMatchObject({ classCount: 2 });

    // Canonical proficiency_choices shape (the structured form majors already ship
    // elsewhere on disk, e.g. Student of War) also passes the gate.
    fetchClassData.mockResolvedValue({
      class_levels: [{ level: 1, features: [] }],
      majors: [{
        name: 'Assassin',
        features: [{
          name: 'Expertise', level: 9, description: 'Choose 1 of your skill proficiencies to gain expertise in.',
          proficiency_choices: [{ choose: 1, from: ['Skill: Stealth'] }],
        }],
      }],
    });
    const viaChoices = await getExpertiseLimits(
      { rules: '2024', class: { name: 'Rogue', subclass: { name: 'Assassin' } }, level: 9 }, [],
    );
    expect(viaChoices).toMatchObject({ classCount: 1 });
  });
});
