import { sanitizeHtml } from '../../services/ui/sanitize.js';
import { formatDamageTypes } from '../../services/rules/combat/damageUtils.js';
import { canRollExpression } from '../../services/dice/diceRoller.js';
import { extractDamageDiceFromDescription, saveChipPlan } from './MonsterCardModal.jsx';
import { attackRowMissingToHit, extractConditionsFromSaveEffect, extractSpellNamesFromSpellcasting, extractSpellcastingSpellUses, getGatedMonsterReaction, monsterReactionUsesRemaining, formatActionUsage, isUtilitySpellCastRow, isZonePickerRow } from './MonsterCardHelpers.js';
import { monsterAbilitySaveUsesGate } from '../../services/encounters/monsterAbilityUses.js';
import { legendaryCheckRow, legendaryCheckLabel } from '../../services/encounters/monsterLegendaryUses.js';
import { monsterRechargeGate, rechargeDisplayText } from '../../services/encounters/monsterRecharge.js';
import { isSelfAuraRow } from '../../services/encounters/monsterSelfAura.js';
import { isMonsterSummonRow } from '../../services/encounters/monsterSummon.js';
import { isMonsterSelfBuffRow } from '../../services/encounters/monsterSelfBuff.js';
import { isMonsterGrantReactionRow } from '../../services/encounters/monsterGrantReaction.js';
import { isMonsterShapeShiftRow } from '../../services/encounters/monsterShapeShift.js';
import { isMonsterActionAdvisoryRow } from '../../services/encounters/monsterActionAdvisory.js';

function formatDamageTypeList(types) {
  return types.length > 0 ? formatDamageTypes(types) : '';
}

function rechargeSpent(gateInfo) {
  return !!gateInfo && !gateInfo.available;
}

// MA-0294: a spent attack-row chip mirrors the save-chip precedent
// (mc-dice-link-spell-spent) but stays clickable — the click routes to
// handleAttack's honest refusal popup/log.
function attackChipClass(rechargeOut) {
  return `mc-dice-link${rechargeOut ? ' mc-dice-link-spell-spent' : ''}`;
}

// First-press map-race gate (2026-11-20 CCC backlog): the modal fetches the
// active-map doc async on mount and the attack chip's commit path (handleAttack
// → resolvePressSpatialState → computeMapRangeState) measures range/cover from
// that snapshot — a press inside the fetch window measured gridless and rolled
// plain NORMAL past the normal band. While the fetch is PENDING the chip
// renders as an inert busy affordance (no onClick — the spent-chip/unclickable
// precedent every sibling chip-link uses — plus aria-busy/aria-disabled and
// the muted spent class) whose dice GLYPH swaps to the app-wide spinner idiom
// (`fa-spinner fa-spin`, the QuestBoard/NPCs/EncounterBuilder loading face) so
// a fast-clicking GM sees why the press is inert (2026-11-21 DDD backlog: the
// muted color alone was surfaced nowhere visually); it re-enables when the
// fetch settles, resolve or reject. With NO active map there is no fetch to
// await and the chip is never gated. Pending-OA chips are a different press
// surface (PendingOpportunity-AttackRow) and stay trigger-lenient untouched.
// Hoisted to its own component to hold the MonsterAction complexity ceiling
// (precedent: every *Link above).
function AttackChip({ action, onAttack, rechargeOut, spatialGatePending }) {
  if (spatialGatePending) {
    return (
      <span className="mc-dice-link mc-dice-link-spell-spent" data-kind="attack" role="button" tabIndex={0} aria-busy="true" aria-disabled="true" title="Loading map positions for range and cover — the attack chip re-enables once the map is ready">
        <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> +{action.attack_bonus}
      </span>
    );
  }
  return (
    <span className={attackChipClass(rechargeOut)} data-kind="attack" onClick={() => onAttack(action.name, action.attack_bonus, action)} role="button" tabIndex={0}>
      <i className="fa-solid fa-dice-d20" /> +{action.attack_bonus}
    </span>
  );
}

// MA-0031: recharge label — a spent row reads "(Recharge 6 — unavailable)".
// MA-0049: structured usage {recharge on roll, min_value 5} reads
// "(Recharge 5+)" — the rechargeDisplayText helper covers both shapes.
function RechargeNote({ action, rechargeOut }) {
  const rechargeText = rechargeDisplayText(action);
  if (rechargeText == null) return null;
  if (!rechargeOut) return <em> ({rechargeText})</em>;
  const label = /^recharge\b/i.test(rechargeText) ? rechargeText : `Recharge ${rechargeText}`;
  return <em> ({`${label} — unavailable`})</em>;
}

