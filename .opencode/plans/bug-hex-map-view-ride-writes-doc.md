# bug-hex-map-view-ride-writes-doc

### Summary
A pure VIEW ride on a hex map (open → wait → leave, zero map interaction) rewrites the map document on disk: the whole-doc autosave PUTs the normalized client doc, ADDING `placedEncounters: []` to docs whose HEAD shape has the key ABSENT (violating the app's own "canonical unbound shape = key ABSENT" law) and reordering `worldAtlas`. Every GM view-session of `faerun-overview` dirties the git-tracked file.

### Steps to reproduce
1. Start from a clean tree (`git status --porcelain public/campaigns/` empty) with the dev pair running; enter test-campaign.
2. Go to Maps → click **Open** on "Faerûn — World Map" (faerun-overview, outdoor). Wait ~3 s. Do NOT click/paint/drag anything on the board.
3. Click any other nav view (e.g. Inventory) to leave the map.
4. `git status --porcelain public/campaigns/` → ` M public/campaigns/test-campaign/maps/faerun-overview.json`.
5. The diff: `+  "placedEncounters": [],` inserted before `zoom`, and `worldAtlas` moved from the doc's head to just before `name`. Zoom/pan/travelState values are byte-identical (context lines).

Reproduced 2× in the 2026-12-30 run: once inside the party-marker mint ride (09:30 mtime) and once as a clean isolation control (open → wait → leave, zero interaction; 09:37 mtime, identical 2-line diff).

### Expected behavior
A read-only view session writes NOTHING (the document is unchanged on disk). At minimum, the serializer must not invent a `placedEncounters` key the stored doc never had — the canonical unbound shape is key-ABSENT (playbook §58; the prior 2026-12-29 run hit the same `[]` delta key and cold-restored it, attributing it to its own rig — this run proves the APP writes it on a pure view ride).

### Actual behavior
The whole-doc autosave PUT fires on the view ride and persists the normalized doc: `placedEncounters: []` added (non-canonical shape) + `worldAtlas` key reordered. No user edit occurred. The indoor control (battle-arena, same open→leave ride, 1 test) produced NO content delta — the write appears hex-lane specific (the outdoor doc model normalizes `placedEncounters` to `[]` at load; the indoor model does not add it).

### Likely location
The hex-map autosave lane: `src/components/hex-map/HexMap.jsx` (the 1 s-debounced whole-doc autosave referenced at `:321`, `:925`, `:1766`; the doc-sync effects at `:553-579` carry `placedEncounters` state). The mount/load normalization that defaults `placedEncounters` to `[]` (client doc model) then marks the doc dirty (or the autosave is not dirty-gated) — GUESS on the exact dirty-flag trigger; a read of the autosave hook + the load normalization is needed to pin it. Server side: `server/routes/maps.js` PUT lane (accepts whatever the client serializes).

### Suggested fix
Two candidate directions (owner's call which is canonical):
1. **Dirty-gated autosave**: the autosave PUT should fire only on ACTUAL user edits, not on load-normalization or view state — compare the serialized doc against the loaded doc (semantic equality, key order ignored) and skip the no-op write.
2. **Serializer preserves key-absence**: the doc serializer should omit `placedEncounters` when the array is empty AND the loaded doc had no key (keep the canonical unbound shape), and should not reorder keys.
Either fix removes the spurious git delta; (1) also removes the chatty write itself. Pinned tests: a load→serialize round trip of a key-absent doc must be byte-identical (or semantically identical with key-absence preserved).

### Severity
Minor UX issue (data-integrity risk low). No data loss — the added `[]` is semantically neutral (consumers treat `[]` as "no placed encounters", same as absent) and the reorder is cosmetic. But: (a) the app violates its own documented canonical-shape law on its own write path; (b) every GM view-session of faerun-overview dirties the git-tracked QA file, forcing cold-restores in every QA/fix run that opens the map (the prior run already paid this toll and misattributed it); (c) it masks the real key-absent-vs-`[]` distinction the app's own seeds list as an open question.
