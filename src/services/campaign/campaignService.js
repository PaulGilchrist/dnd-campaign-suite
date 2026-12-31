export const getCharacterFolders = async () => {
  try {
    const response = await fetch('/api/campaigns');
    if (!response.ok) {
      throw new Error('Failed to fetch character folders');
    }
    
    const data = await response.json();
    return data.folders || [];
  } catch (error) {
    // Log once and RETHROW (2026-11-02 BG retry-affordance fix): swallowing
    // to [] made a transient API outage indistinguishable from a genuinely
    // empty campaigns dir, dead-ending selection at "No campaigns found".
    // Healthy-but-malformed bodies still resolve to [] via `data.folders || []`.
    console.error('Error fetching character folders:', error);
    throw error;
  }
};

export const getCharacterFiles = async (campaign) => {
  try {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaign)}`);
    if (!response.ok) {
      throw new Error('Failed to fetch character files');
    }
    
    const data = await response.json();
    return data.files || [];
  } catch (error) {
    // Log once and RETHROW (2026-12-17 fixpass#430, mirroring the
    // 2026-11-02 getCharacterFolders fix): swallowing to [] made an API
    // outage indistinguishable from a character-less campaign — the select
    // lane then handed an empty roster to the app instead of its
    // "Failed to load campaign" error screen. Healthy-but-malformed bodies
    // still resolve to [] via `data.files || []`.
    console.error('Error fetching character files:', error);
    throw error;
  }
};

// P2-05: the select screen's card meta (last-played hook + party summary),
// folded server-side into the SAME list endpoint the folders/types calls ride.
// A third GET of a local list is the honest price of keeping the existing
// per-concern accessors unmutated (no hidden module state); the select screen
// fires all three in parallel. Failures resolve to {} — the cards simply show
// no meta row (a summary outage must never block selecting a campaign).
export const getCampaignSummaries = async () => {
  try {
    const response = await fetch('/api/campaigns');
    if (!response.ok) return {};
    const data = await response.json();
    return data.summaries || {};
  } catch (error) {
    console.error('Error fetching campaign summaries:', error);
    return {};
  }
};

export const loadCharacters = async (campaign, characterFiles) => {
  const encodedCampaign = encodeURIComponent(campaign);
  const urls = characterFiles.map(file => `/api/campaigns/${encodedCampaign}/${encodeURIComponent(file)}`);
  const promises = urls.map(url => fetch(url).then(response => {
    if (!response.ok) {
      throw new Error(`Failed to load character: ${response.statusText}`);
    }
    return response.json();
  }));
  
  try {
    const data = await Promise.all(promises);
    return data;
  } catch (error) {
    // Log once and RETHROW (2026-12-17 fixpass#430, same precedent): one
    // failed fetch used to resolve the WHOLE batch to [] — an outage (or a
    // single corrupt file) masqueraded as "no characters", handing the app
    // an empty roster instead of its error screen. A genuinely empty
    // campaign still resolves to [] via the no-fetch empty-file-list path.
    console.error('Error loading characters:', error);
    throw error;
  }
};

export const deleteCharacter = async (campaignName, fileName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedFileName = encodeURIComponent(fileName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/${encodedFileName}`, { method: 'DELETE' });
    if (!response.ok) {
      let serverError;
      try {
        const body = await response.json();
        serverError = body?.error;
      } catch {
        // Error response carried no JSON body — fall back to statusText.
      }
      throw new Error(serverError || `Failed to delete character: ${response.statusText}`);
    }
  } catch (error) {
    console.error('Error deleting character:', error);
    throw error;
  }
};

export const createCharacter = async (campaignName, characterData) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignName, character: characterData }),
    });
    if (!response.ok) {
      let serverError;
      try {
        const body = await response.json();
        serverError = body?.error;
      } catch {
        // Error response carried no JSON body — fall back to statusText.
      }
      throw new Error(serverError || `Failed to create character: ${response.statusText}`);
    }
    return response.json();
  } catch (error) {
    console.error('Error creating character:', error);
    throw error;
  }
};

export const updateCharacter = async (campaignName, fileName, characterData, originalFileName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedFileName = encodeURIComponent(fileName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/${encodedFileName}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      // characterData carries the load-time `updatedAt` echo the server
      // guard re-validates (campaigns-character.js PUT) — the caller seeds
      // it from the character it loaded, never invents one.
      body: JSON.stringify({ ...characterData, originalFileName }),
    });
    if (!response.ok) {
      let serverError;
      let conflict = false;
      try {
        const body = await response.json();
        serverError = body?.error;
        // Server 409 concurrent-edit conflicts carry { conflict: true } —
        // the wizard's conflict face keys its "Reload list" recovery off
        // this flag (npcsService family pattern).
        conflict = body?.conflict === true;
      } catch {
        // Error response carried no JSON body — fall back to statusText.
      }
      const error = new Error(serverError || `Failed to update character: ${response.statusText}`);
      error.conflict = conflict;
      throw error;
    }
    return response.json();
  } catch (error) {
    // A handled 409 concurrent-edit conflict (error.conflict — the server's
    // sanctioned discriminator) is a benign rejected edit: the wizard's
    // conflict banner + "Reload list" affordance already tell the user, so
    // keep it off the red ERROR channel. This service line is the ONE console
    // line per failed save leg (npcsService/useEntityManagement census law);
    // genuine failures still log at error.
    if (error.conflict) {
      console.warn('Concurrent-edit conflict saving character:', error.message);
    } else {
      console.error('Error updating character:', error);
    }
    throw error;
  }
};