// MA-0014: unroll­able formulas (e.g. "1d8+3+spell level") must render as
// plain description text only — never a clickable chip that dies silently.
// MA-0286: attack rows with no authored attack_bonus must also render text
// only — a damage chip on an attack row is an auto-hit (no to-hit roll).
// MA-1071: save_dc:0 empty-noise decoy (household monsters.json authoring, MA-1021
// family) is NOT a save — mirror the MA-0551 Number(save_dc) > 0 convention so the
// DC0 row falls to this plain flat-damage lane instead of the save chip (Modal
// handleDamage stays save-inert at DC0 too). save_dc>0 rows byte-identical.
function ActionDamageLinks({ action, actionDamageFormula, actionDamageTypeLabel, onDamage }) {
  if (Number(action.save_dc) > 0 || action.attack_bonus != null || attackRowMissingToHit(action)) return null;
  const rollablePrimary = actionDamageFormula && canRollExpression(actionDamageFormula);
  const rollableSecondary = action.damage_dice_secondary != null && canRollExpression(action.damage_dice_secondary);
  if (!rollablePrimary && !rollableSecondary) return null;
  return (
    <>
      {rollablePrimary && (
        <span className="mc-dice-link" data-kind="damage" onClick={() => onDamage(action.name, actionDamageFormula, actionDamageTypeLabel, action)} role="button" tabIndex={0}>
          <i className="fa-solid fa-dice" /> {actionDamageFormula}
        </span>
      )}
      {rollableSecondary && (
        <span className="mc-dice-link" data-kind="damage" onClick={() => onDamage(action.name, action.damage_dice_secondary, actionDamageTypeLabel, action)} role="button" tabIndex={0}>
          <i className="fa-solid fa-dice" /> {action.damage_dice_secondary}
        </span>
      )}
    </>
  );
}

// MA-1016: utility-row chips (Ice Mephit "Fog Cloud") ride the MA-0020
// numeric uses/maxUses gate for the counter (row-level, no description
// "N/Day:" tier); rowUsesGate=null (every Spellcasting row) keeps the
// description-tier counter byte-identical.
function chipUsesFor(spellName, spellUses, spellUsesUsed, rowUsesGate) {
  const usesMax = spellUses[spellName] ?? (rowUsesGate ? rowUsesGate.maxUses : null);
  if (usesMax == null) return null;
  const used = spellUses[spellName] != null ? (Number(spellUsesUsed?.[spellName]) || 0) : rowUsesGate.used;
  return { usesMax, remaining: Math.max(0, usesMax - used) };
}

function SpellCastLinks({ action, spellUsesUsed, attackerCannotAct, onSpellCast, spellNames = null, rechargeOut = false, rowUsesGate = null, onReviewSpell = null }) {
  const names = spellNames ?? extractSpellNamesFromSpellcasting(action.description);
  if (names.length === 0) return null;
  const spellUses = extractSpellcastingSpellUses(action.description);
  const clickable = !attackerCannotAct;
  return (
    <>
      {names.map(spellName => {
        const chipUses = chipUsesFor(spellName, spellUses, spellUsesUsed, rowUsesGate);
        const remaining = chipUses ? chipUses.remaining : null;
        const usesMax = chipUses ? chipUses.usesMax : null;
        const spentClass = remaining === 0 || rechargeOut ? ' mc-dice-link-spell-spent' : '';
        return (
          <span
            key={spellName}
            className={`mc-dice-link mc-dice-link-spell${spentClass}`}
            data-kind="spell"
            onClick={clickable ? () => onSpellCast(action, spellName) : undefined}
            role="button"
            tabIndex={0}
          >
            <i className="fa-solid fa-hurricane" /> {spellName}{remaining != null && <em> ({usesMax}/Day · {remaining} left)</em>}
            {/* P4-01c review door (owner 2027-01-01): the GM reads a spell
                BEFORE casting without leaving the attack picker — the chip
                body still CASTS; this icon opens the read-only SpellCard on
                top (Cast Spell / Close live on the card). stopPropagation
                keeps the two presses separate; the door carries the row's
                OWN cast closure, so the card's Cast button rides the exact
                lane this chip would have (including the legendary delegate). */}
            {onReviewSpell && (
              <button
                type="button"
                className="mc-spell-review"
                title={`Read ${spellName} before casting`}
                aria-label={`Read ${spellName}`}
                onClick={(e) => { e.stopPropagation(); onReviewSpell(spellName, () => onSpellCast(action, spellName), clickable); }}
              >
                <i className="fa-solid fa-book-open" aria-hidden="true" />
              </button>
            )}
          </span>
        );
      })}
    </>
  );
}

