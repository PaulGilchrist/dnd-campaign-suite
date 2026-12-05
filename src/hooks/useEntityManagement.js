import { useState, useCallback, useEffect } from 'react';
import { plainSaveError } from '../services/ui/saveErrorCopy.js';

export function useEntityManagement(campaignName, { load: loadFn, save: saveFn, delete: deleteFn }, options = {}) {
  const {
    responseKey,
    loadOnMount = true,
    logError = true,
  } = options;

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadItems = useCallback(async () => {
    if (!campaignName) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const response = await loadFn(campaignName);
      const data = responseKey ? (response?.[responseKey] ?? []) : response;
      setItems(Array.isArray(data) ? data : []);
    } catch (error) {
      if (logError) console.error(`Failed to load ${responseKey || 'items'} list:`, error);
    } finally {
      setLoading(false);
    }
  }, [campaignName, loadFn, responseKey, logError]);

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
      // on lanes passing logError:false (quests, improve 2026-12-05 run AS),
      // by their service layer instead.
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

  return { items, loading, loadItems, saveItems, deleteItem };
}
