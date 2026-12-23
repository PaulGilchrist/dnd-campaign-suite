// MA-0268: Androsphinx Roar staged resolution. RAW: the sphinx roars up to
// 3 times before a long rest and each roar is LOUDER — the Nth click must
// resolve ONLY the Nth stage's canonical legs, never the conflated union of
// all three (pre-fix every click rolled 8d10 thunder + Deafened/Frightened/
// Prone regardless of stage):
//   Stage 1 (WIS DC 18): fail → frightened 1 minute, repeat save at the end
//     of each of its turns, success ends it. ZERO damage; success zero.
//   Stage 2 (WIS DC 18): fail → deafened AND frightened 1 minute, repeat
//     saves. ZERO damage; success zero.
//   Stage 3 (CON DC 18): fail → 8d10 thunder + prone; success → half damage,
//     not prone (dc_success half).
//
// Stage state rides the MA-0020 per-day counter (monsterSpellUses, keyed
// 'Roar' per monster, persisted in the runtime store, spend at prompt-confirm
// in saveProcessing.applySaveOutcome) — stage = used + 1, so there is NO
// second counter. The 3/day gate (maxUses:3 on the row) refuses the 4th
// click before this resolver runs (monsterAbilityUses.js gate + roar_refused
// log). Per-day counters reset at dawn GM-enforced — no monster long-rest
// hook consumer exists app-wide (MA-0215 precedent).
//
// The end-of-turn re-save legs for stages 1-2 arm via the existing MA-0048
// repeat_save seam (saveProcessing arms trackFrightfulPresence on a failed
// save: frightened te + 10-round 1-minute clock + turn-END repeat save).
// Residuals (documented, CLA-325 GM-enforced family): the re-save tracker is
// the Frightful Presence te (marker label + prompt copy read "Frightful
// Presence"), and stage-2 Deafened has no auto-expiry on the repeat-save
// success (the FP clock strips Frightened only) — GM sheds Deafened manually.
import { abilitySaveMaxUses, abilitySaveUseKey } from '../../encounters/monsterAbilityUses.js';

// demoted #1411 (dead-export batch): ZERO external importers (test lane mentions
// this constant in prose only — roarService.test.js never imports it); sole caller
// stagedRoarMaxUses below, whose null-side default (row authors no numeric
// uses) is pinned there — the fix#347 NaN-side arm retired in the
// no-legacy-compat sweep (2026-11-16, string-uses rows migrated numeric).
const STAGED_ROAR_MAX_DEFAULT = 3;

// Stage-canonical description + machine save_effect per stage (the stage
// sentences lifted verbatim from the canonical row prose). Both surfaces are
// swapped per stage because extractDamageDiceFromDescription FALLS BACK to
// parsing the description when damage_dice_primary is null — a stage 1/2
// click over the raw union description would still re-extract 8d10. Stage
// text carries ONLY its own condition words, so the conflated-union grant is
// structurally impossible once the swap lands; stage 1/2 texts carry no
// "Failure: N (dice)" pattern → the damageless-save branch always (zero
// damage honest); dc_success 'none' prints honest "No damage on successful
// save" copy.
const ROAR_STAGES = {
    1: {
        saveType: 'Wisdom',
        dcSuccess: 'none',
        damage: false,
        repeatSaveType: 'Wisdom',
        description: 'First Roar (1 of 3). The sphinx emits a magical roar. Each creature within 500 feet of the sphinx and able to hear the roar must make a saving throw. Each creature that fails a DC 18 Wisdom saving throw is frightened for 1 minute. A frightened creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. This roar deals no damage.',
        saveEffect: 'First Roar (1 of 3): Failure: frightened for 1 minute. The target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. Success: no effect. This effect deals no damage.',
    },
    2: {
        saveType: 'Wisdom',
        dcSuccess: 'none',
        damage: false,
        repeatSaveType: 'Wisdom',
        description: 'Second Roar (2 of 3). The sphinx emits a louder magical roar. Each creature within 500 feet of the sphinx and able to hear the roar must make a saving throw. Each creature that fails a DC 18 Wisdom saving throw is deafened and frightened for 1 minute. A frightened creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. This roar deals no damage.',
        saveEffect: 'Second Roar (2 of 3): Failure: deafened and frightened for 1 minute. The target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success. Success: no effect. This effect deals no damage.',
    },
    3: {
        saveType: 'Constitution',
        dcSuccess: 'half',
        damage: true,
        repeatSaveType: null,
        description: 'Third Roar (3 of 3). The sphinx emits its loudest magical roar. Each creature within 500 feet of the sphinx and able to hear the roar must make a saving throw. Each creature makes a DC 18 Constitution saving throw. On a failed save, a creature takes 44 (8d10) thunder damage and is knocked prone. On a successful save, the creature takes half as much damage and isn\'t knocked prone.',
        saveEffect: 'Third Roar (3 of 3): Failure: 44 (8d10) thunder damage and knocked prone. Success: half damage and not knocked prone.',
    },
};

