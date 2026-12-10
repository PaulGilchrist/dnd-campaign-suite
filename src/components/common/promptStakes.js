// Stakes lines (player-experience-polish P1): one plain-English sentence per
// prompt family stating what is at risk and what success/failure means, in the
// app's existing copy voice — no jargon walls, no rules-mechanic change. The
// three prompt modals render these through the shared `.prompt-stakes` face
// (promptStakes.css, data-testid `prompt-stakes-line`); the lines SUBSUME the
// per-mode consequence notes they replace (the save prompt's "Half damage on
// successful save" / "No damage on successful save" / "Full damage regardless"
// notes are the same clauses in shorter form — one sentence wins).

// Save prompt: the risk clause derived from the prompt's own payload fields
// (rawDamage/damageFormula/damageType, dcSuccess mode, condition clause).
// Every clause is a restatement of a fact the prompt already carries — no
// new inference about outcomes. One clause per dcSuccess mode; each clause
// states the consequence whether or not the payload carries damage FIGURES
// (a dcSuccess-bearing prompt always promises half/none/full of SOMETHING —
// the figures only sharpen it). The generic clause covers a prompt that
// ships damage without naming its mode.
const SAVE_DAMAGE_CLAUSES = {
  half: ({ amount, source }) => (amount
    ? `What's at risk: ${amount} from ${source} — half on a success, all on a failure.`
    : `What's at risk: the ${source} damage — half on a success, all on a failure.`),
  none: ({ amount, source }) => (amount
    ? `What's at risk: ${amount} from ${source} — none of it lands on a success.`
    : `What's at risk: the ${source} effect — none of it lands on a success.`),
  full: ({ source }) => `What's at risk: the ${source} damage lands either way — this save decides the additional effect.`,
  generic: ({ amount, source }) => (amount
    ? `What's at risk: ${amount} from ${source} — the save decides what lands.`
    : `What's at risk: the ${source} effect — the save decides what lands.`),
};

// The no-figures tail: a condition clause when the prompt carries one, else
// the source's effect, else the bare incoming-effect line. Hoisted to keep
// the builder under the complexity ceiling.
function noDamageStakes(current, source) {
  const condition = current.condition || (current.saveConditions || [])[0];
  if (condition) {
    return `What's at risk: ${condition} on a failure.`;
  }
  return source
    ? `What's at risk: the ${source} effect on a failure.`
    : `What's at risk: the incoming effect lands on a failure.`;
}

export function buildSaveStakesLine(current) {
  if (!current) return null;
  const source = current.sourceName || current.name || null;
  const named = source || 'the incoming effect';
  const damage = Number(current.rawDamage) || 0;
  const type = current.damageType ? ` ${current.damageType}` : '';
  const amount = damage > 0
    ? `${damage}${type} damage`
    : (current.damageFormula ? `${current.damageFormula}${type} damage` : null);
  if (current.dcSuccess || amount) {
    const clause = SAVE_DAMAGE_CLAUSES[current.dcSuccess] || SAVE_DAMAGE_CLAUSES.generic;
    return clause({ amount, source: named });
  }
  return noDamageStakes(current, source);
}

// Concentration prompt: the spell that ends on a failure (the payload's own
// spellName — the DC is already rendered beside it).
export function buildConcentrationStakesLine(current) {
  if (!current || !current.spellName) return null;
  return `What's at risk: your concentration on ${current.spellName} — fail and the spell ends; succeed and it holds.`;
}

// Death-save prompt: the fixed rules copy of the ladder (the modal's own
// adjudication rules — deathSaveRules.js — stated as stakes, not mechanics).
export function buildDeathStakesLine(targetName) {
  const who = targetName || 'they';
  return `What's at risk: three failures and ${who} dies; three successes and ${who} stabilizes. A natural 20 restores 1 HP; a natural 1 counts as two failures.`;
}