import { useState, useEffect, useRef } from 'react';
import { isCampaignKey } from '../../services/automation/common/campaignKeys.js';

const stores = new Map();
export const listeners = new Map();

// Server-bucket presence knowledge (benign-404-noise improve 2026-12-06):
// `${campaign}\u0000${characterKey}` → does the server hold an object bucket
// under this change-data key? Blindly PATCHing a bucket the server does not
// hold is answered by the documented honest 404 ("no object stored under this
// key", campaigns-changedata.js), which the creation fallback below converts
// into the whole-mirror POST — functionally correct, but the browser logs a
// red `Failed to load resource … 404` line for every such probe (witnessed
// once per cold enter on the auto-mounted sheet's hitPoints seed, run BH).
// The enter-seam snapshot ALREADY carries this truth (the changeDataSnapshot
// single-GET law — the data arrives, the old lane just never consulted it),
// so App.jsx's adoptCharBucketsFromEntry marks presence for every roster char
// and board row, and the write/echo lanes below keep the map current.
// Tri-state law: UNDEFINED (never observed) ⇒ PATCH as before (or the entry
// census below proves ABSENT for every key the enter snapshot did not carry);
// FALSE ⇒ go straight to the creation POST (zero probe); TRUE ⇒ PATCH merge lane.
// A stale TRUE costs at most the old probe+fallback (fail-safe direction);
// a stale FALSE ships the same whole-mirror bytes the fallback POST always
// shipped (creation-race LWW face unchanged).
const serverBucketPresence = new Map();

// Entry-snapshot census (mid-session bucket-creation 404-noise improve 2026-12-06,
// run BK): the per-key markings above cover only keys somebody NAMED — roster
// chars and board rows at the enter seam. A mid-session bucket CREATION (a
// monster's first turn-start `pendingExpirations` sweep, `__initiative__`'s first
// gate stamp) names a key no marking ever saw, so the tri-state stayed UNDEFINED
// and the doomed PATCH probe paid one honest-404 console line per new key. The
// enter snapshot carries the missing half of the truth: it is the server's WHOLE
// change-data document, so every key it does NOT prove a plain object was ABSENT
// at census time — no enumeration needed. `campaignName` → Set of snapshot keys
// the server holds as PATCHable object buckets; census absence = known-absent.
// Explicit per-key markings (SSE echoes, acknowledged creation POSTs) OVERRIDE
// the census, so a bucket created after the census flips to TRUE the moment its
// echo lands. No census for a campaign (never entered, or a failed enter read)
// means UNKNOWN — the classic probe+fallback lane, never a wrong-absent claim.
const entryBucketCensus = new Map();

/**
 * Record the set of change-data keys the enter-seam snapshot proved to be
 * object buckets on the server. Pass null/undefined for a FAILED entry read —
 * unknown ≠ empty, so the census is cleared and unobserved keys fall back to
 * the classic PATCH-probe lane instead of a wrong-absent direct POST.
 */
export function markEntryBucketCensus(campaignName, presentObjectKeys) {
    if (!campaignName) return;
    if (!presentObjectKeys) {
        entryBucketCensus.delete(campaignName);
        return;
    }
    entryBucketCensus.set(campaignName, new Set(presentObjectKeys));
}

/**
 * Single absence oracle for the PATCH lane: an explicit tri-state marking wins
 * (the echo/POST lanes keep it current); otherwise a taken census decides by
 * membership; otherwise UNKNOWN ⇒ not absent (classic probe+fallback, fail-safe).
 */
function bucketKnownAbsent(campaignName, characterKey) {
    const marked = serverBucketPresence.get(bucketPresenceKey(campaignName, characterKey));
    if (marked !== undefined) return marked === false;
    const census = entryBucketCensus.get(campaignName);
    return census ? !census.has(characterKey) : false;
}

function bucketPresenceKey(campaignName, characterKey) {
    return `${campaignName}\u0000${characterKey}`;
}

/**
 * Record whether the server holds a whole-bucket for a character/creature key
 * in a campaign. Sole authoritative feeder is the enter-seam snapshot adopt
 * (App.jsx adoptCharBucketsFromEntry, zero extra GETs); the write lanes and
 * the SSE echo lane (App.jsx handleChangeKeyEvent) maintain it afterwards.
 */
