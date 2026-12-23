import { createPipeline } from '../actionPipeline.js';
import { buildAttackRollDamageSteps } from './attackRollDamageSteps.js';
import { createObservers } from './observers.js';

/**
 * Build an action pipeline for the given action type.
 *
 * @param {object} action - The action being executed (attack, spell, etc.)
 * @returns {object} pipeline - A configured pipeline (call pipeline.run() to execute)
 *   (callers still pass playerStats as a second arg — it is no longer read here
 *   since the SSE milestone observer lane was removed, see registerObservers)
 */
// SSE milestone observers (sseObservers.js) removed 2026-11-18: their POST to
// /pipeline-event was captured by the change-data wildcard (mounted before the
// dedicated pipeline-events router), persisting a ghost `pipeline-event` bucket
// no client ever read — and the intended pipeline-<campaign>-<key> lane never
// fired. Dead lane removal per no-legacy policy; log rows still ride observers.js.
function registerObservers(pipeline) {
  for (const obs of createObservers()) {
    pipeline.observe(obs.event, obs.handler);
  }
}

function actionHasDamage(action) {
  return action?.damage || action?.hasDamage || action?.damageExpression;
}

function isAttackRollAction(action, hasDamage) {
  if (action?.type === 'weapon_attack' || action?.weaponType) return true;
  // Attack roll: damage that is not spell damage
  return !!hasDamage && !action?.autoDamageSchool && !action?.spellType;
}

function selectStepBuilders(action) {
  const hasDamage = actionHasDamage(action);
  if (isAttackRollAction(action, hasDamage)) return buildAttackRollDamageSteps;
  // Census S72 / fixpass #1149 (owner ruling 2026-12-22, Class E DELETE): the
  // direct-spell lane (directSpellDamageSteps.js — buildDirectSpellDamageSteps with its
  // spellHousekeeping / spellContext / spellRollDamage / spellFeatureRiders /
  // spellOverchannel / spellProceedToDamage steps) was production-dead on TWO independent
  // bars, re-verified at the 100% level at removal time (#1104's trace re-derived at
  // current bytes): NEVER ASSEMBLED — every production path into this router flows through
  // normalizeAutoDamage, and buildNormalizedAttack stamps weaponType UNCONDITIONALLY
  // (useAttackDamageResolution.js:529), so isAttackRollAction (:34) always wins first and
  // the removed spell arm's predicate (¬attack ∧ spell-flagged) was the empty set in
  // production — pinned fix#344(b) useAttackDamageResolution.test.jsx:198-210; NEVER RUN —
  // the chain's head event 'spell:do' had NO emitter anywhere in the repo, and both
  // production run() call sites start the chain at 'housekeeping:do' only
  // (useAttackDamageResolution.js:508/:1188), so even a hypothetically assembled spell
  // pipeline matched no subscriber and executed zero steps (actionPipeline.js:27-28).
  // The caution-flagged spell-lane twins (CLA-279 / fix#1468 Empowered Evocation / Blessed
  // Strikes / Elemental Affinity / Radiant Soul comments) were dead-lane mirrors of the
  // live implementations — execution/damageCalculation.js (computeEmpoweredEvocation /
  // computeBlessedStrikes / computeRadiantSoul), attackRollDamageCalc.js (:24-30/:37-58)
  // and attackPostProcessing.js (:497-498) — verified untouched by this deletion.
  // Spell-flagged raw shapes now fall through to the zero-step pipeline below (silent
  // no-op, routing-table-pinned in index.test.js). Same-class removal as the generic lane.
  // Census #1063/#1064: the generic lane (buildGenericSteps) was aspirational-from-birth —
  // wired in the SAME commit that added it (9447923a2, Phase 2.1.2) yet unreachable at every
  // predicate since: this arm required hasDamage && ¬attack && ¬spell, but bare damage is
  // claimed by :isAttackRollAction and any spellType/autoDamageSchool escape was captured by
  // isDirectSpellAction (empty set), and the lane's chain starts at 'generic:do' which no
  // production caller ever runs (call sites run 'housekeeping:do' only — cited line numbers
  // have since drifted; the current run() sites are :508/:1188, see the S72 record above).
  // Its contract (roll autoFormulaOverride || attack.damage → proceedWithDamage) is absorbed
  // verbatim by the attack lane (attackRollDamageCalc.js:62-67) and — at the time — the
  // spell lane. 2026-12-22 addendum (S72/#1149): the spell lane was itself deleted (record
  // above), so the attack-lane absorption is the SURVIVING one; isDirectSpellAction went
  // with the spell lane.
  // Nothing routes here: non-damage actions get a zero-step pipeline (silent no-op, pinned).
  return null;
}

export function buildPipelineForAction(action) {
  const pipeline = createPipeline();

  registerObservers(pipeline);

  // Register steps based on action type
  const buildSteps = selectStepBuilders(action);
  if (buildSteps) {
    for (const step of buildSteps()) {
      pipeline.step(step);
    }
  }

  return pipeline;
}
