import { useCallback, useEffect, useRef, useState } from 'react';
import { getCharacterFolders, getCharacterFiles, loadCharacters, getCampaignSummaries } from '../../services/campaign/campaignService.js';
import { getCampaignTypes, CAMPAIGN_TYPE_BADGES } from '../../services/campaign/campaignMetaService.js';
import { createSeededCampaign, seedPrefillName } from '../../services/campaign/seededCampaign.js';
import { subscribeToSSE } from '../../services/ui/sseClient.js';
import useEphemeralToast from '../map/hooks/useEphemeralToast.js';
import { useModalDismiss } from '../../hooks/ui/useModalDismiss.js';
import SeededCampaignModal, { ModalError, SeedLockNote } from './SeededCampaignModal.jsx';
import './CampaignSelection.css';

// Quick-create presets (arena-starter plan §2.3/§3.4): localhost-only buttons
// next to the standard create that seed a finished campaign via the shared
// orchestrator. Labels name what you actually get: a full campaign, a
// one-off arena battle, or a short guided starter adventure.
const SEEDED_PRESETS = {
  arena: {
    button: 'New Arena Battle',
    icon: 'fa-solid fa-shield-halved',
    prefix: 'Arena',
    note: 'Creates a one-off arena battle: two carved sparring halls plus a saved low-CR encounter pool, ready for pickup play. Campaign-only views (quests, factions, settlements, …) are hidden while an arena is open.',
  },
  starter: {
    button: 'New Starter Adventure',
    icon: 'fa-solid fa-seedling',
    prefix: 'Starter',
    note: 'Creates a short guided adventure: a generated village, wilds hex map with portal, dungeon, quests, and Dungeon Wave 1-3 encounters — every roll is fresh.',
  },
};

/**
 * The list region has three mutually exclusive faces (hoisted out of
 * CampaignSelection for the complexity ceiling): a FAILED folder fetch — an
 * outage, NOT the healthy "No campaigns found" empty state — recovers via an
 * in-place Retry refetch without a manual page reload (2026-11-02 BG); the
 * healthy-but-empty guidance; and the campaign rows themselves.
 *
 * P2-05: the rows are CARDS — identity (icon + name + type chip), a
 * last-played hook and a party summary line, both folded server-side into
 * the list envelope (`summaries`). A campaign whose summary is absent (an
 * outage, or a server that predates the fold) renders its card WITHOUT the
 * meta row — never a fabricated one.
 */
const formatLastPlayed = (ms) => {
    const days = Math.floor((Date.now() - ms) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 7) return `${days} days ago`;
    if (days < 30) {
        const weeks = Math.floor(days / 7);
        return `${weeks} week${weeks === 1 ? '' : 's'} ago`;
    }
    const months = Math.floor(days / 30);
    return `${months} month${months === 1 ? '' : 's'} ago`;
};

const partyLine = (summary) => {
    const count = summary.characterCount || 0;
    if (count === 0) return 'No characters yet';
    const players = `${count} player${count === 1 ? '' : 's'}`;
    return Number.isFinite(summary.averageLevel)
        ? `Party level ${summary.averageLevel} · ${players}`
        : players;
};

function CampaignCardMeta({ summary }) {
    if (!summary) return null;
    const played = summary.lastPlayed !== null
        ? <span className="campaign-card-last-played">Last played {formatLastPlayed(summary.lastPlayed)}</span>
        : null;
    return (
        <span className="campaign-card-meta">
            {played}
            <span className="campaign-card-party">{partyLine(summary)}</span>
        </span>
    );
}

