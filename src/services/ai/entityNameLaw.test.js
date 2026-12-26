// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// The shared AI entity name law (bug-designer-draft-accepts-kind-word-entity-
// name): the designer prompts advertise namingRule() — never the kind word,
// never a placeholder — and this predicate is the enforcement both the server
// validator (validateEntity) and the client approve guard run. Unit coverage
// for the pure module; the enforcement lanes are pinned in
// server/services/ai/authoring/entitySchemas.name-law.test.js and
// src/services/campaign/draftActions.name-law.test.js.
import { describe, it, expect } from 'vitest';
import { NAME_PLACEHOLDERS, nameLawViolation } from './entityNameLaw.js';

describe('nameLawViolation — the prompt law, enforced', () => {
  it('refuses the kind word in any casing / separator spelling', () => {
    for (const name of ['npc', 'NPC', ' Npc ', 'npcs', 'NPCs']) {
      expect(nameLawViolation('npc', name), name).toMatch(/is a kind word/);
    }
    // The mapPlan file-name leak: snake/kebab/space forms flatten onto the kind word.
    for (const name of ['mapPlan', 'map_plan', 'map-plan', 'Map Plan', 'mapplans']) {
      expect(nameLawViolation('mapPlan', name), name).toMatch(/is a kind word/);
    }
    // Any other kind word is still a shape leak for any kind.
    expect(nameLawViolation('npc', 'quest')).toMatch(/kind word/);
    expect(nameLawViolation('faction', 'settlements')).toMatch(/kind word/);
  });

  it('refuses every advertised placeholder, plus derived "New <kind>"', () => {
    for (const p of NAME_PLACEHOLDERS) {
      expect(nameLawViolation('npc', p), p).toMatch(/is a placeholder/);
    }
    expect(nameLawViolation('npc', 'tbd')).toMatch(/placeholder/); // case-insensitive
    // The prompt bans "New <kind>" for every kind.
    expect(nameLawViolation('npc', 'New npc')).toMatch(/placeholder/);
  });

  it('matches EXACTLY — names that merely CONTAIN a law word are not violations', () => {
    for (const name of [
      'Questing Light', 'Encounters Long Forgotten', 'Testament of the Deep',
      'Untitled One', 'sunken-temple',
    ]) {
      expect(nameLawViolation('npc', name), name).toBeNull();
    }
  });

  it('stays silent on absent/non-string names — that is the schema validator’s error', () => {
    expect(nameLawViolation('npc', undefined)).toBeNull();
    expect(nameLawViolation('npc', null)).toBeNull();
    expect(nameLawViolation('npc', '')).toBeNull();
    expect(nameLawViolation('npc', '   ')).toBeNull();
    expect(nameLawViolation('npc', 123)).toBeNull();
  });

  it('quotes the field it was asked about, defaulting to "name"', () => {
    expect(nameLawViolation('npc', 'npc')).toMatch(/^name “npc”/);
    expect(nameLawViolation('mapPlan', 'npc', 'displayName')).toMatch(/^displayName “npc”/);
  });
});
