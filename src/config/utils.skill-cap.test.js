// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression tests for FT-002: the wizard Skill Proficiencies step (10)
// previously had no blocking validator — the counter honestly displayed
// "You have selected 3 of 2 allowed" but Next/Save stayed enabled and the
// over-cap selection persisted. Next/Save must be gated while the selection
// exceeds the allowed count.
//
// Seam: getSkillLimits is mocked here on purpose. Its own computation
// (class/race/background/feat allowances, Boon of Skill, Skilled pools) is
// covered by the skillValidation suites on real disk data for BOTH rulesets;
// the step-10 gate itself is ruleset-agnostic by construction
// (validateSkillsStep never reads formData.rules), so one ruleset run pins it
// — do NOT re-add an it.each over rulesets here. The allFeats-forwarding
// contract lives in utils.feat-cap.test.js (validateSelectionCaps lane — the
// stronger route: it also exercises the `context.allFeats || []` fallback,
// which the validateStep route never reaches). These tests pin only the
// step-10 gating contract in validateStep: it consults getSkillLimits, gates
// on `allowed`, and reports the exact user-facing message. The error text is
// pinned as a literal (never imported) so accidentally changing the message
// breaks these tests.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { validateStep } from './utils.js';

vi.mock('../services/character/skillValidation/index.js', () => ({
  getSkillLimits: vi.fn(),
}));

import { getSkillLimits } from '../services/character/skillValidation/index.js';

const capError = (allowed, selected) =>
  `Rules allow ${allowed} skill proficiency/ies. You have selected ${selected}. Deselect ${selected - allowed} to continue.`;

// Only `allowed` drives the gate, so the mock returns just that field.
const wizardForm = (skillProficiencies) => ({
  name: 'BugTestWizard',
  level: 1,
  rules: '5e',
  race: { name: 'Human' },
  class: { name: 'Wizard', subclass: { name: 'Evocation' } },
  skillProficiencies,
  expertSkills: [],
});

describe('validateStep 10 (Skill Proficiencies) cap gate', () => {
  beforeEach(() => {
    getSkillLimits.mockReset().mockResolvedValue({ allowed: 2 });
  });

  it('verdict follows getSkillLimits.allowed: blocks over-cap with the deselect count, accepts the same selection once the cap is raised', async () => {
    // 3 of 2 — blocked, naming the deselect remainder
    await expect(validateStep(10, wizardForm(['Arcana', 'History', 'Religion'])))
      .resolves.toEqual({ skillProficiencies: capError(2, 3) });
    // 4 of 2 — the deselect math tracks the selection length
    await expect(validateStep(10, wizardForm(['Arcana', 'History', 'Religion', 'Nature'])))
      .resolves.toEqual({ skillProficiencies: capError(2, 4) });
    // Same 3-skill selection, cap raised to 21 (e.g. Boon of Skill / Skilled) — accepted
    getSkillLimits.mockResolvedValue({ allowed: 21 });
    await expect(validateStep(10, wizardForm(['Arcana', 'History', 'Religion'])))
      .resolves.toEqual({});
  });

  it('accepts selections at or below the cap, including a missing selection field (no minimum, no crash)', async () => {
    // Exactly at the cap — pins the strict `>` comparison (no off-by-one)
    await expect(validateStep(10, wizardForm(['Arcana', 'History']))).resolves.toEqual({});
    await expect(validateStep(10, wizardForm(['Arcana']))).resolves.toEqual({});
    // Field absent entirely — the `skillProficiencies || []` fallback holds
    const form = wizardForm([]);
    delete form.skillProficiencies;
    await expect(validateStep(10, form)).resolves.toEqual({});
  });
});
