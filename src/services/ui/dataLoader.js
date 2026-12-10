/**
 * Shared data loader service for character creation wizard
 * Centralizes fetch/cache logic for JSON data files across all validation services
 * Supports both 5e and 2024 rulesets
 */

// Single shared cache for all data types across all rulesets
   const dataCache = {
       '5e': {
          classes: null,
       races: null,
          backgrounds: null,
        feats: null,
         'rules-validation': null,
        spells: null,
        maneuvers: null
        },
       '2024': {
          classes: null,
       races: null,
        backgrounds: null,
        feats: null,
         'rules-validation': null,
        spells: null,
        maneuvers: null
        }
    };

    // Per-key in-flight promise dedup (shared across concurrent callers)
    let dataPromises = {};

    // Shared cache for version-agnostic data (files in /data/ not /data/2024/)
     const sharedDataCache = {
       skills: null,
        abilityScores: null,

       equipment: null,
      monsters: null,
      magicItems: null,
      fightingStyles: null,
      wildMagicSurgeTable: null,
       conditions: null,
       actions: null,
       travelRouteArchetypes: null,
       travelRouteKnowledge: null,
       travelEvents: null,
       travelChallenges: null
      };

/**
 * Builds the correct file path for a given data type and version
 * @param {string} dataType - The type of data ('classes', 'races', 'backgrounds', 'feats', 'rules-validation')
 * @param {string} version - '5e' or '2024'
 * @returns {string} - The file path
 */
function getDataPath(dataType, version = '5e') {
  if (version === '2024') {
    return `/data/2024/${dataType}.json`;
  }
  return `/data/${dataType}.json`;
}

/**
 * Generic data loader with caching
 * @param {string} dataType - The type of data to load
 * @param {string} version - '5e' or '2024'
 * @param {boolean} optional - If true, returns empty array on 404 instead of error
 * @returns {Promise<object[]>} - Array of data objects
 */
async function loadData(dataType, version = '5e', optional = false) {
  const cacheKey = dataType;
  const versionCache = dataCache[version];

  // Guard against invalid/missing version (e.g., undefined during wizard step 1)
  if (!versionCache) {
    return loadData(dataType, '5e', optional);
  }

  // Return cached data if available
  if (versionCache[cacheKey]) {
    return versionCache[cacheKey];
  }

  const promiseKey = `${version}:${dataType}`;
  if (dataPromises[promiseKey]) {
    return dataPromises[promiseKey];
  }

  dataPromises[promiseKey] = (async () => {
    try {
      const path = getDataPath(dataType, version);
      const response = await fetch(path);

      if (!response.ok) {
            if (optional && response.status === 404) {
                // Optional data not found - cache empty array to avoid re-fetching
              versionCache[cacheKey] = [];
              return [];
              }
            throw new Error(`Failed to load ${version} ${dataType}.json from ${path}`);
            }

          // Check if response is actually JSON (Vite dev server may return HTML for missing files)
          const contentType = response.headers?.get?.('content-type') ?? response.headers?.['content-type'];
          if (!contentType || !contentType.includes('application/json')) {
            if (optional) {
              versionCache[cacheKey] = [];
              return [];
              }
            throw new Error(`Expected JSON but got ${contentType} for ${version} ${dataType}.json`);
            }

          const data = await response.json();
          versionCache[cacheKey] = data;
          return data;
    } catch (error) {
      console.error(`Error loading ${version} ${dataType}.json:`, error);
      return [];
    }
  })();
  // fix#352(d): null the slot on PROMISE SETTLE, not synchronously after
  // creation. Pre-fix bytes were:
  //   const result = dataPromises[promiseKey];
  //   dataPromises[promiseKey] = null;
  //   return result;
  // — the synchronous null meant the in-flight dedupe read at :79-81 could
  // NEVER hit, so concurrent loadData callers each re-fetched the same JSON
  // (double network + double-parse). Now concurrent callers await the ONE
  // stored promise; the slot frees when it settles. No unhandled rejection
  // is introduced: the loader body's own catch (:110-113) converts every
  // failure into a loud console.error + resolved [], so the stored promise
  // never rejects — the second .then arm is a fail-loud tripwire (no-
  // fallbacks) that HANDLES (never swallows) should that invariant break,
  // and callers still await the ORIGINAL promise (identity preserved).
  const promise = dataPromises[promiseKey];
  // Identity guard: if clearDataCache() swapped in a fresh promise for this key
  // mid-flight, the OLD promise settling must not null the NEW in-flight slot.
  const releaseSlot = () => { if (dataPromises[promiseKey] === promise) dataPromises[promiseKey] = null; };
  promise.then(releaseSlot, (error) => {
    releaseSlot();
    console.error(`[dataLoader] in-flight promise rejection for ${promiseKey} (loader-body catch bypassed):`, error);
  });
  return promise;
}

