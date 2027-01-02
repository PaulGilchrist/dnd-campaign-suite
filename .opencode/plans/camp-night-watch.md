# Camp night watch + challenge-outcome narration + travel-event narration timing

Owner asks (2027-01-02), three items — design settled over five owner
clarifications (the trail is recorded in the commits' comments and here):

1. **Feature — camp night watch:** when the party camps, roll for a possible
   night-time COMBAT encounter; the GM may force the encounter instead of the
   roll.
2. **Feature — outcome-differentiated challenge narration:** the forage/trap
   roll's success must speak differently from its failure.
3. **Bug — travel event narration timing:** the event's voice narration occurs
   BEFORE the GM clicks Accept and repeats after; it must occur ONLY after
   Accept.

## Owner clarifications (the settled design)

- **C1 (exhaustion gate):** the night-watch roll fires ONLY when the party
  camps an EXHAUSTED day — "chose camp instead of risking exhaustion". A
  healthy-day camp or a weather-blocked camp refreshes the day with no night
  beat.
- **C2 (ordering):** "that modal would resolve foraging first then resolve if a
  combat encounter occurs, then camping is over and it is the next day" — the
  foraging/snare phase resolves first; the encounter is a camp-night beat that
  takes place AFTER the foraging, while the party sleeps.
- **C3 (the roll is a suggestion):** "the roll occurs to see if there is an
  encounter, but the GM can ignore that roll and force the encounter, or force
  no encounter regardless of roll (roll is suggestion)". The rolled encounter
  rides the EXISTING event dialog — its Accept/Skip buttons are the GM's
  override (Accept forces the encounter, Skip forces none).
- **C4 (the door's surface):** NOT the right-click menu (the party marker's
  menu keeps Camp Here / End Travel, and the inactive face keeps Start
  Encounter — untouched). NOT the travel panel. The GM's force door lives ON
  THE CAMP MODAL — "the modal that appears AFTER they click camp" (the camp's
  forage/challenge modal, TravelChallengeModal).
- **C5 (combat only):** "only nighttime encounter would be combat encounter" —
  the night watch's draw is restricted to COMBAT rows (`typeFilter: 'combat'`).
- **C6 (narration):** "voice narration should not say anything unless the GM
  clicks accept" — applies to every event lane, the night encounter included.

## Design

### 1. Camp night watch

- `pickTravelEvent` gains `typeFilter` (restricts the draw by row type BEFORE
  the dedupe/reskin/archetype machinery — every downstream law unchanged).
- `forceCamp` (useTravelManagement): reads the PRE-reset `dayExhausted` face
  (`wasExhausted` = the exhaustion gate). The night watch is OWED iff
  `wasExhausted`:
  - enforced forage challenge opened (empty rations pool) → the owed beat RIDES
    the instance (`nightWatch: true` leg, canonical via `buildChallengeInstance`)
    and fires when the foraging adjudication lands (C2);
  - no forage challenge → the watch rolls NOW at the camp hex
    (`rollCampEncounter`, frequency-gated, combat-only, pendingEvent lane);
  - not exhausted → nothing rolls.
- `rollCampEncounter({ terrain, bypassFrequency })` (useTravelChallengeLanes):
  the shared frequency formula; combat-only pick; ledger + re-skin as usual;
  fires through `pauseForEvent` (EventDialog + paused); sets the ambush
  lastMessage; pays the R6 pressure reset. Returns `{ event }` / `{ refused }`
  / `null`. The open-challenge gate reads the STORE synchronously (the
  resolve lane's owed-beat roll runs in the same tick that cleared the
  challenge).
- `forceCampNightWatch()` (the camp modal's GM door): arms the owed beat —
  `nightForce: true` rides the shared instance key (every device sees the
  armed face); idempotent; refuses (false) when no owed camp beat is open.
- `resolveChallenge`: after applying the outcome, a `nightWatch` instance rolls
  the night (bypassed when `nightForce`) and returns `nightEncounter` for the
  caller's ambush row.
- HexMap `handleForceCamp`: camp row + the enforced forage's `challenge_opened`
  row (log honesty) + the `camp_encounter` ambush row when the IMMEDIATE watch
  fired (fa-moon "Night encounter at"; TravelActionConfig + chronicle label).
  `handleChallengeResolve` mints the `camp_encounter` row for the owed beat's
  fire. `handleForceCampEncounter` arms via the lane (named toast on refusal).
- TravelChallengeModal `CampNightWatchRow`: GM-only row on the owed camp
  instance (`source === 'camp' && nightWatch === true`): the "Provoke Camp
  Encounter" button, or the armed statement once `nightForce`. Scoped CSS in
  HexMap.css (the challenge modal's footer-lane chrome family).
- Right-click menu + travel panel: UNTOUCHED (C4).

### 2. Challenge-outcome narration

- `challengeStep` carries the validated `outcome` leg (enum success/partial/
  fail; corrupt rows drop it). Template resolved lines: "…— the party
  prevails." / "…— a partial success." / "…— the party fails." / the leg-less
  neutral stem. Server validator validates the leg; promptBuilder facts carry
  `Outcome`.

### 3. Event narration ONLY after Accept (bug fix)

- `advance_with_event` is SILENT on the event (terrain memory still updates);
  only `event_accept` speaks. `travelEventDescriptor` is accepted-only.
- Server `TRAVEL_EVENT_PHASES` narrows to `['accepted']` ('triggered' 400s).
- No-legacy: every 'triggered' pin updated (client + both server suites).

## Tests

- narrationService / campaigns-ai-narrate / promptBuilder: the three items.
- useTravelChallengeLanes: combat-only draw + decline + refusal; owed beat
  fires at resolve; force arm (armed face, idempotent, refusals); openForage
  reports opened.
- useTravelManagement: exhaustion gate (healthy camp rolls nothing); immediate
  fire (pendingEvent + paused + message + return); decline; owed-rides-instance
  + post-forage fire; force arm exposed.
- HexMap.camp-night-watch (new): camp row twins; modal force row (press arms,
  armed statement, visitor/non-camp absence, refusal toast); owed-beat ambush
  row at resolve.
- TravelChallengeModal: the force row's faces. TravelPanel / PartyMarkerLayer:
  untouched surfaces keep their shipped faces.

## Docs

- docs/app-exploration.md: Coverage rows for the camp night watch + the two
  narration faces (awaiting first e2e-explore descent).