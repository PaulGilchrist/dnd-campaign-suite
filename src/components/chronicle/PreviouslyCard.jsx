// "Previously…" session-ritual card (player-experience-polish Phase 3, owner
// ruling 2026-12-10: build now). On campaign enter, when the Chronicle holds a
// session recap, the party re-enters with a one-line hook — "Last time: …" +
// Continue — instead of landing cold on the first roster sheet.
//
// LANES: the recap composes CLIENT-SIDE from the campaign log and
// GET /api/campaigns/:campaign/log is origin-OPEN (writes are origin-gated per
// type), so there is no GM-only-read problem to solve — the card reads the
// existing lane through chronicleService's own beat builder (the SAME model the
// Chronicle page and the markdown export use), never a second parser.
//
// DISMISSAL: per-recap, per-client, client-side only — a localStorage stamp
// naming the dismissed recap's id. A NEWER recap re-arms the card (the ritual
// is per-session, not per-campaign-forever); no game state, no new runtime
// keys, zero server writes.
//
// NEVER BLOCKS: the wrapper and card body are pointer-events:none (the
// VictoryBanner law) — the first click aimed at the board underneath passes
// straight through; only Continue captures.

import { useEffect, useState } from 'react';
import { chronicleBeatFor } from '../../services/ui/chronicleService.js';
import './PreviouslyCard.css';

const DISMISS_KEY_PREFIX = 'previously-dismissed-';

function readDismissedId(campaignName) {
  try {
    return localStorage.getItem(DISMISS_KEY_PREFIX + campaignName);
  } catch { /* private mode etc. — the card simply shows */ }
  return null;
}

function writeDismissedId(campaignName, recapId) {
  try {
    localStorage.setItem(DISMISS_KEY_PREFIX + campaignName, String(recapId));
  } catch { /* the card simply shows again next enter */ }
}

// One or two sentences of hook from the recap's composed markdown — stripped
// of markdown chrome, clamped to two sentences and a soft word-boundary cut.
function recapHook(markdown) {
  const plain = String(markdown || '')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  const sentences = plain.match(/[^.!?]+[.!?]+/g) || [plain];
  let hook = sentences.slice(0, 2).join(' ').trim();
  if (hook.length > 240) {
    const cut = hook.lastIndexOf(' ', 240);
    hook = `${hook.slice(0, cut > 0 ? cut : 240)}…`;
  }
  return hook;
}

export default function PreviouslyCard({ campaignName }) {
  const [hook, setHook] = useState(null);

  useEffect(() => {
    if (!campaignName) return undefined;
    let cancelled = false;
    fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/log`)
      .then((res) => (res.ok ? res.json() : []))
      .then((entries) => {
        if (cancelled) return;
        const list = Array.isArray(entries) ? entries : [];
        const recaps = list
          .filter((e) => e && e.type === 'session_recap')
          .map((e) => chronicleBeatFor(e))
          .filter(Boolean)
          .sort((a, b) => b.timestamp - a.timestamp);
        const latest = recaps[0];
        if (!latest) return;
        if (readDismissedId(campaignName) === String(latest.id)) return;
        setHook({ id: latest.id, text: recapHook(latest.markdown), session: latest.recapSession });
      })
      .catch((e) => { console.error('[PreviouslyCard] log read failed:', e); });
    return () => { cancelled = true; };
  }, [campaignName]);

  if (!hook || !hook.text) return null;

  return (
    <div className='previously-banner' role='status'>
      <div className='previously-card' data-testid='previously-card'>
        <div className='previously-head'>
          <i className='fa-solid fa-book-open' aria-hidden='true'></i>
          <span className='previously-title'>Previously…</span>
          {hook.session && <span className='previously-session'>{hook.session}</span>}
        </div>
        <div className='previously-line'>{hook.text}</div>
        <button
          type='button'
          className='previously-continue'
          onClick={() => {
            writeDismissedId(campaignName, hook.id);
            setHook(null);
          }}
        >
          Continue
        </button>
      </div>
    </div>
  );
}