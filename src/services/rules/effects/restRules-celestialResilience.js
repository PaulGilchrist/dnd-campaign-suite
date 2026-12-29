// Shared preamble for Celestial Resilience temp HP granting on rests.
// Validates Celestial Patron class, feature presence, and level, then
// computes self temp HP (warlock level + Charisma modifier).
// Returns null when not applicable; throws when level is missing.
export function getCelestialResilienceSelfTempHp(playerStats, restTag) {
  if (playerStats.class?.major?.name !== 'Celestial Patron' && playerStats.class?.subclass?.name !== 'Celestial Patron') return null
  const features = playerStats.specialActions || []
  const feature = features.find(f => f.name === 'Celestial Resilience')
  if (!feature) return null
  if (playerStats.level == null) {
    console.error(`[restRules] ${restTag}: playerStats.level is missing for celestial patron temp HP`)
    throw new Error('playerStats.level is required for celestial patron temp HP')
  }
  // Class A (no-fallback law) + family direct-row shape: the `|| 0` tail launders a
  // corrupt/missing Charisma row into a fabricated 0 CHA term — selfTempHp (level + CHA)
  // is a resolving rest grant (the callers' setTempHp + temp_hp rows). The lane's own
  // idiom for an unresolvable input is the level guard above: loud console.error +
  // honest throw (zero writes — the throw precedes every caller write; no partial
  // batch). Rules-true 0/negative CHA is finite and folds unchanged.
  const chaMod = Number((playerStats.abilities || []).find(a => a.name === 'Charisma')?.bonus)
  if (!Number.isFinite(chaMod)) {
    console.error(`[restRules] ${restTag}: the Charisma modifier is missing or corrupt for celestial patron temp HP`)
    throw new Error('a finite Charisma modifier is required for celestial patron temp HP')
  }
  const selfTempHp = playerStats.level + chaMod
  return selfTempHp <= 0 ? null : selfTempHp
}