function ActionSaveRoll({ action, attackerCannotAct, onSaveRoll, spellUsesUsed, rechargeOut = false }) {
  // MA-1071: the DC0 decoy (save_dc:0/save_type:"" empty-noise authoring, MA-1021
  // family) must NEVER arm the save lane — 0 ≠ null admitted every DC0 row, wiring
  // the rollable-dice branch chip to handleSaveRoll so each hit adjudicated vs a
  // guaranteed-success DC 0 and HALVED flat "Hit: X" damage (Pincer Staff). Mirror
  // the MA-0551 Number(save_dc) > 0 convention: DC<=0 renders no chip at all.
  if (action.save_dc == null || Number(action.save_dc) <= 0) return null;
  // MA-0560: rider-only composite rows (Death Dog Bite) arm NO damage on the
  // DC chip — the fixed primary pays full on the attack chip (MA-0551 fork);
  // the save adjudicates the condition rider alone. Other rows byte-identical.
  const plan = saveChipPlan(action, attackerCannotAct);
  const saveDamageFormula = plan.formula;
  const saveConditions = extractConditionsFromSaveEffect(action?.save_effect);
  const usesGate = monsterAbilitySaveUsesGate(action, spellUsesUsed);
  const usesNote = usesGate ? <em> ({usesGate.maxUses}/Day · {usesGate.remaining} left)</em> : null;
  const spentClass = (usesGate && usesGate.remaining === 0) || rechargeOut ? ' mc-dice-link-spell-spent' : '';
  const handleSaveRoll = () => {
    onSaveRoll(action, saveDamageFormula, saveConditions);
  };
  if (plan.rollable) {
    // MA-0035: the dice chip stays its clean formula text (existing exact-text
    // selectors intact); the labelled "DC N <Type>" save affordance renders as
    // a sibling clickable span (same handleSaveRoll), no per-row fork.
    return (
      <>
        <span className={`mc-dice-link${spentClass}`} data-kind="save" role="button" tabIndex={0} onClick={handleSaveRoll}>
          <i className="fa-solid fa-dice" /> {saveDamageFormula}{usesNote}
        </span>{' '}
        <span className={`mc-dice-link mc-dice-link-save mc-dice-link-save-clickable${spentClass}`} data-kind="save" role="button" tabIndex={0} onClick={handleSaveRoll}>
          DC {action.save_dc} {action.save_type}{usesNote}
        </span>
      </>
    );
  }
  return (
    <span className={`mc-dice-link ${plan.clickable ? 'mc-dice-link-save mc-dice-link-save-clickable' : 'mc-dice-link-save'}${spentClass}`} data-kind="save" onClick={plan.clickable ? handleSaveRoll : undefined} role="button" tabIndex={0}>
      DC {action.save_dc} {action.save_type}{usesNote}
    </span>
  );
}

// MA-1883: legendary spell-cast delegate chip row (Demogorgon "Cast a Spell
// (Costs 2 Actions)" → Spellcasting) — the master's MA-1879 spell chips
// render ON the legendary row with their live "(N/Day · X left)" counters
// (uses extracted from the MASTER description; MA-1879 markup lane). The
// press rides the legendary gate: spend the row's RAW parsed cost (2), then
// cast the NAMED spell through handleSpellCast — real DC, spells.json
// payload, charge tracking (MA-1853 inherit-BEFORE-collapse precedent;
// MA-1488 sole-press mandate). Byte-inert on every unstamped row.
function LegendarySpellCastLinks({ action, attackerCannotAct, legendaryGate, spellUsesUsed, onReviewSpell = null }) {
  const spellRow = action?.legendarySpellRow;
  if (!legendaryGate || !spellRow) return null;
  return (
    <SpellCastLinks
      action={spellRow}
      spellUsesUsed={spellUsesUsed}
      attackerCannotAct={attackerCannotAct}
      onSpellCast={(_spellRow, spellName) => legendaryGate(action, spellName)}
      onReviewSpell={onReviewSpell}
    />
  );
}

function GatedReactionLink({ def, remaining, attackerCannotAct, onClick }) {
  const clickable = !attackerCannotAct;
  return (
    <span
      className={`mc-dice-link${remaining === 0 ? ' mc-dice-link-spell-spent' : ''}`}
      data-kind="reaction"
      onClick={clickable ? onClick : undefined}
      role="button"
      tabIndex={0}
    >
      <i className={`fa-solid ${def.icon}`} /> {def.label}{remaining != null && <em> ({remaining} left)</em>}
    </span>
  );
}

function GatedReactionSlot({ action, attackerCannotAct, reactionUsesUsed, onGatedReaction }) {
  const def = getGatedMonsterReaction(action);
  if (!def) return null;
  return <GatedReactionLink def={def} remaining={monsterReactionUsesRemaining(action, reactionUsesUsed)} attackerCannotAct={attackerCannotAct} onClick={() => onGatedReaction(action)} />;
}

// MA-0021: legendary rows carry no numeric affordance (Lash/Psychic Drain) —
// the gated spend click lives on the row name so the economy can't be bypassed.
// MA-0051: an authored ability_check row ("Detect") gets a labelled skill-check
// chip instead of the generic expend — same gated click (spend first, MA-0021),
// and the click rolls d20+stat-block-mod via the modal's rollSkillCheck seam.
function LegendaryCheckLink({ action, attackerCannotAct, legendaryGate }) {
  const label = legendaryCheckLabel(action);
  const bonus = action.checkBonus;
  const sign = bonus != null && bonus < 0 ? '−' : '+';
  const modText = bonus != null ? `${sign}${Math.abs(bonus)}` : 'Roll';
  return (
    <span className={`mc-dice-link mc-dice-link-legendary mc-dice-link-check${attackerCannotAct ? ' mc-dice-link-spell-spent' : ''}`} data-kind="legendary" onClick={attackerCannotAct ? undefined : () => legendaryGate(action)} role="button" tabIndex={0} title={`Expend 1 legendary use — ${label} check d20 ${modText}`}>
      <i className="fa-solid fa-eye" /> {label} {modText}
    </span>
  );
}

