// ── LANE GZ (GX4=C owner ruling 2026-11-30) ─────────────────────────────
// Hour-scale spell cast legs with NO disk automation block (census: rows
// quoted per handler; authoring disk bytes would be a NEW owner sanction —
// public/** off-limits), so the automation token is SYNTHESIZED in code
// exactly like the longstrider/heroism twins in ./triggerSpells.js consume
// the row's existing fields (level, school, components, duration,
// description).
//
// Why a sibling module instead of legs inside ./triggerSpells.js: 22
// spellCastService hub tests mock './triggerSpells.js' with exhaustive
// export factories — adding names to that module's surface breaks every
// mocked cast in all 22 files. A dedicated un-mocked sibling keeps those
// pins byte-identical while the legs still sit on the same chains, at the
// same seams, with the same handled-result contract.
//
// WIND WALK is deliberately ABSENT here — size-deferred at this lane (form
// change/revert machinery census in the GZ report); its cast keeps today's
// log-only behavior rather than a half-model.
import { executeHandler } from '../../../../automation/index.js';

// True Seeing (Touch, willing creature): no-damage-chain leg — dispatches the
// dedicated trueSeeingHandler (picker-popup shape on this lane; the gated
// confirm lane in spellGates/useSimpleSpellHandlers is the live target
// chooser, longstrider twin).
async function handleTrueSeeing(spell, playerStats, campaignName, mapName) {
    if (spell.name && spell.name.toLowerCase() === 'true seeing') {
        const action = {
            name: 'True Seeing',
            spell: spell,
            automation: spell.automation || { type: 'true_seeing' },
        };
        const trueSeeingResult = await executeHandler(action, playerStats, campaignName, mapName);
        if (trueSeeingResult) {
            return { handled: true, result: { automationPopup: trueSeeingResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

// Armor of Agathys (2024 row only — Self range; the disk damage ladder is the
// temp HP / Cold rider amount, not a cast burst): intercepted on the EARLY
// chain because without this leg the generic damage path would roll a bogus
// attack against the armed target on every cast.
async function handleArmorOfAgathys(spell, playerStats, campaignName, mapName, characters) {
    if (spell.name && spell.name.toLowerCase() === 'armor of agathys') {
        const action = {
            name: 'Armor of Agathys',
            spell: spell,
            automation: spell.automation || { type: 'armor_of_agathys' },
        };
        const agathysResult = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (agathysResult) {
            return { handled: true, result: { automationPopup: agathysResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

// Guardian of Faith (both rulesets, 8-hour non-conc conjuration whose disk
// damage/dc bytes are ZONE triggers, never cast-bursts): the early leg stops
// the generic save-path from firing a 20-Radiant instant save against the
// armed target and routes to the force-record + turn-start lane.
async function handleGuardianOfFaith(spell, playerStats, campaignName, mapName, characters) {
    if (spell.name && spell.name.toLowerCase() === 'guardian of faith') {
        const action = {
            name: 'Guardian of Faith',
            spell: spell,
            automation: spell.automation || { type: 'guardian_of_faith' },
        };
        const guardianResult = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (guardianResult) {
            return { handled: true, result: { automationPopup: guardianResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

// Faithful Hound (5e row only; melee attack_type + 4d8 ladder is the
// START-OF-TURN bite, not a cast burst): the early leg stops the generic
// no-save attack path and routes to the force-record + row lane.
async function handleFaithfulHound(spell, playerStats, campaignName, mapName, characters) {
    if (spell.name && spell.name.toLowerCase() === 'faithful hound') {
        const action = {
            name: 'Faithful Hound',
            spell: spell,
            automation: spell.automation || { type: 'faithful_hound' },
        };
        const houndResult = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (houndResult) {
            return { handled: true, result: { automationPopup: houndResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

// Symbol (BOTH rulesets, lv7 Abjuration whose disk damage/dc bytes are the
// GLYPH's trigger payload, never a cast burst — owner ruling Theme 3,
// 2026-12-21): the 2024 row's dc+damage would otherwise roll a bogus
// 10d10-Necrotic AOE save the moment the glyph is inscribed, long before
// anything triggers it (the guardian_of_faith misclick class). The early leg
// consumes the cast and routes to the arm-glyph chooser lane. Neither row
// carries a disk automation block (census: rows carry none — authoring disk
// bytes would be a NEW owner sanction, public/** off-limits), so the
// automation token is SYNTHESIZED in code (this file's standing law).
async function handleSymbol(spell, playerStats, campaignName, mapName, characters) {
    if (spell.name && spell.name.toLowerCase() === 'symbol') {
        const action = {
            name: 'Symbol',
            spell: spell,
            automation: spell.automation || { type: 'symbol' },
        };
        const symbolResult = await executeHandler(action, playerStats, campaignName, mapName, characters);
        if (symbolResult) {
            return { handled: true, result: { automationPopup: symbolResult } };
        }
        return { handled: true };
    }
    return { handled: false };
}

export {
    handleTrueSeeing,
    handleArmorOfAgathys,
    handleGuardianOfFaith,
    handleFaithfulHound,
    handleSymbol,
};
