import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { loadEquipment, loadMagicItems, loadMonsters } from '../ui/dataLoader.js';

const treasureTierMap = [
  { minCR: 0, maxCR: 1.5, tier: 'none', valueRange: [0, 0], cpWeight: 1, spWeight: 0, gpWeight: 0, ppWeight: 0 },
  { minCR: 1.5, maxCR: 3, tier: 'poor', valueRange: [25, 75], cpWeight: 0.35, spWeight: 0.40, gpWeight: 0.25, ppWeight: 0 },
  { minCR: 3, maxCR: 5, tier: 'moderate', valueRange: [100, 125], cpWeight: 0.10, spWeight: 0.30, gpWeight: 0.60, ppWeight: 0 },
  { minCR: 5, maxCR: 7, tier: 'standard', valueRange: [175, 250], cpWeight: 0, spWeight: 0.10, gpWeight: 0.80, ppWeight: 0.10 },
  { minCR: 7, maxCR: 9, tier: 'rich', valueRange: [375, 500], cpWeight: 0, spWeight: 0, gpWeight: 0.60, ppWeight: 0.40 },
  { minCR: 9, maxCR: 11, tier: 'greater', valueRange: [1000, 2250], cpWeight: 0, spWeight: 0, gpWeight: 0.30, ppWeight: 0.70 },
  { minCR: 11, maxCR: 17, tier: 'major', valueRange: [3250, 15000], cpWeight: 0, spWeight: 0, gpWeight: 0.05, ppWeight: 0.95 },
  { minCR: 17, maxCR: 30, tier: 'treasure hoard', valueRange: [20000, 45000], cpWeight: 0, spWeight: 0, gpWeight: 0, ppWeight: 1 },
];

const magicItemRarityWeights = {
  common: 40,
  uncommon: 35,
  rare: 17,
  'very rare': 6,
  legendary: 2,
  artifact: 0,
};

const gemTypes = [
  { name: 'Pearl', adj: ['', 'smooth ', 'flawless '] },
  { name: 'Coral', adj: ['branch of ', 'pink '] },
  { name: 'Amber', adj: ['cloudy ', 'clear '] },
  { name: 'Ruby', adj: ['deep red ', 'scarlet '] },
  { name: 'Peridot', adj: ['golden '] },
  { name: 'Topaz', adj: ['azure ', 'green '] },
  { name: 'Lapis Lazuli', adj: ['', 'deep blue '] },
  { name: 'Aquamarine', adj: ['pale '] },
  { name: 'Citrine', adj: ['golden yellow '] },
  { name: 'Malachite', adj: ['green banded '] },
  { name: 'Jasper', adj: ['blood red '] },
  { name: 'Turquoise', adj: ['', 'sky blue '] },
];

const jewelryTypes = [
  'ring set with a ',
  'neck chain of ',
  'brooch shaped like a ',
  'pendant with a small ',
  'earring made of ',
  'bracelet woven from ',
];

const commonGemValues = [1, 2, 3, 5, 10, 25, 50, 75, 100, 125, 150, 200, 300, 400, 500, 600, 750, 1000];
const fineGemValues = [800, 1000, 1200, 1500, 1800, 2000, 2500, 3000, 4000, 5000, 6000, 7500, 10000];

// Zero-loot sentinel (2026-10-29-AC): single owner of the text so every
// consumer filters the identical string (useLootHandlers, autoRewardService).
export const NO_LOOT_SENTINEL = 'No loot for these monsters';

// Shared sentinel filter (2026-10-29-AC): the one idiom both award lanes use
// so the sentinel is never persisted on any log row.
export function filterNoLootSentinel(items) {
  return (items || []).filter(item => item && item !== NO_LOOT_SENTINEL);
}

// Loot-ledger encounter-name law (backlog 2026-12-06 BK): an Encounter Builder
// join of a SAVED encounter stamps its name onto the board
// (combatSummary.encounterName, encounterToInitiative.js), and both award
// lanes (useLootHandlers, autoRewardService) resolve their ledger rows'
// encounterName through this ONE reader. No stamp (quick spawn, hex auto-
// encounter, cleared/rebuilt board) keeps the historical generic label —
// never a fabricated or stale encounter name.
export const GENERIC_LOOT_ENCOUNTER_NAME = 'Combat';

export function resolveLootEncounterName(combatSummary) {
  return combatSummary?.encounterName || GENERIC_LOOT_ENCOUNTER_NAME;
}