function LegendarySpendLink({ action, attackerCannotAct, legendaryGate }) {
  if (!legendaryGate) return null;
  const formula = extractDamageDiceFromDescription(action?.description, action?.damage_dice_primary);
  // MA-1071 twin: a DC0 decoy is not a numeric affordance (MA-0551 >0 convention).
  // MA-1883: a spell-delegate row armed with gated spell chips (MA-1488
  // sole-press mandate) suppresses the generic expend — the spell chips ARE
  // the press surface, each spending the row's RAW cost then casting the
  // named spell (never the payload-less save shell the bare chip rolled).
  const numericAffordance = action.attack_bonus != null || Number(action.save_dc) > 0 || canRollExpression(formula) || Boolean(action.legendarySpellRow);
  if (numericAffordance) return null;
  if (legendaryCheckRow(action)) return <LegendaryCheckLink action={action} attackerCannotAct={attackerCannotAct} legendaryGate={legendaryGate} />;
  return (
    <span className={`mc-dice-link mc-dice-link-legendary${attackerCannotAct ? ' mc-dice-link-spell-spent' : ''}`} data-kind="legendary" onClick={attackerCannotAct ? undefined : () => legendaryGate(action)} role="button" tabIndex={0} title={`Expend 1 legendary use — ${action.name}`}>
      <i className="fa-solid fa-bolt" /> Expend Legendary
    </span>
  );
}

// MA-0554: save-less self-origin zone row (Darkmantle Darkness Aura) arms a
// te on the monster itself via resolveSelfAuraRow — the lair zone picker
// excludes the caster so it can never model self-auras. 1/Day counter rides
// the monsterSpellUses map (same note shape as SpellCastLinks); exhausted
// chips stay clickable and route the honest refusal.
function ZoneAuraLink({ action, spellUsesUsed, attackerCannotAct, onZoneAuraRow }) {
  if (!isSelfAuraRow(action)) return null;
  const radiusFt = Number(action.zone.radius_ft);
  const gate = monsterAbilitySaveUsesGate(action, spellUsesUsed);
  const usesNote = gate ? <em> ({gate.maxUses}/Day · {gate.remaining} left)</em> : null;
  const spentClass = gate && gate.remaining === 0 ? ' mc-dice-link-spell-spent' : '';
  const clickable = !attackerCannotAct && !!onZoneAuraRow;
  return (
    <span className={`mc-dice-link mc-dice-link-aura${spentClass}`} data-kind="aura" onClick={clickable ? () => onZoneAuraRow(action) : undefined} role="button" tabIndex={0} title={`Self aura — ${action.name}: ${action.zone.effect_key || 'lair_darkness'} on self, radius ${radiusFt} ft, no save`}>
      <i className="fa-solid fa-moon" /> {radiusFt}-ft Aura{usesNote}
    </span>
  );
}

// MA-0648: monster-side summon row (Drow Mage "Summon Demon") — automation
// {type:"monster_summon", options:[...]} arms a clickable summon chip that
// routes the coin-flip adjudication + combatSummary spawn in the modal.
// 1/Day counter rides the MA-0020 monsterSpellUses gate (numeric uses/
// maxUses); exhausted chips stay clickable and route the honest refusal.
// MA-1215: recharge-economy summon rows (Myconid Sovereign "Animating Spores"
// Recharge 3, no uses/maxUses) show the spent class from the live recharge
// map and stay clickable so the click routes the honest "Not Recharged"
// refusal; the RAW 24h/weeks clocks ride the advisory title text (§70) —
// rows WITHOUT duration_minutes never print a fabricated "10 min".
function SummonLink({ action, spellUsesUsed, attackerCannotAct, onSummonRow, rechargeOut = false }) {
  if (!isMonsterSummonRow(action)) return null;
  const gate = monsterAbilitySaveUsesGate(action, spellUsesUsed);
  const usesNote = gate ? <em> ({gate.maxUses}/Day · {gate.remaining} left)</em> : null;
  const spentClass = (gate && gate.remaining === 0) || rechargeOut ? ' mc-dice-link-spell-spent' : '';
  const clickable = !attackerCannotAct && !!onSummonRow;
  const durationText = action.automation.duration_minutes != null ? `${action.automation.duration_minutes} min` : 'GM-adjudicated';
  // Class A no-fallback (batch #466 family, monsterSummon.js shape): render
  // the authored range_ft verbatim; a data-hole row (missing/non-numeric)
  // omits the range clause — never a fabricated "60 ft". The loud
  // single-fire guard lives at the press seam (monsterSummon.js validate-
  // first refusal); the render path has no single-fire seam, so no
  // per-render console.error here.
  const rangeText = typeof action.automation.range_ft === 'number' ? `${action.automation.range_ft} ft, ` : '';
  return (
    <span className={`mc-dice-link mc-dice-link-summon${spentClass}`} data-kind="summon" onClick={clickable ? () => onSummonRow(action) : undefined} role="button" tabIndex={0} title={`Summon ${action.automation.options.map(o => `${o.monster}${o.chance != null ? ` (${Math.round(o.chance * 100)}%)` : ''}`).join(' or ')} — ${action.automation.count != null ? `count ${action.automation.count}, ` : ''}${rangeText}${durationText}`}>
      <i className="fa-solid fa-hat-wizard" /> Summon{usesNote}
    </span>
  );
}