/**
 * Fetches class data from JSON files (with caching)
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object[]>} - Array of class data
 */
export async function loadClassData(version = '5e') {
  return loadData('classes', version);
}

/**
 * Fetches race data from JSON files (with caching)
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object[]>} - Array of race data
 */
export async function loadRaceData(version = '5e') {
  return loadData('races', version);
}

/**
 * Fetches background data from JSON files (with caching)
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object[]>} - Array of background data
 */
export async function loadBackgroundData(version = '5e') {
  // Backgrounds may not exist for 5e, so mark as optional
  return loadData('backgrounds', version, true);
}

/**
 * Synchronous getter for already-cached background data.
 * Returns null if the data has not been loaded yet.
 * @param {string} version - '5e' or '2024'
 * @returns {object[]|null} - Array of background data, or null if not cached
 */
export function getCachedBackgroundData(version = '5e') {
  const versionCache = dataCache[version];
  if (!versionCache) return null;
  return versionCache.backgrounds || null;
}

/**
 * Fetches feat data from JSON files (with caching)
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object[]>} - Array of feat data
 */
export async function loadFeatData(version = '5e') {
  return loadData('feats', version);
}

/**
 * Fetches validation rules from JSON files (with caching)
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object>} - Validation rules object
 */
export async function loadValidationRules(version = '5e') {
  const data = await loadData('rules-validation', version);
  if (data && data[version]) {
    return data[version];
  }
  // #1542 KEEP — honest network/shape guard, not a dead arm-vs-disk. Disk census: top keys are
  // ['2024','5e'] (public/data/rules-validation.json) and ['2024'] (public/data/2024/rules-validation.json),
  // so on healthy disk the unwrap arm above ALWAYS hits for valid versions. This arm fires only on
  // loadData's swallowed failure (fetch reject at :86, non-JSON throw at :104 -> []) or an
  // invalid-version wrapper miss, and must return the truthy raw value: consumers dereference
  // rules unguarded (config/utils.js getPointBuyCosts rules.point_buy, validateLevel rules.level_range,
  // featValidation.js getFeatLimits rules.feats) — `return data[version]` would leak undefined there.
  return data;
}

/**
 * Synchronous access to cached validation rules costs.
 * Returns null if the data hasn't been loaded yet (first async call pending).
 * @param {string} version - '5e' or '2024'
 * @returns {object|null} - Point buy costs object or null
 */
export function getCachedPointBuyCosts(version = '5e') {
  const versionCache = dataCache[version];
  if (!versionCache) return null;
  const cached = versionCache['rules-validation'];
  if (!cached) return null;
  // The cached payload is the RAW version-keyed wrapper ({ '5e': {...}, '2024': {...} });
  // unwrap by version before reaching point_buy (cached.point_buy was always undefined).
  return cached[version]?.point_buy?.costs || null;
}

/**
 * Finds a specific class by name from the JSON data
 * @param {string} className - The name of the class (e.g., 'Wizard', 'Bard')
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object|null>} - The class data or null if not found
 */
export async function fetchClassData(className, version = '5e') {
  if (!className) return null;
  const classes = await loadClassData(version);
  return classes.find(c => c.name === className || c.index === className.toLowerCase()) || null;
}

/**
 * Finds a specific race by name from the JSON data
 * @param {string} raceName - The name of the race (e.g., 'Human', 'Elf')
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object|null>} - The race data or null if not found
 */
export async function fetchRaceData(raceName, version = '5e') {
  if (!raceName) return null;
  const races = await loadRaceData(version);
  return races.find(r => r.name === raceName || r.index === raceName.toLowerCase()) || null;
}

/**
 * Finds a specific subrace by name from the JSON data
 * @param {string} subraceName - The name of the subrace
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object|null>} - The subrace data or null if not found
 */
export async function fetchSubraceData(subraceName, version = '5e') {
  if (!subraceName) return null;
  const races = await loadRaceData(version);

  // For 2024, subraces are nested under the parent race
  if (version === '2024') {
    for (const race of races) {
      if (race.subraces) {
        const subrace = race.subraces.find(s => s.name === subraceName);
        if (subrace) return subrace;
      }
    }
    return null;
  }

  // For 5e, subraces are top-level entries
  return races.find(r => r.name === subraceName || r.index === subraceName.toLowerCase()) || null;
}

