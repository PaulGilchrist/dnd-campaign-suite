import { handle as handleShapechangeHandler } from '../../../../automation/handlers/spells/shapechangeHandler.js';
import { getCombatContext } from '../../../combat/damageUtils.js';

// CLA-392: Words of Creation spread — the spell ALWAYS affects the resolved
// first target, plus the optional second creature in metaCtx.multiTarget.
// The old if/else applied to multiTarget OR first target, silently skipping
// the first when a second was chosen. The 10-ft second-target gate has no
// live position seam on this chooser path (gridless lenient pass — adjudicated).
async function handlePowerWordHeal({ spell, metaCtx, getTargetInfo, playerStats, campaignName, applyPowerWordHealToTarget }) {
    // #1471 guard-first law: this was the file's sole unguarded name deref
    // (:10-vs-:26 asymmetry) — a nameless envelope TypeError-killed the arm
    // at the head of the hub trigger chain (execution/index.js:741 runs this
    // FIRST, before the guarded kill twin), dying the whole cast flow.
    if (spell.name && spell.name.toLowerCase() === 'power word heal') {
        const target = await getTargetInfo();
        const firstTargetName = target?.name || null;
        const sharedCombatSummary = (firstTargetName || metaCtx?.multiTarget) ? await getCombatContext(campaignName) : null;
        if (firstTargetName) {
            await applyPowerWordHealToTarget(firstTargetName, playerStats, campaignName, sharedCombatSummary);
        }
        if (metaCtx?.multiTarget && metaCtx.multiTarget !== firstTargetName) {
            await applyPowerWordHealToTarget(metaCtx.multiTarget, playerStats, campaignName, sharedCombatSummary);
        }
        return { handled: true };
    }
    return { handled: false };
}

async function handlePowerWordKill({ spell, metaCtx, getTargetInfo, playerStats, campaignName, applyPowerWordKillToTarget }) {
    if (spell.name && spell.name.toLowerCase() === 'power word kill') {
        const target = await getTargetInfo();
        const firstTargetName = target?.name || null;
        const sharedCombatSummary = (firstTargetName || metaCtx?.multiTarget) ? await getCombatContext(campaignName) : null;
        if (firstTargetName) {
            await applyPowerWordKillToTarget(firstTargetName, playerStats, campaignName, sharedCombatSummary);
        }
        if (metaCtx?.multiTarget && metaCtx.multiTarget !== firstTargetName) {
            await applyPowerWordKillToTarget(metaCtx.multiTarget, playerStats, campaignName, sharedCombatSummary);
        }
        return { handled: true };
    }
    return { handled: false };
}

