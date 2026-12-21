import { getActiveCreatureName, getCurrentCombatRound, getCombatSummary } from '../../services/encounters/combatData.js'
import { assertCanAct } from '../../services/combat/assertCanAct.js'
import { refuseUnarmedAttackPress } from '../../services/combat/noTargetRefusal.js'
import { isLineOfSightEnforced, checkLineOfSight } from '../../services/combat/lineOfSightGate.js'
import { isCoverEnforced } from '../../services/combat/coverService.js'
import { getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js'
import { toggleBuff } from '../../services/automation/common/buffToggle.js'
import { addExpiration } from '../../services/rules/effects/expirations.js'
import { addEntry } from '../../services/ui/logService.js'
import { markOncePerTurn } from '../../services/automation/common/oncePerTurn.js'
import { endFriendsOnHostileAction } from '../../services/rules/features/friendsService.js'
import { endInvisibilityOnHostileAction } from '../../services/rules/features/invisibilityService.js'
import { selectBrutalStrikeRiders } from '../../services/combat/brutalStrikeSelection.js'
import { grantFleetStep } from '../../services/rules/features/fleetStepService.js'
import { rollWeaponSwing } from './useExtraAttackChain.js'
import { writeTargetEffectsBucket as defaultWriteTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js'

function readBrutalStrikeOffer(passives) {
    const brutalStrikePassives = selectBrutalStrikeRiders(passives);
    const brutalStrikePassive = brutalStrikePassives[0] || {};
    return {
        hasBrutalStrike: brutalStrikePassives.length > 0,
        brutalStrikeOptions: brutalStrikePassive.options || [],
        maxEffects: brutalStrikePassive.maxEffects || 1,
        riderName: brutalStrikePassive?.name || 'Brutal Strike',
    };
}

export default function useCharActionsAttackHandlers({
    cannotAct,
    buildCtx,
    rollAttack,
    exhaustionPenalty,
    playerName,
    campaignName,
    setModalState,
    specialActions,
    passives,
    playerStats,
    getRuntimeValue,
    setRuntimeValue,
    // Shared campaign-targetEffects writer (drain-to-evict). Injectable for
    // the chooser-lane tests exactly like setRuntimeValue above.
    writeTargetEffectsBucket = defaultWriteTargetEffectsBucket,
    setPopupHtml,
    beginExtraAttackChain,
}) {
    // CLA-274 Soulknife Psychic Blades action economy: the Attack-action blade
    // row stamps the round it attacks; the second-blade Bonus Action row is only
    // armed by a blade attack this round and is consumed once per round
    // (round-keyed latch re-arms on round change, CLA-109/CLA-273 pattern).
    const PSY_BLADE_ATTACK_ROUND_KEY = '_PsychicBlade_attack_round';
    const PSY_BLADE_SECOND_ROUND_KEY = '_PsychicBlade_secondBlade_round';

    function handleAttackClick(attack) {
        if (cannotAct) {
            refuseCannotActAttack(attack);
            return;
        }
        // 2026-11-18 sheet-attack no-target refusal (monster-chip TA-1116
        // parity): the sheet has no target picker — the armed target lives on
        // the initiative card. A weapon row pressed while the character's
        // combatSummary row carries NO targetName refuses LOUD, BEFORE the
        // action-slot charge, the _attackActionTakenRound/_bonusAction stamps,
        // the Reckless chooser and the invisibility/Friends hostile-action
        // ends (createLogAndShow keeps the deep backstop gate for the lanes
        // that press through this seam).
        if (refuseUnarmedAttack(attack)) return;
        // L5-003 §8.2: line-of-sight pre-check for enforced RANGED rows.
        // Runs BEFORE assertCanAct so a blocked shot never charges its slot
        // (denied refusals must not consume economy — plan §7.2 semantics).
        // Enforcement off ⇒ isLineOfSightEnforced is a synchronous false and
        // the whole click path is byte-identical to Levels 1–4.
        const losTarget = getTargetFromAttacker(getCombatSummary(campaignName), playerName)?.name || null;
        const shotRange = attack?.range ?? attack?.reach;
        // L5 §8.3: zones half-cover rides the SAME gate pass — either gate
        // live routes the click through the (async) map consult.
        if (losTarget && (isLineOfSightEnforced(campaignName, shotRange) || isCoverEnforced(campaignName, shotRange))) {
            checkLineOfSight({
                campaignName,
                attackerName: playerName,
                targetName: losTarget,
                range: attack?.range ?? attack?.reach,
                setPopupHtml,
                source: 'attack-row',
            }).then((los) => {
                if (los.allowed) runAttackClick(attack);
            });
            return;
        }
        runAttackClick(attack);
    }

    // The single attack-roll seam for every press continuation site (press,
    // Reckless/Brutal confirm + cancel). Arms the Extra Attack chain BEFORE
    // the roll so the chain watcher owns the popup host from swing one — a
    // fresh press replaces any leftover chain (see useExtraAttackChain).
    // The chain answers with the swing-1 ordinal when it armed (popup
    // affordance only); null (no chain / latch spent) keeps the popup face
    // byte-identical to a single-swing attack.
    function stageAttackRoll(attack) {
        const swing = beginExtraAttackChain?.(attack) || null;
        return rollWeaponSwing({ attack, buildCtx, rollAttack, exhaustionPenalty, swing });
    }

    function runAttackClick(attack) {
        // L5-001/002: enforcement gate (no-op while enforcement off). Bonus action
        // rows charge the bonusAction bucket; an attack roll charges its slot here
        // because this site executes immediately on allow (charge:true, plan §7.2).
        if (!assertCanAct({
            campaignName,
            creatureName: playerName,
            bucket: attack?.type === 'Bonus Action' ? 'bonusAction' : 'action',
            cannotAct,
            setPopupHtml,
            source: 'useCharActionsAttackHandlers',
            charge: true,
        }).allowed) return;
        if (gatePsychicBladeAttack(attack)) return;
        // CLA-143: arm after_attack_action triggers (Flurry of Blows, Patient
        // Defense, Step of the Wind) for this round — round-keyed latch on the
        // holder (CLA-274 _PsychicBlade_attack_round pattern), re-arms at round
        // wrap, never cleared by bonus-action lanes so one Attack action can arm
        // multiple FP options.
        if (attack?.type !== 'Bonus Action') {
            // B5-1 convergence (2026-12-20): canonical { round, activeCreature }
            // record (activeCreature = the HOLDER, FT-082 / markOncePerTurn twin) —
            // the CLA-143 readers (bonusActionAttackHandler Pole Strike gate ·
            // useCharActionsAutomation after_attack_action gate · grappler
            // Punch-and-Grab gate) read stored.round with the NaN-GATE fail-closed
            // matrix. Re-stamping same-round (Action Surge) is idempotent — the
            // key does not end in _usedRound, so the server latch guard never fires.
            setRuntimeValue(playerName, '_attackActionTakenRound', { round: getCurrentCombatRound(campaignName), activeCreature: playerName }, campaignName);
        }
        // CLA-405: a Bonus Action attack row resolves a Bonus Action — arm the
        // Fleet Step (lv11+ 2024 Open Hand Monk) Step-of-the-Wind grant for the
        // rest of this turn (holder-keyed round latch, SP-128 flag-lane shape).
        if (attack?.type === 'Bonus Action') {
            // FT-036: record the BA press round too — the auto-damage pipeline
            // flattens BA unarmed rows to type 'Action' at resolution
            // (normalizeAutoDamage), so the featureRiders-grappler consumer needs
            // this press-time stamp to exclude BA unarmed strikes from
            // Punch and Grab's "part of the Attack action" gate.
            // B5-1 convergence (2026-12-20): canonical { round, activeCreature } record.
            setRuntimeValue(playerName, '_bonusActionAttackRound', { round: getCurrentCombatRound(campaignName), activeCreature: playerName }, campaignName);
            grantFleetStep(playerStats, campaignName, attack?.name, attack?.automation)
                .catch((e) => { console.error('[useCharActionsAttackHandlers:fleet-step]', e); });
        }
        endFriendsOnHostileAction(playerName, campaignName);
        endInvisibilityOnHostileAction(playerName, campaignName);

        if (openRecklessChoiceModal(attack)) return;

        stageAttackRoll(attack).catch((e) => { console.error("[CharActions] Error:", e); });
    }

    // Returns true when the press was refused (loud `.mc-no-target-refusal`
    // popup + `<weapon>_refused` zero-spend log row, nothing rolled/stamped).
    function refuseUnarmedAttack(attack) {
        return refuseUnarmedAttackPress({
            combatSummary: getCombatSummary(campaignName),
            attackerName: playerName,
            actionName: attack?.name || 'Attack',
            setPopupHtml,
            log: (entry) => addEntry(campaignName, entry).catch((e) => { console.error("[useCharActionsAttackHandlers:no-target-refusal-log-error]", e); }),
        });
    }

    // RB-1115: the cannotAct press is loud in BOTH faces — the Stinking Cloud
    // refusal keeps its dedicated popup+log lane; any other blocking condition
    // routes through assertCanAct's shared popup lane (canTakeAction reason
    // copy, UI-only: zero rolls/writes).
    function refuseCannotActAttack(attack) {
        if (reportCannotActAttack(attack)) return;
        assertCanAct({
            campaignName,
            creatureName: playerName,
            bucket: attack?.type === 'Bonus Action' ? 'bonusAction' : 'action',
            cannotAct,
            setPopupHtml,
            source: 'useCharActionsAttackHandlers',
        });
    }

    // Returns true when the Stinking Cloud refusal face handled the press.
    function reportCannotActAttack(attack) {
        const cloudBlock = (getRuntimeValue('campaign', 'targetEffects', campaignName) || [])
            .some(te => te && te.effect === 'no_action_and_bonus_action' && te.target === playerName);
        if (cloudBlock) {
            addEntry(campaignName, {
                type: 'automation blocked',
                characterName: playerName,
                abilityName: attack?.name || 'Attack',
                description: `${playerName} is Poisoned by Stinking Cloud and can't take an Action or Bonus Action — attack refused.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[useCharActionsAttackHandlers:log-error]", e); });
            setPopupHtml('<b>Stinking Cloud</b><br/>You are Poisoned by Stinking Cloud and can\'t take an Action or a Bonus Action until the end of your current turn.<br/><span class="dice-roll-hint">click to dismiss</span>');
        }
        return cloudBlock;
    }

    // CLA-274: returns true when the click was refused (popup shown, no roll).
    // B5-1 single-shape reads (2026-12-20): both Psychic Blade round keys are the
    // canonical { round, activeCreature } records (the writers below stamp them);
    // each resolves to a provably finite round (the null leg = 0 — never stamped).
    // A corrupt face resolves NON-FINITE and the OLD bare reads were inconsistent —
    // the second-blade gate's `=== currentRound` read FALSE on NaN (FAILED OPEN,
    // allowing a second blade off a corrupt latch); the attack-round gate's
    // `!== currentRound` happened to refuse. FAIL CLOSED: loud console.error + the
    // gate's own refusal popup (the NaN leg rides the combined condition so the
    // popup is not duplicated) — zero writes.
    function gatePsychicBladeAttack(attack) {
        if (!attack?.isPsychicBlade) return false;
        const currentRound = getCurrentCombatRound(campaignName);
        if (attack.type !== 'Bonus Action') {
            setRuntimeValue(playerName, PSY_BLADE_ATTACK_ROUND_KEY, { round: currentRound, activeCreature: playerName }, campaignName);
            return false;
        }
        const secondBladeLatch = getRuntimeValue(playerName, PSY_BLADE_SECOND_ROUND_KEY, campaignName);
        const secondBladeRound = Number(secondBladeLatch == null ? 0 : secondBladeLatch.round);
        if (!Number.isFinite(secondBladeRound)) {
            console.error('[useCharActionsAttackHandlers] Refusing Psychic Blade second-blade gate — stored round latch is not a finite number:', playerName, PSY_BLADE_SECOND_ROUND_KEY);
        }
        if (secondBladeRound === currentRound || !Number.isFinite(secondBladeRound)) {
            setPopupHtml('<b>Psychic Blade</b><br/>You have already attacked with your second psychic blade this turn. The blade vanishes after the attack — manifest a new one with the Attack action on your next turn.<br/><span class="dice-roll-hint">click to dismiss</span>');
            return true;
        }
        const bladeLatch = getRuntimeValue(playerName, PSY_BLADE_ATTACK_ROUND_KEY, campaignName);
        const bladeAttackedRound = Number(bladeLatch == null ? 0 : bladeLatch.round);
        if (!Number.isFinite(bladeAttackedRound)) {
            console.error('[useCharActionsAttackHandlers] Refusing Psychic Blade attack-round gate — stored round latch is not a finite number:', playerName, PSY_BLADE_ATTACK_ROUND_KEY);
        }
        // NaN !== currentRound is true, so the corrupt leg already refuses here
        // (fail-closed) — the loud error above is the only addition.
        if (bladeAttackedRound !== currentRound) {
            setPopupHtml('<b>Psychic Blade</b><br/>Your Psychic Blades manifest when you take the Attack action or make an Opportunity Attack. Attack with your manifested blade before making the second-blade bonus attack.<br/><span class="dice-roll-hint">click to dismiss</span>');
            return true;
        }
        setRuntimeValue(playerName, PSY_BLADE_SECOND_ROUND_KEY, { round: currentRound, activeCreature: playerName }, campaignName);
        return false;
    }

    // CLA-044: refusal convention (playbook §5) — automation + <feature>_refused,
    // zero spend. Attack itself proceeds normally (Reckless advantage stays).
    function logBrutalStrikeRefused(riderName) {
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'brutal_strike_refused',
            name: riderName,
            description: `${riderName}: already used this turn — once per turn, chooser refused`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[useCharActionsAttackHandlers:refusal-log-error]', e); });
    }

    function computeChoiceState() {
        const hasRecklessFeature = specialActions?.some(
            a => a.effect === 'advantage_attacks_advantage_against' && a.trigger === 'first_attack_of_turn'
        );
        const activeBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName) || [];
        const isRecklessActive = activeBuffs.some(b => b.effect === 'advantage_attacks_advantage_against');
        // CLA-044/CLA-004-era: top-level activeCreatureName is truth (the cs
        // mirror frozen mid-walk made the latch comparison permanently stale,
        // re-offering the chooser every attack). Fall back to cs cache only.
        const currentCreature = getRuntimeValue('campaign', 'activeCreatureName', campaignName) || getActiveCreatureName(campaignName);
        const offeredValue = getRuntimeValue(playerName, '_recklessAttack_offeredThisTurn');
        const isOfferedThisTurn = offeredValue && offeredValue.activeCreature === currentCreature;

        const offer = readBrutalStrikeOffer(passives);
        const brutalStrikeUsedValue = getRuntimeValue(playerName, '_BrutalStrike_usedRound', campaignName);
        // Latch stamps the HOLDER (FT-082) and clears at round wrap
        // (navigationHandlers PLAYER_ROUND_LATCH_KEYS) — holder match spends it.
        const brutalStrikeUsedThisTurn = !!brutalStrikeUsedValue
            && (brutalStrikeUsedValue.activeCreature === playerName || brutalStrikeUsedValue.activeCreature === currentCreature);

        const recklessOwed = hasRecklessFeature && !isRecklessActive && !isOfferedThisTurn;
        const brutalActive = hasRecklessFeature && isRecklessActive && offer.hasBrutalStrike;
        const brutalOwed = brutalActive && !brutalStrikeUsedThisTurn;

        return { recklessOwed, brutalOwed, brutalSpentButActive: brutalActive && brutalStrikeUsedThisTurn, offer };
    }

    // Opens the Reckless Attack / Brutal Strike chooser when one is owed this
    // turn. Returns true when the modal consumed the click.
    function openRecklessChoiceModal(attack) {
        const { recklessOwed, brutalOwed, brutalSpentButActive, offer } = computeChoiceState();

        if (brutalSpentButActive) {
            logBrutalStrikeRefused(offer.riderName);
        }

        if (recklessOwed) {
            setModalState({ recklessAttackModal: { attack, mode: 'full', ...offer } });
            return true;
        }

        if (brutalOwed) {
            setModalState({ recklessAttackModal: { attack, mode: 'brutalOnly', hasBrutalStrike: true, brutalStrikeOptions: offer.brutalStrikeOptions, maxEffects: offer.maxEffects, riderName: offer.riderName } });
            return true;
        }
        return false;
    }

    function handleRecklessAttackConfirm(attack, brutalStrikeChoice) {
        toggleBuff(
            playerName,
            'Reckless Attack',
            { effect: 'advantage_attacks_advantage_against', duration: 'until_start_of_next_turn' },
            campaignName,
            playerName
        );
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Reckless Attack',
            description: `${playerName} uses Reckless Attack, granting advantage on the first attack roll on this turn`,
        }).catch((e) => { console.error("[useCharActionsAttackHandlers:log-error]", e); });
        addExpiration({ attackerName: playerName, targetName: playerName, effects: [
            { type: 'remove_active_buff', buffName: 'Reckless Attack' }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerName });
        const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        const hasRecklessEffect = storedEffects.some(te => te.effect === 'reckless_attack' && te.target === playerName);
        if (!hasRecklessEffect) {
            const newEffects = [...storedEffects, { target: playerName, source: playerName, effect: 'reckless_attack', duration: 'until_start_of_next_turn' }];
            writeTargetEffectsBucket(newEffects, campaignName);
        }
        // CLA-044: stamp the holder (top-level truth first) — the frozen cs
        // mirror stamp made the offered-latch unreadable next turn.
        const currentCreature = getRuntimeValue('campaign', 'activeCreatureName', campaignName) || getActiveCreatureName(campaignName);
        setRuntimeValue(playerName, '_recklessAttack_offeredThisTurn', { round: getCurrentCombatRound(campaignName), activeCreature: currentCreature }, campaignName);

        if (brutalStrikeChoice?.useBrutalStrike) {
            setRuntimeValue(playerName, '_brutalStrikeActive', true, campaignName);
            setRuntimeValue(playerName, '_brutalStrikeEffects', brutalStrikeChoice.effectChoices, campaignName);
            markOncePerTurn('Brutal Strike', '_BrutalStrike_usedRound', playerStats, campaignName).catch((e) => { console.error("[CharActions] Error:", e); });
            setRuntimeValue(playerName, '_brutalStrikeNoAdvantage', true, campaignName);
            const effectNames = brutalStrikeChoice.effectChoices.join(' + ') || 'no effect';
            const riderName = brutalStrikeChoice.riderName || 'Brutal Strike';
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: riderName,
                description: `${playerName} uses ${riderName} on ${attack.name} — ${effectNames}`,
            }).catch((e) => { console.error("[useCharActionsAttackHandlers:log-error]", e); });
        }

        setModalState({ recklessAttackModal: null });
        stageAttackRoll(attack).catch((e) => { console.error("[CharActions] Error:", e); }).finally(() => {
            if (brutalStrikeChoice?.useBrutalStrike) {
                setRuntimeValue(playerName, '_brutalStrikeNoAdvantage', null, campaignName);
                // CLA-044 sticky safety: the sticky is consumed synchronously
                // inside buildCtx; anything left after this lane is stale — clear it.
                clearBrutalStrikeSticky();
            }
        });
    }

    function handleRecklessAttackCancel(attack) {
        const currentCreature = getRuntimeValue('campaign', 'activeCreatureName', campaignName) || getActiveCreatureName(campaignName);
        setRuntimeValue(playerName, '_recklessAttack_offeredThisTurn', { round: getCurrentCombatRound(campaignName), activeCreature: currentCreature }, campaignName);
        setModalState({ recklessAttackModal: null });
        stageAttackRoll(attack).catch((e) => { console.error("[CharActions] Error:", e); });
    }

    // CLA-044 sticky safety: the arming attack is the consuming attack — if
    // no attack was threaded or the ctx fails, the sticky is cleared here so
    // it can never ride a later unrelated attack.
    function clearBrutalStrikeSticky() {
        setRuntimeValue(playerName, '_brutalStrikeActive', null, campaignName);
        setRuntimeValue(playerName, '_brutalStrikeEffects', null, campaignName);
    }

    function handleBrutalStrikeConfirm(brutalStrikeChoice, attack) {
        if (!attack) {
            console.error('[useCharActionsAttackHandlers] brutalOnly confirm without attack — not arming sticky');
            setModalState({ recklessAttackModal: null });
            return;
        }
        const consumed = !!brutalStrikeChoice?.useBrutalStrike;
        if (consumed) {
            setRuntimeValue(playerName, '_brutalStrikeActive', true, campaignName);
            setRuntimeValue(playerName, '_brutalStrikeEffects', brutalStrikeChoice.effectChoices, campaignName);
            markOncePerTurn('Brutal Strike', '_BrutalStrike_usedRound', playerStats, campaignName).catch((e) => { console.error("[CharActions] Error:", e); });
            const effectNames = brutalStrikeChoice.effectChoices.join(' + ') || 'no effect';
            const riderName = brutalStrikeChoice.riderName || 'Brutal Strike';
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: riderName,
                description: `${playerName} uses ${riderName} on ${attack.name} — ${effectNames}`,
            }).catch((e) => { console.error("[useCharActionsAttackHandlers:log-error]", e); });
        }
        setModalState({ recklessAttackModal: null });
        stageAttackRoll(attack).catch((e) => { console.error("[CharActions] Error:", e); }).finally(() => {
            // rollBrutalStrikeAttack consumes the sticky synchronously on the
            // hit path; anything still armed here is leftover — clear it.
            if (consumed) {
                clearBrutalStrikeSticky();
            }
        });
    }

    function handleBrutalStrikeCancel(attack) {
        clearBrutalStrikeSticky();
        setModalState({ recklessAttackModal: null });
        if (attack) {
            stageAttackRoll(attack).catch((e) => { console.error("[CharActions] Error:", e); });
        }
    }

    return {
        handleAttackClick,
        handleRecklessAttackConfirm,
        handleRecklessAttackCancel,
        handleBrutalStrikeConfirm,
        handleBrutalStrikeCancel,
    };
}
