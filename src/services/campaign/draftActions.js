/**
 * Campaign-authoring plan Phase 3 — draft approve/reject for the Campaign
 * Builder panel (and any editor badge). Deliberately built ONLY from the
 * existing per-kind services: approving is a save that drops the `draft`
 * field through the NORMAL lane (so stamps, dedupe, broadcasts all apply),
 * rejecting is the normal delete. No new server endpoints, no new write
 * semantics — the server remains the single source of truth.
 *
 * uuid-array kinds (quests/factions) only have whole-array saves, so approve
 * re-reads the fresh list (minimizing the concurrent-edit window; a 409 still
 * surfaces via the services' err.conflict flag) and overwrites with just the
 * draft flag removed on the target row.
 *
 * Each successful decision ALSO writes one thin `ai_draft_approved`/
 * `ai_draft_rejected` campaign-log row (backlog 2026-11-13) so other GM tabs
 * can see where a live entity came from — see auditDraftDecision below.
 */
import { loadQuests, saveQuests, deleteQuest } from './questsService.js';
import { loadFactions, saveFactions, deleteFaction } from './factionsService.js';
import { loadNPCs, saveNPC, deleteNPC } from '../npcs/npcsService.js';
import { loadSettlements, saveSettlement, deleteSettlement, normalizeNotableNpc, normalizeService } from './settlementsService.js';
import { loadSessions, saveSession, deleteSession } from './sessionsService.js';
import { loadEncounters, loadEncounter, updateEncounter, deleteEncounter } from '../encounters/encountersService.js';
import { loadMaps, loadMapData, saveMapData, deleteMap } from '../maps/mapsService.js';
import { nameLawViolation } from '../ai/entityNameLaw.js';
import { addEntry } from '../ui/logService.js';

/** Drop the draft flag without leaving an explicit `draft: false` residue. */
const approved = (row) => Object.fromEntries(
  Object.entries(row).filter(([key]) => key !== 'draft')
);

const unwrap = (body, key) => (Array.isArray(body) ? body : body?.[key] || []);

export const DRAFT_KINDS = [
  { kind: 'factions', label: 'Factions', icon: 'fa-handshake' },
  { kind: 'settlements', label: 'Settlements', icon: 'fa-city' },
  { kind: 'npcs', label: 'NPCs', icon: 'fa-users' },
  { kind: 'quests', label: 'Quests', icon: 'fa-scroll' },
  { kind: 'encounters', label: 'Encounters', icon: 'fa-skull-crossbones' },
  { kind: 'sessions', label: 'Sessions', icon: 'fa-calendar-check' },
  { kind: 'maps', label: 'Maps', icon: 'fa-map' },
];

async function draftRows(loader, key) {
  const body = await loader();
  return unwrap(body, key).filter(row => row?.draft === true);
}

/** Per-kind draft-row fetchers — the ONE table of list lanes the review panel
 * reads (keys are exactly DRAFT_KINDS' kinds). */
const DRAFT_ROW_LOADERS = {
  factions: c => draftRows(() => loadFactions(c), 'factions'),
  settlements: c => draftRows(() => loadSettlements(c), 'settlements'),
  npcs: c => draftRows(() => loadNPCs(c), 'npcs'),
  quests: c => draftRows(() => loadQuests(c), 'quests'),
  encounters: c => draftRows(() => loadEncounters(c), 'encounters'),
  sessions: c => draftRows(() => loadSessions(c), 'sessions'),
  maps: c => draftRows(async () => (await loadMaps(c)).maps, 'maps'),
};

/**
 * AI drafts grouped for the review panel. Default: EVERY kind (a full panel
 * mount). Pass `kinds` (kind names) to fetch ONLY those lanes — an SSE
 * `<kind>-list` broadcast names its lane, so the Drafts panel refreshes just
 * that kind instead of fanning seven list GETs per write (backlog 2026-12-07
 * drafts-panel-fanout). A filtered result carries ONLY the named keys, so the
 * caller merges it into its existing groups.
 */
export async function loadDrafts(campaignName, kinds) {
  const c = campaignName;
  const selected = kinds
    ? DRAFT_KINDS.filter(({ kind }) => kinds.includes(kind))
    : DRAFT_KINDS;
  const entries = await Promise.all(
    selected.map(({ kind }) => DRAFT_ROW_LOADERS[kind](c).then(rows => [kind, rows]))
  );
  return Object.fromEntries(entries);
}