export function markCharBucketServerPresence(campaignName, characterKey, present) {
    if (!campaignName || !characterKey) return;
    serverBucketPresence.set(bucketPresenceKey(campaignName, characterKey), !!present);
}

function valuesEqual(a, b) {
    if (a === b) return true;
    if (a === null || b === null) return a === b;
    if (typeof a === 'number' && typeof b === 'string') return a === Number(b);
    if (typeof a === 'string' && typeof b === 'number') return Number(a) === b;
    if (typeof a === 'object' && typeof b === 'object') {
        const keysA = Object.keys(a);
        const keysB = Object.keys(b);
        if (keysA.length !== keysB.length) return false;
        return keysA.every(k => valuesEqual(a[k], b[k]));
    }
    return false;
}

export function getStore(characterKey) {
    if (!stores.has(characterKey)) {
        stores.set(characterKey, new Map());
    }
    return stores.get(characterKey);
}

export function seedTrackedResources(characterKey, trackedEntries) {
    if (!trackedEntries || typeof trackedEntries !== 'object') return;
    const store = getStore(characterKey);
    const entries = Object.entries(trackedEntries);
    if (entries.length === 0) return;
    let changed = false;
    if (!store.has('pendingExpirations')) {
        store.set('pendingExpirations', []);
        changed = true;
    }
    for (const [key, value] of entries) {
        if (store.get(key) !== value) {
            store.set(key, value);
            changed = true;
        }
    }
    if (changed) {
        notify(characterKey);
    }
}

export function notify(characterKey) {
    const set = listeners.get(characterKey);
    if (set) {
        set.forEach(fn => fn());
    }
}

export function addStorageChangeListener(characterKey, listener) {
    if (!listeners.has(characterKey)) listeners.set(characterKey, new Set());
    const set = listeners.get(characterKey);
    set.add(listener);
    return () => set.delete(listener);
}

export function getRuntimeValue(characterKey, propertyName) {
    if (isCampaignKey(propertyName) && characterKey !== 'campaign') {
        console.error(
            '[getRuntimeValue] Campaign-level key read with wrong characterKey. ' +
            `Key: "${propertyName}", characterKey: "${characterKey}". ` +
            'Should use characterKey = "campaign" for campaign-level data.',
            { characterKey, propertyName, stack: new Error().stack }
        );
    }
    const store = getStore(characterKey);
    const hasKey = store.has(propertyName);
    const value = hasKey ? store.get(propertyName) : null;
    return value;
}

