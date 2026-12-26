// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
// Contract pin for the ONE shared rules-aware undead/construct exclusion
// (#796 origin → full-RAW convergence, owner 2026-12-19). The lane suites
// (healService, healingWordService, massHealHandler, massHealingWordHandler,
// massCureWoundsService/massHealingWordService factory pins, the generic-heal
// hub) pin the mechanism THROUGH their lanes; this file pins the predicates'
// own contract so a future "fix the copy" drift has a direct falsifier.
import { describe, it, expect } from 'vitest';
import { is5eUndeadConstructContext, isUndeadOrConstruct } from './undeadConstructExclusion.js';

describe('undeadConstructExclusion — the shared cure/heal type gate', () => {
    describe('is5eUndeadConstructContext — the ruleset branch', () => {
        it("explicit '5e' honors the exclusion (the 5e disk rows carry the clause)", () => {
            expect(is5eUndeadConstructContext({ rules: '5e' })).toBe(true);
        });

        it("'2024' does NOT (the 2024 books removed the clause — SRD 5.2.1 / PHB 2024 p.296)", () => {
            expect(is5eUndeadConstructContext({ rules: '2024' })).toBe(false);
        });

        // The rulesFactory.js:27 `rules || '5e'` idiom arm: an UNSET field
        // defaults to 5e — the exclusion stands (fleet precedent:
        // combatSuperiorityHandler.test.js:484-485 falsy-default arm).
        it('unset rules defaults to 5e: the exclusion stands', () => {
            expect(is5eUndeadConstructContext({})).toBe(true);
            expect(is5eUndeadConstructContext({ rules: undefined })).toBe(true);
            expect(is5eUndeadConstructContext({ rules: null })).toBe(true);
        });
    });

    describe('isUndeadOrConstruct — the carrier-row type read', () => {
        // Case faces per the disk vocabulary: monsters.json ships both
        // 'Undead'/'Construct' AND 'undead'/'construct' (the gate folds
        // consumer-side — the sleepService.test.js:389 idiom).
        it.each([
            ['Undead disk-canon mixed case', 'Undead', true],
            ['undead lowercase disk face', 'undead', true],
            ['UNDEAD uppercase fold', 'UNDEAD', true],
            ['Construct disk-canon mixed case', 'Construct', true],
            ['construct lowercase disk face', 'construct', true],
            ['CONSTRUCT uppercase fold', 'CONSTRUCT', true],
            ['sized face (Small construct)', 'Small construct', true],
            ['Humanoid is NOT excluded', 'Humanoid', false],
            ['Beast is NOT excluded', 'Beast', false],
            ['fiend is NOT excluded (the Holy Aura family is a different clause)', 'Fiend', false],
        ])('monsterType %s → %s', (_label, monsterType, expected) => {
            expect(isUndeadOrConstruct({ monsterType })).toBe(expected);
        });

        // Player rows carry NO monsterType and never match (fleet law —
        // massHealSpellFactory W15(a) origin comment); a missing/blank face
        // is the same never-match arm.
        it.each([
            ['player row (no monsterType key)', {}],
            ['blank monsterType', { monsterType: '' }],
            ['null monsterType', { monsterType: null }],
        ])('%s never matches', (_label, creature) => {
            expect(isUndeadOrConstruct(creature)).toBe(false);
        });
    });
});