function CampaignListArea({ foldersError, onRetry, campaigns, campaignTypes, summaries, selecting, onSelect, isLocalhost }) {
  if (foldersError) {
    return (
      <div className="campaign-load-error" role="alert">
        <p className="error-message">{foldersError}</p>
        <button className="reload-button" onClick={onRetry}>Retry</button>
      </div>
    );
  }
  if (campaigns.length === 0) {
    // P5-03 (visual-enhancement plan, owner scope 2027-01-01): the honest
    // empty face names the NEXT ACTION for the face it speaks to — the old
    // copy told people to create folders under ./public/campaigns (dev-speak
    // that is not an action a GM or a player can take from this screen). The
    // create row above renders only for the GM, so the guidance splits by it.
    return (
      <div className="no-campaigns" role="status">
        <i className="fa-solid fa-dungeon" aria-hidden="true"></i>
        <span>
          {isLocalhost
            ? 'No campaigns yet. Use the buttons above to create your first one — the seeded presets sit beside “New Campaign”.'
            : 'No campaigns yet — there is nothing to join here. Ask your GM to create one, or wait for them to share a link.'}
        </span>
      </div>
    );
  }
  return (
    <div className="campaign-list">
      {campaigns.map((campaign) => {
        const badge = CAMPAIGN_TYPE_BADGES[campaignTypes[campaign]];
        return (
          <button
            key={campaign}
            className={`campaign-button${badge ? ` campaign-button--${badge.cls}` : ''}`}
            onClick={() => onSelect(campaign)}
            disabled={selecting}
          >
            {/* F15 (Item 7): tiles carry a launch icon + inline type chip so
                a row reads as a card, not a blue pill. P2-05: the card head
                stacks over the meta line (last-played hook + party summary). */}
            <span className="campaign-card-head">
              <i className="fa-solid fa-dice-d20 campaign-launch-icon" aria-hidden="true"></i>
              <span className="campaign-card-name">{campaign}</span>
              {badge && (
                <span className={`campaign-type-badge campaign-type-badge--${badge.cls}`}>
                  <i className={badge.icon}></i> {badge.label}
                </span>
              )}
            </span>
            <CampaignCardMeta summary={summaries?.[campaign]} />
          </button>
        );
      })}
    </div>
  );
}

/**
 * Post-delete success notice sink — hoisted (complexity ceiling) from the
 * CampaignSelection body. Renders the consumed 'postDeleteNotice' transport
 * through the ephemeral-toast lane's message; null-when-idle mirrors the
 * MapNoticeToast.jsx sink contract.
 */
function DeleteNotice({ message }) {
  if (!message) return null;
  return (
    <div className="success-message" role="status">
      <p>✅ {message}</p>
    </div>
  );
}