function handleMassSuggestion(spell, spellSaveDc, playerStats, campaignName, characters) {
    if (spell.name && spell.name.toLowerCase() === 'mass suggestion' && spellSaveDc) {
        // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
        // retired `|| 6` tail fabricated Mass Suggestion's base level onto a
        // corrupt cast row, and the payload value paid the slot at confirm
        // (MassSuggestionModal.consumeMassSuggestionSlot prepareSpellCast).
        // Validate-first (== null — a legal level 0 flows through), loud
        // console.error naming the defect + the corrupt row, honest refusal
        // ({ handled: false } — the lane declines; the cast falls through to the
        // dispatch-table service lane, whose #1063 guard throws on the same
        // corrupt face). No modal, zero writes.
        if (spell.slotLevel == null && spell.level == null) {
            console.error(`[modalSpells.massSuggestion] handleMassSuggestion: refusing the chooser modal — slot level is missing (spell.slotLevel and spell.level); corrupt spell row "${spell.name}". No modal, no write.`);
            return { handled: false };
        }
        return {
            handled: true,
            result: {
                automationPopup: {
                    type: 'modal',
                    modalName: 'massSuggestion',
                    payload: {
                        action: { name: 'Mass Suggestion', automation: { type: 'mass_suggestion' } },
                        playerStats,
                        campaignName,
                        saveType: 'WIS',
                        saveDc: spellSaveDc,
                        // SP-079 (§CLA-208 pay-at-open family): the open lane forwarded
                        // _deferChooserSlotPayment without paying — the chooser's confirm
                        // consumes the slot + logs the cast once (MassSuggestionModal).
                        deferSlotPayment: !!spell._deferChooserSlotPayment,
                        slotLevel: spell.slotLevel || spell.level,
                        // Class C #1178 (S111 — the #1171 S91 F-1 casting_time family,
                        // the corrupt-row sibling of the MassSuggestionModal F-c guard):
                        // the retired `|| 'Action'` tail FABRICATED the chooser's casting
                        // time onto a corrupt cast row — a value that lands on the
                        // type:'spell' cast log row via consumeMassSuggestionSlot
                        // (display/audit only; prepareSpellCast receives just
                        // { name, level }). Disk census: BOTH rulesets author
                        // casting_time (5e '1 action' / 2024 'Action'), so the tail was
                        // corrupt-only. The modal's #1171 F-c guard IS the loud catch:
                        // a corrupt row now flows `undefined` honestly into the payload
                        // and the modal guard fires at confirm (the log row then omits
                        // castingTime). The producer forwards VERBATIM — no second
                        // console.error here (that would double-log the same corrupt
                        // row at open AND confirm).
                        castingTime: spell.casting_time,
                        // #34(ii) roster transport (the #1002 shape, the handleSleep
                        // payload idiom): the App roster rides the payload into
                        // MassSuggestionModal so its inline charm-immunity gate can
                        // consult the PLAYER face. Null when the cast flow supplies no
                        // roster (the oracle's monster face is then the enforced face).
                        characters: characters || null,
                    },
                },
            },
        };
    }
    return { handled: false };
}

function handleCalmEmotions(fullSpell, spellSaveDc, playerStats, campaignName, metaCtx) {
    if (fullSpell.name && fullSpell.name.toLowerCase() === 'calm emotions' && fullSpell.dc) {
        const calmEmotionsModalPayload = {
            action: { name: 'Calm Emotions', automation: { type: 'calm_emotions' } },
            playerStats,
            campaignName,
            saveType: 'CHA',
            saveDc: spellSaveDc,
            activeOverlay: null,
            metamagicCareful: metaCtx?.metamagicCareful || false,
            metamagicHeighten: metaCtx?.metamagicHeighten,
        };
        return {
            handled: true,
            result: {
                automationPopup: {
                    type: 'modal',
                    modalName: 'calmEmotions',
                    payload: calmEmotionsModalPayload,
                },
            },
        };
    }
    return { handled: false };
}

function handleHypnoticPatternEarly({ fullSpell, spellSaveDc, playerStats, campaignName, metaCtx, innateSorceryActive, characters }) {
    if (fullSpell.name && fullSpell.name.toLowerCase() === 'hypnotic pattern' && fullSpell.dc) {
        const hypnoticInnateBonus = innateSorceryActive ? 1 : 0;
        const hypnoticModalPayload = {
            action: { name: 'Hypnotic Pattern', automation: { type: 'hypnotic_pattern' } },
            playerStats,
            campaignName,
            saveType: 'WIS',
            saveDc: spellSaveDc + hypnoticInnateBonus,
            // #35 roster transport (the #1002 shape, the handleSleep payload
            // idiom): the App roster rides the payload into HypnoticPatternModal
            // so its inline condition-immunity gate (ruling 5.7 — the SAME oracle
            // the registered handler enforces) can consult the PLAYER face. Null
            // when the cast flow supplies no roster (the oracle's roster-miss
            // law then leaves the target not immune — the save proceeds, exactly
            // as the handler lane degrades).
            characters: characters || null,
            activeOverlay: null,
            metamagicCareful: metaCtx?.metamagicCareful || false,
            metamagicHeighten: metaCtx?.metamagicHeighten,
        };
        return {
            handled: true,
            result: {
                automationPopup: {
                    type: 'modal',
                    modalName: 'hypnoticPattern',
                    payload: hypnoticModalPayload,
                },
            },
        };
    }
    return { handled: false };
}

