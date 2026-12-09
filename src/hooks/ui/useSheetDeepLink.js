import { useCallback, useEffect, useRef, useState } from 'react';
import { parseSheetDeepLink } from '../../services/ui/sheetDeepLink.js';
import { usePostRestoreNotice } from './usePostRestoreNotice.js';

/**
 * Sheet deep-link precedence (backlog sheet-deeplink-precedence 2026-12-09):
 * a fresh page load at `/character/<name>?campaign=<c>` must open THAT sheet
 * with zero clicks, while a plain load keeps the existing session-restore
 * posture (the enter seam seeds the first roster entry). This hook composes
 * the two boot-time adoption lanes App already runs:
 *
 * - `autoSelectCampaign` — the post-rollback notice wins when present; else a
 *   URL `campaign` param auto-enters that campaign ONCE. The param stays in
 *   the address bar for the whole session, so the pending value is retired at
 *   the first campaign entry (retireDeepLinkAutoSelect) — returning to the
 *   picker later never hijacks a manual campaign switch.
 * - `takeDeepLinkedCharacter` — the enter seam asks it for a target; the URL
 *   name beats the restore default for exactly ONE entry into the named
 *   campaign (or the first entry when the link carries no campaign). A name
 *   that is not on the roster is an honest miss: the helper returns null and
 *   the enter seam keeps its normal fallback — nothing throws, nothing writes.
 *
 * Per-client view state only (which sheet this browser opens); no game state
 * is read or written here, so the server-first law is untouched.
 */
export function useSheetDeepLink(activeView) {
  const restore = usePostRestoreNotice(activeView);
  const linkRef = useRef(null);
  if (!linkRef.current) {
    linkRef.current = { ...parseSheetDeepLink(), consumed: false };
  }
  const link = linkRef.current;
  // Raised from a mount effect, never the initial render: CampaignSelection's
  // auto-select effect runs BEFORE App's own effect that registers the enter
  // seam (setCampaignSelectCallback), so a truthy auto-select on the FIRST
  // paint would select into a null callback and strand the tab on the busy
  // face. The post-rollback lane (usePostRestoreNotice) already defers its
  // auto-select to an effect for the same reason — the URL lane mirrors it.
  const [pendingCampaign, setPendingCampaign] = useState(null);
  useEffect(() => {
    if (link.campaign) setPendingCampaign(link.campaign);
  }, [link]);

  const autoSelectCampaign = restore.autoSelectCampaign
    || (link.consumed ? null : pendingCampaign);

  // First entry into any campaign retires the URL auto-select (the shared
  // link's intent has been served — or abandoned by a manual pick). The
  // already-null case returns the same value so React bails out of the
  // re-render.
  const retireDeepLinkAutoSelect = useCallback(() => {
    setPendingCampaign(prev => (prev === null ? prev : null));
  }, []);

  const takeDeepLinkedCharacter = useCallback((enteredName, loaded) => {
    if (link.consumed || !link.characterName) return null;
    if (link.campaign && link.campaign !== enteredName) return null;
    link.consumed = true;
    return loaded.find(char => char.name === link.characterName) || null;
  }, [link]);

  return {
    autoSelectCampaign,
    restoredSnapshot: restore.restoredSnapshot,
    consumeRestore: restore.consumeRestore,
    retireDeepLinkAutoSelect,
    takeDeepLinkedCharacter,
  };
}
