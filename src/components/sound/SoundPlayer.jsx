import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSyncedState } from '../../hooks/runtime/useSyncedState.js';
import { setRuntimeObject } from '../../hooks/runtime/useRuntimeState.js';
import useLog from '../../hooks/runtime/useLog.js';
import { MOODS, DEFAULT_VOLUME, getTracksForMood, extractVideoId, buildMoodList, makeCategoryKey, CATEGORY_ICONS, DEFAULT_CUSTOM_ICON } from '../../services/ui/soundConfig.js';
import { DEFAULT_SOUND, normalizeSound, stopCommit } from '../../services/ui/soundTransport.js';
import { saveSoundOverrides, saveSoundCategories } from '../../services/ui/soundService.js';
import { isLocalhostBrowser } from '../../services/ui/isLocalhostBrowser.js';
import { useSoundUploads } from '../../hooks/ui/useSoundUploads.js';
import { useReloadGuard } from '../../hooks/management/useReloadGuard.js';
import { useTvSoundPresence } from '../../hooks/ui/useTvSoundPresence.js';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import SoundSfxControls from './SoundSfxControls.jsx';
import SoundOwnerControl from './SoundOwnerControl.jsx';
import NarrationControl from '../narration/NarrationControl.jsx';
import { getBedVolume, setBedVolume as setBedVolumePref, resumeWantedBed } from '../../services/ui/audioCues.js';
import { isMasterMuted, setMasterMuted, subscribeMasterMute } from '../../services/ui/soundMaster.js';
import useMasterMuteRefusal from '../../hooks/ui/useMasterMuteRefusal.js';
import useMusicTransport from '../../hooks/ui/useMusicTransport.js';
import * as ambiencePlayer from '../../services/ui/ambiencePlayer.js';
import './SoundPlayer.css';

const YT_FRAME_ID = 'yt-sound-frame';

// Shared split law for the tracks textarea: parseTrackList and the entered-
// line count (mixed-save drop warning) MUST agree on what a "line" is, so
// both slice on this one separator — no second parser (improve 2026-11-13 DG).
const TRACK_SEPARATORS = /[\n,]+/;

// YouTube lines parse to canonical rows (soundConfig.js track-row shape);
// locally-hosted rows arrive only through the upload lane below.
function parseTrackList(text) {
  return text
    .split(TRACK_SEPARATORS)
    .map(line => extractVideoId(line))
    .filter(Boolean)
    .map(videoId => ({ kind: 'youtube', src: videoId, title: videoId }));
}

// Mixed-save warning copy (improve 2026-11-13 DG backlog): the zero-valid
// refusal is honest but a MIXED list used to save the parseable subset in
// silence — same input, two feedback laws. Once the valid rows land, the
// dropped remainder is announced on the .sound-editor-error seam with the
// exact count. Hoisted (SoundMoodChip idiom) to keep saveTracks lean.
function droppedLinesWarning(droppedCount) {
  if (droppedCount <= 0) return null;
  return `${droppedCount} line(s) are not valid YouTube URLs or video ids and were not saved`;
}

// One sidebar mood chip: the play button plus, for custom categories only,
// a small × delete affordance (built-ins are permanent — improve 2026-11-07).
// Extracted from SoundPlayer to keep the panel body focused; pure props.
function SoundMoodChip({ mood, active, trackCount, onSelect, onDelete }) {
  // Empty custom category: the click opens the editor (see selectMood), so
  // the tooltip promises that instead of playback.
  const title = trackCount === 0 && mood.custom
    ? `Add ${mood.label} tracks`
    // Owner clarification 2027-01-02: the moods are MUSIC playlists (queued
    // tracks); the looping environmental layer is the separate ambience BED
    // in the Audio settings card. The copy must not call music "ambience".
    : `Play ${mood.label} music`;
  return (
    <span className="sound-mood-item">
      <button
        className={`sound-mood-btn${active ? ' active' : ''}`}
        onClick={() => onSelect(mood.key)}
        title={title}
      >
        <i className={`fa-solid ${mood.icon}`}></i> {mood.label}
      </button>
      {mood.custom && (
        <button
          className="ct-btn ct-btn-danger ct-btn-sm"
          onClick={() => onDelete(mood.key)}
          title={`Delete ${mood.label} category`}
          aria-label={`Delete ${mood.label} category`}
        >
          <i className="fa-solid fa-xmark"></i>
        </button>
      )}
    </span>
  );
}

// Master mute toggle (owner ask 2027-01-02): the per-device "no sound from
// THIS machine" switch — the delay-echo remedy and any other reason. Gates
// cues + beds (audioCues reads soundMaster synchronously), the narration
// voice lanes (useNarration cancels + unsubscribes), and music ownership on
// this device: arming refuses while muted, and flipping ON while this tab
// holds the frame stands it down through the stop-commit lane (holdingFrame +
// onStandDown props — the same law as leaving the campaign: the owner's
// speakers go silent, so the shared truth follows; no second frame, no lying
// remote note). Flipping OFF resumes the wanted ambience bed; music waits for
// a press (no surprise autoplay). Hoisted for the complexity budget
// (SoundBedVolumeControl idiom) — owns its own pref mirror + live subscribe.
function SoundMasterToggle({ holdingFrame, onStandDown }) {
  const [muted, setMuted] = useState(isMasterMuted);
  useEffect(() => subscribeMasterMute(setMuted), []);
  const toggle = () => {
    const next = !muted;
    setMasterMuted(next);
    setMuted(next);
    if (next) {
      if (holdingFrame) onStandDown();
    } else {
      resumeWantedBed();
    }
  };
  return (
    <button
      type="button"
      className={`sound-master-toggle${muted ? ' sound-master-off' : ''}`}
      aria-pressed={!muted}
      onClick={toggle}
      title={muted
        ? 'Sound is OFF on this device — click to unmute cues, ambience bed, music and narration'
        : 'Master mute — silence ALL sound on this device (cues, ambience bed, music, narration)'}
      aria-label="Master sound"
      data-testid="sound-master-toggle"
    >
      <i className={`fa-solid ${muted ? 'fa-volume-xmark' : 'fa-volume-high'}`} aria-hidden="true"></i>
      <span>{muted ? 'Sound off on this device' : 'Sound on this device'}</span>
    </button>
  );
}

// Ambience-bed volume (owner directive 2027-01-02 consolidation — the retired
// MapAudioChip's channel): per-client localStorage pref, immediate
// re-application through the audioCues setter (no next-start delay). Hoisted
// for the complexity budget (SoundStopFace idiom) — self-contained state.
function SoundBedVolumeControl() {
  const [bedVolume, setBedVolumePct] = useState(() => Math.round(getBedVolume() * 100));
  const handleBedVolume = (event) => {
    const percent = Number(event.target.value);
    setBedVolumePct(percent);
    setBedVolumePref(percent / 100);
  };
  return (
    <input
      className="sound-volume"
      type="range"
      min="0"
      max="100"
      value={bedVolume}
      onChange={handleBedVolume}
      title="Ambience bed volume — the looping environmental layer under the music (set by the map surface and weather)"
      aria-label="Ambience bed volume"
      data-testid="sound-bed-volume"
    />
  );
}

