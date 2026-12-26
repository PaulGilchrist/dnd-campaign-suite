// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// AI AUDIT ROWS lane (backlog 2026-10-31 ai-audit-log-raw-json) — leaf content +
// registry routing for the WHOLE ai_* audit family (family unification
// 2026-11-22: director/ruling/draft-review joined the designer/refine/world/
// authoring/dress rows — one attributed .log-ai-audit chrome everywhere).
// This lane OWNS ai_* container routing (LogEntryRendering.test.jsx defers the
// ai_* prefix here), so the registry-coverage law below fails when a new ai_*
// key reaches ENTRY_COMPONENTS without a fixture in this file.
// Payload shapes are copied from the real producers:
//   ai_designer         → server/services/ai/authoring/designer.js audit() spread
//   ai_refine           → server/services/ai/authoring/refine.js audit()
//   ai_world            → server/services/ai/index.js worldAudit()
//   ai_world_applied    → src/services/ai/applyWorldProposal.js audit()
//   ai_authoring        → server/services/ai/authoring/apply.js logSuccess()/failMidBatch()
//   ai_dress            → server/services/ai/authoring/dressMap.js audit() +
//                         src/components/maps-manager/AiDressButton.jsx apply()
//   ai_director         → server/services/ai/index.js directorAudit()
//   ai_director_applied → src/services/ai/applyDirectorIntent.js audit()
//   ai_ruling           → server/services/ai/index.js auditLog()
//   ai_ruling_applied   → src/services/ai/applyRuling.js audit()
//   ai_draft_approved/rejected → src/services/campaign/draftActions.js auditDraftDecision()
// Regression guard included: unknown types keep their GenericEntry fallback
// (LogGeneric.test.jsx owns those bytes). Filter/search behavior over ai rows
// is NOT re-pinned here — the facet mechanics live in LogFilters.test.jsx and
// the audit one-liner search fold in log-utils.test.js.
// 2026-12-12 trim: same-mechanism tests consolidated into multi-row batches
// (Log.jsx renders the authored array reversed — pinned once per lane); it.each
// labels are explicit bytes, never a re-derivation of formatEntryTypeLabel
// (that function is pinned in log-utils.test.js).

