import { useState, useCallback, useEffect, useRef } from 'react';
import { plainSaveError } from '../services/ui/saveErrorCopy.js';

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
    if (itemsRef.current.length === 0) setLoading(true);
    try {
      const response = await loadFn(campaignName);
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
      throw error;
    }
  }, [campaignName, deleteFn, loadItems, responseKey, logError]);

  useEffect(() => {
    if (loadOnMount && campaignName) loadItems();
  }, [campaignName, loadItems, loadOnMount]);

  return { items, loading, loadItems, updateItems, saveItems, deleteItem };
}