// F14 (Item 7, audit): the stopped Sound view was a dead canvas — no hint
// that the ＋/pencil lanes build tracks. This resting face shows while the
// transport chrome is retired (NN law) and no author surface is open.
// Pure props, hoisted for the complexity budget (SoundMoodChip idiom).
function SoundStopFace({ mood, editing, addingCategory }) {
  if (mood || editing || addingCategory) return null;
  return (
    <div className="sound-empty ct-empty-state">
      <i className="fa-solid fa-music" aria-hidden="true"></i>
      <span>No music playing — pick a mood above to start. The ＋ button adds a
      category; the pencil fills a mood with tracks.</span>
    </div>
  );
}

// Transport chrome retires on stop (backlog 2026-11-12 NN): with no mood
// armed, Play/Pause and Stop do not render at all — the sidebar face of
// TvSoundTransport's `if (!active) return null` law (same guard-clause
// idiom). The lingering disabled pair was a silent no-op (disabled buttons
// never fire onClick), so hiding it changes no commit or log bytes — only
// the chrome. The volume slider and track editor stay outside this
// component: they act on non-transport state in every mood state. Pure
// props, hoisted for the complexity budget (SoundMoodChip idiom).
function SoundTransportControls({ mood, playing, onTogglePlay, onStop }) {
  if (!mood) return null;
  return (
    <>
      <button className="ct-btn ct-btn-sm" onClick={onTogglePlay} title={playing ? 'Pause' : 'Play'}>
        <i className={`fa-solid ${playing ? 'fa-pause' : 'fa-play'}`}></i>
      </button>
      <button className="ct-btn ct-btn-sm" onClick={onStop} title="Stop">
        <i className="fa-solid fa-stop"></i>
      </button>
    </>
  );
}

// Create-category form (improve 2026-11-07): name + preset icon picker.
// Pure presentational — all state/handlers owned by SoundPlayer. The `disabled`
// gate on Create (run CE 2026-12-09 validation-consistency) mirrors the sibling
// creators (NPC editor blank-name Save, PartyInventory canSave): the CTA stays
// inert until the label is valid; the derived flag comes from the parent's
// single makeCategoryKey call, never a duplicated predicate here.
function SoundCategoryForm({ label, icon, error, disabled, onLabelChange, onIconChange, onSubmit, onCancel }) {
  return (
    <div className="sound-editor sound-category-form">
      <label htmlFor="sound-category-label">Category name</label>
      <input
        id="sound-category-label"
        type="text"
        value={label}
        maxLength={40}
        placeholder="e.g. Crypt, Underdark, Boss Fight"
        onChange={(event) => onLabelChange(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') onSubmit(); }}
      />
      <label id="sound-category-icons-label">Icon</label>
      <div className="sound-icon-picker" role="group" aria-labelledby="sound-category-icons-label">
        {CATEGORY_ICONS.map((choice) => (
          <button
            key={choice}
            type="button"
            className={`sound-btn sound-icon-btn${icon === choice ? ' active' : ''}`}
            onClick={() => onIconChange(choice)}
            title={choice}
            aria-label={`Icon ${choice}`}
          >
            <i className={`fa-solid ${choice}`}></i>
          </button>
        ))}
      </div>
      {error && <div className="sound-editor-error">{error}</div>}
      <div className="sound-editor-actions">
        <button className="ct-btn ct-btn-primary" onClick={onSubmit} disabled={disabled}>Create</button>
        <button className="ct-btn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

// Locally-hosted audio upload lane (offline-ambience Item 3): GM-only
// (SESSION 25 ruling, run2#3296) — POST /api/campaigns/:c/audio answers
// non-localhost origins with 403, so the lane hides for player clients
// instead of showing a dead-end affordance that only fails after a file
// pick (the server 403 stays the enforcement point). Guard-clause idiom
// (SoundTransportControls); kept out of SoundPlayer's body (complexity
// cap) — pure props in.
function SoundUploadLane({ uploadInputRef, uploading, onFileChange }) {
  if (!isLocalhostBrowser()) return null;
  return (
    <div className="sound-editor-upload">
      <button
        type="button"
        className="ct-btn ct-btn-primary ct-btn-sm"
        onClick={() => uploadInputRef.current && uploadInputRef.current.click()}
        disabled={uploading}
        title="Upload a locally-hosted audio file (offline ambience)"
      >
        <i className="fa-solid fa-upload"></i> {uploading ? 'Uploading…' : 'Upload audio'}
      </button>
      <input
        ref={uploadInputRef}
        type="file"
        className="sound-upload-input"
        accept=".mp3,.ogg,.oga,.m4a,.wav,audio/*"
        onChange={onFileChange}
        aria-label="Upload local audio file"
      />
      <span className="sound-editor-upload-note">
        mp3 / ogg / m4a / wav — plays from this server, no internet needed
      </span>
    </div>
  );
}

// The two role=dialog confirm modals (backlog 2026-11-08 EK migration off
// native window.confirm): hoisted presentational wrappers over the shared
// DeleteConfirmModal so the retired copy renders VERBATIM inside the family
// chrome (null when their trigger is idle, FriendlyFireConfirmModal idiom).
// Kept out of SoundPlayer's body (complexity cap) — pure props in.
function SoundDeleteCategoryModal({ moodKey, moodLabel, onCancel, onConfirm }) {
  if (!moodKey) return null;
  return (
    <DeleteConfirmModal
      titleId="sound-delete-category-title"
      title="Delete Music Category"
      confirmLabel="Yes, Delete Category"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {`Delete the ${moodLabel(moodKey)} category? Its track list will be removed.`}
    </DeleteConfirmModal>
  );
}

function SoundDiscardChangesModal({ pending, message, onCancel, onConfirm }) {
  if (!pending) return null;
  return (
    <DeleteConfirmModal
      titleId="sound-discard-changes-title"
      title="Discard Changes?"
      confirmLabel="Yes, Discard"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {message}
    </DeleteConfirmModal>
  );
}

// Owner-teardown release (bug-sound-owner-window-gone-claims-playing-elsewhere):
// the unmount lane below never runs on a page reload or tab close — React is
// not there to run it — so the shared key used to keep playing:true while the
// sole frame died with the page, and every surviving tab kept claiming
// "Playing in another window" for table-wide silence. Mirror the savePrompt
// liveness precedent (savePrompt.js evictOwnSaveListenerLivenessMarkers):
// `pagehide` (the only reload/close/shared unload event, zero wall-clock —
// No-Game-Timers compliant) fires keepalive POSTs so the write survives
// navigation. Guard and bytes mirror the unmount lane exactly: only the tab
// that OWNS the frame while playing releases, writing the stopCommit state
// and the left-campaign audit row. Accepted residual (same documented limit
// the savePrompt lane carries): a hard crash skips pagehide and leaves the
// ghost — never compensated for with a wall-clock guess.
function releaseOwnedAmbience(campaignName, state) {
  if (!state || !state.playerMounted || !state.music.playing) return;
  const base = `/api/campaigns/${encodeURIComponent(campaignName)}`;
  fetch(`/sound`, {
    method: 'POST',
    mode: 'cors',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: stopCommit(state.music) }),
    keepalive: true,
  }).catch((e) => console.error('[SoundPlayer] Error releasing owned ambience on unload:', e));
  fetch(`${base}/log`, {
    method: 'POST',
    mode: 'cors',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'music', action: 'stop', message: 'Stopped ambience (left campaign)' }),
    keepalive: true,
  }).catch((e) => console.error('[SoundPlayer] Error logging ambience release on unload:', e));
}