/**
 * Finds a specific background by name from the JSON data
 * @param {string} backgroundName - The name of the background
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object|null>} - The background data or null if not found
 */
export async function fetchBackgroundData(backgroundName, version = '5e') {
  if (!backgroundName) return null;
  const backgrounds = await loadBackgroundData(version);
  return backgrounds.find(b => b.name === backgroundName || b.index === backgroundName.toLowerCase()) || null;
}

/**
 * Finds a specific feat by name from the JSON data
 * @param {string} featName - The name of the feat
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object|null>} - The feat data or null if not found
 */
export async function fetchFeatData(featName, version = '5e') {
  if (!featName) return null;
  const feats = await loadFeatData(version);
  return feats.find(f => f.name === featName || f.index === featName.toLowerCase()) || null;
}

let abilityScoresPromise = null;

/**
  * Fetches ability scores data (with caching) - version agnostic
  * @returns {Promise<object[]>} - Raw abilities array from /data/ability-scores.json
  */
export async function loadAbilityScores() {
    if (sharedDataCache.abilityScores) {
        return sharedDataCache.abilityScores;
     }
    if (abilityScoresPromise) {
        return abilityScoresPromise;
    }
    abilityScoresPromise = (async () => {
        try {
            const response = await fetch('/data/ability-scores.json');
            if (response.ok) {
                const data = await response.json();
                sharedDataCache.abilityScores = data;
                return data;
             }
        } catch (error) {
            console.error('Error loading ability scores:', error);
         }
         return [
             { full_name: 'Strength', skills: ['Athletics'] },
             { full_name: 'Dexterity', skills: ['Acrobatics', 'Sleight of Hand', 'Stealth'] },
             { full_name: 'Constitution', skills: [] },
             { full_name: 'Intelligence', skills: ['Arcana', 'History', 'Investigation', 'Nature', 'Religion'] },
             { full_name: 'Wisdom', skills: ['Animal Handling', 'Insight', 'Medicine', 'Perception', 'Survival'] },
             { full_name: 'Charisma', skills: ['Deception', 'Intimidation', 'Performance', 'Persuasion'] }
          ];
     })();
     try {
         const result = await abilityScoresPromise;
         return result;
     } finally {
         abilityScoresPromise = null;
     }
   }

let equipmentPromise = null;

/**
  * Fetches equipment data (with caching) - version agnostic
  * @returns {Promise<object[]>} - Array of equipment data from /data/equipment.json
  */
export async function loadEquipment() {
    if (sharedDataCache.equipment) {
        return sharedDataCache.equipment;
    }
    if (equipmentPromise) {
        return equipmentPromise;
    }
    equipmentPromise = (async () => {
        try {
            const response = await fetch('/data/equipment.json');
            if (response.ok) {
                const data = await response.json();
                sharedDataCache.equipment = data;
                return data;
            }
        } catch (error) {
            console.error('Error loading equipment:', error);
        }
        return [];
    })();
    try {
        const result = await equipmentPromise;
        return result;
    } finally {
        equipmentPromise = null;
    }
}

/**
  * Fetches monsters data (with caching)
  * @returns {Promise<object[]>} - Array of monster data from /data/monsters.json
  */
let monstersPromise = null;

export async function loadMonsters() {
    if (sharedDataCache.monsters) {
        return sharedDataCache.monsters;
    }
    if (monstersPromise) {
        return monstersPromise;
    }
    monstersPromise = (async () => {
        try {
            const response = await fetch('/data/monsters.json');
            if (response.ok) {
                const data = await response.json();
                sharedDataCache.monsters = data;
                return data;
            }
        } catch (error) {
            console.error('[dataLoader] Error loading monsters:', error);
        }
        return [];
    })();
    try {
        const result = await monstersPromise;
        return result;
    } finally {
        monstersPromise = null;
    }
}

let magicItemsPromise = null;

/**
    * Fetches magic items data (with caching) - version agnostic
    * @returns {Promise<object[]>} - Array of magic items data
    */
    export async function loadMagicItems() {
        if (sharedDataCache.magicItems) {
          return sharedDataCache.magicItems;
        }
        if (magicItemsPromise) {
          return magicItemsPromise;
        }
        magicItemsPromise = (async () => {
            try {
                const response = await fetch('/data/magic-items.json');
                 if (response.ok) {
                    const data = await response.json();
                 sharedDataCache.magicItems = data;
                    return data;
                     }
                } catch (error) {
                   console.error('Error loading magic items:', error);
                    }
              return [];
         })();
         try {
            const result = await magicItemsPromise;
            return result;
         } finally {
            magicItemsPromise = null;
         }
       }

