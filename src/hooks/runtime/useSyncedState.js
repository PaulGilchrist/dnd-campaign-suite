import { useState, useEffect, useCallback, useRef } from 'react';
import { getStore, setRuntimeValue, listeners } from './useRuntimeState.js';

/**
 * Server-first state hook.
 * Replaces useState for any state that should be visible to all clients.
 *
 * Reads from the runtime store on mount, writes via setRuntimeValue (which POSTs to server
 * and broadcasts via SSE to all connected clients).
 *
 * @param {string} characterKey - The runtime store key (usually character name or campaign name)
 * @param {string} propertyName - The property name within the store
 * @param {*} defaultValue - Only used on first mount when no value exists in the store.
 *   A stored `null` value is NOT replaced by defaultValue. A FUNCTION defaultValue
 *   is a lazy initializer (the useState contract, :27): it resolves at most once
 *   and every miss-leg — the first render AND the listener path below — hands
 *   consumers the RESOLVED value, never the raw function (B7-B #44: an
 *   admin-clear deleting the key after mount used to leak the factory itself
 *   through the listener's miss leg).
 * @param {string} [campaignName] - Optional campaign name for server persistence via setRuntimeValue
 * @returns {[*, function]} - [value, setValue] tuple identical to useState
 *
 * @example
 * const [pendingDamage, setPendingDamage] = useSyncedState('campaign', 'pipeline-pause', null, campaignName);
 * const [healingPool, setHealingPool] = useSyncedState(characterName, 'healingPool', 0);
 */
export function useSyncedState(characterKey, propertyName, defaultValue, campaignName) {
  const store = getStore(characterKey);
  const hasKey = store.has(propertyName);
  // B7-B #44: memoized function-default resolution. The ref is the single
  // memo — the factory is never called speculatively (a stored key never
  // consults it) and never called twice; both miss-legs below read through
  // it, so the raw function can never reach consumers.
  const resolvedDefaultRef = useRef({ resolved: false, value: undefined });
  const getResolvedDefault = () => {
    if (!resolvedDefaultRef.current.resolved) {
      resolvedDefaultRef.current = {
        resolved: true,
        value: typeof defaultValue === 'function' ? defaultValue() : defaultValue,
      };
    }
    return resolvedDefaultRef.current.value;
  };
  const initialValue = hasKey ? store.get(propertyName) : getResolvedDefault();

  const [value, setValue] = useState(initialValue);
  // eslint-disable-next-line server-first/no-local-game-state
  const currentValueRef = useRef(initialValue);

  useEffect(() => {
    if (!characterKey || !propertyName) return;
    const checkForUpdates = () => {
      // Miss-leg resolves through the memo (admin-clear edge: deleteRuntimeKey
      // → notify → this listener — the resolved default, never the raw function).
      const newVal = store.has(propertyName) ? store.get(propertyName) : getResolvedDefault();
      if (newVal === currentValueRef.current) return;
      currentValueRef.current = newVal;
      setValue(newVal);
    };

    // Register listener on the store's listener set
    if (!listeners.has(characterKey)) listeners.set(characterKey, new Set());
    const listener = checkForUpdates;
    listeners.get(characterKey).add(listener);
    listener();

    return () => {
      const set = listeners.get(characterKey);
      if (set) set.delete(listener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterKey, propertyName, store]);

  const setValueSynced = useCallback(
    (newValue) => {
      // Support function updater pattern: fn => fn(prevValue)
      const isUpdaterFn = typeof newValue === 'function';
      let resolvedValue = newValue;
      if (isUpdaterFn) {
        const currentValue = currentValueRef.current;
        resolvedValue = newValue(currentValue);
      }
      // Campaign-key writes return the server POST's promise (other lanes
      // return undefined) so callers can serialize a second write to the
      // same key behind it (music delete-while-playing evict order,
      // improve 2026-11-20 — MusicPlayer.jsx awaits the return).
      const posted = setRuntimeValue(characterKey, propertyName, resolvedValue, campaignName);
      const store = getStore(characterKey);
      store.set(propertyName, resolvedValue);
      if (resolvedValue === currentValueRef.current) return posted;
      currentValueRef.current = resolvedValue;
      setValue(resolvedValue);
      return posted;
    },
    [characterKey, propertyName, campaignName],
  );

  return [value, setValueSynced];
}