// MA-0655: monster-side self-buff row (Duergar "Enlarge") — automation
// {type:"monster_self_buff", effect:"enlarge", rounds:N} arms a clickable
// self-grant chip routed to resolveMonsterSelfBuffRow in the modal (te on
// self + one merged expiry clock + spend). Uses counter rides the MA-0020
// monsterSpellUses gate; exhausted chips stay clickable and refuse honestly.
// MA-0694: a legendary gated child (Empyrean "Bolster") must NOT arm this
// ungated chip too — the shared legendary economy rides the single
// "Expend Legendary" chip (LegendarySpendLink → handleLegendaryRow: gate →
// already-bolstered refusal → spend → self-buff mechanic). Non-legendary
// self-buff rows (Duergar Enlarge/Invisibility) stay byte-identical.
function SelfBuffLink({ action, spellUsesUsed, attackerCannotAct, onSelfBuffRow, legendaryGate }) {
  if (!isMonsterSelfBuffRow(action) || legendaryGate) return null;
  const gate = monsterAbilitySaveUsesGate(action, spellUsesUsed);
  const usesNote = gate ? <em> ({gate.maxUses}/Day · {gate.remaining} left)</em> : null;
  const spentClass = gate && gate.remaining === 0 ? ' mc-dice-link-spell-spent' : '';
  const clickable = !attackerCannotAct && !!onSelfBuffRow;
  const label = action.name || action.automation.effect;
  const icon = action.automation.effect === 'invisible' ? 'fa-eye-slash' : action.automation.effect === 'ethereal' ? 'fa-ghost' : action.automation.effect === 'disguised' ? 'fa-user-secret' : 'fa-up-right-and-down-left-from-center';
  return (
    <span className={`mc-dice-link mc-dice-link-selfbuff${spentClass}`} data-kind="selfbuff" onClick={clickable ? () => onSelfBuffRow(action) : undefined} role="button" tabIndex={0} title={`Self buff — ${action.name}: te ${action.automation.effect} on self, ${action.automation.rounds || 10} rounds`}>
      <i className={`fa-solid ${icon}`} /> {label}{usesNote}
    </span>
  );
}

// MA-0882: monster-side grant-reaction row (Gnoll Pack Lord "Incite Rampage") —
// automation {type:"monster_grant_reaction", effect:"incite_rampage", range_ft:60}
// arms a clickable chip routed to resolveMonsterGrantReactionRow in the modal
// (te on the GM-armed target + ONE rounds:1 clock). Recharge 5-6 rides the live
// MA-0031 monsterRecharge map: a spent row gets the existing mc-dice-link-spell-
// spent class and its click routes the honest "Not Recharged" refusal. Rampage
// prerequisite stays §70 advisory on the grant log.
function GrantReactionLink({ action, attackerCannotAct, rechargeState, onGrantReactionRow }) {
  if (!isMonsterGrantReactionRow(action)) return null;
  const rechargeOut = rechargeSpent(monsterRechargeGate(action, rechargeState));
  const spentClass = rechargeOut ? ' mc-dice-link-spell-spent' : '';
  const clickable = !attackerCannotAct && !!onGrantReactionRow;
  // Class A no-fallback (batch #466 family): render the authored range_ft
  // verbatim; a data-hole row (missing/non-numeric) omits the "within N ft"
  // clause — never a fabricated "60 ft".
  const rangeText = typeof action.automation.range_ft === 'number' ? `within ${action.automation.range_ft} ft, ` : '';
  return (
    <span className={`mc-dice-link mc-dice-link-grantreaction${spentClass}`} data-kind="grantreaction" onClick={clickable ? () => onGrantReactionRow(action) : undefined} role="button" tabIndex={0} title={`Grant Reaction — ${action.name}: te ${action.automation.effect} on an armed target${rangeText}Recharge ${action.recharge || '5-6'} (Rampage prerequisite GM-adjudicated)`}>
      <i className="fa-solid fa-fire" /> Incite
    </span>
  );
}