function randInt(min, max) {
  if (min > max) [min, max] = [max, min];
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function normalizeCurrency(totalGP) {
  const totalCP = Math.round(totalGP * 100);
  const cpRemainder = totalCP % 10;
  let spTotal = Math.floor(totalCP / 10);
  const spRemainder = spTotal % 10;
  let gpTotal = Math.floor(spTotal / 10);
  const gpRemainder = gpTotal % 10;
  const pp = Math.floor(gpTotal / 10);
  return { pp, gp: gpRemainder, sp: spRemainder, cp: cpRemainder };
}

export function formatCurrencyString(currency) {
  const parts = [];
  if (currency.pp) parts.push(`${currency.pp} platinum piece${currency.pp !== 1 ? 's' : ''}`);
  if (currency.gp) parts.push(`${currency.gp} gold piece${currency.gp !== 1 ? 's' : ''}`);
  if (currency.sp) parts.push(`${currency.sp} silver coin${currency.sp !== 1 ? 's' : ''}`);
  if (currency.cp) parts.push(`${currency.cp} copper coin${currency.cp !== 1 ? 's' : ''}`);
  return parts.length ? parts.join(', ') : '0 platinum pieces';
}

// Matches one currency amount: "70 platinum pieces", "3 gold pieces",
// "2 silver coins", "5 copper coins", "1,000 gp", "50 pp" — the shapes
// formatCurrencyString emits plus the abbreviations a GM may type by hand.
const CURRENCY_AMOUNT_RE = /(\d[\d,]*)\s*(platinum|gold|silver|copper|pp|gp|sp|cp)(?:\s+(?:pieces?|coins?))?\b/gi;

const CURRENCY_UNIT_KEYS = {
  platinum: 'pp', pp: 'pp',
  gold: 'gp', gp: 'gp',
  silver: 'sp', sp: 'sp',
  copper: 'cp', cp: 'cp',
};

/**
 * One PURE currency line → its amounts, else null (a line is cash only when
 * it is fully consumed by currency amounts plus commas/"and" separators;
 * item-value suffixes like "Pearl, 100 gp" or "Scale Mail (25 gp)" leave
 * residue). Shared detector for the deposit parser AND the loot-row write
 * gate (2026-10-29-AC criteria 2/6: currency-only awards are owned by the
 * inventory_transfer deposit row, never a duplicate 'loot' row).
 * @param {string} line - one trimmed loot line
 * @returns {Array<[string,number]>|null} unit-key/amount pairs, null if not pure currency
 */
export function parsePureCurrencyLine(line) {
  const trimmed = String(line ?? '').trim();
  if (!trimmed) return null;

  const amounts = [];
  const residue = trimmed.replace(CURRENCY_AMOUNT_RE, (_match, num, unit) => {
    amounts.push([CURRENCY_UNIT_KEYS[unit.toLowerCase()], parseInt(num.replace(/,/g, ''), 10)]);
    return '';
  });

  if (amounts.length === 0) return null;
  if (residue.replace(/[.,\s]+/g, '').replace(/and/gi, '')) return null;
  return amounts;
}

/**
 * Parse party-depositable currency out of loot text — the inverse of
 * formatCurrencyString. Only PURE currency lines are credited (see
 * parsePureCurrencyLine). Amounts across all currency lines are summed.
 * @param {string} text - loot textarea content
 * @returns {{pp:number,gp:number,sp:number,cp:number}} zeroed when no currency lines exist
 */
export function parseCurrencyFromLootText(text) {
  const currency = { pp: 0, gp: 0, sp: 0, cp: 0 };
  if (!text) return currency;

  for (const rawLine of String(text).split('\n')) {
    const amounts = parsePureCurrencyLine(rawLine);
    if (!amounts) continue;
    for (const [key, value] of amounts) {
      if (key && Number.isFinite(value) && value > 0) currency[key] += value;
    }
  }

  return currency;
}

export function calculateEncounterXp(selectedMonsters) {
  if (!selectedMonsters || !selectedMonsters.length) return 0;
  return selectedMonsters.reduce((sum, m) => sum + (m.xp || 0) * (m.qty || 1), 0);
}

function pick(arr) {
  if (!arr || !arr.length) return null;
  return arr[randInt(0, arr.length - 1)];
}

function crToNumber(cr) {
  if (typeof cr === 'number') return cr;
  if (!cr) return 0.25;
  const str = String(cr);
  if (str.includes('/')) {
    const [n, d] = str.split('/');
    const num = parseFloat(n) / parseFloat(d);
    return isNaN(num) ? 0.25 : num;
  }
  const num = parseFloat(str);
  return isNaN(num) ? 0.25 : num;
}

function getTreasureTier(cr) {
  for (const tier of treasureTierMap) {
    if (cr >= tier.minCR && cr <= tier.maxCR) return tier;
  }
  return treasureTierMap[0];
}

function weightedPick(values, weights) {
  const total = weights.reduce((s, w) => s + (w || 0), 0);
  if (!total) return values[values.length - 1];
  let roll = Math.random() * total;
  for (let i = 0; i < values.length; i++) {
    roll -= weights[i] || 0;
    if (roll <= 0) return values[i];
  }
  return values[values.length - 1];
}

const currencyUnitRules = [
  {
    unit: 'pp',
    minGP: 100,
    toGP: 100,
    weightKey: 'ppWeight',
    rollQty: (totalValueGP) => {
      const maxPP = Math.max(1, Math.floor(totalValueGP / 100));
      return randInt(Math.max(1, Math.floor(maxPP * 0.3)), maxPP);
    },
  },
  {
    unit: 'gp',
    minGP: 1,
    toGP: 1,
    weightKey: 'gpWeight',
    rollQty: (totalValueGP) => randInt(Math.max(1, Math.floor(totalValueGP * 0.2)), Math.max(1, Math.floor(totalValueGP))),
  },
  {
    unit: 'sp',
    minGP: 0.1,
    toGP: 0.1,
    weightKey: 'spWeight',
    rollQty: (totalValueGP) => randInt(Math.max(1, Math.floor(totalValueGP * 2)), Math.max(1, Math.floor(totalValueGP * 10))),
  },
  {
    unit: 'cp',
    minGP: 0.01,
    toGP: 0.01,
    weightKey: 'cpWeight',
    rollQty: (totalValueGP) => {
      const maxCP = Math.max(1, Math.floor(totalValueGP * 100));
      return randInt(Math.max(1, Math.floor(maxCP * 0.3)), maxCP);
    },
  },
];

function selectCurrencyUnits(tier, totalValueGP) {
  const units = [];
  const weights = [];
  for (const rule of currencyUnitRules) {
    const weight = tier[rule.weightKey] || 0;
    if (weight > 0 && totalValueGP >= rule.minGP) {
      units.push(rule);
      weights.push(weight);
    }
  }
  return { units, weights };
}

function generateCurrencyEntry(tier, totalValueGP) {
  if (totalValueGP <= 0) return null;

  const { units, weights } = selectCurrencyUnits(tier, totalValueGP);
  if (units.length === 0) return null;

  const rule = weightedPick(units, weights);
  return rule.rollQty(totalValueGP) * rule.toGP;
}

function generateGemEntry(tier) {
  const [minV, maxV] = tier.valueRange;
  let valuePool;

  if (maxV <= 500) {
    valuePool = commonGemValues.filter(v => v >= minV * 0.5 && v <= maxV * 1.5);
  } else if (maxV <= 2000) {
    const pool = [...commonGemValues.slice(-5), ...fineGemValues.slice(0, 3)];
    valuePool = pool.filter(v => v >= minV * 0.5 && v <= maxV * 1.5);
  } else {
    valuePool = fineGemValues.filter(v => v <= maxV * 1.5);
  }

  if (!valuePool || !valuePool.length) return null;

  const value = pick(valuePool);
  const gemObj = pick(gemTypes);
  const adj = pick(gemObj.adj);
  const isJewelry = Math.random() < 0.35 && value >= 25;

  if (isJewelry) {
    const jewelType = pick(jewelryTypes);
    return `${jewelType}${gemObj.name.toLowerCase()}, ${value} gp`;
  }
  return `${adj}${gemObj.name}, ${value} gp`;
}

function generateEquipmentEntry(equipmentData, tier) {
  if (!equipmentData || !equipmentData.length) return null;
  const [minV, maxV] = tier.valueRange;

  const eligible = equipmentData.filter(e => {
    if (!e.cost) return false;
    if (['Property', 'Mounts and Vehicles', 'Material'].includes(e.equipment_category)) return false;
    const costGP = convertCostToGP(e.cost);
    if (!costGP && costGP !== 0) return false;
    return costGP >= minV * 0.2 && costGP <= maxV * 1.5;
  });

  if (!eligible || !eligible.length) return null;
  const item = pick(eligible);
  return `${item.name} (${formatCost(item.cost)})`;
}

function convertCostToGP(cost) {
  if (!cost || typeof cost.quantity !== 'number') return null;
  const toGP = { cp: 0.01, sp: 0.1, gp: 1, pp: 100 };
  const factor = toGP[cost.unit];
  if (!factor && factor !== 0) return null;
  return cost.quantity * factor;
}

function formatCost(cost) {
  if (!cost || typeof cost.quantity !== 'number') return '0 gp';
  return `${cost.quantity} ${cost.unit}`;
}

function normalizeRarity(rarity) {
  if (!rarity) return null;
  const r = rarity.toLowerCase().trim();
  if (r.includes('artifact')) return 'artifact';
  if (r.includes('legendary')) return 'legendary';
  if (r.includes('very rare') || r.includes('+3')) return 'very rare';
  if (r.includes('rare') && !r.includes('very')) return 'rare';
  if (r.includes('uncommon') && !r.includes('rare')) return 'uncommon';
  if (!['varies', 'unknown'].includes(r)) return 'common';
  return null;
}

function generateMagicItemEntry(magicItemsData) {
  if (!magicItemsData || !magicItemsData.length) return null;

  const rarityKeys = Object.keys(magicItemRarityWeights);
  const weights = rarityKeys.map(r => magicItemRarityWeights[r]);
  let targetRarity = weightedPick(rarityKeys, weights);

  for (let attempt = 0; attempt < rarityKeys.length; attempt++) {
    const eligible = magicItemsData.filter(item => normalizeRarity(item.rarity) === targetRarity);
    if (eligible.length > 0) {
      return formatMagicItemEntry(pick(eligible));
    }
    targetRarity = pick(rarityKeys);
  }

  return null;
}

function formatMagicItemEntry(item) {
  let entry = `"${item.name}"`;
  const rarity = normalizeRarity(item.rarity);
  if (rarity) {
    const display = rarity.charAt(0).toUpperCase() + rarity.slice(1);
    entry += ` (${display}`;
    if (item.type) {
      entry += `, ${item.type}`;
    }
    if (item.requiresAttunement) {
      entry += ', requires attunement';
    }
    entry += ')';
  }
  return entry;
}

async function loadJSONData(file) {
  try {
    if (file === 'monsters.json') return loadMonsters();
    if (file === 'magic-items.json') return loadMagicItems();
    if (file === 'equipment.json') return loadEquipment();
    const res = await fetch(`/data/${file}`);
    if (!res.ok) return [];
    return await res.json();
  } catch {
    console.error('[lootGenerator] Error loading /data/', file)
    return [];
  }
}

function rollMonsterEntries(tier, numEntries, equipmentData, magicItemsData, accum) {
  const roll = Math.random();

  if (roll < 0.65) {
    const share = totalValueForTier(tier) / numEntries;
    const entry = generateCurrencyEntry(tier, share);
    if (typeof entry === 'number' && entry > 0) accum.currencyGP.push(entry);
  } else if (roll < 0.82) {
    const entry = generateGemEntry(tier);
    if (entry) accum.otherEntries.push(entry);
  } else if (roll < 0.94) {
    const entry = generateEquipmentEntry(equipmentData, tier);
    if (entry) accum.otherEntries.push(entry);
  } else {
    const entry = generateMagicItemEntry(magicItemsData);
    if (entry) accum.otherEntries.push(entry);
  }
}

function buildLootEntries(currencyGP, otherEntries) {
  const lootEntries = [];
  if (currencyGP.length > 0) {
    const totalCurrencyGP = currencyGP.reduce((s, v) => s + v, 0);
    const formatted = formatCurrencyString(normalizeCurrency(totalCurrencyGP));
    if (formatted && formatted !== '0 platinum pieces') lootEntries.push(formatted);
  }

  for (const entry of otherEntries) {
    lootEntries.push(entry);
  }

  if (lootEntries.length === 0) {
    lootEntries.push(NO_LOOT_SENTINEL);
  }

  return lootEntries;
}

export async function generateLootSuggestions(selectedMonsters) {
  if (!selectedMonsters || !selectedMonsters.length) {
    return { lootEntries: [], totalEncounterXp: 0 };
  }

  const [magicItemsData, equipmentData] = await Promise.all([
    loadJSONData('magic-items.json'),
    loadJSONData('equipment.json'),
  ]);

  const accum = { currencyGP: [], otherEntries: [] };

  for (const monster of selectedMonsters) {
    const qty = monster.qty || 1;
    const cr = crToNumber(monster.challenge_rating);
    const tier = getTreasureTier(cr);

    if (tier.tier === 'none') continue;
    if (Math.random() > getTreasureFrequency(cr)) continue;

    const numEntries = randInt(1, Math.min(qty + 2, 4));

    for (let i = 0; i < numEntries; i++) {
      rollMonsterEntries(tier, numEntries, equipmentData, magicItemsData, accum);
    }
  }

  return {
    lootEntries: buildLootEntries(accum.currencyGP, accum.otherEntries),
    totalEncounterXp: calculateEncounterXp(selectedMonsters),
  };
}

function getTreasureFrequency(cr) {
  // cr < 0.5 unreachable: tier 'none' covers cr <= 1.5 and caller continues before this roll (#1166)
  if (cr <= 2) return 0.30;
  if (cr <= 4) return 0.50;
  return 1;
}

function totalValueForTier(tier) {
  const [lo, hi] = tier.valueRange;
  return (lo + hi) / 2;
}

/**
 * Single owner of "who can drop loot" (improve 2026-12-30): the defeated-
 * monster census the generate lane rides, extracted so the tracker's Generate
 * Loot button can refuse HONESTLY (an explaining popup) BEFORE any roll
 * instead of silently rendering an empty panel. `generateLootFromCombatSummary`
 * delegates here, so the auto-reward lane and the button share ONE census —
 * the popup can never describe a set the roll does not actually use.
 *
 * Returns the bestiary-enriched candidate list (the exact rows
 * generateLootSuggestions rolls over) plus whether EVERY candidate sits in the
 * treasure tier 'none' (CR ≤ 1.5 — too low-difficulty to carry loot).
 * @param {object} combatSummary - the live board ({ creatures })
 * @param {Array} characters - the party roster (summoner-ownership filter)
 * @returns {Promise<{ candidates: Array<{ name: string, qty: number, xp: number, challenge_rating: unknown }>, allBelowLootThreshold: boolean }>}
 */
export async function resolveLootCandidates(combatSummary, characters) {
  if (!combatSummary || !combatSummary.creatures) {
    return { candidates: [], allBelowLootThreshold: false };
  }

  const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
  const characterNames = new Set((characters || []).map(c => c.name));

  const filteredCreatures = combatSummary.creatures.filter(creature => {
    if (creature.type !== 'npc') return true;
    if (!creature.monsterIndex) return true;
    const isSummoned = targetEffects.some(
      te => te.target === creature.name && te.effect === 'summoned'
    );
    if (!isSummoned) return true;
    const summoner = targetEffects.find(
      te => te.target === creature.name && te.effect === 'summoned'
    );
    if (!summoner) return true;
    if (summoner.source === 'GM') return true;
    if (characterNames.has(summoner.source)) return false;
    return true;
  });

  const monsterCounts = {};
  for (const creature of filteredCreatures) {
    if (!creature.monsterIndex) continue;
    // Contract of the "Generate loot from defeated monsters in combat" button
    // (InitiativeLoot.jsx:39): a monster still at HP > 0 was never slain, so it
    // contributes no XP/loot. Mirrors the board's death model — `currentHp <= 0`
    // (CreatureCard.jsx:619 / CreatureHp.jsx:77) and autoRewardService.isDefeatedNpc
    // — where a creature with no HP reads as ALIVE, so it is skipped here too.
    if (!(Number(creature.currentHp ?? creature.maxHp ?? 1) <= 0)) continue;
    if (!monsterCounts[creature.monsterIndex]) {
      monsterCounts[creature.monsterIndex] = { count: 0, creature };
    }
    monsterCounts[creature.monsterIndex].count++;
  }

  const monsterList = Object.values(monsterCounts).map(({ count, creature }) => ({
    index: creature.monsterIndex,
    name: creature.name,
    qty: count,
  }));

  const monsterData = await loadJSONData('monsters.json');
  const monsterMap = {};
  if (monsterData) {
    for (const m of monsterData) {
      monsterMap[m.index] = m;
    }
  }

  const candidates = monsterList.map(entry => {
    const fullMonster = monsterMap[entry.index] || {};
    return {
      name: entry.name,
      qty: entry.qty,
      xp: fullMonster.xp || 0,
      challenge_rating: fullMonster.challenge_rating,
    };
  });

  const allBelowLootThreshold = candidates.length > 0 && candidates.every(
    m => getTreasureTier(crToNumber(m.challenge_rating)).tier === 'none'
  );

  return { candidates, allBelowLootThreshold };
}

export async function generateLootFromCombatSummary(combatSummary, characters, _campaignName) {
  const { candidates } = await resolveLootCandidates(combatSummary, characters);
  return generateLootSuggestions(candidates);
}