let fightingStylesPromise = null;

/**
    * Fetches fighting styles data (with caching) - version agnostic
    * @returns {Promise<object[]>} - Array of fighting styles data
    */
    export async function loadFightingStyles() {
        if (sharedDataCache.fightingStyles) {
          return sharedDataCache.fightingStyles;
        }
        if (fightingStylesPromise) {
          return fightingStylesPromise;
        }
        fightingStylesPromise = (async () => {
            try {
                const response = await fetch('/data/fighting-styles.json');
                 if (response.ok) {
                    const data = await response.json();
                 sharedDataCache.fightingStyles = data;
                    return data;
                     }
                } catch (error) {
                   console.error('Error loading fighting styles:', error);
                    }
              return [];
         })();
         try {
            const result = await fightingStylesPromise;
            return result;
         } finally {
            fightingStylesPromise = null;
         }
       }

/**
  * Loads spell data for a given spell list key and player stats.
   * Delegates to loadSpells() using the player's ruleset version.
   * @param {object} playerStats - The character stats object (used for rules version)
   * @returns {Promise<object[]>} - Array of spells data
   */
 export async function loadSpellData(playerStats) {
    const version = playerStats?.rules || '5e';
    return loadSpells(version);
}

let maneuversPromise = null;

/**
 * Fetches maneuvers data (with caching)
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object[]>} - Array of maneuver data
 */
export async function loadManeuvers(version = '5e') {
    const cacheKey = 'maneuvers';
    const versionCache = dataCache[version];

    // Guard against invalid/missing version (mirrors the loadData guard sibling) —
    // unknown versions are invalid input: log loudly, return honest [] without fetching.
    if (!versionCache) {
        console.error(`[dataLoader] Unknown ruleset version "${version}" passed to loadManeuvers — refusing with []`);
        return [];
    }

    if (versionCache[cacheKey]) {
        return versionCache[cacheKey];
    }

    if (maneuversPromise && maneuversPromise.version === version) {
        return maneuversPromise.promise;
    }

    maneuversPromise = { version, promise: (async () => {
        try {
            const path = getDataPath('maneuvers', version);
            const response = await fetch(path);
            if (response.ok) {
                const data = await response.json();
                versionCache[cacheKey] = data;
                return data;
            }
        } catch (error) {
            console.error(`Error loading ${version} maneuvers.json:`, error);
        }
        return [];
    })() };
    try {
        const result = await maneuversPromise.promise;
        return result;
    } finally {
        maneuversPromise = null;
    }
}

let spellsPromise = null;

/**
 * Fetches spells data (with caching)
 * @param {string} version - '5e' or '2024'
 * @returns {Promise<object[]>} - Array of spells data
 */
export async function loadSpells(version = '5e') {
    const cacheKey = 'spells';
    const versionCache = dataCache[version];

    // Guard against invalid/missing version (mirrors the loadData guard sibling) —
    // unknown versions are invalid input: log loudly, return honest [] without fetching.
    if (!versionCache) {
        console.error(`[dataLoader] Unknown ruleset version "${version}" passed to loadSpells — refusing with []`);
        return [];
    }

    if (versionCache[cacheKey]) {
        return versionCache[cacheKey];
    }

    if (spellsPromise && spellsPromise.version === version) {
        return spellsPromise.promise;
    }

    spellsPromise = { version, promise: (async () => {
        try {
            const path = getDataPath('spells', version);
            const response = await fetch(path);
            if (response.ok) {
                const data = await response.json();
                versionCache[cacheKey] = data;
                return data;
            }
        } catch (error) {
            console.error(`Error loading ${version} spells.json:`, error);
        }
        return [];
    })() };
    try {
        const result = await spellsPromise.promise;
        return result;
    } finally {
        spellsPromise = null;
    }
}

/**
  * Fetches skills derived from ability scores (with caching) - version agnostic
  * @returns {Promise<object[]>} - Array of { name, ability } objects
  */
