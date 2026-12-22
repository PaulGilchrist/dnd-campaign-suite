# Fixpass #1082 — SESSION 34 wave 2 (LOCAL): duration-fabrication family census

Charter CLASS A/C family extension (ledger #1078 follow-on #2 — the remaining
`spell.duration`/`auto.duration` fabrication faces outside the 12 #1078 fixed).
Exploratory wave: verify-first each face, fix the TRUE (a) defects per the #1078
idiom, REPORT (b) contracts / (c) different-shape / (d) not-reproducing.

## Outcome

- **FIXED (clean (a), 4 files / 7 faces):** webAreaSaveHandler (:96/:239),
  wardingBondHandler (:88/:101), greaseAreaSaveHandler (:125/:136),
  heroismService (:25/:140). #1078 idiom reused VERBATIM
  (resolve<Spell>Duration + refuseMissing<Spell>Duration + validate-first guard
  + loud console.error + logFeatureRefusal `duration_missing` + refusal popup +
  ZERO writes; healthy rows pass through unchanged).
- **REPORTED entangled (c), 4 faces (NOT fixed — lane-breaking to guard):**
  stinkingCloudHandler:486, resilientSphereHandler:40,
  protectionFromEnergyHandler:49, protectionFromPoisonHandler:55.
- **REPORTED production-dead + entangled, 1 face (NOT fixed):**
  stoneSkinHandler:16.
- **EXCLUDED per scope guard:** savePath.js:109 (#1080 concurrent),
  deathWardHandler:10 / mageArmorHandler:12 (OWNER contracts #1062-fu3).

## Per-face census (verify-first + disk-duration check)

### FIXED — clean (a)

1. **webAreaSaveHandler.js:96 (parseWebDurationExpiry) + :239 (tracking row)**
   - Face: `auto.duration || action.spell?.duration || 'Concentration, up to 1 hour'`.
   - Disk: web_area_save automation entry authors 'Concentration, up to 1 hour'
     (BOTH rulesets; 5e row top-level 'Up to 1 hour'). Chooser lane
     (areaExecute 'web_area_save' → areaAction) synthesizes automation WITHOUT
     duration but threads `spell: pending.spell` (sheet row) → the SPELL leg
     carries duration. Web is chooser-only (disk automation is an ARRAY →
     handleGenericAutomation declines; no trigger leg). Literal = corrupt-only.
   - Fix: resolveWebDuration(action) = `auto.duration || action.spell?.duration`
     (validated); refuseMissingWebDuration; guard at top of handle();
     parseWebDurationExpiry(duration) now takes the proven duration; tracking
     row uses it.
   - Tests: 4 makeActions gained the spell leg (`spell: { duration:
     'Concentration, up to 1 hour' }` — SAME value as the retired literal →
     outputs byte-identical): main, cast-immunity, errors, edgeCases. zone.test
     already carried it. edgeCases "defaults missing action.automation to {}"
     given the spell leg (guard passes, automation stays absent → `|| {}`
     default still pinned). Refusal pin added (main). areaSave tests
     processWebAreaSave (sweep, untouched).

2. **wardingBondHandler.js:88 (target buff) + :101 (caster bond)**
   - Face: `auto.duration || '1 hour'` (×2).
   - Disk: warding_bond automation authors '1 hour' (BOTH rulesets). Confirm
     lane (useCustomHandlers handleWardingBondConfirm:460) threads
     `pending.spell?.automation || { ..., duration: '1 hour', ... }` → duration
     ALWAYS present. Generic dispatch carries the disk entry. Literal never
     fires in production (corrupt-only). The 600-round clock is hardcoded
     (expiryRounds: 600), NOT duration-parsed — untouched.
   - Fix: resolveWardingBondDuration + refuseMissingWardingBondDuration + guard;
     both buff rows use the proven duration.
   - Tests: makeAction default now carries `duration: '1 hour'` (mirrors the
     production confirm lane); refusal pin added. Consumer
     useCustomHandlers.wardingBond.test.js (runs the REAL handle via the confirm
     lane) PASSES unmodified — the confirm lane is production-faithful.

3. **greaseAreaSaveHandler.js:125 (tracking row) + :136 (te stamp)**
   - Face: `auto.duration || '1 minute'` (×2).
   - Disk: grease_area_save automation entry authors '1_minute' (BOTH rulesets;
     owner ruling Q7 2026-11-29). handleGenericAutomation declines (array
     automation); the zone lane is dispatched with the resolved entry (the test
     contract). Literal = corrupt-only. The zone clock (zoneDurationRounds)
     reads `auto.duration || ''` honestly (no clock when absent) — untouched.
   - Fix: resolveGreaseDuration + refuseMissingGreaseDuration + guard; both
     faces use the proven duration.
   - Tests: the old ":308-326 absent duration defaults tracking/tes to the
     '1 minute' literal" pin SPLIT — (i) the '1 minute' (space) byte is a VALID
     authored duration (truthy) → passes the guard, rides the stamp UNCHANGED,
     arms NO clock (MA-1215, no parser repair); (ii) EMPTY/ABSENT duration →
     REFUSAL (zero writes: no tracking, no te, no clock) — the fabrication pin
     flipped to refusal. areaSave (processGreaseAreaSave sweep) untouched.

4. **heroismService.js:25 (handle picker) + :140 (applyHeroism)**
   - Face: `spell.automation?.duration || 'Concentration, up to 1 minute'` (×2).
   - Disk: heroism automation authors 'Concentration, up to 1 minute' (BOTH
     rulesets). Chooser (useSimpleSpellHandlers:446 → applySpell threads
     `spell: pending.spell`), trigger (handleHeroism: spell.automation), and
     generic dispatch all carry the disk row's automation.duration. Literal =
     corrupt-only.
   - Fix: resolveHeroismDuration + refuseMissingHeroismDuration + guard at BOTH
     handle() and applyHeroism(); picker payload + buff/clock use the proven
     duration.
   - Tests: handle it.each RESTRUCTURED — the 'bare action {}' case (which
     laundered the literal into the picker) flipped to a refusal pin; the
     'full spell' case kept (picker carries the authored duration). The tempHp
     ladder ':293 automation absent' case REWORKED to 'tempHpExpression absent'
     (`action({ tempHpExpression: undefined })`) — automation now always carries
     the duration (guard passes), preserving the resolveHeroismTempHpAmount
     default-expression coverage (the tempHpExpression fallback is a SEPARATE,
     unfiled face). applyHeroism refusal pin added.

### REPORTED — entangled (c), NOT fixed (lane-breaking to guard)

All four share ONE shape: the PRIMARY (or only) production lane synthesizes an
automation WITHOUT the duration the handler reads, so the `|| '<literal>'` is
LOAD-BEARING on every healthy cast. A Class A refusal guard would make the spell
UNCASTABLE via that lane. The systemic fix is for the LANE to thread the
disk-authored duration (files outside this wave's scope) — then the handler guard
lands as a clean (a).

5. **stinkingCloudHandler.js:486 (resolveStinkingCloudDurationExpiry)**
   - `auto.duration || action.spell?.duration || 'Concentration, up to 1 minute'`.
   - Disk: Stinking Cloud row has `automation: undefined` (BOTH rulesets; the row
     authors top-level duration only). The ONLY production dispatch is the
     service-synthesized envelope (stinkingCloudService carries no duration) —
     fixpass#663 documented IN-FILE (:329-337): "a literal fallback here would
     fire on EVERY cast." The test census PINS the literal
     (stinkingCloudHandler.test.js:294-329 + :497-499: makeAction() no-duration
     → zoneExpiration(10,'combat')). The family's RATIFIED resolution for this
     shape is the sleetStorm #663 idiom (sleetStormHandler:79/:93 — `auto.duration`
     only; absent → NO claim / NO clock, MA-1215) — a DIFFERENT shape (honest
     absence, not refusal) that would need census reconstruction.
   - Owner call needed: (i) service authors the duration, (ii) adopt the sleetStorm
     honest-absence idiom (flip census), or (iii) refusal (lane-breaking). NOT fixed.

6. **resilientSphereHandler.js:40 (toggleResilientSphere duration arg)**
   - `auto.duration || 'Concentration, up to 1 minute'`.
   - Disk: resilient_sphere automation authors duration (5e 'Up to 1 minute' /
     2024 "Otiluke's Resilient Sphere" 'Concentration, up to 1 minute'). BUT
     'resilient sphere' + "otiluke's resilient sphere" ARE in
     SERVICE_HANDLED_SPELLS (triggerSpells.js:44) → handleGenericAutomation
     DECLINES → the ONLY production dispatch is the trigger lane
     (resilientSphereService triggerResilientSphere:29-33), which synthesizes
     `automation: { type, saveDc, saveType }` — NO duration. Handler reads ONLY
     auto.duration (no spell leg). Literal is load-bearing on EVERY cast.
   - Fix requires resilientSphereService.js to thread the duration (NOT a filed
     face / out of scope) or a handler spell-leg (different shape). NOT fixed.

7. **protectionFromEnergyHandler.js:49 (applyProtectionFromEnergy)**
   - `auto.duration || 'Concentration, up to 1 hour'`.
   - Disk: protection_from_energy automation authors 'Concentration, up to 1 hour'
     (BOTH rulesets; 5e row is 'Protection From Energy' capital-F). BUT the
     PRIMARY lane is the two-stage target+type chooser
     (useTwoStageHandlers.js:245-246), which synthesizes
     `automation: { type: 'protection_from_energy', damageTypes }` — NO duration.
     Handler reads ONLY auto.duration. Literal load-bearing on the primary lane.
   - Fix requires useTwoStageHandlers.js to thread duration (out of scope) or a
     handler spell-leg. NOT fixed.

8. **protectionFromPoisonHandler.js:55 (applyProtectionFromPoison)**
   - `auto.duration || '1 hour'`.
   - Disk: protection_from_poison automation authors '1 hour' (BOTH rulesets).
     BUT the PRIMARY lane is the gate+confirm picker (useCustomHandlers.js:287-288),
     which synthesizes `automation: { type: 'protection_from_poison', range }` —
     NO duration. Handler reads ONLY auto.duration. Literal load-bearing on every
     targeted cast.
   - Fix requires useCustomHandlers.js to thread duration (out of scope) or a
     handler spell-leg. NOT fixed.

### REPORTED — production-dead + entangled, NOT fixed

9. **stoneSkinHandler.js:16 (applyStoneSkin)**
   - `auto.duration || 'Concentration, up to 1 hour'`.
   - Disk: 2024 'Stone Skin' automation authors 'Concentration, up to 1 hour';
     5e 'Stoneskin' (ONE word) has `automation: undefined`. The ONLY lane reaching
     stoneSkinHandler is the gate+confirm lane (useCustomHandlers.js:359-360),
     which synthesizes `automation: { type: 'protection_from_energy', damageTypes:
     [B/P/S], duration: 'Concentration, up to 1 hour', target }` — duration
     HARDCODED (always present). So the :16 fallback is PRODUCTION-DEAD
     (unreachable). The real fabrication is the upstream confirm-lane hardcode
     (useCustomHandlers.js — out of scope). The test pin
     (stoneSkinHandler.test.js:170/:189-197 "Automation omitted entirely ⇒ default
     duration AND damage types") ENTANGLES the duration fallback with the
     damageTypes fallback (:17 — a SEPARATE, unfiled face). 5e 'Stoneskin' (one
     word) does not match the gate key 'stone skin' and has no automation →
     stoneSkinHandler is unreachable for 5e Stoneskin (DATA gap). NOT fixed.

### EXCLUDED (scope guard — not touched)

- **savePath.js:109** — concurrent #1080 is editing savePath.js. REPORT for a
  post-#1080 pass.
- **deathWardHandler.js:10 / mageArmorHandler.js:12** (`|| '8 hours'`) — OWNER
  contracts (#1062-fu3, no-fallback-alignment ruling). NOT touched.

## Sibling-test enumeration (glob `<name>*.test.{js,jsx}` + content-grep consumers)

- webAreaSaveHandler.js → 6 siblings: .test, .areaSave, .edgeCases, .errors,
  .zone, .cast-immunity — ALL run. Consumer: expireStaleEffects.web.test.js
  (processWebAreaSave sweep) — run.
- greaseAreaSaveHandler.js → 2 siblings: .handle.test, .areaSave.test — BOTH run.
  Consumer: expireStaleEffects.grease.test.js (processGreaseAreaSave sweep) — run.
- wardingBondHandler.js → 1 sibling: .test — run. Consumer:
  useCustomHandlers.wardingBond.test.js (runs the REAL handle via the confirm
  lane) — run (passes unmodified).
- heroismService.js → 1 sibling: .test — run. Consumer:
  cleanupConcentrationEffects.test.js (mocks heroismService; removeHeroismBuff
  only) — run.

Consolidated run: **14 test files / 144 tests — ALL PASS** (`--bail=1`).
eslint on all 11 touched source+test files: **CLEAN (exit 0)**.

## DATA issues (report, do not fix — public/data edits require an owner ruling)

- **5e 'Stoneskin' (one word, public/data/spells.json): `automation: undefined`**
  — no automation block → no automation.duration. The 2024 'Stone Skin' (two
  words) carries the automation. The gate key is 'stone skin' (two words), so 5e
  'Stoneskin' never reaches stoneSkinHandler (unreachable lane + no authored
  automation duration). DATA gap for the owner.
- **Stinking Cloud rows (BOTH rulesets): `automation: undefined`** — the rows
  author top-level duration only; the service envelope threads no duration
  (root of the stinkingCloud:486 entanglement).

## Follow-ons (report, do not touch)

- **Systemic lane fix for the 4 entangled (c) faces:** stinkingCloudService /
  resilientSphereService (triggerResilientSphere) / useTwoStageHandlers
  (protectionFromEnergy) / useCustomHandlers (protectionFromPoison confirm) each
  synthesize an automation WITHOUT the disk-authored duration. Threading the disk
  duration in those lanes would let the handler guards land as clean (a) faces.
  Those files are outside this wave's edit scope.
- **useCustomHandlers.js:360 (stoneSkin confirm)** hardcodes
  `duration: 'Concentration, up to 1 hour'` instead of reading
  pending.spell.automation.duration — the real (upstream) fabrication behind the
  production-dead stoneSkinHandler:16.
- **savePath.js:109** duration face — post-#1080 pass.

---

## Fixpass #1089 — SESSION 35 wave 1: the entangled family COMPLETED (owner adjudication 2026-12-22)

Owner adjudication folded the 4 #1082-reported entangled (c) faces + the
stoneSkin upstream hardcode into one dispatch. **CODE-PRECEDENT:** the
synthesizing lanes THREAD the disk-authored duration (single source of truth)
so the handler guards land as clean Class A (validate-first + loud
console.error + logFeatureRefusal `duration_missing` + refusal popup + ZERO
writes; healthy casts byte-identical). #1082 idiom reused VERBATIM
(wardingBondHandler resolveWardingBondDuration / refuseMissingWardingBondDuration).

### Per-face dispositions (ALL verified at current bytes first)

1. **stinkingCloudHandler:486 — FIXED (threading + Class A guard).**
   - Verify-first: literal `auto.duration || action.spell?.duration ||
     'Concentration, up to 1 minute'` still present in
     resolveStinkingCloudDurationExpiry. Disk: BOTH rows author top-level
     duration only ('Up to 1 minute' 5e / 'Concentration, up to 1 minute'
     2024), automation undefined. TWO production lanes: the service envelope
     (stinkingCloudService) AND the sheet-chooser (useSimpleSpellHandlers
     areaAction → runStinkingCloud) — BOTH thread the row as the spell leg.
   - Fix: stinkingCloudService threads `duration: spell.duration` onto the
     synthesized automation. Handler: resolveStinkingCloudDuration(auto, action)
     = `auto.duration || action.spell?.duration` (validated) +
     refuseMissingStinkingCloudDuration + validate-first guard at top of
     handle(); tracking claim + zone clock now ride the PROVEN duration
     (the #663 honest-absence claim shape is SUPERSEDED — a duration-less row
     now REFUSES, so the claim always carries the authored byte).
   - Tests: makeAction default spell leg `{ duration: 'Concentration, up to 1
     minute' }` (retired-literal value → outputs byte-identical); tracking-claim
     pin FLIPPED (toBeUndefined → toBe authored value); refusal pin added;
     cast-immunity + results-payload siblings gained the spell leg;
     stinkingCloudService envelope pin + threading test.

2. **resilientSphereHandler:40 — FIXED (threading + Class A guard).**
   - Verify-first: `auto.duration || 'Concentration, up to 1 minute'` still
     present (toggleResilientSphere duration arg → buff row). Disk: BOTH rows
     author the duration ON the resilient_sphere automation. 'resilient sphere'
     + "otiluke's resilient sphere" ride SERVICE_HANDLED_SPELLS → the trigger
     lane (resilientSphereService) is the ONLY production dispatch.
   - Fix: resilientSphereService threads `duration: spell.automation?.duration`.
     Handler: resolveResilientSphereDuration(auto) +
     refuseMissingResilientSphereDuration + guard at top of handle();
     encloseInResilientSphere now takes the PROVEN `duration` (the `auto` param
     replaced). The CONCENTRATION_BACKSTOP_AUTHORED_DURATION constant is a
     SEPARATE documented G2 backstop — untouched.
   - Tests: makeAction default automation gained `duration: 'Concentration, up
     to 1 minute'` (retired-literal value → buff pin byte-identical); refusal
     pin added; service envelope fixture/pin + threading test.

3. **protectionFromEnergyHandler:49 — FIXED (threading + Class A guard).**
   - Verify-first: `auto.duration || 'Concentration, up to 1 hour'` still
     present (applyProtectionFromEnergy). Disk: BOTH rows author 'Concentration,
     up to 1 hour' on the protection_from_energy automation. PRIMARY lane = the
     two-stage target+type chooser (useTwoStageHandlers
     handleProtectionFromEnergyTypeSelect), which synthesized the automation
     WITHOUT duration (but threaded `spell: pending.spell`).
   - Fix: useTwoStageHandlers threads `duration:
     pending.spell.automation?.duration`. Handler:
     resolveProtectionFromEnergyDuration(auto) +
     refuseMissingProtectionFromEnergyDuration + guard in
     applyProtectionFromEnergy (after the existing target-nullish contract,
     before ANY write). handle() (chooser opener) reads no duration — untouched.
   - Tests: useTwoStageHandlers fixture + apply pin gained the duration;
     protectionFromEnergyHandler makeAction default gained
     `duration: 'Concentration, up to 1 hour'` (retired-literal value → buff
     pin byte-identical); refusal pin added.

4. **protectionFromPoisonHandler:55 — FIXED (threading + Class A guard).**
   - Verify-first: `auto.duration || '1 hour'` still present
     (applyProtectionFromPoison). Disk: BOTH rows author '1 hour' on the
     protection_from_poison automation. PRIMARY lane = the gate+confirm picker
     (useCustomHandlers handleProtectionFromPoisonConfirm), which synthesized
     the automation WITHOUT duration.
   - Fix: useCustomHandlers threads `duration:
     pending.spell.automation?.duration`. Handler:
     resolveProtectionFromPoisonDuration(auto) +
     refuseMissingProtectionFromPoisonDuration + guard in
     applyProtectionFromPoison (after the target-nullish contract, before ANY
     write). The hardcoded 600/'rest' expiration clock + the "Duration 1 hour"
     log prose are SEPARATE hardcodes (not duration-parsed) — untouched (the
     disk authors '1 hour' both rulesets, so they agree in production).
   - Tests: useCustomHandlers apply-arg table gained `0.automation.duration`;
     protectionFromPoisonHandler refusal pin added (makeAction already carried
     `duration: '1 hour'`).

5. **stoneSkinHandler:16 + useCustomHandlers:359-360 — FIXED (upstream reads
   the row + Class A guard).**
   - Verify-first: useCustomHandlers handleStoneSkinConfirm HARDCODED
     `duration: 'Concentration, up to 1 hour'`; stoneSkinHandler:16
     `auto.duration || 'Concentration, up to 1 hour'`. The 2024 'Stone Skin'
     row authors 'Concentration, up to 1 hour' on its automation.
   - Fix: useCustomHandlers now READS `pending.spell.automation?.duration`
     (the row is the single source of truth; damageTypes/target stay lane
     constants). Handler: resolveStoneSkinDuration(auto) +
     refuseMissingStoneSkinDuration + guard in applyStoneSkin (after the
     target-nullish contract). The :17 damageTypes fallback is a SEPARATE
     unfiled face — left intact.
   - Tests: stoneSkinHandler :170 entangled pin SPLIT — custom duration+
     damageTypes honoured (kept); duration-present/damageTypes-absent → default
     damageTypes (keeps the :17 face covered, no longer entangled with
     duration); automation-absent → REFUSAL (fabrication pin flipped).
     useCustomHandlers.stoneSkin fixture gained the disk duration + threading
     pin; complex-handlers stoneSkin pin gained the duration (reads the real
     2024 disk row).

### DATA gap — REPORTED, NOT fixed (5e 'Stoneskin', one word)

Reachability claim CONFIRMED at current bytes: 5e 'Stoneskin' (one word) has
`automation: undefined` and does NOT match the gate key 'stone skin' (two
words, spellGates.js:958) → it never reaches stoneSkinHandler. The 2024 'Stone
Skin' (two words) DOES match and carries the automation. NOT authored this
pass — the complete fix is a SEMANTICS/CODE call, not a data edit:
- The book-true lane is the GATE lane (gateStoneSkin → confirm → applyStoneSkin
  = B/P/S resistance, all three, no chooser). Reaching it for 5e requires a
  **'stoneskin' (one word) gate key in spellGates.js** — OUTSIDE this dispatch's
  fence, and a lane-routing semantics call (defect-charter hard-gate (3):
  "how lanes route").
- Authoring the 5e automation block ALONE (2024 shape, type
  'protection_from_energy') would NOT route to stoneSkinHandler — it would route
  via handleGenericAutomation → protectionFromEnergyHandler.handle() → the
  'protectionFromEnergy_target_selection' popup, which has **NO UI consumer**
  (renderPopup in CharSheet.modals.jsx does not route that type). That is a
  dead-end + a non-book-true single-type-choice behavior change (charter
  hard-gate (4): behavior change not derivable from an existing ruling).
- Book text (data-authority): 2014 PHB names it 'Stoneskin' (one word), 2024
  PHB 'Stone Skin' (two words) — BOTH disk row names are already book-true; the
  gap is the CODE's gate key, not the data. → OWNER SHORT-LIST: add the
  'stoneskin' gate key (or rule the intended 5e lane). No data edit made; the
  concurrent #1086 spells.json serialization caution is therefore MOOT for this
  pass (zero rows touched).

### Scoped verification (NEVER the full suite)

- Direct + siblings + flow consumers + dispatch barrel + charSummaryCalc
  consumer tests: **30 test files / 382 tests — ALL PASS**
  (`npx vitest run`, four scoped batches: 10/146 handlers+services, 15/183
  hooks+flow+expireStaleEffects, 2/41 automation-barrel + triggerSpells,
  3/12 charSummaryCalc stoneSkin/PfE consumers).
- eslint on all 22 touched source+test files: **CLEAN (exit 0, zero warnings)**.

### Follow-ons surfaced (report, do not touch)

- **5e 'Stoneskin' gate key** (above) — owner short-list.
- **stoneSkinHandler:17 damageTypes fallback** (`|| ['Bludgeoning','Piercing',
  'Slashing']`) — SEPARATE unfiled fabrication face (census face 9 named it);
  left intact, now covered by its own non-entangled test row.
- **protectionFromPoisonHandler hardcoded 600/'rest' clock + "Duration 1 hour"
  log prose** — not duration-parsed; agree with the disk '1 hour' in production.
- **resilientSphereHandler / stoneSkinHandler / protectionFromEnergyHandler
  CONCENTRATION_BACKSTOP_AUTHORED_DURATION constants** — documented G2 backstops
  (owner ruling 2026-11-29 D1=B), not the handler-read duration; untouched.