const identity = row => row.id ?? row.name ?? row.slug ?? row.fileName;

/** The kind word nameLawViolation() reasons about, per draft list kind
 *  (maps rows were authored as the designer's `mapPlan` kind). */
const KIND_WORD_OF = {
  factions: 'faction', settlements: 'settlement', npcs: 'npc', quests: 'quest',
  encounters: 'encounter', sessions: 'session', maps: 'mapPlan',
};

/**
 * Approve-time belt-and-braces (bug-designer-draft-accepts-kind-word-entity-
 * name): validateEntity now refuses kind-word/placeholder names BEFORE a
 * draft lands, but legacy drafts already on disk from before that fix must
 * not silently go LIVE on approval — approving is the last gate before any
 * player can see the row.
 */
function nameLawRefusal(kind, row) {
  const kindWord = KIND_WORD_OF[kind];
  if (!kindWord) return null; // unknown kinds fail loudly below, never silently
  const fields = kind === 'maps' ? ['name', 'displayName', 'slug'] : ['name'];
  for (const field of fields) {
    const violation = nameLawViolation(kindWord, row?.[field], field);
    if (violation) return violation;
  }
  return null;
}

/** Human-facing singular kind for the audit description (maps rows read
 *  better as "map" than the designer's "mapPlan" authoring kind). */
const AUDIT_KIND_OF = { ...KIND_WORD_OF, maps: 'map' };

/** Best available display name for a draft row across the kind shapes. */
const auditLabel = row => row?.name ?? row?.displayName ?? row?.slug
  ?? row?.fileName?.replace(/\.json$/, '') ?? row?.id ?? 'unnamed';

// -- approve-time editor-shape belt (backlog 2026-12-02 run R) ---------------

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const isBlank = (v) => v === undefined || v === null || v === '';

const quotedKeys = (keys) => keys.map(k => `"${k}"`).join(' and ');

/**
 * Per-kind editor-incompatible LIST fields, derived from the AI authoring
 * schemas (server/services/ai/authoring/entitySchemas.js) — each entry names
 * the field, the plain-English noun the refusal uses, and either:
 *  - `normalize` + `required`: bare strings converge through the SAME seam
 *    functions the settlements read/write fixes use (2026-12-02 shape rulings,
 *    bug-settlements-editor-corrupts-string-{notableNPC,services}-rows), and
 *    object items must carry the subfields the editor binds inputs to;
 *  - `stringsOnly`: the editor binds a plain-text input per entry (or renders
 *    the value as a React child), so a non-string item corrupts on round trip;
 *  - `linkLists`: the `links` object of string arrays (sessionPlannerUtils
 *    emptyLinks()) — every entry under every key must be a string.
 * Kinds with an explicit EMPTY list are honest no-ops, not skipped guesses:
 * factions/quest schemas author only flat scalar fields, and draft maps are
 * generator-produced live documents (applyMaps.js runs the real generators
 * and executes the mapPlan dressing deterministically — the model never
 * authors their nested rows), so none of them has an AI-authored list field
 * an editor could mis-render.
 */
const EDITOR_SHAPE_FIELDS = {
  factions: [],
  quests: [],
  maps: [],
  settlements: [
    { field: 'notableNPCs', noun: 'settlement tie', normalize: normalizeNotableNpc, required: ['name'] },
    { field: 'services', noun: 'settlement service', normalize: normalizeService, required: ['type'] },
    { field: 'rumors', noun: 'rumor', stringsOnly: true },
  ],
  npcs: [
    { field: 'actions', noun: 'NPC action', required: ['name', 'description'] },
    { field: 'damageResistances', noun: 'damage resistance', stringsOnly: true },
    { field: 'damageImmunities', noun: 'damage immunity', stringsOnly: true },
    { field: 'conditionImmunities', noun: 'condition immunity', stringsOnly: true },
  ],
  sessions: [
    { field: 'contingencies', noun: 'contingency', stringsOnly: true },
    { field: 'links', noun: 'session link', linkLists: true },
  ],
  encounters: [
    { field: 'selectedMonsters', noun: 'selected monster', required: ['index', 'name', 'qty'] },
  ],
};