export function setRuntimeValue(characterKey, propertyName, value, campaignName) {
    if (isCampaignKey(propertyName) && characterKey !== 'campaign') {
        console.error(
            '[setRuntimeValue] Campaign-level key written with wrong characterKey. ' +
            `Key: "${propertyName}", characterKey: "${characterKey}". ` +
            'Should use characterKey = "campaign" for campaign-level data.',
            { characterKey, propertyName, value, campaignName, stack: new Error().stack }
        );
    }
    if (campaignName && characterKey === campaignName) {
        console.error(
            '[setRuntimeValue] characterKey === campaignName. A campaign name was used as a creature/character key. ' +
            `characterKey: "${characterKey}", propertyName: "${propertyName}".`,
            { characterKey, propertyName, value, campaignName, stack: new Error().stack }
        );
    }
    const store = getStore(characterKey);
    const existing = store.get(propertyName);
    if (valuesEqual(existing, value)) {
      return;
    }
    store.set(propertyName, value);

   if (!campaignName) {
     console.error('setRuntimeValue called with undefined campaignName', { characterKey, propertyName, value, stack: new Error().stack });
   }

    // Campaign-level keys are stored at the top level of the change data file.
    // POST the individual property directly instead of accumulating into a "campaign" wrapper.
    if (characterKey === 'campaign') {
      const fullUrl = `/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(propertyName)}`;
      notify(characterKey);
      return fetch(fullUrl, {
        method: 'POST',
        mode: 'cors',
        // Campaign-scoped writes (enforcement/turnState) go through the
        // server validator; authority is localhost-only (GM) when engaged.
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value })
      }).catch((e) => { console.error("[useRuntimeState] Error:", e); });
    }

   // When characterKey === propertyName, the server would extract the wrong value
   // from the full store object (it would get value[characterKey] instead of value[propertyName]).
   // Send the value directly in this case.
   if (characterKey === propertyName) {
     const write = fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(characterKey)}`, {
       method: 'POST',
       mode: 'cors',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ value })
     }).catch((e) => { console.error("[useRuntimeState] Error:", e); });
     notify(characterKey);
     return write;
   }

    // An `undefined` value drops out of JSON, so only the whole-mirror REPLACE
    // POST can express "key gone" through this writer (the PATCH lane would
    // silently keep the stored field). Rare face — keep the legacy lane for it.
    if (value === undefined) {
      const write = postCharacterBucketMirror(characterKey, store, campaignName)
        .catch((e) => { console.error("[useRuntimeState] Error:", e); });
      notify(characterKey);
      return write;
    }

    // Writer-facing receipt: the char-bucket lanes resolve the FINAL write
    // response (the scoped PATCH's, or the whole-mirror structural fallback's)
    // so callers that claim a landing in the campaign log (symbolHandler's
    // arm/dispel rows) can gate the claim on a confirmed write — the campaign-
    // key lane above already returned a promise; this makes them uniform. A
    // swallowed transport error resolves undefined (the lane has already
    // shipped its loud console error), and the valuesEqual self-skip above
    // resolves undefined too (nothing shipped — the mirror already held the
    // bytes).
    // `existing` rides along as the prior-mirror value the structural-removal
    // detector needs (see patchCharacterBucket).
    const write = patchCharacterBucket(characterKey, store, { [propertyName]: value }, campaignName, { [propertyName]: existing });

    notify(characterKey);
    return write;
}

/**
 * Whole-mirror REPLACE POST to a character bucket. Since the two-tab field-merge
 * fix this is the CREATION / undefined-value / STRUCTURAL lane (see
 * patchCharacterBucket); setRuntimeObject's character-bucket batch still owns
 * the full-store replace POST. `override` forces specific keys to explicit
 * bytes over the mirror (the skipped-addition fallback uses it to re-ship the
 * writer's intended slice — the PATCH's merged-bucket echo can clobber the
 * optimistic mirror in the async gap, see there). An acknowledged creation
 * means the server now holds the bucket — record it so subsequent commits
 * ride the PATCH merge lane instead of re-probing.
 */
function postCharacterBucketMirror(characterKey, store, campaignName, override) {
  const value = Object.fromEntries(store);
  if (override) {
    for (const [key, v] of Object.entries(override)) value[key] = v;
  }
  return fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(characterKey)}`, {
    method: 'POST',
    mode: 'cors',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value })
  }).then((res) => {
    if (res && res.ok) markCharBucketServerPresence(campaignName, characterKey, true);
    return res;
  });
}

