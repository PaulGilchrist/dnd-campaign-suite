// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * Lane: canonical combat-data cache seam — src/services/encounters/combatData.js.
 * Pins the in-memory per-campaign combatSummary cache, the transport load via
 * getCombatContext (change-data), and the activeCreatureName resolution ladders.
 *
 * Consumers (non-exhaustive; dozens of consumer tests stub this module wholesale):
 *   App.jsx / Initiative.jsx        setCombatSummaryCache SSE seed (#1059 seam)
 *   encounterToInitiative.js        loadCombatSummary
 *   clearAllExpirationEffects.js    get + set (per-#app 'combat-scoped' clears)
 *   executeManeuver / knowEnemy / hurlThroughHell / executeActionManeuvers  getCurrentCombatRound
 *   quiveringPalm / bonusAttacks / turnStartEffects / monsterSummon / spellOverlayService  getCombatSummary
 *
 * Cite split (do not duplicate here):
 *   - Shim re-export identity + MA-1966 top-level-wins: src/encounters/combatData.test.js
 *   - URL-encoded change-data tuple (encodeURIComponent) + the per-mode
 *     transport-failure taxonomy (not-ok / absent key / reject → all null):
 *     src/services/rules/combat/damageUtils.test.js
 *   - Strict-load throw lane: combatData.strict-load.test.js (sibling)
 *   - Ack-publish version gate (setCombatSummaryCacheIfCurrent):
 *     combatData.cache-publish-gate.test.js (sibling)
 *   - Consumer-side real-cache decoy run: superiorHuntersPrey.integration.test.js (#1059)
 *
 * Defect-root cites (falsifiable at this root):
 *   #1052  getCombatSummary(undefined) → null → getCurrentCombatRound's round-1
 *          fallback → epitome/colossusSlayer/crusher once-per-rest latches stamp
 *          round 1. Pinned exactly in the key-miss table.
 *   #1050  Off-campaign cache entries are decoys — a miss on any other key must
 *          read null / round 1, never the primed campaign's live summary.
 *   #940   Round fallback honesty: absent round reads as 1 at every seam, never wall-clock.
 *   #945   Failed load NEVER writes the cache — the previous summary survives
 *          untouched until an explicit SSE null-clear (latch semantics).
 *   #967   resolveActiveCreatureName ladder exact winner: API bytes > creatures[0] >
 *          campaign-scoped cache — and loadActiveCreatureName deliberately SKIPS
 *          creatures[0].
 *   #1010  Plain transport tuple; encoding covered upstream at damageUtils.test.js.
 *
 * #1074-fix: the ladders' third leg was getRuntimeValue('campaign',
 *   'activeCreatureName', campaignName) — campaignName was a 3rd arg to an
 *   arity-2 signature (the runtime store Map is keyed by characterKey ONLY),
 *   so the campaign was structurally discarded and the read resolved against
 *   the CURRENT-context store: cross-campaign bleed. Both sites now route
 *   through getActiveCreatureName(campaignName) — the module's own
 *   campaign-keyed accessor. Runtime-store abstinence is pinned two ways: the
 *   armed spy tripwire in every ladder row, and the REAL-store cross-context
 *   capture below. Systemic arity infra (1317+ call sites, useRuntimeState
 *   signature untouched here): deferred ledger #1517/#1520; arity pin-home
 *   spellPreparationService.resource-flow.test.js (unflipped — pins spellPrep
 *   tuples, not combatData).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as combatData from './combatData.js';
import * as useRuntimeState from '../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';
const OFF_CAMPAIGN = 'other-campaign';

// Real change-data combatSummary shape (superiorHuntersPrey.integration.test.js family):
// { round, activeCreatureName?, creatures: [{ name, type?, currentHp?, maxHp? }] }
const SUMMARY = {
  round: 4,
  activeCreatureName: 'Thorndeer',
  creatures: [
    { name: 'Thorndeer', type: 'player', currentHp: 27, maxHp: 27 },
    { name: 'Goblin1', type: 'npc', currentHp: 7, maxHp: 7 },
  ],
};

// Fresh clone per serve: resolveActiveCreatureName mutates the loaded object.
const serveSummary = () => JSON.parse(JSON.stringify(SUMMARY));

function stubFetch(payload, ok = true) {
  const fetchMock = vi.fn().mockResolvedValue(
    ok
      ? { ok: true, status: 200, statusText: 'OK', json: async () => ({ combatSummary: payload }) }
      : { ok: false, status: 500, statusText: 'Internal Server Error', json: async () => ({}) }
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('combatData cache seam', () => {
  let runtimeSpy;

  beforeEach(() => {
    // #1074-fix: combatData must NEVER consult the runtime store — the old
    // fallback's campaignName arg was structurally ignored (arity-2 read),
    // resolving cross-campaign against the current-context store. Spy stays
    // armed as a tripwire: any call is a regression (abstinence pins in both
    // ladder describes). Ladder legs are now explicit cache seeds (#1057 determinism).
    runtimeSpy = vi.spyOn(useRuntimeState, 'getRuntimeValue').mockReturnValue(null);
    combatData.setCombatSummaryCache(null, CAMPAIGN);
    combatData.setCombatSummaryCache(null, OFF_CAMPAIGN);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    useRuntimeState.clearRuntimeState('campaign');
    combatData.setCombatSummaryCache(null, CAMPAIGN);
    combatData.setCombatSummaryCache(null, OFF_CAMPAIGN);
  });

  describe('cached reads (setCombatSummaryCache + get*)', () => {
    it.each([
      ['primed summary', SUMMARY, 4, 'Thorndeer'],
      ['empty-string activeCreatureName reads null (|| semantics)',
        { ...SUMMARY, activeCreatureName: '' }, 4, null],
      ['round-less summary falls back to round 1, never wall-clock (#940)',
        { creatures: SUMMARY.creatures }, 1, null],
    ])('%s', (_label, stored, roundExpect, nameExpect) => {
      combatData.setCombatSummaryCache(stored, CAMPAIGN);
      // getCombatSummary hands back the stored reference — cache-mutation semantics
      // live here (Initiative.jsx SSE seeds the same object, #1059 seam).
      expect(combatData.getCombatSummary(CAMPAIGN)).toBe(stored);
      expect(combatData.getCurrentCombatRound(CAMPAIGN)).toBe(roundExpect);
      expect(combatData.getActiveCreatureName(CAMPAIGN)).toBe(nameExpect);
    });

    // #1052 ROOT + #1050 decoy: with a live summary cached for CAMPAIGN, every
    // other key must read the honest miss — never the decoy. The unknown-key row
    // takes the Map-miss path; the falsy row takes the !campaignName guard path.
    it('unknown campaign key reads null / round 1 — never the primed decoy (#1050)', () => {
      combatData.setCombatSummaryCache(serveSummary(), CAMPAIGN);
      expect(combatData.getCombatSummary(OFF_CAMPAIGN)).toBeNull();
      expect(combatData.getCurrentCombatRound(OFF_CAMPAIGN)).toBe(1);
      expect(combatData.getActiveCreatureName(OFF_CAMPAIGN)).toBeNull();
    });

    it('falsy campaign keys read null / round 1 — never the decoy (#1052: undefined latches see round 1)', () => {
      combatData.setCombatSummaryCache(serveSummary(), CAMPAIGN);
      for (const key of [undefined, null, '']) {
        expect(combatData.getCombatSummary(key)).toBeNull();
        expect(combatData.getCurrentCombatRound(key)).toBe(1);
        expect(combatData.getActiveCreatureName(key)).toBeNull();
      }
    });

    it('null clears only its own campaign; other campaigns survive (combat-scoped clear)', () => {
      const off = { round: 9, creatures: [] };
      combatData.setCombatSummaryCache(serveSummary(), CAMPAIGN);
      combatData.setCombatSummaryCache(off, OFF_CAMPAIGN);
      combatData.setCombatSummaryCache(null, CAMPAIGN);
      expect(combatData.getCombatSummary(CAMPAIGN)).toBeNull();
      expect(combatData.getCurrentCombatRound(CAMPAIGN)).toBe(1);
      expect(combatData.getCombatSummary(OFF_CAMPAIGN)).toBe(off);
    });
  });

  describe('loadCombatSummary transport (#1010)', () => {
    it('GETs the plain change-data tuple once, returns payload verbatim, and caches by reference', async () => {
      const fetchMock = stubFetch(serveSummary());
      const result = await combatData.loadCombatSummary(CAMPAIGN);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith('/api/campaigns/test-campaign/change-data');
      expect(result).toEqual(SUMMARY);
      expect(combatData.getCombatSummary(CAMPAIGN)).toBe(result);
      expect(combatData.getCurrentCombatRound(CAMPAIGN)).toBe(4);
    });

    // #967 exact winners, through combatData's own resolveActiveCreatureName.
    // Top-level-vs-baked MA-1966 merge lives upstream in getCombatContext
    // and is pinned at src/encounters/combatData.test.js — these stubs carry no
    // top-level activeCreatureName key so transport never overwrites these bytes.
    // #1074 decoy flip: the old third leg 'runtime top-level wins' pinned the DEFECT —
    // getRuntimeValue('campaign', 'activeCreatureName', campaignName) ignores campaignName
    // (arity-2) and reads the current-context store. The leg is now the
    // campaign-keyed cache; the OFF_CAMPAIGN decoy proves it is never crossed.
    it.each([
      ['API bytes beat contradicting cache',
        { round: 4, activeCreatureName: 'Thorndeer', creatures: SUMMARY.creatures }, 'CachedImp', 'Thorndeer'],
      ['absent name + creatures → first creature beats cache',
        { round: 4, creatures: SUMMARY.creatures }, 'CachedImp', 'Thorndeer'],
      ['absent name + no creatures → campaign cache wins (#1074-fix: was runtime top-level)',
        { round: 4, creatures: [] }, 'CachedImp', 'CachedImp'],
      ['everything absent, own cache empty → stays undefined, read is null (cross-campaign never-resolves arm honest)',
        { round: 4, creatures: [] }, null, null],
    ])('resolveActiveCreatureName ladder — %s', async (_label, payload, cachedName, expected) => {
      combatData.setCombatSummaryCache(
        { round: 2, creatures: [], ...(cachedName ? { activeCreatureName: cachedName } : {}) },
        CAMPAIGN);
      // Planted decoy in its OWN campaign — must never surface on a CAMPAIGN load (#1050).
      combatData.setCombatSummaryCache({ round: 9, creatures: [], activeCreatureName: 'DecoyOrc' }, OFF_CAMPAIGN);
      stubFetch(payload);
      const result = await combatData.loadCombatSummary(CAMPAIGN);
      expect(result.activeCreatureName).toBe(expected ?? undefined);
      // Ladder mutates the object that lands in the cache (identity, not copy).
      expect(combatData.getCombatSummary(CAMPAIGN)).toBe(result);
      expect(combatData.getActiveCreatureName(CAMPAIGN)).toBe(expected);
      expect(combatData.getActiveCreatureName(OFF_CAMPAIGN)).toBe('DecoyOrc'); // decoy survives untouched
      expect(runtimeSpy).not.toHaveBeenCalled(); // #1074-fix abstinence: arity-violating read purged
    });

    // #945 latch semantics: the cache is NEVER written on a failed load — the
    // previous summary survives untouched until an explicit SSE null-clear.
    // getCombatContext swallows the transport failure (lenient) as null, so the
    // load lands at loadCombatSummary's empty-result branch without writing.
    // The per-mode failure taxonomy (not-ok / reject / absent key) is pinned at
    // damageUtils.test.js — all three modes take this same branch here.
    it('failed load returns the null trio and leaves the previous cache untouched (#945 latch)', async () => {
      const previous = { round: 2, creatures: [] };
      combatData.setCombatSummaryCache(previous, CAMPAIGN);
      stubFetch(null, false); // HTTP 500
      expect(await combatData.loadCombatSummary(CAMPAIGN)).toBeNull();
      expect(await combatData.loadActiveCreatureName(CAMPAIGN)).toBeNull();
      expect(await combatData.loadCurrentCombatRound(CAMPAIGN)).toBe(1);
      expect(combatData.getCombatSummary(CAMPAIGN)).toBe(previous);
    });

    it('falsy campaign names never fetch: every load leg short-circuits (#1052 load leg)', async () => {
      const fetchMock = stubFetch(serveSummary());
      for (const key of [undefined, null, '']) {
        expect(await combatData.loadCombatSummary(key)).toBeNull();
        expect(await combatData.loadActiveCreatureName(key)).toBeNull();
        expect(await combatData.loadCurrentCombatRound(key)).toBe(1);
      }
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('loadActiveCreatureName ladder divergence (#967)', () => {
    // Deliberately DIFFERENT from loadCombatSummary: this path never adopts
    // creatures[0] — only explicit API bytes, then the campaign-keyed cache.
    // #1074 decoy flip: the second leg was the runtime store (campaignName
    // structurally ignored — arity-2 read); now getActiveCreatureName(campaignName).
    // #1348: identical no-name transport with own-cache HIT vs MISS gives
    // distinct bytes — rows 2-3 below.
    it.each([
      ['explicit API name wins over contradicting cache',
        { round: 1, activeCreatureName: 'Thorndeer', creatures: SUMMARY.creatures }, 'CachedImp', 'Thorndeer'],
      ['no API name: campaign cache wins even though creatures are present (no creatures[0]) — #1074-fix',
        { round: 1, creatures: SUMMARY.creatures }, 'CachedImp', 'CachedImp'],
      ['no API name, own cache empty → null; OFF decoy never crosses (cross-campaign never-resolves arm honest)',
        { round: 1, creatures: SUMMARY.creatures }, null, null],
    ])('%s', async (_label, payload, cachedName, expected) => {
      combatData.setCombatSummaryCache(
        { round: 1, creatures: [], ...(cachedName ? { activeCreatureName: cachedName } : {}) },
        CAMPAIGN);
      combatData.setCombatSummaryCache({ round: 9, creatures: [], activeCreatureName: 'DecoyOrc' }, OFF_CAMPAIGN);
      stubFetch(payload);
      expect(await combatData.loadActiveCreatureName(CAMPAIGN)).toBe(expected);
      expect(combatData.getActiveCreatureName(OFF_CAMPAIGN)).toBe('DecoyOrc'); // decoy survives untouched
      expect(runtimeSpy).not.toHaveBeenCalled(); // #1074-fix abstinence
    });
  });

  describe('#1074-fix cross-context bleed capture (REAL runtime store, not mock arguments)', () => {
    // Pre-fix defect: both ladder third-legs read the CURRENT-context store
    // (arity-2 getRuntimeValue discarded campaignName), so an OFF_CAMPAIGN read
    // adopted test-campaign's live byte. The capture primes the REAL store and
    // drives BOTH load legs against OFF_CAMPAIGN: honest null / no-name results,
    // byte left live and never consulted, own lanes sealed.
    async function primeCurrentContextStore() {
      stubFetch({ round: 5, creatures: [] }); // transport carries no active name (stubFetch wraps into combatSummary)
      // Delegate the spy to the REAL store impl so PRE-fix bytes actually
      // capture the bleed instead of being neutralized by null.
      runtimeSpy.mockImplementation((characterKey, propertyName) => {
        const store = useRuntimeState.getStore(characterKey);
        return store.has(propertyName) ? store.get(propertyName) : null;
      });
      // REAL write: stores.get('campaign').activeCreatureName = byte (POST absorbed by stub).
      useRuntimeState.setRuntimeValue('campaign', 'activeCreatureName', 'CurrentContextImp', CAMPAIGN);
      expect(useRuntimeState.getStore('campaign').get('activeCreatureName')).toBe('CurrentContextImp');
    }

    it('neither load leg adopts the current-context runtime byte — OFF reads stay honest, CAMPAIGN lane sealed', async () => {
      combatData.setCombatSummaryCache({ round: 7, creatures: [], activeCreatureName: 'TestActive7' }, CAMPAIGN);
      combatData.setCombatSummaryCache({ round: 5, creatures: [] }, OFF_CAMPAIGN);
      await primeCurrentContextStore();
      // Pre-fix capture: both legs adopted 'CurrentContextImp' (test-campaign's
      // byte, bled cross-campaign through the arity-violating read).
      expect(await combatData.loadActiveCreatureName(OFF_CAMPAIGN)).toBeNull();
      const result = await combatData.loadCombatSummary(OFF_CAMPAIGN);
      expect(result).toEqual({ round: 5, creatures: [] });
      expect(result.activeCreatureName).toBeUndefined();
      // The byte is still live in the store — simply never consulted.
      expect(useRuntimeState.getStore('campaign').get('activeCreatureName')).toBe('CurrentContextImp');
      expect(combatData.getActiveCreatureName(OFF_CAMPAIGN)).toBeNull();
      expect(combatData.getActiveCreatureName(CAMPAIGN)).toBe('TestActive7'); // CAMPAIGN lane sealed
      expect(runtimeSpy).not.toHaveBeenCalled(); // call-level abstinence — same pin as the ladder rows
    });
  });
});