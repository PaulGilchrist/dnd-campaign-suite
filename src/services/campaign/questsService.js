/**
 * Quests service — CRUD operations for campaign quest data.
 * Data is stored in: public/campaigns/:campaign/data/quests.json
 */

/**
 * Load all quests for a campaign.
 * @param {string} campaignName
 * @returns {Promise<{ quests: Array }>}
 */
export async function loadQuests(campaignName) {
  const url = `/api/campaigns/${encodeURIComponent(campaignName)}/quests`;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to load quests');
    }
    const data = await response.json();
    return data.quests || [];
  } catch (error) {
    console.error('Error loading quests:', error);
    throw error;
  }
}

/**
 * Save all quests for a campaign (full array overwrite).
 * @param {string} campaignName
 * @param {Array} quests
 * @returns {Promise<void>}
 */
export async function saveQuests(campaignName, quests) {
  const url = `/api/campaigns/${encodeURIComponent(campaignName)}/quests`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quests })
    });
    if (!response.ok) {
      const body = await response.json();
      const err = new Error(body.error || 'Failed to save quests');
      // Server 409 concurrent-edit conflicts carry { conflict: true } — the
      // editor banner keys its one-click "Reload list" recovery off this flag.
      err.conflict = body.conflict === true;
      throw err;
    }
  } catch (error) {
    // A handled 409 concurrent-edit conflict (error.conflict — the server's
    // sanctioned discriminator) is a benign rejected edit: the editor banner +
    // "Reload list" affordance already tell the user, so keep it off the red
    // ERROR channel. Genuine failures (network, 4xx/5xx) still log at error.
    // This service line is the ONE console line per failed quests save leg —
    // the Quests lane silences the funnel (logError:false) and the component
    // catch (improve 2026-12-05 run AS; copy must stay lane-honest).
    if (error.conflict) {
      console.warn('Concurrent-edit conflict saving quests:', error.message);
    } else {
      console.error('Error saving quests:', error);
    }
    throw error;
  }
}

/**
 * Load the player-facing quest board (server/routes/quests.js /board lane).
 * Field-whitelisted rows only — { id, name, status, description, rewards };
 * GM notes never arrive, and draft rows are already dropped server-side.
 * Read-only: the quest board must never pair this with any write.
 * @param {string} campaignName
 * @returns {Promise<Array>}
 */
export async function loadQuestBoard(campaignName) {
  const url = `/api/campaigns/${encodeURIComponent(campaignName)}/quests/board`;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to load quest board');
    }
    const data = await response.json();
    return data.quests || [];
  } catch (error) {
    console.error('Error loading quest board:', error);
    throw error;
  }
}

/**
 * Load a single quest by ID.
 * @param {string} campaignName
 * @param {string} questId
 * @returns {Promise<Object>}
 */
export async function loadQuest(campaignName, questId) {
  const url = `/api/campaigns/${encodeURIComponent(campaignName)}/quests/${encodeURIComponent(questId)}`;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to load quest');
    }
    const data = await response.json();
    return data.quest;
  } catch (error) {
    console.error('Error loading quest:', error);
    throw error;
  }
}

/**
 * Delete a quest by ID.
 * @param {string} campaignName
 * @param {string} questId
 * @returns {Promise<void>}
 */
export async function deleteQuest(campaignName, questId) {
  const url = `/api/campaigns/${encodeURIComponent(campaignName)}/quests/${encodeURIComponent(questId)}`;
  try {
    const response = await fetch(url, { method: 'DELETE' });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to delete quest');
    }
  } catch (error) {
    console.error('Error deleting quest:', error);
    throw error;
  }
}