function handleSleep({ fullSpell, spellSaveDc, playerStats, campaignName, metaCtx, characters }) {
    if (fullSpell.name && fullSpell.name.toLowerCase() === 'sleep') {
        if (fullSpell.dc) {
            // 2024 SAVE face (the row carries dc — the book-true 2024 save model:
            // save → Incapacitated → repeat → Unconscious, verified vs SRD 5.2
            // mirrors). Payload byte-identical (pinned earlyReturns-modal :716).
            const sleepModalPayload = {
                action: { name: 'Sleep', automation: { type: 'sleep' } },
                spell: fullSpell,
                playerStats,
                campaignName,
                saveType: 'WIS',
                saveDc: spellSaveDc,
                characters: characters || null,
                metamagicCareful: metaCtx?.metamagicCareful || false,
                metamagicHeighten: metaCtx?.metamagicHeighten,
            };
            return {
                handled: true,
                result: {
                    automationPopup: {
                        type: 'modal',
                        modalName: 'sleep',
                        payload: sleepModalPayload,
                    },
                },
            };
        }
        // 5e HP-POOL face (S247 FACE 2 — owner ruling 2026-12-23; 2014 PHB p.276:
        // NO save — "Roll 5d8; the total is how many hit points of creatures this
        // spell can affect"). The 5e row carries NO dc (#1257 stripped the fabricated
        // save block — a verbatim copy of the 2024 block — markers-only), so this
        // branch is the book-true HP-pool model the app GM-adjudicated until now.
        // The modal collects the creatures the table declares to be in the 20-foot
        // sphere (the app's list-selection AoE doctrine — the 2024 face is the
        // precedent); resolveSleepHpPoolSpell rolls the 5d8 pool + resolves
        // ascending-current-HP coverage. NO save fields ride this payload (5e Sleep
        // has no save); hpPool:true is the modal's face discriminator.
        return {
            handled: true,
            result: {
                automationPopup: {
                    type: 'modal',
                    modalName: 'sleep',
                    payload: {
                        action: { name: 'Sleep' },
                        spell: fullSpell,
                        playerStats,
                        campaignName,
                        characters: characters || null,
                        hpPool: true,
                    },
                },
            },
        };
    }
    return { handled: false };
}

// S291 (owner ruling 2026-12-23 — "all book written rules to be honestly
// implemented"; Class C family-extension of S247's #1337 HP-pool wiring): the
// 5e Color Spray HP-POOL face — the MIRROR of handleSleep's 5e no-dc branch.
// 2014 PHB p.222: NO save — "Roll 6d10; the total is how many hit points of
// creatures this spell can affect". #1264 stripped the 5e row's fabricated save
// block (a verbatim copy of the 2024 row) markers-only, leaving the book-true
// HP-pool model GM-adjudicated; this arm implements it. The 2024 row (dc CON —
// the book-true 2024 save model: CON save, blinded on a failed save) DECLINES
// here (!fullSpell.dc) and keeps its landed save-path lane (saveOnlyHandler's
// blinded staging) — the dc-presence discriminator is handleSleep's, roles
// mirrored. The modal collects the creatures the table declares to be in the
// 15-foot cone originating from the caster (the app's list-selection AoE
// doctrine — the S247 Sleep precedent); resolveColorSprayHpPoolSpell rolls the
// 6d10 pool + resolves ascending-current-HP coverage on confirm. NO save fields
// ride this payload (5e Color Spray has no save); ColorSprayModal is SINGLE-
// FACE (the 2024 save face never routes here), so it carries no hpPool face
// discriminator and NO characters roster transport (the book names NO immunity
// clause for this spell — the gates read the targets' own activeConditions in
// the runtime store; there is no player-roster oracle to feed, contrast 5e
// Sleep's undead/charm-immune gate).
function handleColorSpray({ fullSpell, playerStats, campaignName }) {
    if (fullSpell.name && fullSpell.name.toLowerCase() === 'color spray' && !fullSpell.dc) {
        return {
            handled: true,
            result: {
                automationPopup: {
                    type: 'modal',
                    modalName: 'colorSpray',
                    payload: {
                        action: { name: 'Color Spray' },
                        spell: fullSpell,
                        playerStats,
                        campaignName,
                    },
                },
            },
        };
    }
    return { handled: false };
}

