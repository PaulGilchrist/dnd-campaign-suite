import { useCallback, useEffect, useRef, useState } from 'react';
import { loadCampaignMeta, saveCampaignJourneyChoices } from '../../services/campaign/campaignMetaService.js';
import { subscribeToSSE } from '../../services/ui/sseClient.js';

/**
 * The journey-choices feature gate (travel-route-choices plan): the
 * campaign-meta `journeyChoices` boolean, default ON (the meta lane's law —
 * an absent field answers true, so a campaign that never stored the field
 * offers route choices exactly like the pre-gate app).
 *
 * Same defaulting policy as useCampaignMeta (the sibling reader of this lane):
 * a failed FIRST load keeps the ON default (the feature never bricks the
 * travel lane), a failed live refresh keeps the LAST-KNOWN value (a toggle
 * mid-session never flips on a blip). Live convergence rides the EXISTING
 * `campaigns-list` SSE event the meta PUT publishes — no new lane; the hook
 * joins the shared subscribeToSSE pool (the one-connection law).
 *
 * Consumers: HexMap gates the route picker on it (destination click), and the
 * sidebar's toolbelt dialog renders the GM toggle. Both mount it — the SSE
 * fan-out multiplexes, so N readers stay one connection.
 */
export default function useJourneyChoices(campaignName) {
  const [enabled, setEnabled] = useState(true);
  // Latest campaign, read inside async continuations so a slow response from
  // the campaign you LEFT can never paint over the one you entered.
  const campaignRef = useRef(campaignName);
  campaignRef.current = campaignName;
  // Request-generation counter (SESSION 21 addendum 9 ruling): campaignRef
  // discriminates campaign IDENTITY, but two overlapping reads for the SAME
  // campaign (back-to-back 'updated' events, a refresh racing the mount
  // read) share the name — the earlier-issued, slower response can still
  // win by resolution order. A monotonic request sequence (NOT a clock):
  // only the LATEST issued read may set the gate. ONE counter shared by
  // both load lanes (mount + SSE refresh) so cross-lane overlaps are
  // discriminated too.
  const loadGenRef = useRef(0);

  useEffect(() => {
    if (!campaignName) {
      setEnabled(true);
      return undefined;
    }
    const generation = ++loadGenRef.current;
    let cancelled = false;
    loadCampaignMeta(campaignName)
      .then((meta) => { if (!cancelled && loadGenRef.current === generation) setEnabled(meta.journeyChoices); })
      .catch((error) => {
        console.error('[journeyChoices] load failed — keeping the ON default:', error);
      });
    return () => { cancelled = true; };
  }, [campaignName]);

  useEffect(() => {
    if (!campaignName) return undefined;
    return subscribeToSSE(campaignName, (event) => {
      if (event?.key !== 'campaigns-list') return;
      if (event.data?.action !== 'updated' || event.data?.campaign !== campaignName) return;
      // Re-read on every meta 'updated' (the journey write shares the event
      // with toolbelt/type writes; an idempotent GET keeps this tab identical
      // to the rest — our own toggle's echo included).
      const generation = ++loadGenRef.current;
      loadCampaignMeta(campaignName)
        .then((meta) => {
          if (campaignRef.current === campaignName && loadGenRef.current === generation) setEnabled(meta.journeyChoices);
        })
        .catch((error) => {
          console.error('[journeyChoices] live refresh failed — keeping last-known:', error);
        });
    });
  }, [campaignName]);

  const saveJourneyChoices = useCallback(async (next) => {
    if (!campaignName) throw new Error('No campaign is open.');
    await saveCampaignJourneyChoices(campaignName, next);
    // Optimistic local convergence; the SSE echo re-read confirms it.
    setEnabled(next);
  }, [campaignName]);

  return { journeyChoices: enabled, saveJourneyChoices };
}