/** One list item → canonical entry `{ value }` or a plain-English `{ error }`. */
function shapeListItem(spec, item, where) {
  if (spec.stringsOnly) {
    return typeof item === 'string'
      ? { value: item }
      : { error: `${where} is not plain text — ${spec.noun} entries must be plain strings` };
  }
  const value = typeof item === 'string' && spec.normalize ? spec.normalize(item) : item;
  if (!isPlainObject(value)) {
    return { error: `${where} is not an object — ${spec.noun} rows must be objects with ${quotedKeys(spec.required)}` };
  }
  const missing = spec.required.filter(key => isBlank(value[key]));
  if (missing.length) {
    return { error: `${where} is missing ${quotedKeys(missing)} — ${spec.noun} rows must carry ${quotedKeys(spec.required)}` };
  }
  return { value };
}

/** One list field → canonical array `{ value }` (SAME reference when nothing
 *  changed) or the first item's `{ error }`. Absent fields pass through. */
function shapeList(spec, list, path, root) {
  if (isBlank(list)) return { value: list };
  if (!Array.isArray(list)) {
    return { error: `${path} of ${root} is not a list — the editors bind an array there` };
  }
  const results = list.map((item, i) => shapeListItem(spec, item, `${path} entry ${i + 1} of ${root}`));
  const bad = results.find(res => res.error);
  if (bad) return bad;
  const values = results.map(res => res.value);
  return { value: values.every((v, i) => v === list[i]) ? list : values };
}

/** The session `links` object: every key's list must hold plain strings. */
function shapeLinks(links, path, root) {
  if (isBlank(links)) return { value: links };
  if (!isPlainObject(links)) {
    return { error: `${path} of ${root} is not an object — the session planner binds one object of lists` };
  }
  const spec = { noun: 'session link', stringsOnly: true };
  let changed = false;
  const out = {};
  for (const [key, list] of Object.entries(links)) {
    const res = shapeList(spec, list, `${path}.${key}`, root);
    if (res.error) return res;
    if (res.value !== list) changed = true;
    out[key] = res.value;
  }
  return { value: changed ? out : links };
}

/**
 * ONE producer for every editor-shape problem string (backlog 2026-12-02 run V
 * pre-flight): walks the SAME EDITOR_SHAPE_FIELDS table + shapeList/shapeLinks
 * normalizers the approve belt uses, and returns BOTH the converged row and
 * every field's first plain-English issue (field order; an issue in one field
 * never hides a later field's — the tooltip names them all). `approveReadyRow`
 * throws with problems[0], so the preview tooltip and the refusal copy can
 * never drift — they read the same array.
 */
function shapeProblems(kind, row) {
  const specs = EDITOR_SHAPE_FIELDS[kind];
  if (!specs) return { row, problems: [] }; // unknown kinds fail loudly in the switch below
  // Curly quotes around the row name (backlog 2026-12-02 run T consistency):
  // this root lands verbatim in the CampaignBuilder banner next to the batch
  // wrapper's “<name>”: segment — one quote convention per line. Field keys
  // quoted by quotedKeys() stay straight (machine-facing identifiers).
  const whereRoot = `${AUDIT_KIND_OF[kind] || kind} draft “${auditLabel(row)}”`;
  const problems = [];
  let out = row;
  for (const spec of specs) {
    const res = spec.linkLists
      ? shapeLinks(row?.[spec.field], spec.field, whereRoot)
      : shapeList(spec, row?.[spec.field], spec.field, whereRoot);
    if (res.error) {
      problems.push(res.error);
      continue;
    }
    if (res.value !== row?.[spec.field]) {
      if (out === row) out = { ...row };
      out[spec.field] = res.value;
    }
  }
  return { row: out, problems };
}

/**
 * PURE approve-time pre-flight (advisory): the plain-English shape issues the
 * approve belt would refuse this row for, before any write-attempt — empty
 * array means approvable-by-shape. Converging shapes (bare-string ties/
 * services, canonical objects) and kinds/rows that simply do not carry the
 * policed field data (encounter/map list summaries re-read the full document
 * at approve time) return [] — absence is never fabricated into a problem.
 * The Drafts list dims flagged rows with this as the tooltip; the belt stays
 * the enforcement authority.
 */
export function draftRowShapeIssues(kind, row) {
  return shapeProblems(kind, row).problems;
}

/**
 * Approve-time belt-and-braces, twin of nameLawRefusal above: whatever shape
 * the AI authored must render honestly in the kind's editor before the save
 * lane writes it LIVE. String settlement ties/services converge through the
 * very functions the editor-service seams use (never a divergent shape); a
 * row nothing can normalize (object missing required subfields, wrong
 * container/item type) is REFUSED with a plain-English message naming the
 * field and row, so the split-shape family dies at the gate instead of
 * corrupting the editor later. A row that is already canonical comes back as
 * the SAME reference — byte-identical approvals are unchanged.
 */
