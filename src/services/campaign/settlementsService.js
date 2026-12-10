/**
 * CANONICAL `notableNPCs` row shape (shape ruling 2026-12-02,
 * bug-settlements-editor-corrupts-string-notableNPC-rows): the editor-backed,
 * generator-produced object `{name, role, description}`
 * (settlementGenerator.js `buildNotableNpc`). Rows the AI lane persisted BEFORE
 * that ruling carry a plain string, which the Settlements editor rendered as
 * blank name/role/description inputs and then spread into a character-indexed
 * object (`{0:'O',1:'l',…}`) on the first keystroke — silent display loss plus
 * destroyed stored text.
 *
 * One converging function, used at the seams that read rows into a face or a
 * save (the `normalizeTeRow` idiom from
 * services/combat/conditions/targetEffectsBucket.js): object rows pass through
 * UNCHANGED (same reference, never mutated), a string becomes
 * `{name: str, role: '', description: ''}` so the name survives the round trip
 * losslessly. Nothing else in the app may dual-read the two shapes.
 */
export const normalizeNotableNpc = (npc) => (
  typeof npc === 'string' ? { name: npc, role: '', description: '' } : npc
);

/** One canonical tie chip label for either stored shape. */
export const notableNpcName = (npc) => normalizeNotableNpc(npc).name;

/**
 * CANONICAL `services` row shape (owner ruling Paul 2026-12-02, twin of the
 * notableNPCs ruling above, bug-settlements-editor-corrupts-string-services-
 * rows): the editor-backed, generator-produced object
 * `{type, name, description}` (settlementGenerator.js `SERVICE_TYPES_BY_SIZE`).
 * A bare AI-authored string is a service TYPE — "blacksmith" names the KIND of
 * business, not its sign — so it converges to
 * `{type: 'blacksmith', name: '', description: ''}`, never into `name`.
 * Same one-converging-function contract as normalizeNotableNpc: object rows
 * pass through UNCHANGED (same reference), and nothing downstream dual-reads.
 */
export const normalizeService = (svc) => (
  typeof svc === 'string' ? { type: svc, name: '', description: '' } : svc
);

/** Converge one array at the row seam: an already-canonical (or absent) list
 *  comes back as the SAME reference, so the row itself can stay untouched. */
const convergeList = (list, normalize) => {
  if (!Array.isArray(list)) return list;
  const mapped = list.map(normalize);
  return mapped.every((item, i) => item === list[i]) ? list : mapped;
};

/** One canonical settlement row: converges string ties (notableNPCs AND
 *  services) into the object shapes above. Rows that need no conversion come
 *  back as the SAME reference (never mutated), mirroring normalizeTeRow's
 *  byte-faithful pass-through. */
export const normalizeSettlementRow = (row) => {
  const notableNPCs = convergeList(row?.notableNPCs, normalizeNotableNpc);
  const services = convergeList(row?.services, normalizeService);
  if (notableNPCs === row?.notableNPCs && services === row?.services) return row;
  return { ...row, notableNPCs, services };
};

/** Converges whichever list face the lane answered (bare array, or the
 *  `{ settlements }` envelope) without inventing a key the server never sent. */
const normalizeSettlementsBody = (body) => {
  if (Array.isArray(body)) return body.map(normalizeSettlementRow);
  if (!Array.isArray(body?.settlements)) return body;
  return { ...body, settlements: body.settlements.map(normalizeSettlementRow) };
};

export const saveSettlement = async (campaignName, settlement, oldName) => {
  try {
    // WRITE SEAM: the row leaves the app in the one canonical shape, so a
    // legacy string tie (or a half-edited one) can never reach disk.
    const canonical = normalizeSettlementRow(settlement);
    const name = oldName || canonical.name;
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/settlements/${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(canonical),
    });
    if (!response.ok) {
      const body = await response.json();
      const err = new Error(body.error || 'Failed to save settlement');
      // Server 409 concurrent-edit conflicts carry { conflict: true } — the
      // editor banner keys its one-click "Reload list" recovery off this flag.
      err.conflict = body.conflict === true;
      throw err;
    }
    return await response.json();
  } catch (error) {
    // A handled 409 concurrent-edit conflict (error.conflict — the server's
    // sanctioned discriminator) is a benign rejected edit: the editor banner +
    // "Reload list" affordance already tell the user, so keep it off the red
    // ERROR channel. Genuine failures (network, 4xx/5xx) still log at error.
    // This service line is the ONE console line per failed per-row settlement
    // save leg — the Settlements lane adds no component catch line (improve
    // 2026-12-05 run AV; copy must stay lane-honest).
    if (error.conflict) {
      console.warn('Concurrent-edit conflict saving settlement:', error.message);
    } else {
      console.error('Error saving settlement:', error);
    }
    throw error;
  }
};

export const loadSettlements = async (campaignName) => {
  try {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/settlements`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to load settlements');
    }
    // READ SEAM: every consumer (editor, Drafts chips, pickers) sees the one
    // canonical tie shape — no dual-reader branch downstream.
    return normalizeSettlementsBody(await response.json());
  } catch (error) {
    console.error('Error loading settlements:', error);
    throw error;
  }
};

/**
 * Load the player-facing settlement board (server/routes/settlements.js
 * /board lane — map-campaign-weave plan). Field-whitelisted rows only: the
 * public settlement fields plus the authored `playerDescription`; GM
 * `description`/`notes`/`threat` never arrive, and draft rows are dropped
 * server-side. Read-only — the map's POI popover must never pair this with
 * any write. Same lane shape as loadQuestBoard / loadFactionStandings.
 * @param {string} campaignName
 * @returns {Promise<Array>}
 */
export const loadSettlementBoard = async (campaignName) => {
  try {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/settlements/board`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to load settlement board');
    }
    const body = await response.json();
    return Array.isArray(body?.settlements) ? body.settlements : [];
  } catch (error) {
    console.error('Error loading settlement board:', error);
    throw error;
  }
};

export const saveSettlements = async (campaignName, settlements) => {
  try {
    // WRITE SEAM (whole-array lane) — same one-shape contract as the PUT leg.
    const canonical = (settlements || []).map(normalizeSettlementRow);
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settlements: canonical }),
    });
    if (!response.ok) {
      const body = await response.json();
      const err = new Error(body.error || 'Failed to save settlements');
      // Server 409 concurrent-edit conflicts carry { conflict: true } — the
      // editor banner keys its one-click "Reload list" recovery off this flag.
      err.conflict = body.conflict === true;
      throw err;
    }
    return await response.json();
  } catch (error) {
    // Flagged 409 conflicts are benign rejected edits (banner handles them) —
    // warn, never red ERROR; genuine failures still log at error.
    if (error.conflict) {
      console.warn('Concurrent-edit conflict saving settlements:', error.message);
    } else {
      console.error('Error saving settlements:', error);
    }
    throw error;
  }
};

export const loadSettlement = async (campaignName, settlementName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedName = encodeURIComponent(settlementName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/settlements/${encodedName}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to load settlement');
    }
    // READ SEAM (single row) — same one-shape contract as the list lane.
    const body = await response.json();
    return body?.settlement
      ? { ...body, settlement: normalizeSettlementRow(body.settlement) }
      : body;
  } catch (error) {
    console.error('Error loading settlement:', error);
    throw error;
  }
};

export const deleteSettlement = async (campaignName, settlementName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedName = encodeURIComponent(settlementName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/settlements/${encodedName}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to delete settlement');
    }
    return await response.json();
  } catch (error) {
    console.error('Error deleting settlement:', error);
    throw error;
  }
};