function handleConfusionEarly({ fullSpell, spell, metaCtx, spellSaveDc, playerStats, campaignName, mapName, characters, triggerConfusion }) {
    if (fullSpell.name && fullSpell.name.toLowerCase() === 'confusion' && fullSpell.dc) {
        return {
            handled: true,
            result: (async () => {
                // #1002: characters rides metaCtx into the service (handleStinkingCloud
                // :371 idiom), which forwards it to the handler's cast-time immunity gate.
                await triggerConfusion(spell, { ...metaCtx, spellSaveDc, characters }, playerStats, campaignName, mapName);
                return { handled: true };
            })(),
        };
    }
    return { handled: false };
}

function handleShapechange({ fullSpell, metaCtx, playerStats, campaignName, mapName, characters }) {
    if (fullSpell.name && fullSpell.name.toLowerCase() === 'shapechange') {
        const action = {
            name: fullSpell.name,
            spell: fullSpell,
            automation: { type: 'shapechange' },
            metaCtx: { ...metaCtx, characters },
        };
        return {
            handled: true,
            result: (async () => {
                const popup = await handleShapechangeHandler(action, playerStats, campaignName, mapName, characters);
                if (popup) {
                    return { automationPopup: popup };
                }
                return null;
            })(),
        };
    }
    return { handled: false };
}

// fix#308 orphan-retire (fix#296 collateral, self-queued at test-maintain-bugs.md:1462):
// handleFear RETIRED — zero production importers post-#296 (execution/index.js:31 omits
// it; its :279-era hub arm was deleted double-dead). Fresh whole-repo census found NO
// remaining emitter of modalName:'fear': the live fear route is disk automation.type
// 'fear' (spells.json BOTH rulesets) -> :1021 handleGenericAutomation -> DIRECT
// fearHandler (automation/index.js:516; fearService deleted fix#294). Tombstone pins:
// earlyReturns-noDamage.test.js :651-era zero-dispatch tripwire + noformula-modals
// 'fear — direct generic route'. Coordinated cluster: executor consumer key
// (useSpellCastExecutor.js fear:'fearModal'), SecondaryModals fearModal mount lane,
// and FearModal.jsx retired in the same pass, all census-dead.

function handleConjureVolley(spell, fullSpell) {
    if (spell.name && spell.name.toLowerCase() === 'conjure volley') {
        const description = fullSpell.description ? fullSpell.description.join(' ') : '';
        return {
            handled: true,
            result: {
                automationPopup: {
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Conjure Volley',
                        description: description,
                    },
                },
            },
        };
    }
    return { handled: false };
}

// fix#107 parity mirror (#1471 twin closure, ledger residual 'modalSpells:234-239
// old-regex-pair twin QUEUED'): these bytes MIRROR the silenceService fixed law
// VERBATIM — as of the #1413/#1420 dead-export census batch (2026-10-23) that
// excised the dead triggerSilence forwarder and its module-private parsers
// (FEET_TOKEN_RE/MILE_TOKEN_RE + aoeRadiusFromSize) from silenceService.js,
// THIS mirror is the SOLE home of the fixed parser law (handleSilence :279 is
// the live cast route home). numeric-first size (RAW 5e disk spells.json
// area_of_effect.size is NUMBER on ALL 89 aoe rows — the retired
// aoeSize.match(/(\d+)-foot-radius/) threw TypeError on it), plural feet/mile
// token set (retired /(\d+)-?foot/ matched ZERO plural forms), and LOUD
// refuse of out-of-contract tokens to the documented Silence RAW defaults
// 120ft range / 20ft sphere (no-fallbacks law — the gate is name==='silence'
// whose range is '120 feet' on BOTH disks, so any unmatched token here must
// be heard, not swallowed).
const FEET_TOKEN_RE = /^(\d+)\s*-?\s*(?:feet|foot|ft\.?)(?![a-z])/i;
const MILE_TOKEN_RE = /^(\d+)\s*-?\s*(?:miles|mile|mi\.?)(?![a-z])/i;
const RADIUS_TOKEN_RE = /^(\d+)\s*-?\s*(?:feet|foot|ft\.?)(?![a-z])/i;