/**
 * Two-tab same-character field-merge protection (bug-two-tab-char-bucket-post-
 * reverts-acked-field-edit, owner ruling: player↔player own-character keys on
 * the shared runtime store are the supported multi-writer class where merge
 * protection belongs). Character-bucket commits from setRuntimeValue /
 * setRuntimeBatch ride the EXISTING scoped PATCH lane (/api/campaigns/:c/<Name>)
 * carrying ONLY the changed slice: the server merges it into its own current
 * truth and the SSE echo carries the FULL merged bucket, so every mounted tab —
 * the writer included — adopts byte-true merged state (adoption + skipSync laws
 * unchanged). Before this, every commit POSTed the WRITING TAB'S WHOLE LOCAL
 * MIRROR as a bucket REPLACE: two tabs playing the same character that committed
 * DIFFERENT fields inside the echo window last-writer-won, silently reverting
 * the earlier already-ACKed edit to the winner's stale bytes (a lost HP commit
 * also left a ghost hp_change ledger row for a transition that never persisted).
 *
 * Array-carrying writes ride this same lane, but the server's pinned merge
 * doctrine (server/routes/campaigns-changedata.js mergePatchFields) decides
 * what lands, and it is NOT uniform: NON-named-record arrays (deathSaves,
 * selectedAllies — plain values or unnamed objects) REPLACE the stored field
 * wholesale, the exact per-field semantics those writers ask for. NAMED-
 * RECORDS arrays (activeBuffs entries ARE string-named records) merge BY NAME
 * instead: a patch record whose name matches a stored record merges its
 * fields, a patch record with no stored match is SKIPPED (reported in the 200
 * receipt's `skipped`), and stored records the patch omits survive untouched.
 * Two structural shapes therefore cannot ride the bare PATCH (bug-symbol-
 * second-glyph-arm-silently-dropped — they used to vanish behind a lying 200):
 *   • ADDITIONS behind a standing record — the PATCH lands with
 *     `skipped:[name]`; this lane reads the receipt and re-ships the writer's
 *     intended bytes as the whole-mirror POST below (the structural lane);
 *   • REMOVALS — a named-records array that omits a name the PRIOR mirror
 *     held (the one-of-many dispel family): the merge keeps every stored
 *     record the patch omits, so the removal never lands and no receipt field
 *     reveals it; this lane detects it from the prior mirror and rides the
 *     whole-mirror POST directly (the PATCH is provably lossy — no point
 *     trying it first).
 * An empty-array write ([] — not named records) still REPLACEs server-side and
 * rides the PATCH (the last-record dispel lane). Only STRUCTURAL eviction of a
 * nested key ("key gone") cannot ride PATCH at all — that stays on the mirror
 * POST above.
 *
 * A bucket the server does not hold yet refuses PATCH with 404 ("no object
 * stored under this key") — the creation case (fresh campaign whose bucket the
 * select-bake never wrote, post-admin-clear resurrection, popup lanes writing
 * the paid key pre-creation) then rides the whole-mirror POST exactly once,
 * landing the same bytes the old lane did. Success is still ONE request per
 * commit. When the enter-seam proved the bucket ABSENT — an explicit presence
 * marking, or a key the entry-snapshot census shows the server never held
 * (mid-session monster / `__initiative__` creations included; see
 * bucketKnownAbsent) — the doomed probe is skipped and the commit rides the
 * creation POST directly: the browser never logs the probe's honest-404
 * resource line.
 */
// The names held by a named-records array — the server's merge convention
// (campaigns-changedata.js namedRecords: non-empty, every element a record
// with a string name). null when the value is not one: plain arrays and
// unnamed objects ride the PATCH wholesale-REPLACE branch instead.
function namedRecordNames(value) {
  if (!Array.isArray(value) || value.length === 0) return null;
  for (const record of value) {
    if (record === null || typeof record !== 'object' || Array.isArray(record) || typeof record.name !== 'string') return null;
  }
  return new Set(value.map(record => record.name));
}

// Structural REMOVAL detector (the one-of-many dispel family —
// bug-symbol-second-glyph-arm-silently-dropped): a named-records array write
// that OMITS a name the prior mirror held can never ride the by-name PATCH
// merge — stored records the patch omits survive untouched (pinned server
// doctrine), so the removal would silently vanish behind a 200, and no
// receipt field reveals it (the server only reports unmatched PATCH records
// in `skipped`; survivors are never named). Returns the offending field name,
// or null. ADDITIONS need no prediction — the `skipped` receipt catches them
// and the whole-mirror fallback below re-ships (PATCH-first keeps the
// merge-when-the-name-already-stands face, which the mirror cannot predict).
function findStructuralRecordRemoval(changed, priorValues) {
  if (!priorValues) return null;
  for (const [field, value] of Object.entries(changed)) {
    const nextNames = namedRecordNames(value);
    if (!nextNames) continue;
    const priorNames = namedRecordNames(priorValues[field]);
    if (!priorNames) continue;
    for (const name of priorNames) {
      if (!nextNames.has(name)) return field;
    }
  }
  return null;
}

// Reads a PATCH receipt's `skipped` array WITHOUT consuming the response body
// the caller may still inspect. A body that cannot be read (a mocked or
// non-JSON response) means "no verdict" — the write stands as PATCHed.
async function patchReceiptSkippedRecords(res) {
  try {
    if (typeof res.clone !== 'function') return false;
    const body = await res.clone().json();
    return Array.isArray(body?.skipped) && body.skipped.length > 0;
  } catch {
    return false;
  }
}