import { within } from '@testing-library/react';
import { beforeEach, describe, it, expect } from 'vitest';
import { q, setup, note, hp, narrative, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';
import { ENTRY_COMPONENTS } from './entryComponents.js';

const TS = 1700000000000; // fixed epoch — deterministic timestamps

const designer = (o = {}) => ({
  id: 'd', type: 'ai_designer', characterName: 'AI designer', attempts: 1, timestamp: TS, ...o,
});
const refine = (o = {}) => ({
  id: 'rf', type: 'ai_refine', characterName: 'AI refine', kind: 'npc',
  instruction: 'make Marta grumpier but keep her secrets', attempts: 1, timestamp: TS, ...o,
});
const authoring = (o = {}) => ({
  id: 'au', type: 'ai_authoring', characterName: 'AI designer', timestamp: TS, ...o,
});
const dress = (o = {}) => ({
  id: 'dr', type: 'ai_dress', characterName: 'AI dress', map: 'battle-arena',
  instruction: 'add a trapped chest guarding the entrance', ops: 4, attempts: 1, timestamp: TS, ...o,
});
const world = (o = {}) => ({
  id: 'w', type: 'ai_world', characterName: 'AI world keeper', attempts: 1, timestamp: TS,
  description: 'AI world keeper proposed rumor: the wards flicker',
  proposal: { kind: 'rumor', text: 'the wards flicker' }, ...o,
});
const worldApplied = (o = {}) => ({
  id: 'wa', type: 'ai_world_applied', characterName: 'AI world keeper', timestamp: TS,
  description: 'AI world keeper applied: rumor — logged.', ...o,
});

const firstLine = () => q('.log-ai-audit .log-ai-audit-text').textContent;
const allLines = () => [...document.querySelectorAll('.log-ai-audit-text')].map(el => el.textContent);

// The routing census: one fixture per ai_* registry key, with the exact
// category label formatEntryTypeLabel must render for it.
const aiAuditCases = [
  ['ai_designer', 'AI Designer', designer({ stage: 'plan', entityPlan: [{ kind: 'npc', count: 1 }] })],
  ['ai_refine', 'AI Refine', refine()],
  ['ai_world', 'AI World', world()],
  ['ai_world_applied', 'AI World Applied', worldApplied()],
  ['ai_authoring', 'AI Authoring', authoring({ scope: 'session', created: { encounters: 1 }, snapshot: 's.zip', summary: 'AI drafted 1 entity' })],
  ['ai_dress', 'AI Dress', dress({ action: 'applied', ops: 4 })],
  ['ai_director', 'AI Director', { id: 'dir', type: 'ai_director', characterName: 'Goblin', attempts: 1, timestamp: TS, intent: { intent: 'attack', actionName: 'Bite', targetName: 'Frodo' }, description: 'AI director proposed attack: Bite → Frodo' }],
  ['ai_director_applied', 'AI Director Applied', { id: 'dira', type: 'ai_director_applied', characterName: 'Goblin', timestamp: TS, description: 'AI director confirmed: attack — Bite → Frodo: target set.' }],
  ['ai_ruling', 'AI Ruling', { id: 'rul', type: 'ai_ruling', characterName: 'AasimarTest', attempts: 1, timestamp: TS, ruling: { type: 'dice', expression: '1d20+5' }, description: 'AI referee proposed dice: 1d20+5' }],
  ['ai_ruling_applied', 'AI Ruling Applied', { id: 'rula', type: 'ai_ruling_applied', characterName: 'AI referee', timestamp: TS, ruling: { type: 'dice', expression: '1d20+5' }, description: 'AI ruling applied: dice — 1d20+5 rolled [17] → 22' }],
  ['ai_draft_approved', 'AI Draft Approved', { id: 'drf-a', type: 'ai_draft_approved', characterName: 'AI draft review', timestamp: TS, description: 'Approved AI draft: npc "Zorvath"' }],
  ['ai_draft_rejected', 'AI Draft Rejected', { id: 'drf-r', type: 'ai_draft_rejected', characterName: 'AI draft review', timestamp: TS, description: 'Rejected AI draft: npc "Zorvath"' }],
];

describe('AI audit rows render labeled one-line summaries', () => {
  beforeEach(beforeEachSetup);

  // ── registry routing ──────────────────────────────────────

  it.each(aiAuditCases)('%s routes to the ai-audit row with label "%s" (never the generic fallback)', (type, label, entry) => {
    setup(Log, [entry]);
    expect(q('.log-entry.log-ai-audit')).toBeInTheDocument();
    expect(q('.log-entry.log-generic')).toBeNull();
    expect(q('.log-ai-audit .log-icon i.fa-robot')).toBeInTheDocument();
    expect(q('.log-ai-audit-type').textContent).toBe(label);
    expect(firstLine()).not.toMatch(/[{}]/);
    expect(q('.log-ai-audit .log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
  });

  // Registry-coverage law: this lane owns ai_* routing (LogEntryRendering
  // defers the prefix), so every ai_* registry key needs a fixture here — a
  // new producer type missing one would otherwise slip through unobserved.
  it('the routing census covers every ai_* registry key', () => {
    const routed = new Set(aiAuditCases.map(([type]) => type));
    const registered = new Set(Object.keys(ENTRY_COMPONENTS).filter(type => type.startsWith('ai_')));
    expect(routed).toEqual(registered);
  });

  // Backlog 2026-11-22 (two-chrome-styles): the director/ruling/draft-review
  // rows moved from log-generic to the shared ai-audit chrome. Producers stamp
  // a readable description, so formatAiAuditLine renders it VERBATIM — the
  // copy is unchanged, only the chrome unified — with the author still in
  // .log-character and the category label derived from the type key.
  it('director/ruling/draft rows render author + category + verbatim description', () => {
    setup(Log, [
      { id: 'g1', type: 'ai_director', characterName: 'Goblin', description: 'AI director proposed attack: Bite → Frodo', timestamp: TS },
      { id: 'g2', type: 'ai_director_applied', characterName: 'Goblin', description: 'AI director confirmed: attack — target set', timestamp: TS },
      { id: 'g3', type: 'ai_ruling', characterName: 'AasimarTest', description: 'AI referee proposed dice: 1d20+5', timestamp: TS },
      { id: 'g4', type: 'ai_ruling_applied', characterName: 'AI referee', description: 'AI ruling applied: dice — rolled 22', timestamp: TS },
      { id: 'g5', type: 'ai_draft_approved', characterName: 'AI draft review', description: 'Approved AI draft: npc "Zorvath"', timestamp: TS },
      { id: 'g6', type: 'ai_draft_rejected', characterName: 'AI draft review', description: 'Rejected AI draft: npc "Zorvath"', timestamp: TS },
    ]);
    const rows = document.querySelectorAll('.log-entry.log-ai-audit');
    expect(rows.length).toBe(6);
    expect(document.querySelector('.log-entry.log-generic')).toBeNull();
    // Newest-first render order matches the posted array reversed.
    const expected = [
      ['g6', 'AI draft review', 'AI Draft Rejected', 'Rejected AI draft: npc "Zorvath"'],
      ['g5', 'AI draft review', 'AI Draft Approved', 'Approved AI draft: npc "Zorvath"'],
      ['g4', 'AI referee', 'AI Ruling Applied', 'AI ruling applied: dice — rolled 22'],
      ['g3', 'AasimarTest', 'AI Ruling', 'AI referee proposed dice: 1d20+5'],
      ['g2', 'Goblin', 'AI Director Applied', 'AI director confirmed: attack — target set'],
      ['g1', 'Goblin', 'AI Director', 'AI director proposed attack: Bite → Frodo'],
    ];
    expected.forEach(([, author, category, text], i) => {
      const row = rows[i];
      expect(within(row).getByText(author)).toBeInTheDocument();
      expect(row.querySelector('.log-ai-audit-type').textContent).toBe(category);
      expect(row.querySelector('.log-ai-audit-text').textContent).toBe(text);
    });
  });

  // Mixed batch: ai rows take the audit chrome, every other type keeps its own
  // lane — the audit chrome must not bleed onto non-ai rows (and a mis-routed
  // ai row must not masquerade as generic).
  it('mixed batch: ai rows take the audit chrome; every other type keeps its own lane', () => {
    setup(Log, [
      note({ id: 'n', noteText: 'Composer note' }),
      { id: 'gm', type: 'gm-note', message: 'GM note still generic', timestamp: TS },
      hp(),
      refine(),
    ]);
    expect(document.querySelectorAll('.log-entry').length).toBe(4);
    expect(q('.log-entry.log-note')).toBeInTheDocument();
    expect(q('.log-entry.log-hp-change')).toBeInTheDocument();
    // Exactly one of each: the gm-note is the ONLY generic row, the refine the
    // ONLY ai-audit row — no bleed in either direction.
    expect(document.querySelectorAll('.log-generic').length).toBe(1);
    const aiRows = document.querySelectorAll('.log-ai-audit');
    expect(aiRows.length).toBe(1);
    expect(aiRows[0].querySelector('.log-ai-audit-text').textContent).toContain('Refine npc');
  });

  // Backlogs 2026-11-21 MMM + LLL: the whole family stamps characterName as
  // its sole author field — every producer lane's rows show their producer
  // label in .log-character, and a narrative row alongside keeps its own author.
  it('every producer family renders its stamped author in .log-character', () => {
    setup(Log, [
      designer({ stage: 'plan', entityPlan: [{ kind: 'npc', count: 1 }] }),
      refine(),
      authoring({ scope: 'bespoke', created: { npcs: 1 }, summary: 'AI drafted 1 entity' }),
      dress({ action: 'applied' }),
      world(),
      worldApplied(),
      narrative(),
    ]);
    expect(document.querySelectorAll('.log-entry').length).toBe(7);
    const rows = document.querySelectorAll('.log-ai-audit');
    expect(rows.length).toBe(6);
    // Newest-first render order: world-applied, world, dress, authoring,
    // refine, designer (the narrative row is not an audit row).
    const authors = [...rows].map(row => row.querySelector('.log-character').textContent);
    expect(authors).toEqual([
      'AI world keeper', 'AI world keeper', 'AI dress', 'AI designer', 'AI refine', 'AI designer',
    ]);
    expect(q('.log-entry.log-narrative .log-character').textContent).toBe('GM');
  });

  // ── ai_refine outcomes ────────────────────────────────────

  // The three outcome branches of describeRefine in one batch: a real proposal,
  // the attempts-0 refusal, and the server-marked echo no-op (backlog
  // echo-no-op-audit — the row must NOT overstate model productivity with
  // "proposed a replacement").
  it('refine outcomes: success proposes, attempts-0 refuses, noOp echoes honestly', () => {
    setup(Log, [
      refine({ id: 'r1' }),
      refine({ id: 'r2', attempts: 0 }),
      refine({ id: 'r3', noOp: true }),
    ]);
    const lines = allLines();
    expect(lines).toHaveLength(3);
    // All three keep kind + instruction; only the outcome phrase differs.
    lines.forEach(line => {
      expect(line).toContain('Refine npc');
      expect(line).toContain('make Marta grumpier');
    });
    expect(lines[0]).toContain('no change proposed — the model echoed the input (no-op)');
    expect(lines[0]).not.toContain('proposed a replacement');
    expect(lines[1]).toContain('refused — the proposed JSON failed validation');
    expect(lines[2]).toContain('proposed a replacement after 1 attempt');
  });

  it('refine survives missing kind/instruction without undefined text', () => {
    setup(Log, [refine({ kind: undefined, instruction: undefined })]);
    const line = firstLine();
    expect(line).toContain('Refine entity');
    expect(line).not.toContain('undefined');
    expect(line).not.toContain('[object Object]');
  });

  // ── ai_designer stages ────────────────────────────────────

  // Success shapes: the plan stage folds the entity plan (a countless row
  // degrades to the bare kind), the generate stage folds created counts +
  // restore point + the attempts verdict.
  it('designer success lines: plan folds the entity plan; generate folds created counts + restore point', () => {
    setup(Log, [
      designer({
        id: 'pl', stage: 'plan',
        entityPlan: [{ kind: 'npc', count: 1 }, { kind: 'encounter', count: 1 }, { kind: 'mapPlan', count: 1 }, { kind: 'quest' }],
      }),
      designer({
        id: 'gn', stage: 'generate', attempts: 2,
        created: { npcs: 1, encounters: 1, mapPlans: 0 },
        snapshot: 'test-campaign-2026-10-31T20-15.zip',
      }),
    ]);
    const lines = allLines();
    expect(lines[0]).toContain('Designer generate');
    expect(lines[0]).toContain('created npcs 1, encounters 1, mapPlans 0');
    expect(lines[0]).toContain('restore point test-campaign-2026-10-31T20-15.zip');
    expect(lines[0]).toContain('after 2 attempts');
    expect(lines[1]).toContain('Designer plan');
    expect(lines[1]).toContain('npc 1, encounter 1, mapPlan 1, quest');
    expect(lines[1]).toContain('after 1 attempt');
    expect(lines[1]).not.toContain('[object Object]');
  });

  // Failure shapes: a single `error` string and an `errors` array (the
  // per-entity resume stop) both fold into the readable stopped verdict.
  it('designer stopped lines: error string and errors array both fold readably', () => {
    setup(Log, [
      designer({ id: 'pf', stage: 'plan', error: 'AI_UNAVAILABLE: endpoint returned non-JSON', attempts: 0 }),
      designer({
        id: 'rs', stage: 'generate', fallback: 'per-entity resume', attempts: 0,
        created: {}, errors: ['generation stopped at mapPlan #1/1 — model output kept failing validation'],
      }),
    ]);
    const lines = allLines();
    expect(lines[0]).toContain('Designer generate');
    expect(lines[0]).toContain('per-entity resume');
    expect(lines[0]).toContain('stopped at mapPlan #1/1');
    expect(lines[0]).not.toContain('undefined');
    expect(lines[1]).toContain('Designer plan stopped');
    expect(lines[1]).toContain('AI_UNAVAILABLE');
    expect(lines[1]).toContain('gave up after retries');
  });

  // Regression (bug-designer-resume-success-says-gave-up): attempts-0
  // successes must never claim the run gave up. The resumed marker credits the
  // resume lane; a legacy un-marked success stays silent instead.
  it('designer attempts-0 successes never claim "gave up": resumed credits the resume lane, legacy stays silent', () => {
    setup(Log, [
      designer({
        id: 'lg', stage: 'generate', attempts: 0,
        created: { encounters: 1 },
        snapshot: 'test-campaign-2026-10-31T22-40-56-044.zip',
      }),
      designer({
        id: 'rz', stage: 'generate', attempts: 0, resumed: true,
        created: { factions: 0, settlements: 0, npcs: 0, quests: 0, sessions: 0, encounters: 1, maps: 0 },
        snapshot: 'test-campaign-2026-10-31T22-40-56-044.zip',
      }),
    ]);
    const lines = allLines();
    expect(lines[0]).toContain('created factions 0, settlements 0, npcs 0, quests 0, sessions 0, encounters 1, maps 0');
    expect(lines[0]).toContain('restore point test-campaign-2026-10-31T22-40-56-044.zip');
    expect(lines[0]).toContain('(via per-entity resume)');
    expect(lines[0]).not.toContain('gave up after retries');
    expect(lines[0]).not.toMatch(/attempt/);
    expect(lines[1]).toContain('created encounters 1');
    expect(lines[1]).not.toContain('gave up after retries');
    expect(lines[1]).not.toMatch(/attempt/);
  });

  // Mid-resume stops carry partial { drafted, planned } — the drafted
  // survivors must stay visible in the key line, never silently dropped.
  it('designer resume PARTIAL stop: drafted count rides the key line honestly', () => {
    setup(Log, [designer({
      stage: 'generate-resume', attempts: 0,
      errors: ['generation stopped at quest #1/1 — model output kept failing validation'],
      partial: { drafted: 1, planned: 2 },
      created: { factions: 1, maps: 0 },
      snapshot: 'test-campaign-2026-11-01T09-00.zip',
    })]);
    const line = firstLine();
    expect(line).toContain('Designer generate-resume stopped');
    expect(line).toContain('stopped at quest #1/1');
    expect(line).toContain('drafted 1 of 2 before stopping');
    expect(line).not.toContain('undefined');
    expect(line).not.toMatch(/[{}]/);
  });

  // ── ai_world lanes ────────────────────────────────────────

  it('world audit WITHOUT description (needs_human): proposal kind + text, no JSON', () => {
    setup(Log, [world({
      description: undefined, attempts: 0,
      proposal: { kind: 'needs_human', text: 'AI world keeper unavailable — the GM supplies this.' },
    })]);
    const line = firstLine();
    expect(line).toContain('World keeper proposed needs_human');
    expect(line).toContain('the GM supplies this');
    expect(line).not.toMatch(/[{}]/);
  });

  // ── ai_authoring rows (bug-log-ai-authoring-raw-json) ─────

  // failMidBatch ({error, snapshot}) and legacy no-summary rows (scope +
  // counts + restore point fold readably). Successes stamp `summary` and are
  // pinned in the verbatim-description test below.
  it('authoring lines: failMidBatch error + restore point; legacy rows fold scope + counts', () => {
    setup(Log, [
      authoring({
        id: 'af', error: 'map plan itemIndex 42 out of bounds for 20x20 grid',
        snapshot: 'test-campaign-2026-11-01T09-00-00-000.zip',
      }),
      authoring({
        id: 'ag', scope: 'bespoke',
        created: { npcs: 1, encounters: 1, maps: 0 },
        snapshot: 'test-campaign-2026-11-01T09-00.zip',
      }),
    ]);
    const lines = allLines();
    expect(lines[0]).toContain('AI authoring — scope bespoke');
    expect(lines[0]).toContain('created npcs 1, encounters 1, maps 0');
    expect(lines[0]).toContain('restore point test-campaign-2026-11-01T09-00.zip');
    expect(lines[0]).not.toMatch(/[{}]/);
    expect(lines[1]).toContain('AI authoring stopped');
    expect(lines[1]).toContain('itemIndex 42 out of bounds');
    expect(lines[1]).toContain('restore point test-campaign-2026-11-01T09-00-00-000.zip');
    expect(lines[1]).not.toMatch(/[{}]/);
  });

  // ── authored description/summary precedence ───────────────
  // Backlogs 2026-11-12 (WY) + 2026-11-13 (XA): producers stamp a human
  // description (or summary) on the row; formatAiAuditLine prefers it
  // VERBATIM over the derived describer prose — one type-agnostic mechanism,
  // pinned for every describer family in one batch (the authoring row uses
  // `summary`, the other canonical field of the precedence chain).
  it('authored description/summary renders verbatim over the derived prose', () => {
    setup(Log, [
      world({ id: 'v-w', description: 'AI world keeper proposed rumor: the wards flicker over Ironhaven' }),
      worldApplied({ id: 'v-wa', description: "AI world keeper applied: quest_draft — quest 'The Lost Relic' added directly to the ledger" }),
      authoring({ id: 'v-a', scope: 'session', created: { encounters: 1 }, snapshot: 's.zip', summary: 'AI drafted 1 entity' }),
      dress({ id: 'v-dp', description: 'AI dressed "battle-arena" with 4 ops (preview)' }),
      dress({ id: 'v-da', action: 'applied', instruction: undefined, attempts: undefined, description: 'AI dressed "battle-arena" with 4 ops (applied)' }),
      designer({ id: 'v-d', stage: 'generate', attempts: 1, created: { npcs: 3 }, snapshot: 's.zip', description: 'AI designer drafted 3 entities (restore point s.zip)' }),
    ]);
    // Newest-first render order (authored array reversed); each line is the
    // authored text byte-for-byte.
    expect(allLines()).toEqual([
      'AI designer drafted 3 entities (restore point s.zip)',
      'AI dressed "battle-arena" with 4 ops (applied)',
      'AI dressed "battle-arena" with 4 ops (preview)',
      'AI drafted 1 entity',
      "AI world keeper applied: quest_draft — quest 'The Lost Relic' added directly to the ledger",
      'AI world keeper proposed rumor: the wards flicker over Ironhaven',
    ]);
  });

  // ── ai_dress rows ─────────────────────────────────────────

  // Proposal shapes: the success folds map + instruction + op count +
  // attempts; the attempts-0 refusal admits it gave up.
  it('dress proposal lines: success folds map + instruction + ops + attempts; attempts-0 admits giving up', () => {
    setup(Log, [
      dress({ id: 'dp' }),
      dress({ id: 'dr', instruction: 'line the gallery with banners', ops: 0, attempts: 0 }),
    ]);
    const lines = allLines();
    expect(lines[0]).toContain('AI dress battle-arena');
    expect(lines[0]).toContain('line the gallery with banners');
    expect(lines[0]).toContain('gave up — the model produced no valid ops');
    expect(lines[0]).not.toMatch(/[{}]/);
    expect(lines[1]).toContain('AI dress battle-arena');
    expect(lines[1]).toContain('trapped chest');
    expect(lines[1]).toContain('proposed 4 ops after 1 attempt');
    expect(lines[1]).not.toMatch(/[{}]/);
  });

  // Applied-row shapes (client AiDressButton, pre-description): op count
  // pluralizes, singular reads "1 op", and an absent count leaves no doubled
  // separator.
  it('dress applied lines: op count pluralizes; absent count omits the separator', () => {
    setup(Log, [
      dress({ id: 'da4', action: 'applied', instruction: undefined, attempts: undefined }),
      dress({ id: 'da1', action: 'applied', ops: 1, instruction: undefined, attempts: undefined }),
      dress({ id: 'da0', action: 'applied', ops: undefined, instruction: undefined, attempts: undefined }),
    ]);
    expect(allLines()).toEqual([
      'AI dress applied to battle-arena',
      'AI dress applied to battle-arena — 1 op',
      'AI dress applied to battle-arena — 4 ops',
    ]);
  });

  // ── robustness + sanitization ─────────────────────────────

  it('unknown ai audit shape degrades to a readable key line — no JSON dump, no [object Object]', () => {
    setup(Log, [{
      id: 'x', type: 'ai_world_applied', characterName: 'AI world keeper', timestamp: TS,
      mystery: { deep: { deeper: 1 } }, tags: ['a', 'b', 'c'], note: 'ok',
    }]);
    const line = firstLine();
    expect(line).toContain('note ok');
    expect(line).toContain('tags 3 items');
    expect(line).not.toContain('[object Object]');
    expect(line).not.toContain('undefined');
    expect(line).not.toMatch(/[{}]/);
  });

  it('model-supplied markup renders as inert escaped text (plain-text sink)', () => {
    setup(Log, [refine({ instruction: '<script>alert(1)</script><img src=x onerror=alert(1)>grumpier <b>bold</b>' })]);
    const row = q('.log-ai-audit');
    expect(row.querySelector('script')).toBeNull();
    expect(row.querySelector('img')).toBeNull();
    expect(row.innerHTML).not.toMatch(/<script/);
    expect(row.innerHTML).not.toMatch(/<img/);
    expect(firstLine()).toContain('grumpier <b>bold</b>');
  });
});