function silenceRangeToFeet(rangeStr) {
    if (!rangeStr) return 120; // documented default: Silence RAW range = 120 feet (both disks)
    const token = String(rangeStr).trim();
    const feet = token.match(FEET_TOKEN_RE);
    if (feet) return parseInt(feet[1], 10);
    const miles = token.match(MILE_TOKEN_RE);
    if (miles) return parseInt(miles[1], 10) * 5280;
    console.error(`[modalSpells.silence] Unrecognized range token "${rangeStr}" — not a foot/mile count; Silence RAW default 120ft applies.`);
    return 120;
}

function silenceAoeRadiusFromSize(size) {
    if (size == null) return 20; // documented default: Silence is a 20-ft sphere
    if (typeof size === 'number') {
        // fixpass#1012 (Theme-1 die family — #1006 Class C follow-on): integer-and-
        // positive — isInteger subsumes isFinite; fractional area size (15.5 junk
        // radius) refused. The >0 floor and the loud documented-default refusal
        // stay verbatim; the integer path is byte-identical.
        if (Number.isInteger(size) && size > 0) return size;
        console.error(`[modalSpells.silence] Non-positive/non-integer numeric area_of_effect.size ${size} — 20ft sphere default.`);
        return 20;
    }
    if (typeof size === 'string') {
        const m = size.trim().match(RADIUS_TOKEN_RE);
        if (m) return parseInt(m[1], 10);
        console.error(`[modalSpells.silence] Unrecognized area_of_effect.size "${size}" — not a feet count; 20ft sphere default.`);
        return 20;
    }
    console.error(`[modalSpells.silence] Unexpected area_of_effect.size type ${typeof size} — 20ft sphere default.`);
    return 20;
}

function handleSilence({ spell, metaCtx, playerStats, campaignName, getCombatSummary }) {
    if (spell.name && spell.name.toLowerCase() === 'silence') {
        // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
        // retired `|| 2` tail fabricated Silence's base level onto a corrupt cast
        // row and shipped it to the target-selection payload. Validate-first
        // (== null — a legal level 0 flows through), loud console.error naming
        // the defect + the corrupt row, honest refusal ({ handled: false } — the
        // lane declines; the zone is not placed, no modal). No write.
        if (metaCtx?.slotLevel == null && spell.level == null) {
            console.error(`[modalSpells.silence] handleSilence: refusing the target-selection modal — slot level is missing (metaCtx.slotLevel and spell.level); corrupt spell row "${spell.name}". No modal, no write.`);
            return { handled: false };
        }
        const rangeFeet = silenceRangeToFeet(spell.range);
        const aoeRadius = silenceAoeRadiusFromSize(spell.area_of_effect?.size);
        const slotLevel = metaCtx?.slotLevel || spell.level;

        const combatSummary = getCombatSummary(campaignName) || { creatures: [], players: [] };
        const allCreatures = [
            ...combatSummary.players?.map(p => ({ name: p.name, type: 'player' })) || [],
            ...combatSummary.creatures?.map(c => ({ name: c.name, type: 'creature' })) || [],
        ];

        return {
            handled: true,
            result: {
                automationPopup: {
                    type: 'modal',
                    modalName: 'silenceTargetSelection',
                    payload: {
                        action: { name: 'Silence', automation: { type: 'silence', aoeRadius, range: rangeFeet } },
                        playerStats,
                        campaignName,
                        aoeRadius,
                        slotLevel,
                        activeOverlay: null,
                        creatureTargets: allCreatures,
                    },
                },
            },
        };
    }
    return { handled: false };
}

export {
    handlePowerWordHeal,
    handlePowerWordKill,
    handleMassSuggestion,
    handleCalmEmotions,
    handleHypnoticPatternEarly,
    handleConfusionEarly,
    handleShapechange,
    handleConjureVolley,
    handleSilence,
    handleSleep,
    handleColorSpray,
};