function patchCharacterBucket(characterKey, store, changed, campaignName, priorValues) {
  const url = `/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(characterKey)}`;
  if (campaignName && bucketKnownAbsent(campaignName, characterKey)) {
    return postCharacterBucketMirror(characterKey, store, campaignName)
      .catch((e) => { console.error("[useRuntimeState] Error:", e); });
  }
  if (findStructuralRecordRemoval(changed, priorValues) !== null) {
    // Structural removal — the by-name PATCH merge is provably lossy for it
    // (stored records the patch omits survive; see findStructuralRecordRemoval).
    // Ride the whole-mirror POST the structural lane owns: the writer's mirror
    // already holds the intended full list, so one POST lands it.
    return postCharacterBucketMirror(characterKey, store, campaignName)
      .catch((e) => { console.error("[useRuntimeState] Error:", e); });
  }
  return fetch(url, {
    method: 'PATCH',
    mode: 'cors',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: changed })
  })
    .then(async (res) => {
      if (res && res.status === 404) {
        return postCharacterBucketMirror(characterKey, store, campaignName);
      }
      if (res && res.ok && await patchReceiptSkippedRecords(res)) {
        // The server's by-name merge SKIPPED record(s) the stored side does
        // not hold — a structural ADDITION the PATCH lane cannot express
        // (200 + `skipped:[name]`). Re-ship the writer's intended bytes as
        // the whole-mirror POST so the record LANDS instead of vanishing
        // behind a lying 200 (bug-symbol-second-glyph-arm-silently-dropped).
        // The intended bytes ride `changed` as an OVERRIDE, not the bare
        // mirror: the skipped PATCH's merged-bucket echo can land inside this
        // async gap and replace the optimistic mirror with the merge verdict
        // — which carries the bucket WITHOUT the skipped record (the bug
        // file's exact race) — so the written keys are forced to the writer's
        // slice while the echo-adopted siblings ride along.
        return postCharacterBucketMirror(characterKey, store, campaignName, changed);
      }
      return res;
    })
    .catch((e) => { console.error("[useRuntimeState] Error:", e); });
}

/**
 * First-write-wins CLAIM for once-per-round latch stamps (`<name>_usedRound`,
 * the markOncePerTurn record shape { round, activeCreature }). Unlike
 * setRuntimeValue this awaits the server verdict BEFORE the caller commits the
 * benefit the latch pays for: the PATCH lane's latch guard (see
 * staleRoundLatchStamp in server/routes/campaigns-changedata.js — the
 * adjudication-claim / combatSummary baseVersion doctrine) 409s a stamp whose
 * round does not exceed the stored one, because the field-merge protects
 * DIFFERENT fields, never two clients' same-field check-then-act inside the
 * SSE-echo window (bug-aov-free-recast-latch-toctou-double-free-heal: two tabs
 * landed TWO free heals for zero slots). Resolves TRUE when the stamp landed
 * (the caller owns this round's benefit), FALSE when another client's stamp
 * won or the write could not confirm — callers must fail toward PAID, never
 * toward free. The local mirror is written only AFTER an ack: a loser keeps
 * pre-stamp bytes and adopts the winner's stamp via the full-bucket echo, so
 * no optimistic latch the server refused ever latches the tab's own gate.
 * Bucket-absent (404 / known-absent) is the creation case — the stamp ships
 * inside the whole-mirror creation POST exactly like patchCharacterBucket's
 * fallback (owner-accepted last-writer-wins law on that lane).
 */
