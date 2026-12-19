import { useState, useCallback, useEffect, useRef } from 'react';
import { plainSaveError } from '../services/ui/saveErrorCopy.js';

// Plain-English banner copy for failed planner DELETES (fixpass#75
// observation promoted by #95, dispatch #101) — the delete-lane counterpart
// of the save lane's codified 2026-12-05 transform (improve 2026-12-05 run
// AR: services/ui/saveErrorCopy.js plainSaveError / SAVE_FAILED_COPY,
// "a raw transport string must NEVER render as visible strip copy"). Kept
// HERE and module-private on purpose: the planner rigs factory-mock this
// hook module with `{ useEntityManagement }` only, so the hook's export
// surface must not grow, and the save-copy module owns SAVE-side copy. The
// detection predicate mirrors plainSaveError exactly — transport rejections
// only (fetch TypeError "Failed to fetch"/"Load failed", or AbortError);
// server 4xx/5xx Errors pass through VERBATIM on every leg (non-transport
// byte-identity). No conflict escape hatch: the delete lane has no 409
// concurrent-edit class (409 is save-only; the delete services throw plain
// Errors), and a flagged error is never a TypeError/AbortError, so the
// predicate already passes it through untouched.
const DELETE_FAILED_COPY = 'Delete failed — nothing was deleted. Try again.';

function plainDeleteError(error) {
  const isTransportFailure =
    error instanceof TypeError || error?.name === 'AbortError';
  if (!isTransportFailure) return error;
  const plain = new Error(DELETE_FAILED_COPY);
  plain.cause = error;
  return plain;
}