export function isStagedRoarAction(action) {
    return action?.staged_roar === true;
}

// MA-1502: ROW-AUTHORED stage overrides (Sphinx of Valor Roar, DC 20 ladder) —
// the §88 rays[]/§MA-1436 variants[] structured-payload convention: one new
// key `roar_stages[]` whose dicts take precedence over the hardcoded
// androsphinx default table above when present. Rows WITHOUT the key
// (Androsphinx MA-0268) resolve byte-identically from ROAR_STAGES — the
// default table never sees Valor prose and vice versa. Per-stage values live
// IN the payload (§MA-1436: row-level save fields stay stage-neutral).
// Row-provided stage dict → swap-mech record (§45 complexity hoist twin).
// fixpass#1142 (S80 face [c]): the `?? 'Thunder'` fabrication is RETIRED — the
// type rides the dict's authored damage_type_primary; a damage-bearing stage
// with no authored type stamps honest null + loud error at buildRoarStageAction
// (the save lane's prose extractor derives the type from the stage's own book
// text). Damageless stage dicts (no dice) never carried a type through the
// builder's damageDice gate — byte-identical.
function authoredStageMech(authored) {
    return {
        saveType: authored.save_type,
        dcSuccess: authored.dc_success ?? 'none',
        damageDice: authored.damage_dice_primary ?? null,
        damageType: authored.damage_type_primary ?? null,
        description: authored.description,
        saveEffect: authored.save_effect,
        repeatSave: authored.repeat_save ?? null,
        saveDc: authored.save_dc ?? null,
        label: authored.label ?? null,
    };
}

// MA-0268 hardcoded table → the same swap-mech shape, byte-identical output
// (§45 complexity hoist twin — Androsphinx path). fixpass#1142 (S80 face [c]):
// the `?? 'Thunder'` fabrication is RETIRED (same honest-absence shape as
// authoredStageMech) — the Androsphinx disk row authors Thunder at row level.
function defaultStageMech(action, legacy) {
    return {
        saveType: legacy.saveType,
        dcSuccess: legacy.dcSuccess,
        damageDice: legacy.damage ? (action.damage_dice_primary ?? null) : null,
        damageType: legacy.damage ? (action.damage_type_primary ?? null) : null,
        description: legacy.description,
        saveEffect: legacy.saveEffect,
        repeatSave: legacy.repeatSaveType ? { condition: 'frightened', save_type: legacy.repeatSaveType, duration_minutes: 1 } : null,
        saveDc: null,
        label: null,
    };
}

function resolveStageMechanic(action, stage) {
    if (Array.isArray(action?.roar_stages)) {
        const authored = action.roar_stages[stage - 1];
        return authored ? authoredStageMech(authored) : null;
    }
    const legacy = ROAR_STAGES[stage];
    return legacy ? defaultStageMech(action, legacy) : null;
}