export async function claimOncePerRoundLatch(characterKey, propertyName, value, campaignName) {
  const store = getStore(characterKey);
  const commitLocal = () => {
    store.set(propertyName, value);
    notify(characterKey);
  };
  if (campaignName && bucketKnownAbsent(campaignName, characterKey)) {
    commitLocal();
    const created = await postCharacterBucketMirror(characterKey, store, campaignName);
    return !!(created && created.ok);
  }
  try {
    const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(characterKey)}`, {
      method: 'PATCH',
      mode: 'cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: { [propertyName]: value } })
    });
    if (res.status === 409) return false;
    if (res.status === 404) {
      commitLocal();
      const created = await postCharacterBucketMirror(characterKey, store, campaignName);
      return !!(created && created.ok);
    }
    commitLocal();
    return res.ok;
  } catch (e) {
    console.error('[claimOncePerRoundLatch] stamp could not be confirmed — failing toward the paid lane:', e);
    return false;
  }
}

/**
 * Drain-to-evict companion of setRuntimeValue: DELETEs the key server-side
 * instead of persisting an emptied aggregate bucket as `{}` / `[]` cosmetic
 * dust (backlog 2026-11-03 CJ drained-save-buckets; mirrors the concentration
 * lane, where the last answered `concentrationPrompt-<Target>-<promptId>`
 * key is fully deleted, never written back empty). The wildcard DELETE route
 * (campaigns-changedata.js) removes the key and publishes a null echo, which
 * App.jsx applyStoreUpdate already converts into a local store.remove + notify
 * on every mounted tab (the replace-echo eviction lane, 7cce79493 /
 * 6b1800fa2) — a campaign-key null echo is a REMOVE, never a stored null, so
 * nothing resurrects the key. The local delete + notify mirror immediately so
 * the sender's own consumers see the eviction without waiting for the echo;
 * the has() guard makes double-sweep lanes (createSaveListener's save-result
 * handler + its finally) idempotent — no second DELETE, no honest-404 churn.
 */
export function deleteRuntimeKey(characterKey, propertyName, campaignName) {
    const store = getStore(characterKey);
    if (!store.has(propertyName)) return;
    store.delete(propertyName);
    notify(characterKey);
    if (!campaignName) {
        console.error('deleteRuntimeKey called with undefined campaignName', { characterKey, propertyName, stack: new Error().stack });
        return;
    }
    // Fail loudly (bug-visitor-oa-resolution-strands-marker-double-resolve,
    // owner ruling 2026-11-10): a REFUSED eviction previously failed silently —
    // the local mirror evicted while the server kept the shared marker, which
    // then replayed (the OA double-resolve strand). Network errors reach the
    // .catch; gate refusals carry an OK transport, so check res.ok explicitly,
    // console.error, and broadcast for a visible toast (Initiative.jsx listens)
    // so no future split gate can strand a marker silently again.
    fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(propertyName)}`, {
        method: 'DELETE',
    }).then((res) => {
        // A 404 is the server CONFIRMING the key is gone — the honest answer
        // when a concurrent tab won the evict (documented cross-tab save-prompt
        // rescue residual: the answering tab already emptied the book, so this
        // lane's drain-to-evict 404s). Nothing is stranded and the local mirror
        // was evicted before the fetch, so stay fully SILENT (owner fail-loudly
        // ruling: "a 404 honestly means a concurrent tab won the evict —
        // silent"), same 2xx/404-confirm doctrine as clearDeathSavePrompt
        // (savePromptService.js, death-save-prompt-evict-404-noise). Claiming
        // "the shared key survives" here was the false positive filed as
        // bug-cross-tab-evict-404-false-survives-console-error.
        if (res.ok || res.status === 404) return;
        console.error(`deleteRuntimeKey: server refused eviction of "${propertyName}" (HTTP ${res.status}) — the shared key survives server-side`, { campaignName });
        // Visible feedback only for AUTHORITY refusals (403 splits the mirror
        // from the shared marker, which would replay).
        if (res.status === 403) {
            window.dispatchEvent(new CustomEvent('runtime-evict-failed', {
                detail: { key: propertyName, campaignName, status: res.status },
            }));
        }
    }).catch((e) => { console.error("[useRuntimeState] Error:", e); });
}

export function setRuntimeObject(characterKey, fullObject, campaignName, skipSync = false) {
    if (!fullObject || typeof fullObject !== 'object') return;
    if (campaignName && characterKey === campaignName) {
        console.error(
            '[setRuntimeObject] characterKey === campaignName. A campaign name was used as a creature/character key.',
            { characterKey, keys: Object.keys(fullObject), campaignName, stack: new Error().stack }
        );
    }
    const store = getStore(characterKey);
    let changed = false;
    const changedKeys = [];
    for (const [key, value] of Object.entries(fullObject)) {
        if (!valuesEqual(store.get(key), value)) {
            store.set(key, value);
            changed = true;
            changedKeys.push(key);
        }
    }
    if (changed) {
        if (campaignName && !skipSync) {
            // The campaign bucket has NO wildcard POST lane — the server 400s
            // the deprecated `campaign` key (campaigns-changedata.js), which is
            // why every existing skipSync=false caller here used to be a
            // character bucket. A multi-key campaign write (quiet travel
            // arming, improve 2026-12-05 run-AY) rides the batch lane carrying
            // JUST the changed partial; the server merges the named top-level
            // keys and publishes the same per-key change-<c>-<key> frames the
            // equivalent POST sequence would have broadcast. Character buckets
            // keep the full-store replace POST byte-identically.
            const isCampaignBucket = characterKey === 'campaign';
            const url = isCampaignBucket
                ? `/api/campaigns/${encodeURIComponent(campaignName)}/batch-change-data`
                : `/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(characterKey)}`;
            const body = isCampaignBucket
                ? { value: Object.fromEntries(changedKeys.map((key) => [key, store.get(key)])) }
                : { value: Object.fromEntries(store) };
            fetch(url, {
                method: 'POST',
                mode: 'cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            }).then((res) => {
                // An acknowledged char-bucket replace means the server holds
                // the bucket now (creation via this lane included) — later
                // slice commits ride the PATCH merge lane (presence law).
                if (res && res.ok && !isCampaignBucket) {
                    markCharBucketServerPresence(campaignName, characterKey, true);
                }
            }).catch((e) => { console.error("[useRuntimeState] Error:", e); });
        }

        notify(characterKey);
    }
}

