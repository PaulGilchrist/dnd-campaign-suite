// @maintained-by-ai 2026-12-11
// skillValidation SUBDIR lane (#2059): INTERNAL exports of expertise.js —
// parseClassExpertiseSkillList colon-pool parsing, the classExpertiseSkillLists
// restricted-list gate of getExpertiseLimits, and the grant-shape gate that
// keeps automation-only "Infiltration Expertise" rows from inflating counts.
// Cited homes, never re-pinned here: façade class totals/denial messages,
// subclass-container wiring, and the majors feature-level + major-name gates
// (pinned on the unrestricted lane through the same consume code) →
// skillValidation.expertise.test.js (#2056); honest class_feature /
// expertise_options grant shapes are counted there (Ranger lv9, Rogue lv6,
// both containers); all feat-granted expertise → skillValidation-feats.test.js
// (#2054); validateSkills consumption of classExpertiseSkillLists →
// skillValidation/validation.test.js.
// Fixtures are VERBATIM disk rows from public/data/2024/classes.json and
// public/data/classes.json (flat-vs-subdir naming-collision rename deferred per
// #2055 — both lanes complementary, kept).
// Idiom per #2055: resetAllMocks-beforeEach + safe defaults, so a forgotten
// override degrades to "no class data" instead of leaking the previous test's
// fixture.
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
const SCHOLAR_SKILLS = ['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion'];

beforeEach(() => {
  vi.resetAllMocks();
  fetchClassData.mockResolvedValue(null); // safe default: graceful "no class data" denial
  loadFeatData.mockResolvedValue([]);
});

describe('parseClassExpertiseSkillList', () => {
  it('parses the colon skill pool from the disk Wizard Scholar row; null for grants without a pool or without the keyword', () => {
    // Disk anchor: the Scholar description must keep the "…following skills:" pool wording.
    expect(SCHOLAR.description).toContain('Choose one of the following skills in which you have proficiency:');
    expect(parseClassExpertiseSkillList(SCHOLAR)).toEqual(SCHOLAR_SKILLS);

    // Expertise mentioned but unrestricted (verbatim disk Bard row): no "following skills:" pool → null.
    expect(parseClassExpertiseSkillList(diskFeature('Bard', 2, 'Expertise'))).toBeNull();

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
      classExpertiseSkillLists: [SCHOLAR_SKILLS],
    });
    expect(lv2.details).toBe('Wizard can have expertise in 1 skill(s) at level 2. Class expertise is limited to: Arcana, History, Investigation, Medicine, Nature, Religion');
  });

  it('disables the gate when any class source is unrestricted: disk Bard, and restricted+unrestricted mixes', async () => {
    // Verbatim disk Bard: both Expertise rows (lv2, lv9) are unrestricted "your choice of" grants.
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

  it('collects restricted lists from the selected 2024 major only (level/name gates are pinned at the façade)', async () => {
    // No disk major grants expertise today, so this wires the verbatim disk Scholar
    // row under a real disk major name — pinned for future data. The unselected
    // Diviner holds an unrestricted decoy that must not be collected.
    fetchClassData.mockResolvedValue({
      class_levels: [{ level: 1, features: [] }],
      majors: [
        { name: 'Abjurer', features: [SCHOLAR] },
        { name: 'Diviner', features: [ROGUE_EXPERTISE_LV6] },
      ],
    });
    const gated = await getExpertiseLimits(
      { rules: '2024', class: { name: 'Wizard', subclass: { name: 'Abjurer' } }, level: 2 }, [],
    );
    expect(gated).toMatchObject({ allowed: true, classCount: 1, classExpertiseSkillLists: [SCHOLAR_SKILLS] });
  });

  it('phantom fix: automation-only "Infiltration Expertise" (disk, both rulesets) grants Assassin 0 — classCount stays 4 from lv9 through lv20', async () => {
    // Both rulesets ship the byte-twin passive_rule row under Rogue > Assassin
    // (2024 majors lane / 5e subclass class_levels lane). The name contains
    // "Expertise" but the row carries NO grant shape (no proficiency_choices,
    // feature_specific.expertise_options, or class_feature type), so the
    // grant-shape gate must refuse it — the pre-fix code credited any name
    // match and inflated Assassin 4 → 6 from lv9.
    const infiltration2024 = diskClass('Rogue').majors.find((m) => m.name === 'Assassin').features.find((f) => f.level === 9);
    const rogue5e = disk5e.find((c) => c.name === 'Rogue');
    const infiltration5e = rogue5e.subclasses.find((s) => s.name === 'Assassin').class_levels
      .find((l) => l.level === 9).features.find((f) => f.name === 'Infiltration Expertise');

    const lanes = [
      { rules: '2024', classData: diskClass('Rogue'), row: infiltration2024 },
      { rules: '5e', classData: rogue5e, row: infiltration5e },
    ];
    for (const { rules, classData, row } of lanes) {
      // Disk anchors: the row is automation-only — proves the gate keys on grant
      // shapes, not a name blocklist.
      expect(row.name, `${rules} disk row`).toBe('Infiltration Expertise');
      expect(row.automation, `${rules} disk row`).toEqual({ type: 'passive_rule', effect: 'roving_aim' });

      fetchClassData.mockResolvedValue(classData);
      const at = (level) =>
        getExpertiseLimits({ rules, class: { name: 'Rogue', subclass: { name: 'Assassin' } }, level }, []);
      expect(await at(8), `${rules} lv8`).toMatchObject({ classCount: 4 }); // lv1+lv6 Expertise only
      expect(await at(9), `${rules} lv9`).toMatchObject({ classCount: 4 }); // phantom +2 gone (was 6)
      expect(await at(20), `${rules} lv20`).toMatchObject({ classCount: 4 }); // later automation rows add 0
    }
  });

  it('named grant rows carrying the canonical proficiency_choices shape still count', async () => {
    // Honest class_feature / expertise_options rows are counted and pinned at the
    // façade (Ranger lv9, Rogue lv6 — both containers). No disk row pairs an
    // "Expertise" name with proficiency_choices, so this synthetic shape — the
    // structured form majors already ship elsewhere on disk (e.g. Student of War)
    // — pins the third grant-shape branch; the gate must not clip honest grants.
    fetchClassData.mockResolvedValue({
      class_levels: [{ level: 1, features: [] }],
      majors: [{
        name: 'Assassin',
        features: [{
          name: 'Expertise', level: 9,
          description: 'Choose 1 of your skill proficiencies to gain expertise in.',
          proficiency_choices: [{ choose: 1, from: ['Skill: Stealth'] }],
        }],
      }],
    });
    const result = await getExpertiseLimits(
      { rules: '2024', class: { name: 'Rogue', subclass: { name: 'Assassin' } }, level: 9 }, [],
    );
    expect(result).toMatchObject({ classCount: 1 });
  });
});