// MA-1020: monster-side shape-shift row (Imp "Shape-Shift") — automation
// {type:"monster_shape_shift", effect:"shape_shift", forms:[...]} arms a
// clickable chip that opens the modal's form chooser (ShapeShiftModal,
// MA-0275 mc-overlay/sp-modal chrome); ONE form-row click stamps the form's
// Speed dict onto the combatSummary combatant (runMonster → card Speed row
// consumer). At Will — no uses gate (MA-0020 gate null §230); already-in-
// form refusals route through the resolver with zero writes.
function ShapeShiftLink({ action, attackerCannotAct, onShapeShiftRow }) {
  if (!isMonsterShapeShiftRow(action)) return null;
  const clickable = !attackerCannotAct && !!onShapeShiftRow;
  const formsText = action.automation.forms.map(f => f.name).join(' / ');
  return (
    <span className="mc-dice-link mc-dice-link-shapeshift" data-kind="shapeshift" onClick={clickable ? () => onShapeShiftRow(action) : undefined} role="button" tabIndex={0} title={`Shape-Shift — ${action.name}: choose ${formsText}; Speed swaps on self, At Will`}>
      <i className="fa-solid fa-shuffle" /> Shape-Shift
    </span>
  );
}

// MA-1212: monster-side save-less zone-grant row (Myconid Adult "Rapport Spores") —
// the ACTION-category twin of the MA-0043/MA-0595/MA-0596 lair zone rows:
// zone:{radius_ft,no_save:true,effect_key,noun,advisory} arms a clickable chip
// that opens the modal's zoneOnly area picker (handleLairZone — picker multi-selects
// creatures in the area, confirm registers the pre-registered te on each picker-
// SELECTED target with NO save and NO damage; §42 selection advisory gridless).
// NOT self-origin (MA-0554 self-aura grants on the monster itself — the picker
// excludes the caster) and never a save DC (the MA-1071 DC0 decoy gate stays).
function ZonePickerLink({ action, attackerCannotAct, onZonePickerRow }) {
  if (!isZonePickerRow(action)) return null;
  const radiusFt = Number(action.zone.radius_ft);
  const clickable = !attackerCannotAct && !!onZonePickerRow;
  return (
    <span className="mc-dice-link mc-dice-link-zone" data-kind="zone" onClick={clickable ? () => onZonePickerRow(action) : undefined} role="button" tabIndex={0} title={`Zone grant — ${action.name}: te ${action.zone.effect_key} on creatures in the ${radiusFt}-ft ${action.zone.noun || 'area'}, no save; picker selects targets (selection advisory)`}>
      <i className="fa-solid fa-cloud" /> {radiusFt}-ft Zone
    </span>
  );
}

// MA-1223: normal-action advisory row (Nalfeshnee "Teleport" — RAW pure
// self-relocation, formerly junk attack_bonus:0 → "+0" chip rolling bogus
// to-hit). The ACTION-category twin of the legendary advisory seam
// (LegendarySpendLink → resolveLegendaryRowMechanic :581) and the lair
// advisory seam: the advisory field arms a clickable chip routed to
// resolveMonsterActionAdvisoryRow in the modal — record-only ability_use
// popup + log, zero rolls, zero lastAttack pollution (CLA-320 GM-enforced).
// Gated on the advisory field AND !legendaryGate: legendary advisory rows
// keep riding the single gated "Expend Legendary" chip byte-identical (§37).
function AdvisoryLink({ action, attackerCannotAct, onAdvisoryRow, legendaryGate }) {
  if (!isMonsterActionAdvisoryRow(action) || legendaryGate) return null;
  const clickable = !attackerCannotAct && !!onAdvisoryRow;
  return (
    <span className="mc-dice-link mc-dice-link-advisory" data-kind="advisory" onClick={clickable ? () => onAdvisoryRow(action) : undefined} role="button" tabIndex={0} title={`Advisory — ${action.name}: ${action.advisory_message || 'GM-enforced (no engine consumer)'}`}>
      <i className="fa-solid fa-wind" /> {action.name}
    </span>
  );
}

// MA-1014: the spell-save_dc-only utility-row chip fork (Ice Devil "Ice
// Wall"). Hoisted out of MonsterAction to hold the complexity ceiling — the
// three-way choice (Spellcasting markup → spells.json-resolved utility names
// → generic save-shell) lives here, byte-inert for every non-utility row.
// MA-1959: non-"Spellcasting"-named spell-LIST row with numeric save_dc
// (Orcus "Wand Spellcasting") — the row-name XOR at :422 left the marked
// spell names inert plain text while the generic ActionSaveRoll shell was
// LIVE, silently substituting a bare no-effect save for a spell cast. The
// canonical spell-selection idiom "casts one of the following spells" arms
// SpellCastLinks ALONGSIDE the shell (chip+shell coexist): chips feed the
// MA-1879 cast lane (spells.json payload; the row's numeric save_dc rides
// every cast per the MA-0576 pair; charge tiers "1 Charge/2 Charges/7
// charges/regains 1d4+3" stay ADVISORY text — §70 codified: no charge-pool
// producer/consumer exists, so chips are ungated fire-by-design like the
// At-Will family). Rows without the idiom extract [] → SpellCastLinks null
// → the shell fragment is DOM-byte-identical (whole-DB census: Wand
// Spellcasting is the ONLY non-"Spellcasting"-named row carrying the
// idiom + <strong>/<em>-marked spell names + numeric save_dc).
function spellListNamesForSaveRow(action) {
  if (!/one of the following spells/i.test(action.description || '')) return [];
  return extractSpellNamesFromSpellcasting(action.description);
}