/**
 * WARNING: SSE re-render loop risk
 * The listener below is invoked whenever any property in the same runtime store
 * changes.  If we call `setValue` for every notification we trigger unnecessary
 * re-renders which can cascade into infinite loops when effects also fire.
 * Use a ref-based equality guard to only re-render when this specific property changed.
 */
export function useRuntimeValue(characterKey, propertyName, campaignName) {
    // Mirror the effect's falsy-key guard in the initial read: getRuntimeValue
    // runs isCampaignKey(propertyName), which throws on a null/undefined key.
    // Callers legitimately mount with a derived key that may be absent (e.g.
    // SpellDetailPopup's perSpellFreeCastLatchKey — null for ungranted spells).
    const [value, setValue] = useState(() => (characterKey && propertyName ? getRuntimeValue(characterKey, propertyName) : null));
    // eslint-disable-next-line server-first/no-local-game-state
    const currentValueRef = useRef(undefined);

    useEffect(() => {
        if (!characterKey || !propertyName) return;
        if (!listeners.has(characterKey)) listeners.set(characterKey, new Set());
        const listener = () => {
            const newVal = getRuntimeValue(characterKey, propertyName);
            if (valuesEqual(currentValueRef.current, newVal)) return;
            currentValueRef.current = newVal;
            setValue(newVal);
        };
        listeners.get(characterKey).add(listener);
        listener();
        return () => {
            const set = listeners.get(characterKey);
            if (set) set.delete(listener);
        };
    }, [characterKey, propertyName, campaignName]);

    return value;
}

/**
 * SSE-echo adoption for full-bucket stores (character / combatSummary lanes).
 * The server's wildcard POST route (server/routes/campaigns-changedata.js)
 * stores each write as a REPLACE of the whole bucket, so a `change-<campaign>-<key>`
 * echo carries complete server truth: keys absent from the payload no longer
 * exist server-side and MUST be evicted locally too. A merge-only adoption kept
 * mounted tabs enforcing ghost keys after another client dropped them
 * (bug-changedata-key-removal-stale-on-mounted-tab: a removed selectedAllies
 * list silently gated allegiance checks until reload, and the tab's next
 * full-store POST resurrected the ghost server-side).
 * Memory-only — never POSTs (the server already owns this data), mirroring the
 * skipSync=true guarantee of the setRuntimeObject call it replaces in the
 * echo path.
 */
export function replaceRuntimeObject(characterKey, fullObject) {
    if (Array.isArray(fullObject)) {
        console.error('[replaceRuntimeObject] Bucket echo must be an object, got an array — dropped', { characterKey });
        return;
    }
    if (!fullObject || typeof fullObject !== 'object') return;
    const store = getStore(characterKey);
    let changed = false;
    for (const key of Array.from(store.keys())) {
        if (!(key in fullObject)) {
            store.delete(key);
            changed = true;
        }
    }
    for (const [key, value] of Object.entries(fullObject)) {
        if (!valuesEqual(store.get(key), value)) {
            store.set(key, value);
            changed = true;
        }
    }
    if (changed) {
        notify(characterKey);
    }
}