function approveReadyRow(kind, row) {
  const { row: ready, problems } = shapeProblems(kind, row);
  if (problems.length > 0) {
    throw new Error(`Not approved — ${problems[0]}. Reject this draft and regenerate it with the AI designer instead.`);
  }
  return ready;
}

/**
 * Thin campaign-log audit row for an approve/reject decision (backlog
 * 2026-11-13: approvals used to ride the plain CRUD save lane with zero
 * trace, so another GM tab could not see that a live entity came from a
 * draft approval). Rides the same POST /log lane as the `adventure_regenerated`
 * and `ai_director_applied` audit siblings — log/audit data ONLY: the save/
 * delete lanes stay untouched and nothing re-POSTs through the change-data
 * store. Fires only AFTER the lane succeeded; a log-write failure never
 * masks or reverses the decision the GM already made.
 */
async function auditDraftDecision(campaignName, action, kind, row) {
  const isApprove = action === 'approve';
  const verb = isApprove ? 'Approved' : 'Rejected';
  try {
    await addEntry(campaignName, {
      type: `ai_draft_${isApprove ? 'approved' : 'rejected'}`,
      characterName: 'AI draft review',
      description: `${verb} AI draft: ${AUDIT_KIND_OF[kind] || kind} "${auditLabel(row)}"`,
    });
  } catch (err) {
    console.error(`[draftActions] ai_draft_${isApprove ? 'approved' : 'rejected'} audit row failed:`, err);
  }
}

/** Approve one draft row through its kind's normal save lane, then audit. */
export async function approveDraft(campaignName, kind, row) {
  await approveViaNormalLane(campaignName, kind, row);
  await auditDraftDecision(campaignName, 'approve', kind, row);
}

async function approveViaNormalLane(campaignName, kind, row) {
  const c = campaignName;
  const violation = nameLawRefusal(kind, row);
  if (violation) {
    throw new Error(`Not approved — ${violation}. Reject this draft and regenerate it with the AI designer instead.`);
  }
  switch (kind) {
    case 'quests': {
      const all = await loadQuests(c);
      await saveQuests(c, all.map(q => (q.id === row.id ? approveReadyRow(kind, approved(q)) : q)));
      return;
    }
    case 'factions': {
      const all = unwrap(await loadFactions(c), 'factions');
      await saveFactions(c, all.map(f => (f.id === row.id ? approveReadyRow(kind, approved(f)) : f)));
      return;
    }
    case 'npcs':
      await saveNPC(c, approveReadyRow(kind, approved(row)), row.name);
      return;
    case 'settlements':
      await saveSettlement(c, approveReadyRow(kind, approved(row)), row.name);
      return;
    case 'sessions':
      await saveSession(c, approveReadyRow(kind, approved(row)), row.name);
      return;
    case 'encounters': {
      // Re-read the full document (the list lane only carries a summary).
      const fresh = await loadEncounter(c, row.name);
      await updateEncounter(c, row.name, approveReadyRow(kind, approved(fresh)));
      return;
    }
    case 'maps': {
      const slug = row.slug || row.fileName?.replace(/\.json$/, '') || row.name;
      const fresh = await loadMapData(c, slug);
      await saveMapData(c, slug, approveReadyRow(kind, approved(fresh)));
      return;
    }
    default:
      throw new Error(`Unknown draft kind: ${kind}`);
  }
}

/** Reject (delete) one draft row through its kind's normal delete lane, then audit. */
export async function rejectDraft(campaignName, kind, row) {
  const result = await rejectViaNormalLane(campaignName, kind, row);
  await auditDraftDecision(campaignName, 'reject', kind, row);
  return result;
}

async function rejectViaNormalLane(campaignName, kind, row) {
  const c = campaignName;
  switch (kind) {
    case 'quests': return deleteQuest(c, row.id);
    case 'factions': return deleteFaction(c, row.id);
    case 'npcs': return deleteNPC(c, row.name);
    case 'settlements': return deleteSettlement(c, row.name);
    case 'sessions': return deleteSession(c, row.name);
    case 'encounters': return deleteEncounter(c, row.name);
    case 'maps': return deleteMap(c, row.slug || row.fileName?.replace(/\.json$/, '') || row.name);
    default: throw new Error(`Unknown draft kind: ${kind}`);
  }
}

export { identity as draftRowIdentity };