export async function loadSkills() {
    if (sharedDataCache.skills) {
        return sharedDataCache.skills;
    }
    // #1542 FAKE-CATCH DELETED (with its unreachable 18-entry constant fallback): the old try
    // body could not throw the caught type. loadSkills performs no fetch itself: its only await
    // is loadAbilityScores, which is TOTAL (its own try/catch swallows fetch rejection AND
    // response.json() parse errors, else returns disk bytes), and every source of `abilities`
    // ships a skills array per row — disk census public/data/ability-scores.json: 6 rows, all
    // skills:list (str 1, dex 3, con 0, int 5, wis 5, cha 4 = 18 pairs); the constant fallback
    // at :303-309 likewise. The remaining body was pure local compute. The deleted constant was
    // byte-equivalent output in different order, reachable only via the fake catch. Offline lanes
    // derive normally through loadAbilityScores' fallback (dataLoader.test.js:462-470 pins head
    // Athletics/Strength — the derived head, proving the constant never executed).
    const abilities = await loadAbilityScores();
    const skills = [];
    abilities.forEach(ability => {
        ability.skills.forEach(skillName => {
            skills.push({ name: skillName, ability: ability.full_name });
        });
    });
    sharedDataCache.skills = skills;
    return skills;
}

let wildMagicSurgePromise = null;

/**
    * Fetches wild magic surge table data (with caching) - version agnostic
    * @returns {Promise<object[]>} - Array of surge entries with min/max/effect
    */
export async function loadWildMagicSurgeTable() {
    if (sharedDataCache.wildMagicSurgeTable) {
        return sharedDataCache.wildMagicSurgeTable;
    }
    if (wildMagicSurgePromise) {
        return wildMagicSurgePromise;
    }
    wildMagicSurgePromise = (async () => {
        try {
            const response = await fetch('/data/wild-magic-surge.json');
            if (response.ok) {
                const data = await response.json();
                const parsed = data.map(entry => {
                    const [min, max] = entry.range.split('-').map(Number);
                    return { min, max, effect: entry.effect };
                });
                sharedDataCache.wildMagicSurgeTable = parsed;
                return parsed;
            }
        } catch (error) {
            console.error('Error loading wild magic surge table:', error);
        }
        return [];
    })();
    try {
        const result = await wildMagicSurgePromise;
        return result;
    } finally {
        wildMagicSurgePromise = null;
    }
}

/**
 * Fetches conditions data (with caching) - version agnostic
 * @returns {Promise<object[]>} - Array of {index, name, description} from /data/conditions.json
 */
let conditionsPromise = null;

export async function loadConditions() {
    if (sharedDataCache.conditions) {
        return sharedDataCache.conditions;
    }
    if (conditionsPromise) {
        return conditionsPromise;
    }
    conditionsPromise = (async () => {
        try {
            const response = await fetch('/data/conditions.json');
            if (response.ok) {
                const data = await response.json();
                sharedDataCache.conditions = data;
                return data;
            }
        } catch (error) {
            console.error('Error loading conditions:', error);
        }
        return [];
    })();
    try {
        const result = await conditionsPromise;
        return result;
    } finally {
        conditionsPromise = null;
    }
}

let actionsPromise = null;

/**
 * Fetches base actions list (with caching) - version agnostic
 * @returns {Promise<string[]>} - Base action names from /data/actions.json
 */
export async function loadActions() {
    if (sharedDataCache.actions) {
        return sharedDataCache.actions;
    }
    if (actionsPromise) {
        return actionsPromise;
    }
    actionsPromise = (async () => {
        try {
            const response = await fetch('/data/actions.json');
            if (response.ok) {
                const data = await response.json();
                sharedDataCache.actions = data;
                return data;
            }
        } catch (error) {
            console.error('Error loading actions:', error);
        }
        return [];
    })();
    try {
        const result = await actionsPromise;
        return result;
    } finally {
        actionsPromise = null;
    }
}

// Travel route-choice content pools (travel-route-choices plan) — the shared
// /data/ files the route generator reads at destination-click time. Same
// loadConditions idiom: cached promise, fail-loud [] on any error (an
// unreadable pool yields no candidates, and the destination click falls back
// to the single-path commit — the feature simply does not engage).
let travelRouteArchetypesPromise = null;

export async function loadTravelRouteArchetypes() {
    if (sharedDataCache.travelRouteArchetypes) {
        return sharedDataCache.travelRouteArchetypes;
    }
    if (travelRouteArchetypesPromise) {
        return travelRouteArchetypesPromise;
    }
    travelRouteArchetypesPromise = (async () => {
        try {
            const response = await fetch('/data/travel-route-archetypes.json');
            if (response.ok) {
                const data = await response.json();
                sharedDataCache.travelRouteArchetypes = data;
                return data;
            }
        } catch (error) {
            console.error('Error loading travel route archetypes:', error);
        }
        return [];
    })();
    try {
        const result = await travelRouteArchetypesPromise;
        return result;
    } finally {
        travelRouteArchetypesPromise = null;
    }
}

