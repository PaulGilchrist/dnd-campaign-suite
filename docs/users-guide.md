# D&D Campaign Suite — User Guide

A full-stack virtual tabletop for D&D 5e (2014) and the 2024 Essentials rules. One person (or machine) runs the app as the **host**; everyone else joins with a browser — no accounts, no installs, no logins. Everything syncs in real time: character sheets, initiative, maps, fog of war, spell overlays, dice, and the campaign log.

The app is designed to be used **as much or as little as you want**. Section 3 walks through five *illustrative ways tables play* — examples, not fixed modes: nothing in the app locks you into one, you mix freely, and your sidebar itself is adjustable per session (§18). The optional rule enforcement and local AI are plain switches — **with every switch off, the app behaves exactly as the classic tool it always was.**

---

## Table of Contents

1. [How it works](#1-how-it-works)
2. [Starting the app](#2-starting-the-app)
3. [Five illustrative ways to play](#3-five-illustrative-ways-to-play)
4. [Quick start — a one-shot tonight](#4-quick-start--a-one-shot-tonight)
5. [Quick start — building a full campaign](#5-quick-start--building-a-full-campaign)
6. [A guide for players](#6-a-guide-for-players)
7. [Running combat](#7-running-combat)
8. [Switching on the helpers (optional enforcement)](#8-switching-on-the-helpers-optional-enforcement)
9. [AI assistance (optional)](#9-ai-assistance-optional)
10. [Sessions, travel and phase tracking](#10-sessions-travel-and-phase-tracking)
11. [Maps, tokens and fog of war](#11-maps-tokens-and-fog-of-war)
12. [Encounters and loot](#12-encounters-and-loot)
13. [Rests, recovery and leveling](#13-rests-recovery-and-leveling)
14. [Dual rulesets — 5e (2014) and 2024 together](#14-dual-rulesets--5e-2014-and-2024-together)
15. [NPCs — custom characters only](#15-npcs--custom-characters-only)
16. [The campaign log and the audit trail](#16-the-campaign-log-and-the-audit-trail)
17. [Safety net — snapshots, backup and reset](#17-safety-net--snapshots-backup-and-reset)
18. [Dice, music and quality-of-life](#18-dice-music-and-quality-of-life)
19. [Keyboard shortcuts](#19-keyboard-shortcuts)
20. [Tips, quirks and troubleshooting](#20-tips-quirks-and-troubleshooting)
21. [Dungeons — the GM dungeon ledger](#21-dungeons--the-gm-dungeon-ledger)

---

## 1. How it works

- **The host machine runs one server** (`npm start`). It holds all campaign data as simple JSON files — your campaign folder is yours to back up, edit, or version.
- **The GM opens `http://localhost`** on the host machine. Localhost = full GM powers: campaign management, map editing, encounter building, admin tools, enforcement settings, AI configuration — and deleting characters.
- **Everyone else opens the network address** the server prints at startup (e.g. `http://192.168.x.x`, or the hosted/VPN address). Players see exactly what they need: their character sheet, the initiative tracker, the active map, and the campaign log — and everything updates live. **Character authoring is theirs too**: **Add Character** builds a new sheet and **Edit** on the sheet is their daily lane for levelling up, re-choosing prepared spells, and buying or selling kit.
- **Real-time sync** uses Server-Sent Events: when anyone rolls, moves a token, opens a door, or updates a sheet, every connected screen updates within moments.
- **You are always in turn-based mode.** Nothing in this app expires on a wall clock. Prompts, saves, and decisions wait indefinitely — nobody gets penalized for thinking.

---

## 2. Starting the app

```bash
npm install && npm start
```

The server builds the app if needed and listens on port **80**. On startup it prints two links:

- **Dungeon Master** → `http://localhost` (open this on the host — full control)
- **Player's** → e.g. `http://100.92.171.80` (share this with your players)

If port 80 is taken: `PORT=3000 npm start`. If players can't connect, check the firewall allows incoming connections on that port and that everyone is on the same network (a Tailscale/VPN address works too — the app prints one if available).

**Development** (live-reload while hacking): `npm run dev`.

---

## 3. Five illustrative ways to play

These are **examples of how tables use the app, not modes you select** — nothing here is a setting, and every table mixes freely from night to night (one session might lean on example 1 with printed sheets, the next on the full digital spread). Each example naturally builds on the ones before it, and everything stays available forever. You mostly pick your mix simply by using — or not using — the features it offers. The optional controls from the fifth example live in **Admin → Enforcement & Referee** and **Admin → AI Referee**, and every one of them defaults to **off**.

| Example | Style | What you get | Typical table |
|---|---|---|---|
| **1** | **Pre-game only** | Build campaigns, maps, encounters, quests, NPCs, settlements; create and level up characters; print everything. | Paper + real dice on game night. The app is your prep bench. |
| **2** | **Minimal game use** | The Initiative tracker on a TV or monitor: whose turn it is, who's hurt, who's buffed, round counter — with a dedicated **TV presentation mode** (spotlight, up-next strip, damage floaters, victory banner). | Paper play with a live turn order on screen. |
| **3** | **Maps** | Tactical grid maps: token movement, fog of war, walls and doors, spell area-of-effect overlays, rulers, item drops. | Theater of the mind replaced by a shared battle map. |
| **4** | **Combat** | The rules run with you: to-hit vs target AC, damage auto-rolls with criticals, resistances/immunity notices, conditions with action-blocking, saves, spell automation, loot and XP, full PvE **and** PvP / NPC-vs-NPC / ally / arena matchups. | Fully digital play; the GM adjudicates anything unusual. |
| **5** | **GM-optional** | Optional enforcement (turn lock, action economy, movement budgets, line of sight, cover, zones, opportunity attacks, auto-encounters, auto-rewards) plus a **local AI** that can propose NPC decisions, adjudicate rules questions, and maintain world continuity — always through the same engine lanes a human click uses. | The app referees the rules and can run NPCs; a human referee is optional, and can take over at any moment with one button. |

**The promise:** every optional capability (enforcement, AI, auto-rewards) is a switch, default off. With all switches off the app is byte-for-byte the classic experience — no gates, no prompts, no AI traffic.

---

## 4. Quick start — a one-shot tonight

1. **Create the campaign.** Open the GM link → **Campaigns** → **Add** → type a name → **Create**.
2. **Create the characters.** **Add Character** opens the creation wizard: choose the ruleset (5e or 2024), name, race, background, class, subclass, feats, ability scores (point-buy or roller), skills, spells, and starting gear. **Create Character** when done. Hand players the network link and each of them runs that same wizard for their own sheet — or build them all yourself and let everyone pick their sheet from the sidebar.
3. **(Optional) Roll initiative for the party** — the tracker works even before combat: everyone sits at round 1 with empty initiative slots you can fill.
4. **Build the first fight.** **Encounters** → search or filter the Monster Manual, tick monsters, set quantities → **Join Encounter**. The engine rolls initiative for every monster, brings in the party at their current HP, AC, and resistances, and the tracker lights up. No encounter handy? The tracker's own **+ Monster** spawns a mob straight from the bestiary (type a name, set a quantity — real stats, initiative rolled, no map required); **+ NPC** opens a picker of your campaign's combat-ready NPCs — the ones with an AC and HP on file — and a confirmed pick joins with initiative already rolled.
5. **Play the fight.** The active creature is highlighted. Players act from their sheets (click an attack — see §7). Monsters act from their card: click the monster's **avatar** to open its full stat block, then click the **dice chip** on the action you want — to-hit rolls against the target's AC, damage auto-rolls on a hit, and the target's HP updates on every connected screen.
6. **Advance turns** with **Next →** / **← Prev** (or arrow keys). **Clear** ends combat; the party returns to camp and you can re-arm the next fight.
7. **Award the loot.** **Generate Loot** on the tracker scales treasure to the monsters' CR; **Complete Encounter** splits XP evenly among the party.

That's it — nothing to enable, nothing to configure. This is the tracker, the maps, and the combat engine working out of the box.

### Arena play in one click (disposable campaigns)

On the campaign-selection screen (GM link) two quick-create buttons sit beside **Add**:

- **New Arena Battle** builds a throwaway pickup-arena folder in seconds: two carved
  sparring halls (one activated) plus a saved **sparring encounter pool** of classic low-CR
  monsters (goblins, skeletons, kobolds, wolves…). Everything resolves through the normal
  generator services — the names are real bestiary names, so joined monsters pull their
  official stats and art. Players build throwaway arena characters there with **Add
  Character**, join a saved encounter, and fight. Loot/XP stay opt-in (they're off by
  default). When the night ends, delete the campaign like any other (Admin → Delete,
  type-the-name confirm) — nothing leaks anywhere else.
- Teams are the ally model: each combatant's **🤝 Allies** editor (see §7) is the whole
  assignment story — tick your teammates, and auras, redirection and friendly-fire prompts
  follow immediately. No separate team system to learn.

### The Starter campaign (seeded, replayable sandbox)

**New Starter Adventure** seeds a ready-to-play teaching sandbox from the existing
generators — a different world every roll, the same learnable shape:

- A generated **village** (services, named folk, rumours that reference the current
  adventure), an overland **hex map** with a settlement POI, the party marker at the
  village, and a **dungeon POI linked to a freshly generated dungeon** (the portal lane),
- three **starter quests** (hook / side / payoff) naming the generated places,
- saved **Dungeon Wave 1–3** encounters, and treasure chests placed in the dungeon,
- a **first-session checklist** panel that walks the table (build heroes → visit the
  village → reach the portal → join Wave 1 → TV mode → short rest → log) using the
  *generated* names, one click per step.

Want a fresh adventure in the same world? **Admin → Regenerate adventure** (GM, confirm)
re-rolls the dungeon, monsters and treasure and re-points the portal, quests and village
rumours — the settlement, party, and log stay. Every roll is recorded in a rolling seed
document, so replaying is one button.

---

## 5. Quick start — building a full campaign

Everything below is created on the GM link and is instantly visible to players (except GM-only tools, noted).

1. **Campaign** → Add → name it.
2. **Characters** → build the party (or let players do it).
3. **Settlements** (GM only) → New or **Generate Settlement** — villages, towns, cities with services, resident NPCs, and rumours. Add rows manually or let the generator pre-fill them.
4. **NPCs** → custom recurring characters: appearance, personality, goals, secrets, tags. Give a roleplaying NPC no AC and it stays lore-only; add an AC and it becomes combat-ready with an **Add to Initiative** button. (Monsters are *not* NPCs — see §15.)
5. **Quests** → hooks, status, descriptions; players read them on the **Quest Board** (§6).
6. **Factions** → powers behind the throne: goals, influence (1–10), notes.
7. **Maps** → create a battle map from an image, or **Generate Dungeon** for a procedural one. Paint walls, place doors, set spawn points, drop items. **Activate** to push it live to everyone. Maps also include the overland **hex travel map** — move the party hex by hex, camp, roll weather, and let travel events trigger encounters (accepting a combat event can even start the initiative tracker for you — see §8).
8. **Dungeons** (GM only) → the ledger of your campaign's places under pressure: describe each dungeon, tie its indoor maps to it, author rooms anchored to map markers, and link encounters to rooms (§21).
9. **Encounters** → build, save, and reuse fights; **Generate** offers three balanced options for your party's level and the chosen environment.
10. **Sessions** (GM planner) → plan each night: link the maps, encounters, NPCs, quests and settlements you expect to use, build a prep checklist, suggest XP budgets and rumours, then **Mark as Played** afterwards (the recap prompt flows into the campaign log).
11. **Notes** → markdown scratchpad for the world: locations, loose threads, anything.
12. **Log** → the campaign's shared memory: every roll, hit, condition, spell, rest, and story note.

Progress persists to files on the server; see §17 for snapshots and backups.

---

## 6. A guide for players

Open the network link the GM shares — nothing to install, no account. Pick your character from the sidebar; your sheet is now your command center.

- **Your sheet:** abilities, savings throws, skills, attacks, spells (click to cast), bonus actions, reactions, features, inventory. Click an ability/skill/save name to roll it (with retroactive advantage/disadvantage — see §18).
- **Your character is yours to write:** **Add Character** in the sidebar builds a sheet from scratch (ruleset, name, race, background, class, abilities, skills, spells, starting gear), and **Edit** at the top of your sheet opens the same wizard for the daily upkeep — taking the level the **LEVEL UP!** banner offered you, re-choosing this morning's prepared spells, and recording what you buy or sell in town. Deleting a character stays the GM's job.
- **During combat:** click an attack to roll to-hit against your selected target; damage and criticals resolve automatically. Conditions applied to you show up as badges and genuinely block what they should — incapacitated means the buttons say so.
- **Running a creature:** when the GM hands you a monster (or you summon one), it appears as *your* card on the tracker — click its avatar for the full stat block and roll its actions yourself; a **Your turn!** cue tells you when to act.
- **Your turn on the map:** drag your own token; the fog lifts as you explore; you can see spell overlays and everyone's HP bars.
- **Rests:** **Short Rest** / **Long Rest** on your sheet track hit dice and class resources.
- **Inventory:** your sheet manages your own pack — pick up, equip. The shared **Inventory** view is the party stash: everyone sees the same loot and treasury, you can contribute to it from your own resources (**To Party**), and the GM hands items out, moves, and splits them. Every transfer is logged.
- **The log:** every roll anyone makes lands here, so nobody needs to shout numbers across the table.
- **Quest Board:** the table's read-only quest theatre — what's active, done, or failed exactly as the GM stages it, plus faction standings. It's live: a GM flipping a quest re-groups your board without a reload.
- **The Chronicle:** your campaign's story, retold from the log — grouped by session, exportable as Markdown, printable for the paper-night table (§16).
- **Prompts tell you the stakes:** save, death and concentration prompts each state in one plain-English line what is at risk and what success or failure means, with the DC and your modifier breakdown visible *before* you roll; the death prompt also shows the banked success/failure ladder (three of either ends it). Resolving one lands a brief confirmation flourish. On a phone the prompts snap to the bottom of the screen so the roll button sits under your thumb.
- **Your turn, anywhere:** when your own character (or a monster the GM handed you) is the active combatant, a "Your turn!" pill appears on the tracker *and* in your sheet's header on your device — the GM's screen keeps its golden spotlight instead.
- **Your sheet stays a cockpit on a phone:** scroll, and a pinned bar keeps AC, live HP, speed and the condition count at the top of the screen while the rest of the sheet moves.
- **Previously…:** re-entering a campaign opens with a one-line "Last time: …" hook from the session recap, with a Continue button — dismissible per session, remembered on your device only, and it never blocks play.

Players can't manage campaigns, edit maps, or touch enforcement — those live on the GM's localhost screen (and, in enforced play, with the referee — see §8).

---

## 7. Running combat

Combat runs the same however deeply you use the app; enforcement switches (§8) only decide *who says no* when rules are broken.

1. **Who goes first:** the tracker sorts by initiative. The active creature is highlighted on every screen.
2. **Players act:** select a target (the Target dropdown on the tracker card, or click a token), then click the attack/spell on your sheet. The engine rolls to-hit, compares to AC, rolls damage on a hit (doubling dice on a natural 20), applies resistances/immunity notes, and pushes the result everywhere.
3. **Monsters act:** click the monster's **avatar** → its full stat block opens → click a **dice chip** (+6 🎲) to roll that attack, save, or skill; damage chips apply to the current target. The card stays open so a monster can be run in seconds.
4. **Conditions and automation:** 5e conditions block the actions they should (paralyzed can't act; restrained halves speed and gives attackers advantage, and the app tells you). Spell and monster automations (concentration saves on damage, lair actions, legendary uses, recharge dice…) are built in, with clear prompts where a human decides.
5. **Hand a monster to a player (visitors & multi-character play):** every NPC card has a GM-only 🎮 **control picker** — choose a player and that monster becomes *theirs*: their device opens its full stat card and rolls its attacks, saves, and targets through the exact same engine lanes the GM uses, with a pulsing **Your turn!** cue when it acts. Summons and wild-shapes already auto-follow their caster; an explicit assignment overrides and can be released back to the GM (both legs are logged to the campaign log). One person can run several characters plus their creatures — control travels with the character, not the device.
6. **End of combat:** **Clear** wipes the tracker back to camp (players keep their sheet state; monsters respawn if re-added). Every screen celebrates the seam — a **Victory banner** reports the rounds survived, foes defeated vs driven off (kills only — the app never fabricates a result), and how many heroes are standing; click it to dismiss. Loot and XP are handled per §12.

### TV mode (presentation, on any device)

The tracker's **TV** button (top-right of the header) turns it into an across-the-room display — this is the same tracker, just dressed for the living-room screen:

- Click **TV** on any browser (GM, player, or a tablet dedicated to the TV) — the layout grows big: the active creature spotlights to the head of the row with a golden pulse, an **Up next** strip previews the turn order, HP bars thicken, and **OK / BLOODIED / DEAD** badges show for every creature.
- **Damage and healing floaters** (−11, +5, crit-big numbers) and a hit-flash animate on every card as the fight swings — on all devices, TV or not.
- Token editing chrome (initiative inputs, target dropdowns, add/remove buttons) hides on the TV; set a creature's target and the TV shows a **→ target** chip instead.
- TV mode is a per-screen preference (it asks the browser to go fullscreen; on networks where the browser blocks fullscreen it says so — press F11). Press **Esc** or click **TV** again to exit. Nothing you see on the TV can be changed from it — it's pure presentation.

### Teams, alliances and betrayal (PvP in one model)

Every tracker card has a GM-only **🤝 Allies** button. It opens one editor: tick exactly
who this creature considers an ally. That single list *is* the allegiance model the whole
engine reads — auras cover only your listed allies, redirection and flanking consult it,
and a creature can only be handed friendly-fire leniency if you put it on the list.

- **Co-op by default:** tick the party, confirm, done — logged to the campaign log.
- **Arena teams:** each captain's list = themselves + teammates; nothing else to configure.
- **The betrayal moment** is a two-click edit: open the defector's Allies, tick only
  themselves, confirm — former allies immediately see them as hostile (auras drop off,
  leaving their reach provokes opportunity attacks, they appear in enemy targeting), no
  special switch, restorable just as fast.
- **Friendly-fire prompt:** arming a target that's on the attacker's own ally list asks
  once (*"X is on Y's ally list — arm them anyway?"*) and logs the confirmed choice.
  It's a prompt, not a wall — the engine resolves the roll either way.

### The GM Screen — at-a-glance lookup

The **GM Screen** view (GM only) is the running GM's single lookup panel: the party's AC, saves, skills and passives in one table, an **In Play** summary of conditions, effects and combat state, and a conditions/actions quick reference. It is pure presentation — it never writes to the game, so you can leave it open on a second screen without touching anything.

> Nothing resolves on a timer. Death saves, concentration prompts, contested decisions — they wait until someone answers.

---

## 8. Switching on the helpers (optional enforcement)

**Admin → Enforcement & Referee** (GM screen; localhost only) is where the optional rules engine lives. A master switch turns the whole box on; ten individual checkboxes decide what it actually enforces. All default **off**, all server-validated, and every decision is written to the campaign log — you can audit exactly what was denied, spent, or moved, and take over at any time.

| Switch | What it does when ON |
|---|---|
| **Enforcement (master)** | Nothing is gated until this is on. With it off every other switch is inert and the app is classic mode. |
| **Turn lock** | Only the active creature may take Actions or Bonus Actions — a wrong-turn button click is refused with a clear reason (Reactions still fire off-turn, as the rules intend). Companions and commanded creatures act on their owner's turn and spend their own economy. |
| **Action economy** | Each creature gets 1 Action + 1 Bonus Action (+1 Reaction) per turn; extra attempts are refused: *"No action left this turn."* Every tracker card shows the economy chips draining and refilling. Some features legitimately grant more than one reaction per round — the engine supports per-creature reaction caps (up to 3) raised by those features. |
| **Movement budget** | Token drags clamp to the creature's remaining speed — an 8-cell drag by a 30-ft creature snaps at 5 ft, logging the honest partial spend. Difficult terrain costs double, greater difficult quadruples. |
| **Teleport token-move** | Teleport automations move tokens to the nearest legal space near the selected target (on the active map). |
| **Auto-encounters** | Accepting a travel combat event also seeds the initiative tracker — the engine rolls initiative for every monster. Off: the encounter map spawns and you start initiative when you like. |
| **Auto-rewards on clear** | Clearing combat automatically generates loot and splits XP to every character through the normal award lanes — **kills only**. Monsters that fled or were driven off pay nothing; the app never fabricates a reward. |
| **Zones & areas** | Zone automations (insect clouds, fog, lair effects) run real expiry rounds and turn-end saves/damage: a creature ending its turn inside the cloud makes the save, taking full damage on a fail and half on a success (as the spell says). Lair cadence matures at the top of the tracker. |
| **Line of sight** | Attacks and spells targeting someone behind a wall or closed door are denied **before** the slot is charged: *"behind a wall at (12,9) — no line of sight."* |
| **Opportunity attacks** | Leaving a hostile creature's reach spends that defender's reaction and prompts its controller to resolve the attack on their sheet — spend it or refuse it honestly. |

**End Turn.** With enforcement on, the initiative bar grows an **End Turn** button — the formal turn seam that closes the active creature's economy, sweeps turn-end effects, and advances the tracker.

**Referee.** The referee is the authority who runs enforcement and AI confirmations — by default the localhost GM. **Claim Referee** / **Release** (Admin panel) bind or hand back that authority to the browser running the session, with the holder's name shown to everyone. Enforcement changes and AI confirmations require referee authority.

**Take over manually.** One button on the Session panel flips enforcement and AI off immediately (values preserved for later), logging *"manual control (L1–4 behavior)"*. Whatever the machine was doing, a human outranks it, instantly.

**Server truth.** Enforcement is evaluated client-side for instant UX, but the server *validates* every enforcement-relevant write — impossible budgets, bogus turn states, and illegal flags are rejected with a plain-English reason, and refusals persist to the campaign log so the audit trail outlives the moment.

---

## 9. AI assistance (optional)

The AI is **local, private, and a proposer — never a decision-maker**. It runs against a model server on your own machine (any OpenAI-compatible local server: oMLX, LM Studio, vLLM, llama.cpp — or Ollama). Campaign data never leaves your machine: the app refuses to configure remote AI endpoints.

### Setup (Admin → AI Referee, GM screen)

1. Start your local model server (e.g. oMLX on `http://localhost:8000/v1`).
2. Choose the API dialect (**OpenAI-compatible** or **Ollama**), enter the **endpoint** and the **exact model id**.
3. If your server requires a bearer key, paste it once — it's stored **server-side only**, never in campaign data, never sent to players.
4. Set the mode: **off** · **suggest (referee confirms)** · **autopilot (safe atomic actions auto-apply)**.

If the model is unreachable, the app fails closed: it says so honestly and everything falls back to manual — the game never quietly degrades or guesses.

### What the AI can do (in suggest mode, every action needs your click)

- **AI Referee** — ask a rules question; get a ruling with reasoning. If a die is needed, it proposes the *expression* (`1d20+7`); **the engine rolls it**, never the model. HP-change proposals carry an **Override** box: edit the number before confirming if you disagree.
- **AI NPC director** — on a monster's turn, an *"Ask the AI to decide X's turn"* button offers a bounded intent chosen **only from that monster's real stat block** (unknown actions/targets are refused before the model is even consulted). Confirm stamps the action and target onto the monster's card; you then roll it like any monster action — the engine rolls, not the AI. Movement proposals are advisory (drag the token — the movement budget enforces the cap).
- **World keeper** — session recaps and flavour grounded in your actual campaign ledger (quests, factions, NPCs, settlements, recent log). It may reference entities that exist; fabricated NPCs or settlements fail closed. Confirmed recaps land in the log; AI-drafted quests are saved to the quest ledger with a provenance note.

### Autopilot mode

With no human referee (or by choice), autopilot auto-applies only **atomic, safe** actions — the dice it rolls are still engine dice, the gates still charge and deny, and every auto-action is audited. Anything requiring judgement falls back to *"needs_human"* and waits indefinitely.

**In all modes:** every AI proposal, confirmation, override, denial, and auto-action is written to the campaign log (`AI director proposed…`, `confirmed…`, `needs_human…`). You can retrace every decision the machine made.

### Drafts — the AI Campaign Designer review hub

The **Drafts** view (GM only) is where AI-authored campaign content lives before it exists. Chat a brief with the local model, edit the build plan it proposes, and generate a whole interlinked adventure — quests, NPCs, factions, settlements, encounters, sessions and maps — as **drafts**. Approve a draft and it lands in its real lane (one at a time, or batch); reject one and it never existed. Players cannot see drafts until you approve them — the hub is the gate between the machine's ideas and your table's world.

### Spoken narration (optional, per device)

The **narration** button on the initiative tracker — and on the travel panel; one mode, both surfaces — cycles **Off → OS voice → AI narration**. It is each device's own listening choice and defaults to **off**: the GM's screen and a player's phone can differ, and nothing about it changes shared state.

- **OS voice** speaks the app's template lines (what happened, whose turn, what rolled) through your device's own speech — no AI configured, no network.
- **AI narration** speaks AI-written lines when the campaign's AI is live; if the AI is unreachable it says so honestly and template lines keep speaking — the narration never stops mid-fight or invents outcomes. A gear popover (AI mode) points it at a local speech engine (endpoint + voice); with no engine, each line falls back to the device voice.
- Narration keeps speaking while you work in other views, and through TV mode (the button hides with the TV's operation cluster; the mode persists). The click that enables it is also your browser's go-ahead for audio.

---

## 10. Sessions, travel and phase tracking

Your campaign now tracks **what mode of play you're in** — Exploration, Encounter, Travel, Roleplay — as a set of pills on the Session panel:

- It moves **by your actions**: initiative stamped → Encounter; combat cleared → Exploration; traveling on the hex map → Travel; and you can click a pill at any time to declare the table's mode.
- The Session panel also shows the **enforcement & AI audit ledger** — denials, spends, covers, auto-rewards, AI decisions, takeovers — refreshed on demand.
- **Take over manually** (§8) lives here too.

The overland **hex map** is where Travel happens: move the party across terrain, camp (log + rest seam), roll weather, and meet armed encounters — with auto-encounters on, accepting a combat event seeds the initiative tracker immediately.

The hex map is also where the world gets wired together:

- Right-click a POI → **Bind…** to tie world entities to a place — quests, NPCs, factions, an encounter, a dungeon, a settlement. The bind editor stages a draft; **Apply** commits, Cancel/Escape discard with zero writes. Settlement buildings get the same door from their inspector.
- The map's **Encounters panel** lists your saved fights — drag one onto a hex to place it. Placed encounters start **hidden** (ambush-safe: the party doesn't see them coming); the marker menu reveals them. Placement is a GM act.

The separate **Sessions** planner view (§5, item 10) is the GM's offline planning notebook — linked resources, checklists, contingencies, XP suggestions, post-play recaps.

---

## 11. Maps, tokens and fog of war

**Create** a map from an uploaded image (or **Generate Dungeon**), then **Open** it to edit: paint walls, place doors and secret doors, drop items, set token spawn points. Editing autosaves (≈1s). **Activate** makes it the live map for every connected screen — players waiting on a map see *"Waiting for the GM to open a map…"* until then.

- **Tokens:** drag characters and items onto the grid. Players drag their own tokens; the GM can move anyone's (Shift-drag for fiat placement when enforcement is off). With movement enforcement on, drags clamp to speed budgets (§8).
- **Fog of war (indoor maps):** unseen areas are veiled — translucent for the GM, opaque for players. Lines of sight reveal as tokens move (Bresenham rays; walls and closed doors block); revealed areas stay revealed for everyone. Right-click doors to open them. GM toolbar: **Reset Fog**; player toolbar: **Reset View**.
- **Spell overlays:** the wand tool draws Sphere/Cylinder/Cube/Cone/Line AoEs with adjustable radius/angle/width; drag origins and edges to reposition; synced live to all players. Overlays are visual aids — affected-creature rolls stay with the automation engine (§7).
- **Ruler, items panel, 3D** round out the editor (measure ranges, manage what's on the ground).

---

## 12. Encounters and loot

**Encounters** is the builder: party list (auto-filled), difficulty selector, searchable Monster Manual table with type/size/CR filters.

- **Join Encounter** expands quantities (3× Goblin → Goblin 1/2/3), rolls NPC initiative, transfers the party at current HP/AC/resistances, and logs it all. (Auto-encounters, §8, let travel events do the same.)
- **Generate** produces three balanced options for your party's level and a chosen environment, ranked by difficulty accuracy and monster variety.
- The **difficulty summary recalculates honestly** as you tick monsters — past your filter it will tell you it's Deadly.
- The builder's **Links** section ties the fight to a **dungeon** and one of its **rooms**, and to the quests it advances (§21) — the Dungeons planner and the Quests planner reach the same fight from the other side.
- **Generate Loot** scales treasure to CR (low-CR fights genuinely come up empty — CR < 0.5 is always bare). **Award** hands it to the party's inventory; **Complete Encounter** splits XP evenly, with confirmation.
- With **auto-rewards on clear** (§8), all of the above happens automatically at combat close — kills only.
- **Chest & POI loot** — placed treasure carries its own contents: a chest holds a structured `loot` row (catalogue items + coin), edited from the chest's details dock (left-click) or right-click → **Chest contents**; outdoor POIs get the same door (right-click the POI → **Chest contents**). **Award to Party** lands the items in the shared party inventory and the coin in the treasury with an audit row — then the chest empties, so a discovered chest pays out once.

XP on character sheets tracks advancement; level-up edits happen in the character wizard.

---

## 13. Rests, recovery and leveling

- **Short Rest** and **Long Rest** sit on every character sheet: they restore hit dice, class resources, recharge rolls, and clear what the rules say to clear — and anything tied to the combat you just finished.
- Concentration: broken automatically on a failed CON save when the caster takes damage (players get the save prompt; it waits indefinitely).
- Monsters manage their own recovery — legendary uses regain at the monster's turn start, recharges roll their d6s.
- Rests also sweep combat-scoped effects (zones, durations that said "until combat ends") — even across the party taking a rest mid-dungeon.

---

## 14. Dual rulesets — 5e (2014) and 2024 together

Each character picks its ruleset in Step 1 of the creation wizard, and both coexist in one campaign without warnings — every character's numbers are computed by their own edition's engine.

Key differences you'll notice:

- **Racial ability bonuses:** 5e races have fixed bonuses; 2024 moves them to Backgrounds (no fixed race bonuses).
- **Weapon Mastery** (2024) replaces Fighting Styles — the attack table shows a Mastery column.
- **Spells:** 2024 characters always have their spell list prepared; some 5e subclass-school restrictions don't apply.
- **Class features & subclasses** come from the matching edition's catalog.

**Switching a saved character's ruleset:** open the character's **Edit** wizard — the Ruleset step is in the sidebar there too (the edit opens on Basic Information; click **Ruleset** and the current edition is pre-selected). Picking the other edition arms a keep/remove ledger before anything changes: every spell, feat and background of the saved character is re-checked against the target edition's actual rules data and the dialog names exactly what is kept and what is removed (and why). Confirm restarts the wizard at Basic Information to re-confirm the steps under the new ruleset — saving stays gated until every step is valid there (e.g. a Background pick when switching TO 2024; a subclass re-pick when the new edition prints the same subclass under a different name). **✓ Save** then writes the switch (the removed rows genuinely disappear, kept rows survive). Cancel or closing the wizard writes nothing. There is no automatic migration: anything the new edition's data can't verify is removed and must be re-selected from that edition's catalog.

---

## 15. NPCs — custom characters only

The **NPCs** view is for *your* characters — the innkeep, the cult leader, the rival knight: appearance, personality, goals, secrets, tags. Give one a combat stat block — an AC **and** HP — and it becomes combat-ready: the form grows a **Save & Add to Initiative** button, and the tracker's **+ NPC** picker lists it. NPCs without stats stay lore-only.

**Pre-made monsters never live in the NPCs list.** A published monster (Goblin, Zombie, Ancient Dragon…) joins your table through the **Encounter Builder**, pulling its real, current stat block from the monster data. If you try to save a bestiary name as an NPC, the app refuses with that advice — this keeps a stray placeholder from ever masking a monster's true stats at the table. (Custom homebrew with its own name and its own stat block is always welcome.)

Monster stat blocks are one click away during play: click any monster's avatar on the tracker to open its full card — dice chips included (§7).

---

## 16. The campaign log and the audit trail

The **Log** is the campaign's shared memory, synced live: initiative, attacks (rolls, modifiers, target, result), damage with breakdowns, saves, spell casts, conditions, rests, loot, story notes.

On top of that, the enforced and AI features write an **audit trail**:

- `enforcement_denied` — what the rules refused at the table and why (*"It is AasimarTest's turn — FeyRanger cannot act now."*, *"No action left this turn."*, *"behind a wall at (12,9) — no line of sight."*)
- `write_rejected` — a change-data write the **server** itself refused (bad key shape, forged authority): which key was rejected and why (*"Server rejected write to sessionState: phase must be one of …"*). These are API-validation noise, kept in their own type so the gameplay `enforcement_denied` filter stays rules-only.
- `enforcement_triggered` / `enforcement_cover` / `enforcement_clock_expired` — opportunity attacks provoked, cover applied, zone durations ending.
- `auto_encounter_started`, `loot_awarded {auto}`, `auto_rewards_awarded` — automatic lanes and exactly what they paid.
- `ai_ruling`, `ai_director`, `ai_director_applied` — every AI proposal, confirmation, override, and honest *needs_human*.
- `manual_takeover` — when a human flipped the machine off.

Server-side refusals are persisted too, so even rejected writes leave a trace (`write_rejected`). The Session panel shows a rolling enforcement/AI ledger; the Log view has it all, timestamped.

### From the log to the story — the Chronicle

The **Chronicle** view reads the log and retells your campaign forward in time: narrative prose beats, session recaps, encounters, loot and rests — grouped by session, in the table's own words. It is read-only (the log stays the source of truth), open to players as much as the GM, with one-click **Markdown export** and a print-ready face.

---

## 17. Safety net — snapshots, backup and reset

**Admin** (GM only) holds the undo button for everything:

- **Create Snapshot** — timestamped archive of the whole campaign; the last 10 are kept.
- **Rollback to Snapshot** — restores one (you'll confirm; the campaign reloads and is re-selected for you).
- **Download Campaign** — the same archive, to your computer.
- **Upload Campaign** — replace the campaign folder wholesale (use with care).
- **Clear Change Data / Clear Campaign Log / Full Reset** — scoped wipes, each confirmed.
- Rename and **Delete Campaign** (deletion asks you to type the exact name).

All campaign state lives as JSON files under `public/campaigns/<name>/` — plain, portable, yours.

---

## 18. Dice, music and quality-of-life

- **Retroactive advantage/disadvantage:** clicking an ability/save/skill rolls **two d20s behind the scenes**; after the result appears, Advantage/Disadvantage togglets let you *then* decide which applies. Forced disadvantage (e.g. Frightened) shows a purple badge and locks to the lower die.
- **Attacks:** clicking a hit bonus rolls against the current target's AC; on a hit the damage auto-rolls and applies (crit doubles the dice); resistance/immunity notices appear.
- **Dice tray** (sidebar): d4–d100 quick rolls as a thrown 3D die — it tumbles across the table, lands face-up with its number to the camera, and stays there until you click it (the result badge rides under the die; every roll is logged to the campaign log). The d100 throws a real percentile pair — two d10s, tens and ones. Dice sounds ride the same Sound Effects toggle as the combat cues.
- **Spell sheets, actions, custom actions:** everything dice-related comes from defined sheet content — to roll something bespoke, add it as a custom action.
- **Music panel:** five moods (Town, Outdoors, Combat, Dungeon, Tavern) — selecting a mood auto-plays an ambience track, with pause/volume and per-mood track editing. Every mood **opens with bundled CC0 beds committed in the app itself** (an offline, internet-less table has sound on first boot — no downloads, no uploads), followed by YouTube-backed alternates; you can also upload **locally-hosted audio files** per campaign from the track editor (mp3/ogg/m4a/wav served from the GM's machine).
- **Spell overlays, rulers, items:** see §11.
- **Your sidebar, your table's toolbelt:** the GM can hide any sidebar view **per campaign** so each session shows only the tools the table actually uses — printed sheets and real dice one night, the full digital spread the next. The **Sidebar** button in the sidebar footer (GM only) opens a dialog with a checkbox per view plus one-click **starting points** ("Everything", "Print & real dice", "Theater of the mind", "Full digital"). Those buttons just batch-set the checkboxes — nothing is a fixed mode, every box stays editable, and hiding a view deletes nothing: showing it again brings it straight back. The chosen set syncs to **every device in the campaign** (players see exactly the nav the GM picked, live), and GM-only views stay hidden from players regardless of what's ticked. Other tabs' "try next" suggestions never invite you into a hidden view.

---

## 19. Keyboard shortcuts

### Initiative tracker (during combat, GM only)

| Key | Action |
|-----|--------|
| `→` | Next creature (runs the turn-end sweep seam) |
| `←` | Previous creature |
| `+` | Open the **+ NPC** join picker (combat-ready campaign NPCs) |

The turn-admin hotkeys only work on the GM's localhost screen — a player's keystrokes never move the shared tracker.

### Everywhere

- **Enter** commits inline edits (renames, inline HP/initiative, saves)
- **Escape** closes modals and cancels renames
- **Ctrl/⌘ + K** opens the **command palette** — search-and-jump from anywhere:
  views, characters, NPCs, quests, factions, settlements, dungeons, encounters,
  maps, sessions, and spells (GM-only: monsters — a player never reads monster
  details mid-combat). Type a name or a fragment; ↑/↓ + Enter to jump.
- Any keypress dismisses the avatar viewer; a thrown die is dismissed by clicking it (Escape only clears the dice asset-error chip)
- **Cmd/Ctrl + Enter** submits a note to the campaign log

---

## 20. Tips, quirks and troubleshooting

- **Session persistence:** a half-built encounter in the builder survives navigation; use Save/Load to keep it across sessions. Selected monsters stay selected even if they stop matching your current filters.
- **Character import/export:** Download any sheet as JSON; Upload imports (same name replaces). Uploaded sheets only persist once they're re-saved through the editor (open to every device at the table, since players run their own sheet). Duplicate names in the wizard **overwrite** — give characters unique names.
- **`+ Monster` quick spawn** (initiative tracker): search the bestiary, pick a published monster, set a quantity, Spawn — N initiative-ready cards arrive with the monster's real stat block and art, initiative rolled, through the same join lane as the Encounter Builder. Nothing is saved to the NPCs list, and the whole flow **works without a map**: arm targets with each card's Target select and run attacks from the avatar-opened stat block. `+ NPC` opens the join picker for your campaign's combat-ready NPCs (an AC and HP on file): rows already on the board are disabled with an "Already in initiative" cue, and a campaign with none shows an explaining popup instead of an empty list.
- **Two "Save" buttons** on the NPC form once it carries a combat stat block: *Save* vs *Save & Add to Initiative* — the second appears only when the NPC has an AC and HP.
- **A monster's card stays open** after rolling — close it with **×** before the next interaction.
- **Players can't see Admin, Settlements, or enforcement controls** — that's by design (GM = localhost; or the claimed referee in a session).
- **AI says "needs_human"?** That's working as designed: the model declined or couldn't ground its answer — decide yourself, or re-ask with more context. Check Admin → AI Referee shows the endpoint up (the status line tells you).
- **Players can't connect:** same network? port allowed through the firewall? re-copy the exact printed URL (the IP can change between boots).
- **Stuck at the table?** The sidebar's **Help** button opens the in-app guide — this very document — with a per-screen "About this screen" summary and a search box.
- **Rules reference:** the **Rules** sidebar button opens the companion rules site in a new tab.
- **Lost a number across the table?** It's in the Log.

---

## 21. Dungeons — the GM dungeon ledger

**Dungeons** (GM only) is the ledger of your campaign's places under pressure — the difference between "a dungeon" and "the Sunken Crypt: three levels, a flooded chapel, the cult's vault".

- **N maps → one dungeon.** A dungeon links the indoor maps that make it up; a multi-level place links several boards. The dungeon row's map button opens a picker — clicking a map **activates and opens it** (§11), so the GM jumps straight into the level they're running.
- **Rooms with anchors.** Each room carries a name and description and can anchor to a labelled marker on one of the dungeon's linked maps (the map toolbar's marker tool places them). The indoor map popover resolves the anchor, so a room's notes surface where the party stands. An anchor whose marker or map was deleted is honestly flagged ("Anchor doesn't resolve") and kept until you change it — nothing is invented.
- **Encounters live with places.** The Encounter Builder's **Links** section (§12) names the dungeon an encounter belongs to, the room inside it, and the quests it advances — the Dungeons planner and the Quests planner reach the same fight from the other side.
- **Hex POIs point at dungeons.** Right-click a hex-map POI → **Bind…** and bind the dungeon to it (§10), so the overland map leads somewhere.
- Housekeeping is the app's usual: duplicate names are blocked live while typing, and deletes are typed-confirmed.