function CampaignSelection({ onCampaignSelect, autoSelectCampaign, isLocalhost = true }) {
  const [campaigns, setCampaigns] = useState([]);
  const [campaignTypes, setCampaignTypes] = useState({});
  // P2-05: the card meta (last-played hook + party summary) folded server-side
  // into the list envelope; {} until loaded, per-campaign null on outage.
  const [summaries, setSummaries] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showNewCampaignModal, setShowNewCampaignModal] = useState(false);
  const [newCampaignName, setNewCampaignName] = useState('');
  const [showSuccessMessage, setShowSuccessMessage] = useState(false);
  // null | 'arena' | 'starter' — which preset the name-entry modal is for.
  const [seedPreset, setSeedPreset] = useState(null);
  const [seeding, setSeeding] = useState(false);
  // Transient folder-fetch failure (2026-11-02 BG retry-affordance fix): kept
  // separate from the hard-fail `error` screen so the header, quick-create
  // buttons and SSE live-refresh stay mounted while the user recovers the
  // list in place with Retry (MapUnavailable "Check Again" pattern).
  const [foldersError, setFoldersError] = useState(null);
  // Quick-create denial lane (backlog 2026-11-11 LZ): a refused CREATE (e.g.
  // the CAMPAIGN_LOCK 403 for an off-allowlist name) is the form's own error
  // — it renders INLINE in the open modal with the typed name preserved. It
  // never routes through `error`, whose full-page screen stays reserved for
  // genuine load/select failures (campaign data that cannot be read at all).
  const [createError, setCreateError] = useState(null);

  // Campaign-lock state from GET /api/server-config (backlog 2026-11-22 QQ):
  // mirrors the fetch in CampaignAdmin.jsx — same endpoint, same
  // campaignLocked/lockedCampaign parse, same fail-open default (a failed GET
  // renders no note, never blocks the unlocked flow). Drives both the
  // SeedLockNote disclosure and the quick-create prefill itself
  // (backlog 2026-11-22 improve seed-prefill-lock-aware): under a lock that
  // refuses the dated default, openSeedModal starts the input on the first
  // free allowlisted name so the modal's default face always commits.
  const [campaignLocked, setCampaignLocked] = useState(false);
  const [lockNames, setLockNames] = useState([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/server-config');
        const data = await res.json();
        if (!cancelled && res.ok) {
          setCampaignLocked(data.campaignLocked === true);
          setLockNames(typeof data.lockedCampaign === 'string'
            ? data.lockedCampaign.split(',').map((n) => n.trim()).filter(Boolean)
            : []);
        }
      } catch (err) {
        console.error('Failed to load server config:', err.message);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Post-delete carry-over (backlog CP 2026-11-04): CampaignAdmin's typed-name
  // delete stores a one-shot sessionStorage notice before its full page
  // reload (same handoff as usePostRestoreNotice — UI feedback, never game
  // state). Consume + remove it HERE on mount so the notice survives exactly
  // one visit, and surface it through the shared ephemeral-toast lane
  // (useEphemeralToast: auto-hide at 4s, display-only timer, already on the
  // no-timers allowlist) rendered in this page's own .success-message box.
  const { message: deletedMessage, show: showDeletedToast } = useEphemeralToast(4000);
  useEffect(() => {
    let notice = null;
    try {
      const raw = sessionStorage.getItem('postDeleteNotice');
      if (!raw) return;
      sessionStorage.removeItem('postDeleteNotice'); // single-use, even if corrupt
      notice = JSON.parse(raw);
    } catch (err) {
      console.error('Failed to consume post-delete notice:', err);
      return;
    }
    if (notice && notice.campaign) showDeletedToast(`${notice.campaign} deleted successfully.`);
    // showDeletedToast is a stable useCallback (duration is a constant prop to
    // the hook), so this effect is mount-once while staying lint-honest.
  }, [showDeletedToast]);

  // One modal at a time: the New Campaign and seed modals each own a
  // full-viewport .modal-overlay, and stacking two silently intercepts every
  // click on the buried one. While any modal is open the quick-create buttons
  // render disabled (visible not-allowed state) and the open handlers are
  // guarded, so keyboard focus behind the overlay can never stack a second.
  const modalOpen = showNewCampaignModal || seedPreset !== null;

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const [folders, types, sum] = await Promise.all([
        getCharacterFolders(),
        getCampaignTypes(),
        getCampaignSummaries(),
      ]);
      setCampaigns(folders);
      setCampaignTypes(types);
      setSummaries(sum);
      setFoldersError(null);
    } catch (_err) {
      // campaignService logs the cause once and rethrows (failure is never
      // silently downgraded to a healthy empty list).
      setFoldersError('Failed to load campaigns. Please ensure campaign folders exist under ./public/campaigns');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  // Live refresh (starter-seed SSE doctrine, 71f617299): the server publishes
  // app-level `campaigns-list` events on campaign create/rename/delete/meta
  // writes (server/routes/campaigns-admin.js + campaigns-meta.js). Selection
  // happens BEFORE any campaign is joined, so this rides the shared SSE
  // client's app-level channel (empty campaign key → `/subscribe` with no
  // `campaign` param) — still ONE shared EventSource, closed automatically
  // when this screen unmounts. The refetch is non-destructive: only the
  // folder/type lists are set-if-changed (stable refs when equal, so no
  // re-render churn) and no modal/loading state is touched.
  const refreshCampaigns = useCallback(async () => {
    try {
      const [folders, types, sum] = await Promise.all([
        getCharacterFolders(),
        getCampaignTypes(),
        getCampaignSummaries(),
      ]);
      setCampaigns(prev => (JSON.stringify(prev) === JSON.stringify(folders) ? prev : folders));
      setCampaignTypes(prev => (JSON.stringify(prev) === JSON.stringify(types) ? prev : types));
      setSummaries(prev => (JSON.stringify(prev) === JSON.stringify(sum) ? prev : sum));
      // A successful refresh means the API is answering again — retire any
      // stale folder-load error/Retry lane.
      setFoldersError(null);
    } catch (err) {
      // Transient failure: keep the visible rows rather than wiping the
      // screen; the next event (or the folder-load Retry button) recovers.
      // (Service rethrows, so a mid-session outage can no longer blank the
      // list with a swallowed [] — the old LAN-deselect symptom.)
      console.error('Campaign list refresh failed:', err);
    }
  }, []);

  useEffect(() => subscribeToSSE(null, (event) => {
    if (!event || event.key !== 'campaigns-list') return;
    refreshCampaigns();
  }), [refreshCampaigns]);

  const handleCampaignSelect = async (campaign) => {
        try {
                  setLoading(true);
                  const characterFiles = await getCharacterFiles(campaign);
                  const characters = await loadCharacters(campaign, characterFiles);
          
          // Notify parent to switch views
          if (onCampaignSelect) {
            onCampaignSelect(campaign, characters);
            }
      } catch (_err) {
          setError(`Failed to load campaign ${campaign}`);
        } finally {
          setLoading(false);
          }
        };

  // Post-rollback carry-over: auto-open the campaign named by the restore notice.
  const autoSelectedRef = useRef(false);
  useEffect(() => {
    if (autoSelectCampaign && !autoSelectedRef.current) {
      autoSelectedRef.current = true;
      handleCampaignSelect(autoSelectCampaign);
    }
    // handleCampaignSelect intentionally omitted: autoSelectedRef guards re-run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSelectCampaign]);

  const handleCreateCampaign = async () => {
    if (!newCampaignName.trim()) {
      setCreateError('Please enter a campaign name');
      return;
    }

    try {
      setLoading(true);
      const response = await fetch('/api/campaigns', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            },
        body: JSON.stringify({ campaignName: newCampaignName }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to create campaign');
      }

      // Show success message
      setShowSuccessMessage(true);
      
      // Close modal and clear input
      setShowNewCampaignModal(false);
      setNewCampaignName('');
      setCreateError(null);
      
      // Reload the page to show the new campaign
      setTimeout(() => {
        window.location.reload();
       }, 2000);
      } catch (err) {
      // Denial stays IN the modal (typed name preserved) — the full-page
      // `error` screen is for load/select failures, never for a refused
      // create (lock 403 etc., backlog 2026-11-11 LZ).
      setCreateError(err.message);
    } finally {
      setLoading(false);
      }
    };

  const openNewCampaignModal = () => {
      // Two modals never coexist: quick-create buttons are disabled while one
      // is open, and this guard also blocks keyboard/programmatic activation
      // (a stacked .modal-overlay silently intercepts every click).
      if (modalOpen) return;
      setShowNewCampaignModal(true);
      setCreateError(null);
  };

  const closeModal = () => {
    setShowNewCampaignModal(false);
    setCreateError(null);
    setNewCampaignName('');
  };

  // Escape + pure backdrop dismiss (backlog 2026-11-13 DG): both quick-create
  // modals now answer the app-wide dialog law, routed to the same inert
  // Cancel lane (closeModal clears only local form state — nothing to discard,
  // so no confirm arms). Mid-create the Create button is disabled and the
  // screen swaps to the full-page "Creating…" face, so dismiss needs no gate.
  // `disabled` gates this lane to when ITS OWN modal is mounted (backlog SS
  // 2026-11-22, live-focus-restoration improve): the hook is called from the
  // persistent page component, so its window Escape-rescue — which answers
  // ANY mounted `.modal-content` — used to fire while the SEEDED modal owned
  // the screen. A body-targeted Escape mid-seeded-create was inert for the
  // seed lane (its own disabledRef gate) but silently ran THIS closeModal,
  // wiping the shared `newCampaignName` the refusal face must preserve. The
  // seed modal unmounts this lane's overlay along with its own component, so
  // the rescue must sleep exactly as long as the overlay does.
  const newCampaignDismiss = useModalDismiss(closeModal, { disabled: !showNewCampaignModal });

  const openSeedModal = (presetKey) => {
    if (modalOpen) return; // see openNewCampaignModal — no stacked overlays
    setSeedPreset(presetKey);
    // Lock-aware prefill: under a lock that refuses the dated default, start
    // on the first free allowlisted name (seedPrefillName) so a zero-edit
    // Create always commits; the dated default stays on every other face.
    setNewCampaignName(seedPrefillName(
      SEEDED_PRESETS[presetKey].prefix,
      campaignLocked,
      lockNames,
      campaigns,
    ));
    setCreateError(null);
  };

  const closeSeedModal = () => {
    setSeedPreset(null);
    setNewCampaignName('');
    setCreateError(null);
  };

  // Seeded quick-create (arena/starter): create folder + run the preset's
  // generators through the shared orchestrator, then jump straight into the
  // new campaign (the "reload to it" step of plan §2.3 without losing state).
  const handleCreateSeededCampaign = async () => {
    const name = newCampaignName.trim();
    if (!name) {
      setCreateError('Please enter a campaign name');
      return;
    }
    setSeeding(true);
    try {
      const result = await createSeededCampaign(seedPreset, { name });
      setSeedPreset(null);
      setNewCampaignName('');
      setCreateError(null);
      await handleCampaignSelect(result.name);
      // If the parent kept us mounted, surface the fresh row (and its badge).
      await refreshCampaigns();
    } catch (err) {
      // Same inline-denial lane as the standard modal: the seed modal stays
      // open with the typed name preserved (createSeededCampaign surfaces the
      // server's lock refusal verbatim).
      setCreateError(err.message);
    } finally {
      setSeeding(false);
    }
  };

  if (loading && campaigns.length === 0) {
    return (
        <div className="campaign-selection loading">
           <p>Loading campaigns...</p>
        </div>
       );
     }

  if (loading && campaigns.length > 0) {
    return (
        <div className="campaign-selection loading">
           <p>Creating campaign...</p>
        </div>
       );
     }

  // Hard-fail screen: only load/select failures route here (never a refused
  // create — quick-create denials render inline in the open modal via
  // `createError`, backlog 2026-11-11 LZ). An off-target campaign load under
  // CAMPAIGN_LOCK still lands here with the server's lock message.
  if (error) {
    return (
        <div className="campaign-selection error">
           <p className="error-message">{error}</p>
           <button className="reload-button" onClick={() => window.location.reload()}>Reload Page</button>
        </div>
       );
     }

  return (
       <div className="campaign-selection">
         <h1>Select a Campaign</h1>
         {/* P4-01 discoverability (owner ruling 2027-01-01): the command
             palette's keybinding has ZERO in-campaign chrome by design —
             the orientation moment is HERE, at the door. */}
         <p className="campaign-selection-palette-hint">
           <i className="fas fa-keyboard" aria-hidden="true"></i> Inside a campaign, press{' '}
           <kbd>Ctrl</kbd>+<kbd>K</kbd> (or <kbd>⌘K</kbd>) to search and jump anywhere —
           views, characters, NPCs, quests, and spells.
         </p>
         {showSuccessMessage && (
           <div className="success-message">
             <p>✅ Campaign created successfully!</p>
             <p>Reloading...</p>
           </div>
         )}
         <DeleteNotice message={deletedMessage} />
         {/* F15 (Item 7): the create verbs form one horizontal primary row
             (tighter rhythm — the old stacked trio anchored the screen);
             entering a campaign below is the neutral card family, so the two
             button languages now split by VERB, not by accident. */}
         {isLocalhost && (
         <div className="campaign-create-row">
           <button className="new-campaign-button" onClick={openNewCampaignModal} disabled={modalOpen}><i className="fas fa-plus"></i> New Campaign</button>
           {Object.entries(SEEDED_PRESETS).map(([presetKey, cfg]) => (
             <button
               key={presetKey}
               className="new-campaign-button new-campaign-button--seeded"
               onClick={() => openSeedModal(presetKey)}
               disabled={modalOpen}
             >
               <i className={cfg.icon}></i> {cfg.button}
             </button>
           ))}
         </div>
         )}
          <CampaignListArea
            foldersError={foldersError}
            onRetry={loadCampaigns}
            campaigns={campaigns}
            campaignTypes={campaignTypes}
            summaries={summaries}
            selecting={loading}
            onSelect={handleCampaignSelect}
            isLocalhost={isLocalhost}
          />
       
         {isLocalhost && showNewCampaignModal && (
           <div
             className="modal-overlay"
             role="presentation"
             onMouseDown={newCampaignDismiss.handleOverlayMouseDown}
             onClick={newCampaignDismiss.handleOverlayClick}
             onKeyDown={newCampaignDismiss.handleKeyDown}
           >
             {/* a11y tier mirrors SeededCampaignModal.jsx (backlog 2026-11-04 CP, parity
                 closed by backlog 2026-11-22 SV): role="dialog" + aria-modal +
                 heading-labelled-by, so [role=dialog] locators and screen
                 readers reach the standard create modal like its seeded
                 siblings. Only one create modal mounts at a time (singleton
                 guard), so this heading id can never collide. */}
             <div className="modal-content" role="dialog" aria-modal="true" aria-labelledby="new-campaign-title">
               <h2 id="new-campaign-title">New Campaign</h2>
               <input
               type="text"
               value={newCampaignName}
               onChange={(e) => setNewCampaignName(e.target.value)}
               aria-label="New campaign name"
               placeholder="Enter campaign name"
               className="modal-input"
               autoFocus
               />
               <ModalError message={createError} />
               <SeedLockNote campaignLocked={campaignLocked} lockNames={lockNames} />
               <div className="modal-buttons">
                 <button className="modal-btn-primary" onClick={handleCreateCampaign} disabled={loading}>
                Create
                 </button>
                 <button className="modal-btn-secondary" onClick={closeModal}>
                Cancel
                 </button>
               </div>
             </div>
           </div>
         )}

         {isLocalhost && seedPreset && (
           <SeededCampaignModal
             preset={SEEDED_PRESETS[seedPreset]}
             name={newCampaignName}
             onNameChange={setNewCampaignName}
             seeding={seeding}
             onCreate={handleCreateSeededCampaign}
             onCancel={closeSeedModal}
             error={createError}
             lockHint={{ campaignLocked, lockNames }}
           />
         )}
       </div>
     );
}

export default CampaignSelection;