export function stagedRoarMaxUses(action) {
    const maxUses = abilitySaveMaxUses(action);
    // fix#347 retired by the no-legacy sweep (2026-11-16): string-uses rows
    // ('Darkness Aura' "1/Day" was the last disk carrier) are migrated
    // numeric on disk, and abilitySaveMaxUses now answers only a finite
    // number or null — no NaN can reach the label/stage readers anymore.
    return maxUses ?? STAGED_ROAR_MAX_DEFAULT;
}

// Stage number for the NEXT click, derived from the persisted per-day spend
// counter (monsterSpellUses[useKey]). Returns null for non-staged rows and
// when the counter shows the roar exhausted (the MA-0020 gate refuses that
// click before this runs — the null is a defensive guard, not the refusal).
export function roarStageNumber(action, storedUses) {
    if (!isStagedRoarAction(action)) return null;
    const maxUses = stagedRoarMaxUses(action);
    const useKey = abilitySaveUseKey(action);
    const used = Number(storedUses?.[useKey]) || 0;
    if (used >= maxUses) return null;
    return used + 1;
}

// Stage-swapped action copy: same save_dc/usage/name family, per-stage
// save_type, dc_success, damage dice/type (null on the damageless stages),
// machine save_effect and MA-0048 repeat_save object (save_type required —
// booleans silently kill the armer, MA-0147). The honest stage label
// "Roar N of 3" flows into the prompt, damage/condition/spend logs via
// context.actionName.
export function buildRoarStageAction(action, stage) {
    const mech = resolveStageMechanic(action, stage);
    if (!mech) return null;
    // fixpass#1142 (S80 face [c]): the builder's `?? 'Thunder'` leg is RETIRED
    // with the two mech tails above. The type rides the row's authored
    // damage_type_primary; a damage-bearing stage with NO authored type stamps
    // honest null + loud console.error — the save lane's prose extractor
    // (getDamageTypesForAction → extractDamageTypes, #1138 census §2) derives
    // the type from the stage's own book text. Disk census: both staged rows
    // (Androsphinx Roar row-level Thunder; Sphinx of Valor stage-3 dict
    // Thunder) author it → corrupt-only. Stages without dice never carried a
    // type through the damageDice gate — byte-identical.
    let stageDamageType = null;
    if (mech.damageDice) {
        stageDamageType = mech.damageType;
        if (!stageDamageType) {
            console.error(`[roarService] staged roar "${action.name}" stage ${stage} deals ${mech.damageDice} damage with NO authored damage_type_primary — stamping honest absence; the save lane derives the type from the stage's own prose.`);
        }
    }
    return {
        ...action,
        name: mech.label ?? `Roar ${stage} of ${stagedRoarMaxUses(action)}`,
        description: mech.description,
        ...(mech.saveDc != null ? { save_dc: mech.saveDc } : {}),
        save_type: mech.saveType,
        dc_success: mech.dcSuccess,
        damage_dice_primary: mech.damageDice,
        damage_type_primary: stageDamageType,
        save_effect: mech.saveEffect,
        repeat_save: mech.repeatSave,
    };
}

// Modal click seam (MonsterCardModal.handleSaveRoll, after the MA-0020 uses
// gate): returns the stage-adjusted action for this click, or null when the
// row is not staged / the stage is unresolvable (console.error on overrun so
// a bypassed gate is loud, not silent).
export function resolveRoarStageAction({ action, usesGate }) {
    if (!isStagedRoarAction(action)) return null;
    const maxUses = usesGate?.maxUses ?? stagedRoarMaxUses(action);
    const used = usesGate?.used ?? 0;
    const stage = used + 1;
    if (stage > maxUses) {
        console.error(`[roarService] MA-0268 stage overrun: ${action.name} stage ${stage} > max ${maxUses} — no stage resolution.`);
        return null;
    }
    return buildRoarStageAction(action, stage);
}