function SpellOrSaveLinks({ action, isSpellcastingRow, utilityNames, spellListNames, attackerCannotAct, onSpellCast, onSaveRoll, spellUsesUsed, rechargeOut, onReviewSpell = null }) {
  if (isSpellcastingRow) {
    return <SpellCastLinks action={action} spellUsesUsed={spellUsesUsed} attackerCannotAct={attackerCannotAct} onSpellCast={onSpellCast} onReviewSpell={onReviewSpell} />;
  }
  if (utilityNames.length > 0) {
    // MA-1014: chip "Wall of Ice" routes the modal's recharge-gated
    // advisory cast (resolveUtilitySpellCastRow) on the formerly inert
    // spell_save_dc-only row; spent recharge gets the existing
    // mc-dice-link-spell-spent class and its click routes the honest
    // "Not Recharged" refusal (MA-0031/MA-0963 precedents).
    // MA-1016: row-level numeric uses/maxUses (Ice Mephit "Fog Cloud"
    // 1/Day) ride the same chip as a "(1/Day · N left)" counter + spent
    // class via the MA-0020 gate; exhausted chips stay clickable and the
    // resolver refuses honestly (MA-0633 byte-shape).
    const rowUsesGate = monsterAbilitySaveUsesGate(action, spellUsesUsed);
    return <SpellCastLinks action={action} spellUsesUsed={spellUsesUsed} attackerCannotAct={attackerCannotAct} onSpellCast={onSpellCast} spellNames={utilityNames} rechargeOut={rechargeOut} rowUsesGate={rowUsesGate} onReviewSpell={onReviewSpell} />;
  }
  // MA-1488 sole-press mandate: a gated reaction row's GatedReactionSlot is
  // the ONLY press surface — the generic save shell adjudicates vs a bare
  // armed target with no trigger event and spends nothing (Spectator Spell
  // Reflection live repro: fired ANY time, half-leaked on save success).
  // MA-0694 legendary-gate suppression precedent; byte-inert on every
  // non-gated save row.
  if (getGatedMonsterReaction(action)) return null;
  // MA-1071: DC0 decoy never arms the save shell (MA-0551 >0 convention twin).
  if (Number(action.save_dc) > 0) {
    // MA-1959 chip+shell coexistence (see spellListNamesForSaveRow): the
    // five marked spell names render spell chips BEFORE the untouched
    // DC shell; non-idiom rows pass spellNames=[] → SpellCastLinks null →
    // byte-identical single-shell output.
    return (
      <>
        <SpellCastLinks action={action} spellUsesUsed={spellUsesUsed} attackerCannotAct={attackerCannotAct} onSpellCast={onSpellCast} spellNames={spellListNames} onReviewSpell={onReviewSpell} />
        <ActionSaveRoll action={action} attackerCannotAct={attackerCannotAct} onSaveRoll={onSaveRoll} spellUsesUsed={spellUsesUsed} rechargeOut={rechargeOut} />
      </>
    );
  }
  return null;
}

// MA-1014: spell_save_dc-only zone/utility row (Ice Devil "Ice Wall") —
// markup-marked spell names pre-filtered against the modal's spells.json
// name index, so mid-prose emphasis (§161) and unresolvable names (§158)
// never arm a fake chip. Null index (not yet loaded / tests) = zero chips.
function utilitySpellNamesFor(action, spellNameIndex) {
  if (!spellNameIndex || !isUtilitySpellCastRow(action)) return [];
  return extractSpellNamesFromSpellcasting(action.description).filter(name => spellNameIndex.has(name));
}

// MA-1959 (complexity hoist, §45): the legendary-existence of BOTH spell-name
// arms — gated rows stay byte-identical on their sole press surface (MA-0694
// utility-lane precedent byte-shape, extended to the spell-list fork).
function gatedSpellNamesFor(action, legendaryGate, spellNameIndex) {
  if (legendaryGate) return { utilityNames: [], spellListNames: [] };
  return { utilityNames: utilitySpellNamesFor(action, spellNameIndex), spellListNames: spellListNamesForSaveRow(action) };
}

