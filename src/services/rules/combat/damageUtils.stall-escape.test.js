// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:25:18
/**
 * Console-LEVEL law for getCombatContext change-data failures
 * (backlog 2026-12-01 run O: stall-escape leveling):
 *
 *  - the bounded enter stall escape (App's CAMPAIGN_ENTER_TIMEOUT_MS clock →
 *    abandonCampaignChangeDataEntry aborts the shared enter GET) is a
 *    BY-DESIGN escape the CampaignEnterFailed face already discloses — the
 *    joiner logs at console.warn, never console.error, and the strict
 *    rethrow still reaches the caller with the flagged reason;
 *  - genuine transport faults keep their historical error level: a not-ok
 *    response (carrying changeDataStatus) and a network failure both stay
 *    console.error — neither may ever demote to the stall-escape warn.
 *
 * Sibling lanes, deliberately not re-driven here:
 *  - snapshot mechanics (single-flight slot, joiner fan-out, slot release):
 *    changeDataSnapshot.test.js;
 *  - envelope handling / activeCreatureName precedence / null contracts:
 *    damageUtils.test.js and damageUtils.live-active-boundary.test.js.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../ui/dataLoader.js', () => ({ loadEquipment: vi.fn() }));
vi.mock('../core/attackCalc.js', () => ({ parseMagicItemName: vi.fn() }));

import { getCombatContext } from './damageUtils.js';
import {
  beginCampaignChangeDataEntry,
  abandonCampaignChangeDataEntry,
} from '../../campaign/changeDataSnapshot.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Fetch that hangs until its abort signal fires (a captive proxy). */
function stubHangingFetch() {
  vi.stubGlobal('fetch', vi.fn((url, opts = {}) => new Promise((_resolve, reject) => {
    opts.signal?.addEventListener('abort', () => reject(opts.signal.reason));
  })));
}

describe('getCombatContext stall-escape leveling (run O 2026-12-01)', () => {
  it('an abandoned enter read (stall escape) logs at warn, never error, and strict still rethrows the flagged reason', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubHangingFetch();

    // The enter seam owns the abortable GET; the joiner rides the same slot.
    beginCampaignChangeDataEntry('warn-stall-campaign');
    const strict = getCombatContext('warn-stall-campaign', { strict: true });
    const lenient = getCombatContext('warn-stall-campaign');

    abandonCampaignChangeDataEntry('warn-stall-campaign');
    const settled = await Promise.allSettled([strict, lenient]);

    // Strict rethrow survives unchanged, carrying the by-design marker.
    expect(settled[0].status).toBe('rejected');
    expect(settled[0].reason.message).toContain('abandoned (stall escape)');
    expect(settled[0].reason.enterLoadTimedOut).toBe(true);
    // Lenient lane keeps its null-as-unknown contract.
    expect(settled[1].status).toBe('fulfilled');
    expect(settled[1].value).toBeNull();

    // The disclosure is warn-level; zero app errors on the escape (the
    // CampaignEnterFailed face owns the user-visible truth).
    expect(warnSpy).toHaveBeenCalledWith(
      '[getCombatContext] Error fetching change-data:',
      expect.stringContaining('abandoned (stall escape)'),
    );
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('genuine transport faults keep error level — a 500 and a network failure never demote to warn', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Not-ok response: error carries status + statusText + campaign name,
    // and strict still rethrows the fetch failure.
    const fetchMock = vi.fn().mockResolvedValue(
      { ok: false, status: 500, statusText: 'Server Error', json: async () => ({}) }
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getCombatContext('fast500-campaign', { strict: true }))
      .rejects.toThrow('change-data fetch failed (500) for fast500-campaign');
    expect(errorSpy).toHaveBeenCalledWith(
      '[getCombatContext] Failed to fetch change-data:', 500, 'Server Error', 'for', 'fast500-campaign',
    );

    // Network failure: error carries the thrown message; lenient reads null.
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    expect(await getCombatContext('offline-campaign')).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      '[getCombatContext] Error fetching change-data:', 'offline',
    );

    // Neither genuine fault may ever drop to the stall-escape warn level.
    expect(warnSpy).not.toHaveBeenCalled();
  });
});