import { useState, useEffect } from 'react';
import { getPartyAttackTotal } from '../../services/encounters/partyAttacks.js';

/**
 * Total attacks the party makes per round with the Attack action (1 base +
 * Extra Attack per character — see services/encounters/partyAttacks.js).
 * Returns null until the first resolution settles (the class-table fetch is
 * the shared dataLoader cache — one GET per ruleset present, deduped
 * app-wide). The service is total by construction (loadClassData never
 * rejects; every lookup failure is a loud console.error + base-1), so the
 * promise needs no catch arm.
 */
export default function usePartyAttacks(characters) {
  const [total, setTotal] = useState(null);

  useEffect(() => {
    // Ruleset-switch cancellation guard idiom (useWizardData sibling): a
    // late settle from a superseded party must not write the stale total.
    let cancelled = false;
    getPartyAttackTotal(characters).then((resolved) => {
      if (!cancelled) setTotal(resolved);
    });
    return () => { cancelled = true; };
  }, [characters]);

  return total;
}