// The incapacitated gate around the attack chip, hoisted to hold the §45
// complexity ceiling on MonsterAction (the file's own sibling-helper pattern —
// every row byte-identical).
function AttackChipGate({ action, attackerCannotAct, onAttack, rechargeOut, spatialGatePending }) {
  const actionHasAttack = action.attack_bonus != null;
  if (!actionHasAttack || attackerCannotAct) return null;
  return <AttackChip action={action} onAttack={onAttack} rechargeOut={rechargeOut} spatialGatePending={spatialGatePending} />;
}

export function MonsterAction({ action, index, attackerCannotAct, spatialGatePending = false, onAttack, onDamage, onSaveRoll, onSpellCast, spellUsesUsed = {}, reactionUsesUsed, onGatedReaction, legendaryGate, rechargeState = {}, onZoneAuraRow, onSummonRow, onSelfBuffRow, onGrantReactionRow, onShapeShiftRow, onZonePickerRow, onAdvisoryRow, spellNameIndex = null, onReviewSpell = null }) {
  // MA-0031: recharge rows track spend/recharge state in the monsterRecharge
  // runtime map; a spent row reads "(Recharge 6 — unavailable)" and refuses.
  const rechargeOut = rechargeSpent(monsterRechargeGate(action, rechargeState));
  const actionDamageFormula = extractDamageDiceFromDescription(action?.description, action?.damage_dice_primary);
  const actionDamageType = action?.damage_type_primary ? [action.damage_type_primary] : [];
  const actionDamageTypeLabel = formatDamageTypeList(actionDamageType);
  const isSpellcastingRow = /^spellcasting$/i.test(action.name || '');
  // MA-1014/MA-1959: both spell-name arms exclude legendary-gated rows —
  // those ride the single "Expend Legendary" chip economy (MA-0694 precedent).
  // Hoisted to hold the §45 complexity ceiling (the two inline ternaries
  // pushed MonsterAction to 16); every row byte-identical.
  const { utilityNames, spellListNames } = gatedSpellNamesFor(action, legendaryGate, spellNameIndex);
  const usageText = formatActionUsage(action.usage);

  return (
    <div key={index} className={`mc-action ${attackerCannotAct ? 'mc-action-disabled' : ''}`}>
      <strong>{action.name}.</strong>{' '}
      <LegendarySpendLink action={action} attackerCannotAct={attackerCannotAct} legendaryGate={legendaryGate} />
      <LegendarySpellCastLinks action={action} attackerCannotAct={attackerCannotAct} legendaryGate={legendaryGate} spellUsesUsed={spellUsesUsed} onReviewSpell={onReviewSpell} />
      <ZoneAuraLink action={action} spellUsesUsed={spellUsesUsed} attackerCannotAct={attackerCannotAct} onZoneAuraRow={onZoneAuraRow} />
      <ZonePickerLink action={action} attackerCannotAct={attackerCannotAct} onZonePickerRow={onZonePickerRow} />
      <SummonLink action={action} spellUsesUsed={spellUsesUsed} attackerCannotAct={attackerCannotAct} onSummonRow={onSummonRow} rechargeOut={rechargeOut} />
      <SelfBuffLink action={action} spellUsesUsed={spellUsesUsed} attackerCannotAct={attackerCannotAct} onSelfBuffRow={onSelfBuffRow} legendaryGate={legendaryGate} />
      <GrantReactionLink action={action} attackerCannotAct={attackerCannotAct} rechargeState={rechargeState} onGrantReactionRow={onGrantReactionRow} />
      <ShapeShiftLink action={action} attackerCannotAct={attackerCannotAct} onShapeShiftRow={onShapeShiftRow} />
      <AdvisoryLink action={action} attackerCannotAct={attackerCannotAct} onAdvisoryRow={onAdvisoryRow} legendaryGate={legendaryGate} />
      {attackerCannotAct && <span className="mc-incapacitated-label">(Incapacitated)</span>}
      <AttackChipGate action={action} attackerCannotAct={attackerCannotAct} onAttack={onAttack} rechargeOut={rechargeOut} spatialGatePending={spatialGatePending} />
      <ActionDamageLinks action={action} actionDamageFormula={actionDamageFormula} actionDamageTypeLabel={actionDamageTypeLabel} onDamage={onDamage} />
      <SpellOrSaveLinks action={action} isSpellcastingRow={isSpellcastingRow} utilityNames={utilityNames} spellListNames={spellListNames} attackerCannotAct={attackerCannotAct} onSpellCast={onSpellCast} onSaveRoll={onSaveRoll} spellUsesUsed={spellUsesUsed} rechargeOut={rechargeOut} onReviewSpell={onReviewSpell} />
      <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(action.description) }} />
      <GatedReactionSlot action={action} attackerCannotAct={attackerCannotAct} reactionUsesUsed={reactionUsesUsed} onGatedReaction={onGatedReaction} />
      {usageText && <em> ({usageText})</em>}
      <RechargeNote action={action} rechargeOut={rechargeOut} />
    </div>
  );
}