// Display-only save/reset confirmation toast — moved out of SoundPlayer's
// render body (complexity budget, improve 2026-11-07); markup unchanged.
function SoundToast({ toast }) {
  if (!toast) return null;
  return (
    <div className={`sound-toast${toast.isError ? ' sound-toast-error' : ''}`} role="status">
      {toast.message}
    </div>
  );
}

// Ambience duty is delegable: the view is open to players, not GM-only.
// `visible` (App: activeView === 'sound') only controls whether the PANEL
// renders — the component itself stays mounted across view navigation so the
// YouTube player survives and audio plays continuously wherever the user is.
// Only Pause/Stop (or closing the campaign) ever silences it.
function SoundPlayer({ campaignName, visible = true }) {
  const [rawMusic, setMusic] = useSyncedState('campaign', 'sound', DEFAULT_SOUND, campaignName);
  const music = useMemo(() => normalizeSound(rawMusic), [rawMusic]);

  // TV-screen presence beacon (soundOwner.js presence lane): this component
  // stays mounted for the whole campaign session (see the header above), so
  // a TV-mode tab marks itself in shared state wherever its user navigates —
  // the non-owner note's "0 screens are in TV mode right now" qualifier
  // follows this tab's life, not just the Sound view.
  useTvSoundPresence(campaignName);

  // Merged sidebar catalogue (improve 2026-11-07): frozen starter MOODS plus
  // this campaign's customCategories. Display order stays A–Z; MOODS itself
  // keeps canonical catalogue order (tests pin MOODS[0]='town').
  const moods = useMemo(() => buildMoodList(music.customCategories), [music.customCategories]);
  const sortedMoods = useMemo(
    () => [...moods].sort((a, b) => a.label.localeCompare(b.label)),
    [moods]
  );
  const moodLabel = useCallback(
    (moodKey) => (moods.find(m => m.key === moodKey) || {}).label || moodKey,
    [moods]
  );
  const isCustomMood = useCallback(
    (moodKey) => !!(moods.find(m => m.key === moodKey) || {}).custom,
    [moods]
  );

  const [volume, setVolume] = useState(music.volume ?? DEFAULT_VOLUME);
  const [editing, setEditing] = useState(false);
  const [playerMounted, setPlayerMounted] = useState(false);
  const [editMood, setEditMood] = useState(MOODS[0].key);
  const [trackText, setTrackText] = useState('');
  const [editorError, setEditorError] = useState(null);
  // Display-only save/reset confirmation toast (mirrors .sessions-toast /
  // .encounter-toast): names the mood so the confirmation lands even while the
  // stay-open editor keeps focus (and after Reset's re-seed).
  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, isError = false) => {
    setToast({ message, isError });
    setTimeout(() => setToast(null), 2500); // toast auto-hide (display only, no game state)
  }, []);
  // Local-audio draft lane (offline-ambience Item 3): canonical
  // { kind:'local' } rows uploaded beside the YouTube textarea, with the
  // abandoned-upload sweep owned by the hook (useSoundUploads.js).
  const {
    localTracks, setLocalTracks, uploading, uploadInputRef, draftUploadsRef,
    handleAudioUpload, removeLocalTrack, pruneAbandonedUploads,
  } = useSoundUploads(
    campaignName,
    (row) => { setEditorError(null); showToast(`Uploaded ${row.title} — press Save to add it`); },
    (error) => setEditorError(error),
  );
  // Dirty-draft guard for the inline editor (improve 2026-10-29-AE backlog,
  // parity with the six .ct-* lanes' ×/Cancel NAMED discard, 4d4b1e69a, and
  // the wizard, 4569f2d67): Cancel or a mood-select switch silently discarded
  // a typed-but-unsaved track list. Shares the house useReloadGuard — seed
  // the snapshot wherever the editor (re)seeds the textarea, re-baseline on
  // Reset (save-lane stays open); only a draft that deep-differs from its
  // seed pays the discard prompt, naming the mood being LEFT. The prompt
  // itself migrated off native window.confirm onto the shared
  // DeleteConfirmModal role="dialog" tier (backlog 2026-11-08 EK, friendly-
  // fire precedent): the guard supplies the dirty verdict (isDraftDirty),
  // the pending action waits in UI-local state until an explicit button.
  const editorDraft = useMemo(() => ({ trackText, localTracks }), [trackText, localTracks]);
  const { seedDraft, clearDraft, isDraftDirty } = useReloadGuard({
    modalOpen: editing,
    formData: editorDraft,
  });
  // Live-validation hint (improve 2026-10-29-AF backlog, parity with the
  // .ct-* lanes' typed-while-live duplicate banners, e.g. Quests.jsx
  // getDuplicateState): the count is derived from the SAME parseTrackList
  // Save uses — single source of truth, no second parser, no extra state,
  // no writes while typing. Zero-valid input reads as a warning hint so a
  // wiped/garbled draft is visible before the Save click pays the
  // leaf-inline rejection.
  const parsedTracks = useMemo(() => parseTrackList(trackText), [trackText]);
  // Non-empty entered lines, counted with the SAME TRACK_SEPARATORS split
  // parseTrackList uses (single source of truth — whitespace-only lines
  // never count). The delta against parsedTracks is what a Save would drop
  // (improve 2026-11-13 DG); it is only surfaced at save time, not typed-
  // live, because "were not saved" must never lie about an unsaved draft.
  const enteredLineCount = useMemo(
    () => trackText.split(TRACK_SEPARATORS).filter(line => line.trim()).length,
    [trackText]
  );
  const { addEntry } = useLog(campaignName);

  // Remote-adoption guard (bug-sound-player-no-remote-state-adoption): the
  // last {mood,playing} THIS tab committed with its own click (or null until
  // the first observation, which is the mount baseline — nothing changed
  // remotely yet). The adoption effect skips bytes it committed itself, so
  // the SSE echo of a local action never re-commands the local player.
  const localMusicRef = useRef(null);

  // Last volume THIS tab committed with its own slider (or null until the
  // first observation) — the volume sibling of localMusicRef, same echo-skip
  // doctrine (see the adoption effect below).
  const localVolumeRef = useRef(null);

  // Latest {music, playerMounted} for the unmount lane below (refs so the
  // []-dep effect never re-runs during the component's life).
  const leaveViewRef = useRef(null);
  leaveViewRef.current = { music, playerMounted };

  // All mood/playing transitions go through here so the adoption guard stays
  // in step with what this tab committed. Returns the store POST's promise
  // (undefined for the no-op/character-key lanes) so a caller that fires a
  // SECOND write at the same key can serialize behind it — see
  // executeDeleteCategory's evict order.
  const commitMusic = useCallback((next) => {
    localMusicRef.current = { mood: next.mood ?? null, playing: !!next.playing };
    return setMusic(next);
  }, [setMusic]);

  // Remote-state adoption (mirrors the useTravelToolSync adopt lane): the
  // shared 'sound' key mirrors across tabs but the YouTube player is per-tab,
  // so a transition committed by ANOTHER client must drive this tab's module
  // to match. A play/mood change always originates from a click in a tab that
  // mounts its own player, so every other tab stands down (stop + unmount) —
  // only the acting tab produces audio, and no tab's UI ever claims a player
  // state its module was never commanded to. Pause is gentler: the owner just
  // pauses, keeping its frame so a later local resume reuses it.
  useEffect(() => {
    const seen = { mood: music.mood, playing: music.playing };
    const last = localMusicRef.current;
    localMusicRef.current = seen;
    if (!last) return; // mount baseline — adopt nothing on first observation
    if (seen.mood === last.mood && seen.playing === last.playing) return; // own echo / no transport change
    if (!playerMounted) return; // no local player to command
    if (seen.playing || !seen.mood) {
      ambiencePlayer.stop();
      setPlayerMounted(false);
      console.info(seen.playing
        ? "[SoundPlayer] Ambience started in another tab — releasing this tab's player (no double playback)"
        : "[SoundPlayer] Ambience stopped in another tab — releasing this tab's player");
    } else {
      ambiencePlayer.pause();
      console.info("[SoundPlayer] Ambience paused in another tab — pausing this tab's player");
    }
  }, [music.mood, music.playing, playerMounted]);

  // Volume adoption (bug-sound-volume-no-cross-tab-adoption): the useState
  // seed above loses the race to async store hydration, so the shared key's
  // volume is folded in whenever the hydrated/echoed value first changes
  // after mount — a remote tab's slider move (or the hydration landing)
  // re-seeds this tab's slider, and the useEffect([volume]) →
  // ambiencePlayer.setVolume below then drives the owner's player without a
  // remount. Echo-safe like the transport guard: a value equal to the last
  // observation, or to what THIS tab just committed via the slider, is never
  // re-applied (the SSE echo of a local drag cannot clobber in-flight state).
  useEffect(() => {
    const seen = music.volume ?? DEFAULT_VOLUME;
    const last = localVolumeRef.current;
    localVolumeRef.current = seen;
    if (last === null) return; // mount baseline — useState already holds it
    if (seen === last) return; // own echo / no change
    setVolume(seen);
  }, [music.volume]);

  useEffect(() => {
    if (!playerMounted) return;
    ambiencePlayer.ensurePlayer(YT_FRAME_ID);
    return () => ambiencePlayer.dispose();
  }, [playerMounted]);

  // The panel is now persistent-mounted (App renders it outside the view
  // outlet, hidden via the `visible` prop when another view is active), so
  // navigating between views never unmounts it and the audio plays on. This
  // lane only fires on a REAL teardown — leaving the campaign / unmounting
  // the app — where the iframe dies with the DOM: un-arm the shared mood so
  // no tab is left claiming playback this window no longer owns (the stop
  // button's honest state, plus a log row naming the seam).
  useEffect(() => () => {
    const state = leaveViewRef.current;
    if (!state || !state.playerMounted || !state.music.playing) return;
    ambiencePlayer.stop();
    commitMusic(stopCommit(state.music));
    addEntry({ type: 'music', action: 'stop', message: 'Stopped ambience (left campaign)' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reload/tab-close twin of the unmount lane above (see releaseOwnedAmbience):
  // pagehide fires on every real page teardown, and keepalive carries the two
  // writes past navigation. A bfcache resume re-reads the released state via
  // the normal SSE echo, so no double row on a later SPA unmount.
  useEffect(() => {
    const release = () => releaseOwnedAmbience(campaignName, leaveViewRef.current);
    window.addEventListener('pagehide', release);
    return () => window.removeEventListener('pagehide', release);
  }, [campaignName]);

  useEffect(() => {
    ambiencePlayer.setVolume(volume);
  }, [volume]);

  // Shared editor seeding lane (openEditor, mood-select switch, and the
  // click-an-empty-custom-category shortcut all funnel through here). The
  // mood's canonical rows split by kind: YouTube `src`s are re-rendered as
  // textarea lines, locally-hosted uploads become draft rows in their own
  // list (the textarea parses YouTube URLs only — a local src can never be
  // forged into it, the server validates the upload shape anyway).
  const seedEditor = useCallback((moodKey) => {
    setEditMood(moodKey);
    const tracks = getTracksForMood(moodKey, music.overrides);
    const text = tracks.filter(t => t.kind === 'youtube').map(t => t.src).join('\n');
    const seededLocal = tracks.filter(t => t.kind === 'local').map(t => ({ ...t }));
    setTrackText(text);
    setLocalTracks(seededLocal);
    draftUploadsRef.current = [];
    seedDraft({ trackText: text, localTracks: seededLocal });
    setEditorError(null);
  }, [music.overrides, seedDraft, setLocalTracks, draftUploadsRef]);

  // Master mute refusal (owner ask 2027-01-02): the transport's honest gate —
  // a muted device must never arm the table's ambience. The predicate lives in
  // useMasterMuteRefusal for the complexity budget.
  const refuseIfMasterMuted = useMasterMuteRefusal(showToast);
  // The transport commands live in useMusicTransport (owner ask 2027-01-02
  // refactor): Stop / Pause / Play-Pause over the shared key + the per-tab
  // frame, with the master-mute refusal gating the arm paths.
  const { stopMusic, togglePlay } = useMusicTransport({
    music, commitMusic, addEntry, moodLabel, campaignName,
    playerMounted, setPlayerMounted, refuseIfMasterMuted,
  });

  const selectMood = useCallback((moodKey) => {
    // Master mute (owner ask 2027-01-02): a muted device must never arm the
    // table's ambience — honest refusal, named.
    if (refuseIfMasterMuted()) return;
    // improve 2026-11-20 backlog: re-clicking the chip of an ALREADY-PLAYING
    // mood used to pay a full arm again — an identical POST /sound, a second
    // byte-identical `Set ambience: …` row, and a playTracks restart from
    // track 1. The active chip (render law: `playing && music.mood === key`)
    // is now inert until transport actually changes: Pause first (or a stop/
    // remote takeover, both of which flip these bytes) re-arms the click.
    // Reads localMusicRef (stamped SYNCHRONOUSLY by commitMusic, and mirrored
    // from shared bytes by the adoption effect), not the `music` closure:
    // back-to-back clicks in one tick run before React re-renders, so a
    // rapid double-click's second handler would still hold stale bytes — the
    // ref is the one source that can never miss this tab's own last commit.
    // Safe as the FIRST branch: a mood armed+playing necessarily has tracks,
    // so the empty-custom editor-seed arm below can never be its intent.
    const seen = localMusicRef.current || { mood: music.mood, playing: music.playing };
    if (seen.mood === moodKey && seen.playing) return;
    const tracks = getTracksForMood(moodKey, music.overrides);
    if (tracks.length === 0) {
      // A brand-new custom category starts empty: clicking it goes straight
      // to the editor (seeded on that mood) instead of erroring — the DJ's
      // next step IS adding tracks. Built-ins reaching this arm is a
      // catalogue bug, so they keep the honest console.error.
      if (isCustomMood(moodKey)) {
        seedEditor(moodKey);
        setEditing(true);
        return;
      }
      console.error(`No tracks configured for mood "${moodKey}"`);
      return;
    }
    setPlayerMounted(true);
    ambiencePlayer.playTracks(tracks, campaignName);
    commitMusic({ ...music, mood: moodKey, playing: true });
    addEntry({
      type: 'music',
      action: 'set_ambience',
      mood: moodKey,
      message: `Set ambience: ${moodLabel(moodKey)} — ${tracks[0].title}`
    });
  }, [music, commitMusic, addEntry, isCustomMood, seedEditor, moodLabel, campaignName, refuseIfMasterMuted]);


  // Queue exhaustion (ambiencePlayer.js reportFailure): every track failed
  // back-to-back — un-arm the mood and tell the listener honestly instead of the
  // transport claiming it is playing dead videos. Toast lane mirrors the
  // editor-save errors; the log row follows the set_ambience/stop pattern.
  // Exhaustion is a stop, so it releases the frame exactly like stopMusic
  // (improve 2026-11-20 backlog, 047efa4e1 law): the transport already ran its
  // own stop() inside handleError before dispatching, so setPlayerMounted(false)
  // alone lets the mount-effect cleanup dispose the embed — no dead
  // .yt-sound-frame survives on the owner tab and frame-count stays a
  // trustworthy ownership witness. Bytes/rows untouched; the pagehide guard
  // sees an already-released tab and writes nothing on reload.
  useEffect(() => {
    const handleQueueExhausted = (event) => {
      const label = music.mood ? moodLabel(music.mood) : 'this mood';
      const failedSrcs = (event.detail || {}).srcs || [];
      setPlayerMounted(false);
      commitMusic(stopCommit(music));
      showToast(`No playable tracks for ${label} music`, true);
      addEntry({
        type: 'music',
        action: 'no_playable_tracks',
        mood: music.mood,
        message: `Ambience stopped — no playable tracks for ${label}${failedSrcs.length > 0 ? ` (${failedSrcs.join(', ')})` : ''}`
      });
    };
    window.addEventListener('sound-queue-exhausted', handleQueueExhausted);
    return () => window.removeEventListener('sound-queue-exhausted', handleQueueExhausted);
  }, [music, commitMusic, showToast, addEntry, moodLabel]);

  const handleVolume = useCallback((event) => {
    const next = Number(event.target.value) / 100;
    setVolume(next);
    // Record as this tab's own commit so the adoption effect skips the SSE
    // echo (mirrors commitMusic's localMusic guard) — a late echo can never
    // clobber an in-flight slider drag.
    localVolumeRef.current = next;
    setMusic({ ...music, volume: next });
  }, [music, setMusic]);

  // "Edit tracks for this mood" must mean the mood IN PLAY (bug-sound-editor-
  // wrong-mood-default): with an active mood the editor seeds, names, and
  // saves THAT mood — previously it always opened on MOODS[0] ('town'), so a
  // player adding Tavern tracks while tavern played silently misfiled them into
  // overrides.town. With no mood active there is no "this mood", so fall back
  // to the last mood selected in the editor's select (starts at MOODS[0]).
  const openEditor = useCallback(() => {
    seedEditor(music.mood || editMood);
    setEditing(true);
  }, [music.mood, editMood, seedEditor]);

  // Pending discard (UI-local ephemeral prompt state — a half-answered
  // confirm, never the runtime store; No-Game-Timers: waits indefinitely for
  // an explicit button). `nextMood` null = the Cancel close path; a mood key
  // = the select-switch path (the select DOM value is reverted immediately,
  // the seed only lands on confirm).
  const [pendingDiscard, setPendingDiscard] = useState(null);

  const changeEditMood = useCallback((event) => {
    const moodKey = event.target.value;
    // Switching moods re-seeds the textarea — an unsaved draft pays the same
    // NAMED discard modal (naming the mood being LEFT). Cancel keeps the edit
    // on the original mood; the select was already reset by hand: editMood
    // state never changed, so React has no re-render that would restore the
    // DOM value.
    if (isDraftDirty()) {
      setPendingDiscard({ nextMood: moodKey });
      event.target.value = editMood;
      return;
    }
    seedEditor(moodKey);
  }, [editMood, isDraftDirty, seedEditor]);

  // Cancel close path (parity with the .ct-* handleRequestClose doctrine): a
  // dirty draft opens the discard modal first; a clean draft closes silently
  // as before. A clean close can hold no abandoned uploads (an upload dirties
  // the draft), so the sweep there is a no-op; the discard lane below does
  // the real pruning.
  const cancelEdit = useCallback(() => {
    if (isDraftDirty()) {
      setPendingDiscard({ nextMood: null });
      return;
    }
    pruneAbandonedUploads();
    clearDraft();
    setEditing(false);
  }, [isDraftDirty, clearDraft, pruneAbandonedUploads]);

  // Discard-modal confirm: executes what the retired native-confirm lane ran
  // inline — switch re-seeds the target mood, close discards + unmounts the
  // editor. Cancel just clears the pending prompt (everything stays inert).
  // Discarding the draft abandons its unsaved uploads: sweep them BEFORE the
  // re-seed clears the ledger (no orphan files).
  const confirmPendingDiscard = useCallback(() => {
    const pending = pendingDiscard;
    setPendingDiscard(null);
    if (!pending) return;
    pruneAbandonedUploads();
    if (pending.nextMood) {
      seedEditor(pending.nextMood);
    } else {
      clearDraft();
      setEditing(false);
    }
  }, [pendingDiscard, seedEditor, clearDraft, pruneAbandonedUploads]);

  // Defense-in-depth for the orphan-write class (bug-sound-deleted-category-
  // orphan-overrides): never persist overrides under a key the sidebar
  // catalogue no longer contains — such a bucket is invisible to every UI
  // lane and would resurface as ghost tracks if the slug is ever recreated.
  // The editor-delete lane already resets editMood; this guards every other
  // way the state could dangle (e.g. a category deleted in another tab).
  const refuseMissingMood = useCallback((what) => {
    if (moods.some(m => m.key === editMood)) return true;
    console.debug(`[SoundPlayer] ${what} refused — mood "${editMood}" no longer exists in the catalogue`);
    setEditorError(`Mood "${moodLabel(editMood)}" no longer exists — pick a mood before saving`);
    return false;
  }, [moods, editMood, moodLabel]);

  const saveTracks = useCallback(async () => {
    if (!refuseMissingMood('track save')) return;
    // Same memo the live hint reads — save and hint can never disagree. The
    // mood's final list is the parsed YouTube rows PLUS the draft's locally-
    // hosted uploads (offline-ambience Item 3): two input lanes, one canonical
    // override array.
    const tracks = [...parsedTracks, ...localTracks];
    if (tracks.length === 0) {
      // Invalid user input, not an app fault: the inline .sound-editor-error
      // below (plus the live zero-count hint) is the user-facing feedback, so
      // this only leaves a console.debug trace (spellValidation drop-list
      // precedent, 9a82ec4ef) instead of mirroring every rejected paste as a
      // console.error. Genuine save/network faults keep console.error in
      // soundService.postMusicPatch.
      console.debug('[SoundPlayer] No valid YouTube URLs or video ids entered');
      setEditorError('No valid YouTube URLs or video ids entered');
      return;
    }
    const overrides = { ...music.overrides, [editMood]: tracks };
    // PATCH { overrides } only — playing/mood are never sent here, so a save while
    // stopped cannot flip server playing:true (surprise-autoplay guard, server merge).
    const saved = await saveSoundOverrides(campaignName, overrides);
    if (!saved) {
      showToast(`Failed to save ${moodLabel(editMood)} tracks`, true);
      return;
    }
    // The draft's uploads are now referenced by stored data — the server's
    // supersede prune owns their lifetime from here, not the discard sweep.
    draftUploadsRef.current = [];
    // Pin the local store to server truth, skipSync: the server already holds it.
    setRuntimeObject('campaign', { sound: saved }, campaignName, true);
    if (saved.mood === editMood && saved.playing) {
      setPlayerMounted(true);
      ambiencePlayer.playTracks(tracks, campaignName);
    }
    // Mixed-list honesty (improve 2026-11-13 DG): the valid rows saved and the
    // toast fires, but unparseable non-empty lines evaporated — say so on the
    // same .sound-editor-error seam the zero-valid refusal uses. Fully-valid
    // saves keep the old clean slate (delta 0 → null). The delta counts
    // TEXTAREA lines against the parsed YouTube rows only — local uploads are
    // a separate lane and never ride the line-split law.
    const droppedCount = enteredLineCount - parsedTracks.length;
    if (droppedCount > 0) {
      console.debug(`[SoundPlayer] ${droppedCount} unparseable track line(s) dropped on save`);
    }
    setEditorError(droppedLinesWarning(droppedCount));
    // Stay-open save (backlog 2026-11-08 EM): multi-session track curation
    // made the old close-on-save an open→type→save churn loop. The editor
    // stays mounted with the textarea content intact, and the dirty guard
    // re-baselines on the SAVED draft (useReloadGuard doctrine — same lane
    // resetMood uses — so a Cancel right after Save is a clean, silent close
    // while further edits still pay the discard prompt). Exiting remains
    // Cancel's job; Save never discards.
    seedDraft({ trackText, localTracks });
    showToast(`${moodLabel(editMood)} tracks saved — keep editing`);
  }, [trackText, localTracks, parsedTracks, enteredLineCount, editMood, music, campaignName, showToast, seedDraft, moodLabel, refuseMissingMood, draftUploadsRef]);

  const resetMood = useCallback(async () => {
    if (!refuseMissingMood('override reset')) return;
    const overrides = { ...music.overrides };
    delete overrides[editMood];
    const saved = await saveSoundOverrides(campaignName, overrides);
    if (!saved) {
      showToast(`Failed to reset ${moodLabel(editMood)} overrides`, true);
      return;
    }
    setRuntimeObject('campaign', { sound: saved }, campaignName, true);
    // The deleted override rows may have referenced local uploads — the
    // server's supersede prune unlinks them; the discard sweep lets go of
    // its claim on every file the (now stored) defaults reference.
    draftUploadsRef.current = [];
    const tracks = getTracksForMood(editMood, saved.overrides);
    const text = tracks.filter(t => t.kind === 'youtube').map(t => t.src).join('\n');
    const seededLocal = tracks.filter(t => t.kind === 'local').map(t => ({ ...t }));
    setTrackText(text);
    setLocalTracks(seededLocal);
    // Reset lands the editor on the defaults with the modal still open —
    // re-baseline the guard so the fresh seed doesn't look like an unsaved
    // edit (useReloadGuard doctrine: re-seed wherever a save stays open).
    seedDraft({ trackText: text, localTracks: seededLocal });
    setEditorError(null);
    showToast(`${moodLabel(editMood)} overrides reset to defaults`);
  }, [editMood, music, campaignName, showToast, seedDraft, moodLabel, refuseMissingMood, setLocalTracks, draftUploadsRef]);

  // --- Campaign-specific categories (improve 2026-11-07) -------------------
  // Same permission model as track editing (user decision: ambience duty is
  // delegable, so DJs — GM or player — may create/delete custom categories).
  // Built-in moods are permanent; only custom entries get the ×/delete lane.
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [newCategoryIcon, setNewCategoryIcon] = useState(DEFAULT_CUSTOM_ICON);
  const [categoryError, setCategoryError] = useState(null);

  // Disabled-CTA gate (run CE 2026-12-09, validation-consistency): Create
  // stays disabled until the label resolves through the SAME makeCategoryKey
  // call the submit path below reads — one derivation, no duplicated regex
  // (PartyInventory canSave / NPC-editor Save idiom). makeCategoryKey returns
  // null exactly when the label holds no letters or numbers (blank,
  // whitespace-only, or pure punctuation), so the disabled face and the
  // press-time refusal can never disagree. Collision suffixes (-2/-3) are
  // never null, so the gate tracks validity only. The input's Enter-key path
  // still funnels through submitNewCategory, keeping the inline
  // .sound-editor-error copy honest for anything that bypasses the button.
  const newCategoryKey = useMemo(
    () => makeCategoryKey(newCategoryLabel, moods.map(m => m.key)),
    [newCategoryLabel, moods]
  );

  const submitNewCategory = useCallback(async () => {
    const label = newCategoryLabel.trim();
    if (!newCategoryKey) {
      setCategoryError('Category name must include letters or numbers');
      return;
    }
    // Duplicate-label guard (improve 2026-11-08 backlog): makeCategoryKey used
    // to resolve a twin label SILENTLY to `custom-<slug>-2` — both chips
    // rendered the identical visible label and the DJ could not tell them
    // apart. Block in-form instead, mirroring the custom-magic-items lane's
    // getCustomNameConflict copy style. Trim + case-insensitive, matching
    // buildMoodList's label normalization. Scan the FULL merged catalogue
    // (improve 2026-11-20 backlog): the old guard read only
    // `music.customCategories`, so a custom could share a BUILT-IN's label —
    // `tavern` beside `Tavern` rendered two same-reading chips with different
    // track lists (the server forbids shadowing built-in KEYS, but the visible
    // collision is what confused the DJ). Echo the existing entry's CANONICAL
    // label (improve 2026-11-08 EM backlog): a variant query like "  TAVERN  "
    // must read back `Tavern`, not the normalized input, so the DJ sees which
    // category collided.
    const lower = label.toLowerCase();
    const existing = moods.find(m => m.label.trim().toLowerCase() === lower);
    if (existing) {
      setCategoryError(`A category named "${existing.label}" already exists.`);
      return;
    }
    const customCategories = { ...music.customCategories, [newCategoryKey]: { label, icon: newCategoryIcon } };
    // PATCH { customCategories } only — a new category starts with an empty
    // track list (no overrides entry), so transport fields are untouched.
    const saved = await saveSoundCategories(campaignName, customCategories);
    if (!saved) {
      showToast(`Failed to create ${label} category`, true);
      return;
    }
    setRuntimeObject('campaign', { sound: saved }, campaignName, true);
    setAddingCategory(false);
    setNewCategoryLabel('');
    setNewCategoryIcon(DEFAULT_CUSTOM_ICON);
    setCategoryError(null);
    showToast(`Category ${label} created — add tracks to it`);
    addEntry({
      type: 'music',
      action: 'add_category',
      mood: newCategoryKey,
      message: `Added music category ${label}`
    });
  }, [newCategoryLabel, newCategoryKey, newCategoryIcon, moods, music.customCategories, campaignName, showToast, addEntry]);

  const cancelNewCategory = useCallback(() => {
    setAddingCategory(false);
    setNewCategoryLabel('');
    setNewCategoryIcon(DEFAULT_CUSTOM_ICON);
    setCategoryError(null);
  }, []);

  // Category-delete confirm (backlog 2026-11-08 EK): the native window.confirm
  // migrated onto the shared DeleteConfirmModal role="dialog" tier. UI-local
  // ephemeral prompt state — the pending mood key, nothing more; a Cancel
  // leaves every byte untouched. Both trigger faces (the sidebar chip × and
  // the editor's "Delete category") funnel through this one request.
  const [pendingDeleteCategory, setPendingDeleteCategory] = useState(null);

  const requestDeleteCategory = useCallback((moodKey) => {
    setPendingDeleteCategory(moodKey);
  }, []);

  // Confirmed body — byte-identical to the retired native lane (stop first,
  // atomic PATCH, log row); the modal has already gated it.
  const executeDeleteCategory = useCallback(async (moodKey) => {
    const label = moodLabel(moodKey);
    // Deleting the ACTIVE mood silences this tab's player first, then the
    // transport un-arms the shared mood (stop button's honest state). Other
    // tabs release theirs via the existing remote-adoption lane. The unmount
    // mirrors stopMusic/the remote-release bytes (improve 2026-11-20 backlog)
    // so the acting tab never keeps a dead frame after the evict.
    // The stop commit is AWAITED before the evict PATCH dispatches: both ride
    // the same /music merge ({...base, ...incoming} last-write-wins), and the
    // full transport POST carries the not-yet-deleted category maps — fired
    // concurrently, it can overtake the PATCH and resurrect them (live 2026-11-20:
    // 6/6 replay of the two byte-identical bodies). Awaiting keeps the chain the
    // documented order (stopCommit THEN single evict PATCH) deterministically.
    if (music.mood === moodKey) {
      ambiencePlayer.stop();
      setPlayerMounted(false);
      await commitMusic(stopCommit(music));
    }
    const customCategories = { ...music.customCategories };
    delete customCategories[moodKey];
    const overrides = { ...music.overrides };
    delete overrides[moodKey];
    // One PATCH carries both maps so category and tracks go atomically.
    const saved = await saveSoundCategories(campaignName, customCategories, overrides);
    if (!saved) {
      showToast(`Failed to delete ${label} category`, true);
      return;
    }
    setRuntimeObject('campaign', { sound: saved }, campaignName, true);
    // A deleted category must never stay as the editor's mood (bug-sound-
    // deleted-category-orphan-overrides): openEditor falls back to
    // `music.mood || editMood`, so a dangling editMood re-seeded the editor,
    // the controlled select silently rendered its FIRST option while saving
    // wrote orphan overrides under the invisible key. Resetting to the
    // catalogue default keeps the displayed mood and the write target in
    // agreement, and moodLabel() keeps resolving a real label.
    if (editMood === moodKey) {
      setEditMood(MOODS[0].key);
      if (editing) {
        clearDraft();
        setEditing(false);
      }
    }
    showToast(`Category ${label} deleted`);
    addEntry({
      type: 'music',
      action: 'delete_category',
      mood: moodKey,
      message: `Deleted music category ${label}`
    });
  }, [music, moodLabel, commitMusic, campaignName, editing, editMood, clearDraft, showToast, addEntry]);

  const confirmDeleteCategory = useCallback(() => {
    const moodKey = pendingDeleteCategory;
    setPendingDeleteCategory(null);
    if (moodKey) executeDeleteCategory(moodKey);
  }, [pendingDeleteCategory, executeDeleteCategory]);

  const playing = music.playing;

  // .ct-* kit convergence (tranche 4): the root carried .ct-header/.ct-title
  // for its whole life with NO .ct-container ancestor — dead kit (every App.css
  // kit rule is descendant-scoped, playbook §5 law 1). The root now IS the
  // scope; its former .sound-player flex/padding/width twin of the kit
  // container tier is retired in SoundPlayer.css.
  const panel = (
    <div className="sound-player ct-container">
      <div className="ct-header">
        <h2 className="ct-title">
          <i className="fa-solid fa-volume-high" /> Sound
        </h2>
      </div>
      <div className="sound-panel">
        <div className="sound-moods">
          {sortedMoods.map((mood) => (
            <SoundMoodChip
              key={mood.key}
              mood={mood}
              active={playing && music.mood === mood.key}
              trackCount={getTracksForMood(mood.key, music.overrides).length}
              onSelect={selectMood}
              onDelete={requestDeleteCategory}
            />
          ))}
          <button
            className="ct-btn ct-btn-sm"
            onClick={() => { setAddingCategory((open) => !open); setCategoryError(null); }}
            title="Add music category"
            aria-label="Add music category"
          >
            <i className="fa-solid fa-plus"></i>
          </button>
        </div>
        {addingCategory && (
          <SoundCategoryForm
            label={newCategoryLabel}
            icon={newCategoryIcon}
            error={categoryError}
            disabled={!newCategoryKey}
            onLabelChange={(value) => { setNewCategoryLabel(value); setCategoryError(null); }}
            onIconChange={setNewCategoryIcon}
            onSubmit={submitNewCategory}
            onCancel={cancelNewCategory}
          />
        )}
      {/* F14 (Item 7): the stop face used to be a dead canvas — the mood chip
          row and nothing else. This is the resting "now playing" zone that
          names the affordances (pick a mood; the ＋/pencil lanes build its
          tracks). Transport chrome stays retired-on-stop (NN law); this face
          shows exactly while that chrome is gone. Hoisted (SoundMoodChip
          precedent) to keep SoundPlayer inside its complexity cap. */}
      <SoundStopFace mood={music.mood} editing={editing} addingCategory={addingCategory} />
      <div className="sound-controls">
        {/* Stop-retires-chrome law lives in SoundTransportControls (guard
            clause mirroring TvSoundTransport's zero-chrome stop face). The
            volume slider and track editor stay in every mood state — they
            act on non-transport state (shared volume, per-mood tracks). */}
        <SoundTransportControls
          mood={music.mood}
          playing={playing}
          onTogglePlay={togglePlay}
          onStop={stopMusic}
        />
        <input
          className="sound-volume"
          type="range"
          min="0"
          max="100"
          value={Math.round(volume * 100)}
          onChange={handleVolume}
          title="Music volume"
        />
        {/* aria-label (backlog 2026-11-01, a11y parity with the 7c547abdc mood
            select): icon-only button, so expose its name explicitly; title is
            kept for the hover tooltip and existing getByTitle test locators. */}
        <button className="ct-btn ct-btn-sm" onClick={openEditor} title="Edit tracks for this mood" aria-label="Edit tracks for this mood">
          <i className="fa-solid fa-pen"></i>
        </button>
      </div>
      {/* The track editor rides the MUSIC row, not the settings card (owner
          feedback 2027-01-02): the pencil opens it here, beside the transport
          buttons and the music volume it edits — the Audio settings card
          (non-music lanes) must never sit between the two. */}
      {editing && (
        <div className="sound-editor">
          <label htmlFor="sound-editor-mood">Mood</label>
          {/* aria-label (backlog 2026-11-01 AV): the visible label is the bare
              word "Mood"; the explicit name makes the chooser discoverable to
              screen readers and tests. */}
          <select id="sound-editor-mood" aria-label="Tracks mood" value={editMood} onChange={changeEditMood}>
            {sortedMoods.map((mood) => (
              <option key={mood.key} value={mood.key}>{mood.label}</option>
            ))}
          </select>
          <textarea
            id="sound-editor-urls"
            className="sound-editor-urls"
            rows={3}
            value={trackText}
            onChange={(event) => {
              setTrackText(event.target.value);
              setEditorError(null);
            }}
            placeholder="One YouTube URL or video ID per line"
          />
          {/* Live feedback while typing (see parsedTracks note above): a
              valid count line (YouTube rows + local uploads), or a
              warning-style hint when nothing is queued at all. The Save-time
              .sound-editor-error lane below stays unchanged. */}
          {parsedTracks.length + localTracks.length > 0 ? (
            <div className="sound-editor-hint" role="status">
              <i className="fa-solid fa-circle-check"></i>
              <span>{parsedTracks.length + localTracks.length} valid track{parsedTracks.length + localTracks.length === 1 ? '' : 's'}</span>
            </div>
          ) : (
            <div className="sound-editor-hint sound-editor-hint-warn" role="status">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>No valid tracks yet — paste YouTube URLs or video ids, or upload a local audio file</span>
            </div>
          )}
          {/* Locally-hosted ambience (offline-ambience Item 3): files upload
              into the campaign's own audio/ folder and play with no internet
              — the YouTube textarea above stays the paste lane for videos.
              GM-only (SESSION 25 ruling, run2#3296): the lane hides for
              player clients (see SoundUploadLane). */}
          <SoundUploadLane
            uploadInputRef={uploadInputRef}
            uploading={uploading}
            onFileChange={handleAudioUpload}
          />
          {localTracks.length > 0 && (
            <ul className="sound-editor-local-tracks">
              {localTracks.map((track) => (
                <li key={track.src}>
                  <i className="fa-solid fa-file-audio"></i>
                  <span className="sound-editor-local-title">{track.title}</span>
                  <button
                    type="button"
                    className="ct-btn ct-btn-danger ct-btn-sm"
                    onClick={() => removeLocalTrack(track.src)}
                    title={`Remove ${track.title}`}
                    aria-label={`Remove ${track.title}`}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {editorError && <div className="sound-editor-error">{editorError}</div>}
          <div className="sound-editor-actions">
            <button className="ct-btn ct-btn-primary" onClick={saveTracks}>Save</button>
            {isCustomMood(editMood) ? (
              // Custom categories have no starter defaults to Reset to —
              // the editor offers Delete (category + tracks) instead.
              <button className="ct-btn ct-btn-danger" onClick={() => requestDeleteCategory(editMood)} title={`Delete ${moodLabel(editMood)} category`}>
                Delete category
              </button>
            ) : (
              <button className="ct-btn" onClick={resetMood} title="Restore starter tracks">Reset</button>
            )}
            <button className="ct-btn" onClick={cancelEdit}>Cancel</button>
          </div>
        </div>
      )}
      {/* Audio settings (owner directive 2027-01-02 — ONE home for every audio
          control): the four per-client/shared audio lanes as labeled rows. The
          MapAudioChip toolbars popover and the inline NarrationControl doors
          are retired into this section — one behavior, one door. Everything
          here is a localStorage UI pref (theme idiom) except the shared Sound
          Owner claim; playback gating (soundOwner.js) is unchanged. */}
      <div className="sound-settings">
        <span className="sound-settings-title">Audio settings</span>
        <div className="sound-setting-row">
          <span className="sound-setting-label">Master</span>
          <SoundMasterToggle holdingFrame={playerMounted} onStandDown={stopMusic} />
        </div>
        <div className="sound-setting-row">
          <span className="sound-setting-label">Sound effects</span>
          {/* Per-client combat/UI cue lane (roadmap Item 10): toggle + one-shot
              volume. Phase 5 law: playback itself is gated to the sound screen;
              this toggle/volume governs that screen's cue loudness. */}
          <SoundSfxControls />
        </div>
        <div className="sound-setting-row">
          <span className="sound-setting-label">Ambience bed</span>
          <SoundBedVolumeControl />
        </div>
        <div className="sound-setting-row">
          <span className="sound-setting-label">Narration</span>
          {/* Spoken-narration mode + volume + engine settings — retired from
              the initiative tracker and travel panel into this one home. */}
          <NarrationControl />
        </div>
        <div className="sound-setting-row">
          <span className="sound-setting-label">Sound owner</span>
          {/* Sound-screen role (Phase 5): one speaker for the whole table. */}
          <SoundOwnerControl campaignName={campaignName} />
        </div>
      </div>
      {/* Remote-ownership chip (backlog 2026-10-29-AF): since 576be121d the
          stand-down tab's transport WORKS (its Pause commands the owner via
          adoption), but its UI was indistinguishable from the owner's — same
          active mood + enabled buttons with zero local player. playerMounted
          is the existing owner discriminator; when shared state says playing
          but THIS tab holds no frame, the audio lives in another window.
          Pure derived render state — .travel-panel-hint idiom. */}
      {playing && !playerMounted && (
        <div className="sound-remote-note">
          <i className="fa-solid fa-circle-info"></i>
          <span>Playing in another window</span>
        </div>
      )}
      <SoundToast toast={toast} />
      <SoundDeleteCategoryModal
        moodKey={pendingDeleteCategory}
        moodLabel={moodLabel}
        onCancel={() => setPendingDeleteCategory(null)}
        onConfirm={confirmDeleteCategory}
      />
      <SoundDiscardChangesModal
        pending={pendingDiscard}
        message={`Discard changes to the ${moodLabel(editMood)} track list?`}
        onCancel={() => setPendingDiscard(null)}
        onConfirm={confirmPendingDiscard}
      />
      </div>
    </div>
  );

  // The player frame lives OUTSIDE the view panel: hidden views keep it
  // mounted, so ambience plays continuously wherever the user navigates.
  return (
    <>
      {visible && panel}
      {playerMounted && (
        <div className="yt-sound-frame"><div id={YT_FRAME_ID}></div></div>
      )}
    </>
  );
}

export default SoundPlayer;