let travelRouteKnowledgePromise = null;

export async function loadTravelRouteKnowledge() {
    if (sharedDataCache.travelRouteKnowledge) {
        return sharedDataCache.travelRouteKnowledge;
    }
    if (travelRouteKnowledgePromise) {
        return travelRouteKnowledgePromise;
    }
    travelRouteKnowledgePromise = (async () => {
        try {
            const response = await fetch('/data/travel-route-knowledge.json');
            if (response.ok) {
                const data = await response.json();
                sharedDataCache.travelRouteKnowledge = data;
                return data;
            }
        } catch (error) {
            console.error('Error loading travel route knowledge:', error);
        }
        return [];
    })();
    try {
        const result = await travelRouteKnowledgePromise;
        return result;
    } finally {
        travelRouteKnowledgePromise = null;
    }
}

// Travel event pool (travel-events-expansion plan) — the wander-event rows
// (the six legacy types, moved here from randomEventService's code table so
// the JSON data files stay the one canonical content authority) plus the
// challenge rows that reference /data/travel-challenges.json. Same load
// idiom as the route pools: cached promise, fail-loud [] on any error (an
// unreadable pool yields no events — the travel lane rolls on, loudly logged).
let travelEventsPromise = null;

export async function loadTravelEvents() {
    if (sharedDataCache.travelEvents) {
        return sharedDataCache.travelEvents;
    }
    if (travelEventsPromise) {
        return travelEventsPromise;
    }
    travelEventsPromise = (async () => {
        try {
            const response = await fetch('/data/travel-events.json');
            if (response.ok) {
                const data = await response.json();
                sharedDataCache.travelEvents = data;
                return data;
            }
        } catch (error) {
            console.error('Error loading travel events:', error);
        }
        return [];
    })();
    try {
        const result = await travelEventsPromise;
        return result;
    } finally {
        travelEventsPromise = null;
    }
}

// Travel challenge content pool (travel-events-expansion plan §2) — the
// skill-challenge definitions (approaches, DCs, outcome effects). Same load
// idiom: cached promise, fail-loud [] on any error (no challenge content ⇒
// challenge rows decline at pick time; the legacy types keep rolling).
let travelChallengesPromise = null;

export async function loadTravelChallenges() {
    if (sharedDataCache.travelChallenges) {
        return sharedDataCache.travelChallenges;
    }
    if (travelChallengesPromise) {
        return travelChallengesPromise;
    }
    travelChallengesPromise = (async () => {
        try {
            const response = await fetch('/data/travel-challenges.json');
            if (response.ok) {
                const data = await response.json();
                sharedDataCache.travelChallenges = data;
                return data;
            }
        } catch (error) {
            console.error('Error loading travel challenges:', error);
        }
        return [];
    })();
    try {
        const result = await travelChallengesPromise;
        return result;
    } finally {
        travelChallengesPromise = null;
    }
}

/**
   * Clears the data cache (useful for testing or data refresh)
   */
export function clearDataCache() {
    dataCache['5e'] = {
      classes: null,
        races: null,
       backgrounds: null,
          feats: null,
          'rules-validation': null,
          spells: null,
          maneuvers: null
        };
      dataCache['2024'] = {
         classes: null,
           races: null,
            backgrounds: null,
          feats: null,
         'rules-validation': null,
         spells: null,
         maneuvers: null
        };
    dataPromises = {};
    sharedDataCache.skills = null;
      sharedDataCache.abilityScores = null;
     sharedDataCache.equipment = null;
   sharedDataCache.monsters = null;
 sharedDataCache.magicItems = null;
sharedDataCache.fightingStyles = null;
    sharedDataCache.wildMagicSurgeTable = null;
    sharedDataCache.conditions = null;
    sharedDataCache.actions = null;
    sharedDataCache.travelRouteArchetypes = null;
    sharedDataCache.travelRouteKnowledge = null;
    sharedDataCache.travelEvents = null;
    sharedDataCache.travelChallenges = null;
  }


/**
 * Gets the current cache state (useful for debugging)
 * @returns {object} - The cache state
 */
export function getCacheState() {
  return JSON.parse(JSON.stringify(dataCache));
}