export function useEntityManagement(campaignName, { load: loadFn, save: saveFn, delete: deleteFn }, options = {}) {
  const {
    responseKey,
    loadOnMount = true,
    logError = true,
  } = options;

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  // Stale-then-swap (improve 2026-12-05 run-AW backlog): an SSE list-broadcast
  // re-fetch must never blank an already-rendered list for a beat — the six
  // planner lanes (Factions/Sessions/Settlements/Notes/Quests/NPCs) all hide
  // their rows while `loading` is true. Only a load that has NOTHING on
  // screen yet (first load, or a campaign switch that just cleared the rows)
  // flips `loading`; a re-fetch with rows already mounted keeps them there
  // until the fresh data swaps in. itemsRef mirrors items synchronously so
  // back-to-back loadItems calls see the pending value, not a stale render.
  const itemsRef = useRef(items);
  const applyItems = useCallback((next) => {
    itemsRef.current = next;
    setItems(next);
  }, []);
  // Rows on screen belong to the campaign they were loaded for; switching
  // campaigns clears them first so the new campaign's load honestly shows
  // the spinner instead of leaving another campaign's rows mounted.
  const campaignRef = useRef(campaignName);
  // Request-generation counter (SESSION 21 addendum 9 ruling — the second,
  // non-repo-idiom mechanism the owner explicitly accepted): campaignRef
  // discriminates CAMPAIGN identity, but two overlapping loads for the SAME
  // campaign (an SSE re-fetch during a save's reload, back-to-back list
  // frames) share one campaign name — the earlier-issued, slower response
  // can still win by resolution order. A monotonic request sequence (NOT a
  // clock): only the LATEST issued load may apply its rows.
  const requestGenRef = useRef(0);
  useEffect(() => {
    if (campaignRef.current === campaignName) return;
    campaignRef.current = campaignName;
    applyItems([]);
  }, [campaignName, applyItems]);

  const loadItems = useCallback(async () => {
    if (!campaignName) {
      applyItems([]);
      return;
    }
    // Claim the latest request generation BEFORE issuing (SESSION 21
    // addendum 9): a slower, earlier-issued load for this SAME campaign
    // that resolves after this one is superseded.
    const generation = ++requestGenRef.current;
    if (itemsRef.current.length === 0) setLoading(true);
    try {
      const response = await loadFn(campaignName);
      // Post-await campaign-identity guard — the useCampaignMeta /
      // useJourneyChoices / usePoiStoryData idiom ("a slow response from the
      // campaign you LEFT can never paint over the one you entered"):
      // `campaignName` is the campaign this request was issued for. The
      // switch effect above keeps campaignRef on the CURRENT campaign and
      // runs at commit time — strictly before any in-flight response can
      // resolve — so a response landing after a campaign switch names a
      // campaign we already left: discard it instead of applying the old
      // campaign's rows to the new one (backlog run2#3323 / fixpass#612).
      if (campaignRef.current !== campaignName) return;
      // Same-campaign overlap leg: a slower, earlier-issued load for this
      // SAME campaign resolved after the latest request was issued — the
      // generation guard refuses it (campaignRef alone cannot discriminate).
      if (requestGenRef.current !== generation) return;
      const data = responseKey ? (response?.[responseKey] ?? []) : response;
      applyItems(Array.isArray(data) ? data : []);
    } catch (error) {
      if (logError) console.error(`Failed to load ${responseKey || 'items'} list:`, error);
    } finally {
      setLoading(false);
    }
  }, [campaignName, loadFn, responseKey, logError, applyItems]);

  // Payload adoption (improve 2026-12-07 drafts-approve-payload-adoption):
  // merge a `<kind>-list` SSE frame into the mounted list INSTEAD of
  // re-fetching the lane. `update` is a plain array or a functional updater
  // receiving the CURRENT rows (itemsRef mirrors them synchronously, so
  // back-to-back frames compose instead of clobbering).
  const updateItems = useCallback((update) => {
    applyItems(typeof update === 'function' ? update(itemsRef.current) : update);
  }, [applyItems]);

  const saveItems = useCallback(async (array) => {
    if (!campaignName) return;
    try {
      await saveFn(campaignName, array);
      await loadItems();
    } catch (error) {
      // A handled 409 concurrent-edit conflict (error.conflict — the server's
      // sanctioned discriminator) is already logged once at warn by the
      // service layer, so the hook stays silent on it (improve 2026-10-27-J):
      // one redacted line per choke point, not one per layer. Genuine
      // failures (network, 4xx/5xx) still log red.
      if (logError && !error.conflict) {
        console.error(`Failed to save ${responseKey || 'items'}:`, error);
      }
      // A raw transport string ("Failed to fetch") must never reach the
      // visible banner — the lanes render err.message verbatim (improve
      // 2026-12-05 run AR). The original error was just logged above — or,
      // on lanes passing logError:false (quests, notes), by their service
      // layer instead.
      throw plainSaveError(error);
    }
  }, [campaignName, saveFn, loadItems, responseKey, logError]);

  const deleteItem = useCallback(async (id) => {
    if (!campaignName) return;
    try {
      await deleteFn(campaignName, id);
      await loadItems();
    } catch (error) {
      if (logError) console.error(`Failed to delete ${responseKey || 'item'}:`, error);
      // A raw transport string ("Failed to fetch") must never reach the
      // visible delete banner — the planner lanes render err.message
      // verbatim (Quests/Notes/Sessions delete catches surface it; the
      // Factions/Settlements/NPCs catches never raise a banner). This is
      // the delete leg's counterpart to the save funnel's codified
      // 2026-12-05 transform above (improve 2026-12-05 run AR —
      // plainSaveError): the original error was just logged, or — on the
      // six logError:false planner panels — by their service layer. The
      // swap rides OUTSIDE the logError gate, exactly as the save funnel's
      // does, so every consumer's banner converges at this one point.
      throw plainDeleteError(error);
    }
  }, [campaignName, deleteFn, loadItems, responseKey, logError]);

  useEffect(() => {
    if (loadOnMount && campaignName) loadItems();
  }, [campaignName, loadItems, loadOnMount]);

  return { items, loading, loadItems, updateItems, saveItems, deleteItem };
}
