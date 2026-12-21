import { rollD20 } from '../../dice/diceRoller.js'

// #969/6.2 (owner ruling 2026-12-21): advantage threads from the GM tracker
// concentration lane (createConcentrationHandlers). RAW-offset shape — the
// saveRollAdvantage.js rollSaveDice doctrine: equal flags (both or neither)
// roll ONE plain d20, never two; advantage keeps the higher of two dice,
// disadvantage the lower. The dragon floor clamps the KEPT die (never down).
// #974/F30 (owner ruling 2026-12-21): applyDamage.js's NPC damage leg threads
// its collected advantage sources through the SAME 5th arg — the damage-
// triggered home for the 2014 War Caster face (the trigger-agnostic GM tracker
// lane stop-collects it; this leg has the trigger by construction).
function rollConcentrationSave(saveBonus, dc, dragonConstellationActive, disadvantage = false, advantage = false) {
  let roll
  let rawRolls
  if (advantage === disadvantage) {
    roll = rollD20()
    rawRolls = [roll]
  } else if (advantage) {
    const roll1 = rollD20()
    const roll2 = rollD20()
    rawRolls = [roll1, roll2]
    roll = Math.max(roll1, roll2)
  } else {
    const roll1 = rollD20()
    const roll2 = rollD20()
    rawRolls = [roll1, roll2]
    roll = Math.min(roll1, roll2)
  }
  if (dragonConstellationActive && roll <= 9) {
    roll = 10
  }
  const total = roll + saveBonus
  const success = total >= dc
  return { success, roll, total, rawRolls }
}

function breakConcentration() {
  return null
}

function computeConcentrationDc(damageTaken) {
  return Math.max(10, Math.floor(damageTaken / 2))
}

export { rollConcentrationSave, breakConcentration, computeConcentrationDc }
