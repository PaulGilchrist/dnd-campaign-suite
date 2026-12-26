// Dungeons lane service (dungeons-lane plan Phase 1) — the GM-only dungeon
// ledger transport. Mirrors settlementsService.js MINUS the tie-row normalizers
// (dungeon rows carry no notableNPCs/services sub-shapes) and MINUS the board
// lane (owner ruling 2026-12-26: dungeons are GM-only, no player-facing read).
//
// Row identity is `name` (idField 'name', the settlements precedent). Every
// failed leg logs ONE lane-honest service line here; the Dungeons planner adds
// no duplicate component catch line (the planner delete-lane console-
// convergence family, fixpass#75).
export const saveDungeon = async (campaignName, dungeon, oldName) => {
  try {
    const name = oldName || dungeon.name;
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/dungeons/${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dungeon),
    });
    if (!response.ok) {
      const body = await response.json();
      const err = new Error(body.error || 'Failed to save dungeon');
      // Server 409 concurrent-edit conflicts carry { conflict: true } — the
      // editor banner keys its one-click "Reload list" recovery off this flag.
      err.conflict = body.conflict === true;
      throw err;
    }
    return await response.json();
  } catch (error) {
    // A handled 409 concurrent-edit conflict is a benign rejected edit: the
    // editor banner + "Reload list" affordance already tell the user, so keep
    // it off the red ERROR channel. Genuine failures still log at error.
    if (error.conflict) {
      console.warn('Concurrent-edit conflict saving dungeon:', error.message);
    } else {
      console.error('Error saving dungeon:', error);
    }
    throw error;
  }
};

export const loadDungeons = async (campaignName) => {
  try {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/dungeons`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to load dungeons');
    }
    return await response.json();
  } catch (error) {
    console.error('Error loading dungeons:', error);
    throw error;
  }
};

export const deleteDungeon = async (campaignName, dungeonName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedName = encodeURIComponent(dungeonName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/dungeons/${encodedName}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to delete dungeon');
    }
    return await response.json();
  } catch (error) {
    console.error('Error deleting dungeon:', error);
    throw error;
  }
};
