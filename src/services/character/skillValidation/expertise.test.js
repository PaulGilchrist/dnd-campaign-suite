// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// skillValidation SUBDIR lane (#2059): INTERNAL exports of expertise.js —
// parseClassExpertiseSkillList colon-pool parsing, the classExpertiseSkillLists
// restricted-list gate of getExpertiseLimits, and the grant-shape gate that
// keeps automation-only "Infiltration Expertise" rows from inflating counts.
// Structured die-count lane (#14, owner wave-77 ruling): the 9 disk grant rows
// declare feature_specific.expertise_options.choose and the code reads it; a
// missing structured count is a loud refusal — the prose digit parse and the
// "Default to 2" fabrication retire.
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
const diskFeature5e = (className, level, featName) =>
  disk5e.find((c) => c.name === className).class_levels.find((l) => l.level === level)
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
    expect(result).toMatchObject({ allowed: true, classCount: 1 });
  });
});

describe('getExpertiseLimits structured die-count reads (#14)', () => {
  // Owner wave-77 ruling: the 9 grant rows declare a structured die-count field
  // (the number of skill proficiencies Expertise applies to, RAW-verified = 2
  // for every row); the code reads it; the prose digit parse + the "Default to
  // 2" fabrication retire. The 4 5e rows already shipped the field; the 5 2024
  // rows carry it as of #14 — one canonical shape across all 9.
  const GRANT_ROWS = [
    { rules: '5e', className: 'Bard', level: 3 },
    { rules: '5e', className: 'Bard', level: 10 },
    { rules: '5e', className: 'Rogue', level: 1 },
    { rules: '5e', className: 'Rogue', level: 6 },
    { rules: '2024', className: 'Bard', level: 2 },
    { rules: '2024', className: 'Bard', level: 9 },
    { rules: '2024', className: 'Ranger', level: 9 },
    { rules: '2024', className: 'Rogue', level: 1 },
    { rules: '2024', className: 'Rogue', level: 6 },
  ];

  it('all 9 disk grant rows declare expertise_options.choose = 2 and count exactly 2 hosted alone', async () => {
    for (const { rules, className, level } of GRANT_ROWS) {
      const row = rules === '2024'
        ? diskFeature(className, level, 'Expertise')
        : diskFeature5e(className, level, 'Expertise');
      const label = `${rules} ${className} lv${level}`;
      // Data pin: the structured field the code now reads (verbatim disk row).
      expect(row.feature_specific?.expertise_options?.choose, label).toBe(2);
      // Behavior pin: host the verbatim disk row alone → exactly 2 slots.
      fetchClassData.mockResolvedValue({ class_levels: [{ level: 1, features: [row] }] });
      const result = await getExpertiseLimits({ rules, class: { name: className }, level: 1 }, []);
      expect(result, `${label} hosted alone`).toMatchObject({
        allowed: true, count: 2, classCount: 2, featCount: 0,
      });
    }
  });

  it('structured die-count is the sole authority: prose never counts, and a missing structured field refuses loudly (0 + console.error)', async () => {
    // Word prose ("three") never matched the retired digit parser (it would
    // have fabricated the old default of 2); the structured count wins — the
    // row declares 3, the code reads 3.
    fetchClassData.mockResolvedValue({
      class_levels: [{
        level: 1,
        features: [{
          name: 'Expertise', level: 1, type: 'class_feature',
          description: 'You may choose three of your skill proficiencies to gain Expertise.',
          feature_specific: { expertise_options: { choose: 3 } },
        }],
      }],
    });
    const counted = await getExpertiseLimits({ rules: '2024', class: { name: 'Rogue' }, level: 1 }, []);
    expect(counted).toMatchObject({ allowed: true, count: 3, classCount: 3 });

    // Synthetic class_feature row with a DIGIT prose count and NO structured
    // field: the retired prose parser would have credited 3; the no-fallback
    // law refuses (0) instead of fabricating, loudly.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchClassData.mockResolvedValue({
      class_levels: [{
        level: 1,
        features: [{
          name: 'Expertise', level: 1, type: 'class_feature',
          description: 'You gain Expertise in 3 of your skill proficiencies of your choice.',
        }],
      }],
    });
    const refused = await getExpertiseLimits({ rules: '2024', class: { name: 'Rogue' }, level: 1 }, []);
    expect(refused).toMatchObject({ allowed: false, count: 0, classCount: 0 });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain('Expertise');
    errorSpy.mockRestore();
  });
});