import { rollExpression } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

// Ruling [8] 2026-12-19 (strict 2014 RAW): the 2014 Hunter's Mark text lands the
// die only on a WEAPON ATTACK ("whenever you hit it with a weapon attack" —
// public/data/spells.json), while the 2024 text says "attack roll"
// (public/data/2024/spells.json) — ANY attack. So only the 5e leg gates the
// attack type. The discriminator mirrors the SP-112 weapon-only canon
// (attackRollBonuses.js isSpellAttackContext — the landed, pinned discipline
// for the Divine Strike/Lunar weapon_hit riders): any producer-stamped spell
// token (autoDamage school, registry weaponType 'spell', attackType 'spell',
// school, explicit isWeaponAttack false) marks a spell attack. Unarmed and
// beast-form attacks carry no spell token and stay eligible — the same
// boundary SP-112 pins for weapon_or_beast_form_attack_hit riders.
function isSpellAttackContext(ctx) {
  return !!ctx.autoDamageSchool
    || ctx.attack?.weaponType === 'spell'
    || ctx.attack?.attackType === 'spell'
    || !!ctx.attack?.school
    || ctx.attack?.isWeaponAttack === false;
}

export const huntersMarkDamage = {
  name: 'huntersMarkDamage',
  condition: () => true,
  handler: async (ctx, prevData) => {
    const cs = await getCombatContext(ctx.campaignName);
    if (!cs) return { data: prevData };

    const atk = cs.creatures?.find(c => c.name === ctx.playerStats.name);
    if (atk?.concentration?.spell !== "Hunter's Mark") return { data: prevData };

    // RAW (2014 PHB + 2024 PHB): the extra die lands only when you hit THE
    // marked target. A targetless mark (addConcentration default null /
    // honest-null cast) never applies — Q13 rules fidelity 2026-12-19.
    if (!atk.concentration.target || atk.concentration.target !== ctx.targetName) return { data: prevData };

    // Attack-type gate — 5e leg ONLY (ruling [8]): strict 2014 RAW is
    // weapon-attack-only; the 2024 "attack roll" text keeps any attack.
    // playerStats.rules !== '2024' is the #586 5e-default idiom. Refuses
    // BEFORE the roll — zero burn, the same discipline as the guards above.
    if (ctx.playerStats.rules !== '2024' && isSpellAttackContext(ctx)) return { data: prevData };

    const isFoeSlayer = ctx.playerStats.class?.name === 'Ranger' && ctx.playerStats.level >= 20;
    const die = isFoeSlayer ? '1d10' : '1d6';

    const r = rollExpression(die);
    if (!r) return { data: prevData };

    const data = {
      formula: `${prevData.formula} + ${die} [force]`,
      total: prevData.total + r.total,
      rolls: [...(prevData.rolls || []), ...r.rolls],
    };

    return { data };
  },
};