export function setRuntimeBatch(characterKey, properties, campaignName) {
    if (!properties || typeof properties !== 'object') return;
    const store = getStore(characterKey);
    let changed = false;
    const changedSlice = {};
    const priorValues = {};
    let hasUndefined = false;
    for (const [key, value] of Object.entries(properties)) {
        const prior = store.get(key);
        if (!valuesEqual(prior, value)) {
            priorValues[key] = prior;
            store.set(key, value);
            changed = true;
            changedSlice[key] = value;
            if (value === undefined) hasUndefined = true;
        }
    }
    if (!changed) return;

    if (!campaignName) {
        console.error('setRuntimeBatch called with undefined campaignName', { characterKey, properties, stack: new Error().stack });
    }

    // See patchCharacterBucket (two-tab field-merge law): a multi-key commit
    // ships ONLY the changed keys as one scoped PATCH — still exactly ONE
    // request (the single-write law that killed the old sequential-bucket-post
    // churn is preserved), and unchanged mirror siblings no longer ride the
    // wire to stomp a fresher value another tab just committed. An `undefined`
    // in the batch needs whole-mirror REPLACE semantics (JSON drops the key),
    // so that rare face keeps the legacy POST. The prior-mirror values ride
    // along so the structural-removal detector sees the same priors a single-
    // key commit has (see patchCharacterBucket), and the writer-facing receipt
    // resolves the FINAL write response like setRuntimeValue's.
    if (hasUndefined) {
        const write = postCharacterBucketMirror(characterKey, store, campaignName)
            .catch((e) => { console.error("[useRuntimeState] Error:", e); });
        notify(characterKey);
        return write;
    }
    const write = patchCharacterBucket(characterKey, store, changedSlice, campaignName, priorValues);

    notify(characterKey);
    return write;
}

export function clearRuntimeState(characterKey) {
    stores.delete(characterKey);
}

/**
 * Campaign-entry character-scope rescope (bug-character-store-ghost-keys-
 * survive-campaign-switch, sibling of the 'campaign'-store fix d25431cab).
 * `stores` keys character buckets by BARE characterKey, so a no-reload campaign
 * switch left campaign A's per-character buckets readable under campaign B's
 * same-named creatures: a fresh qa-arena `NPC 1` (no `NPC 1` key on B's server)
 * opened its allies editor PRE-CHECKING A's allies and raised a friendly-fire
 * confirm with no basis in B (getAllyList/hasExplicitAllyList in
 * useAllySelection.js read the ghost bytes), and the next whole-mirror
 * setRuntimeValue POST would have written A's roster into B's change-data.
 * The App.jsx enter seam calls this on a real campaign CHANGE: every bucket
 * present at that moment belongs to the PREVIOUS scope (the new campaign's
 * SSE connection only opens with the new campaignName, and its connect
 * snapshot replay arrives asynchronously). The shared 'campaign' bucket is
 * excluded — hydrateCampaignRuntimeData re-scopes that one from the entered
 * campaign's snapshot. Memory-only: never POSTs (skipSync law — the server
 * owns this data); the new campaign's own buckets rehydrate through the lanes
 * a reload already proves (SSE connect replay + the character seed effect).
 * Same-campaign re-select must NOT call this: the char seed effect is gated
 * on the campaign changing (seededCampaignRef), so locally-derived seeds
 * (feature keys, tracked resources) would not reseed after a re-select wipe.
 * notify wakes any consumer still mounted so its declared default wins.
 */
export function evictCharacterStores() {
    for (const key of Array.from(stores.keys())) {
        if (key === 'campaign') continue;
        stores.delete(key);
        notify(key);
    }
}

/**
 * Check if a property exists in the runtime store (as opposed to returning null).
 * This is needed because getRuntimeValue returns null for both "key doesn't exist"
 * and "key exists with null value". Use this to distinguish the two cases.
 */
export function hasRuntimeValue(characterKey, propertyName) {
  const store = getStore(characterKey);
  return store.has(propertyName);
}

export function getAllStoreKeys() {
    return Array.from(stores.keys());
}

/**
 * List property names in a character's runtime store matching a prefix.
 * Use instead of scanning localStorage, which never contains runtime-store keys.
 */
export function getRuntimeKeysByPrefix(characterKey, prefix) {
    const store = getStore(characterKey);
    return Array.from(store.keys()).filter(key => key.startsWith(prefix));
}
