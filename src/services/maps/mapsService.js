// Helper to sanitize map names to filenames (mirrors server route)
export const toKebabCase = (name) => name.toLowerCase().replace(/\.json$/i, '').replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
const sanitizeMapName = (name) => toKebabCase(name) + '.json';

// fileName minus its .json extension (mirrors server slugFromFileName). The
// server list route already carries `slug` (= slugFromFileName(fileName));
// this only back-fills the field on legacy envelopes so every row that
// carries a fileName exposes a clean slug, derived from fileName so the two
// can never drift.
const slugFromFileName = (fileName) => fileName.replace(/\.json$/i, '');

// URL segment for every map lane (delete/rename/activate/GET/PUT/description).
// NEVER emit an empty one: `/maps/` collapses onto the runtime-store wildcard
// DELETE/GET `/:campaign/:key` — a false 200 "Data deleted successfully" that
// lies about an untouched file, or a `{value:null}` phantom-blank open
// (bug-map-name-empty-kebab). Kebab first (display names reach their file via
// the server's resolveMapFileName fallback); when the name has no kebab bytes,
// carry the raw name through — the list row's fileName (e.g. a legacy '.json'
// dotfile) resolves exactly on the server lanes, so such rows stay deletable/
// renamable; a fully empty name fails loudly with the server create gate's
// message instead of mis-routing.
const mapSegment = (name) => {
  const raw = String(name ?? '');
  const segment = toKebabCase(raw) || raw.replace(/^\/+/, '');
  if (segment === '') {
    throw new Error('Map name must contain letters or numbers');
  }
  return encodeURIComponent(segment);
};

export const loadMaps = async (campaignName) => {
  try {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/maps`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to load maps');
    }
    const data = await response.json();
    return {
      ...data,
      maps: (data.maps || []).map(m =>
        typeof m.slug === 'string' || !m.fileName ? m : { ...m, slug: slugFromFileName(m.fileName) }
      ),
    };
  } catch (error) {
    console.error('Error loading maps:', error);
    throw error;
  }
};

// Story Atlas map-bind fold (visual-enhancement plan P3-01) — the GM-only
// read over the story-binding rows INSIDE the map documents (hex `pois` +
// settlement `buildings`). The ONLY Atlas input without an existing lane
// loader; everything else (the six board lanes, encounter links, session
// links, map stamps) composes from the services the Atlas already uses.
// Same fail-loud idiom as loadMaps — the one console line lives here.
export const loadMapBindings = async (campaignName) => {
  try {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/map-bindings`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to load map bindings');
    }
    return await response.json();
  } catch (error) {
    console.error('Error loading map bindings:', error);
    throw error;
  }
};

export const createMap = async (campaignName, mapName, options = {}) => {
   const url = `/api/campaigns/${encodeURIComponent(campaignName)}/maps`;
   const response = await fetch(url, {
     method: 'POST',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({ name: mapName, type: 'indoor', ...options }),
    });
   if (!response.ok) {
      // If map already exists, resolve the existing map instead of throwing
      let data;
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      if (data.error && /map.*already exists/i.test(data.error)) {
        // The encounter-spawn lane wants resolve-not-throw on a collision, but
        // UI lanes must still be able to surface it — carry the server message
        // so a kebab-collision the display-name dup-check missed is never a
        // silent fake success (bug-map-name-empty-kebab).
        return { name: mapName, fileName: sanitizeMapName(mapName), alreadyExists: true, error: data.error };
      }
      const error = new Error(data.error || 'Failed to create map');
     throw error;
     }
   const result = await response.json();
   return result;
 };	

// World-map atlas metadata (plan .opencode/plans/faerun-world-map.md): the
// published atlases + their carve presets. Read-only; the atlas terrain never
// ships to clients — only the carve lane slices it server-side.
export const loadWorldMaps = async () => {
  try {
    const response = await fetch('/api/world-maps', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to load world maps');
    }
    return response.json();
  } catch (error) {
    console.error('Error loading world maps:', error);
    throw error;
  }
};

// POST the carve lane: slice a preset or custom {q, r, rows} window out of a
// world atlas into a normal outdoor map document for this campaign.
export const carveMap = async (campaignName, body) => {
  try {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/maps/carve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Failed to carve map section');
    }
    return data;
  } catch (error) {
    console.error('Error carving map section:', error);
    throw error;
  }
};

// Re-publish the published world-map overview into this campaign (plan
// .opencode/plans/faerun-world-map.md). Sections are re-carved from the atlas;
// the overview is a COPY, so refreshing it is its own lane: the server replaces
// the geography the atlas owns and keeps whatever this campaign authored on top
// of it (view, party position, weather, description).
export const refreshWorldMap = async (campaignName) => {
  try {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/maps/world-map`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Failed to refresh the world map');
    }
    return data;
  } catch (error) {
    console.error('Error refreshing world map:', error);
    throw error;
  }
};

// Directional resize lane (plan .opencode/plans/map-resize.md): grow or shrink
// a map's board toward a diagonal corner (NE/SE/SW/NW) — the GM extends the
// world one hallway at a time instead of pre-planning the whole board. The
// server owns the transform (pure module src/services/maps/mapResize.js):
// every stored coordinate is renumbered, out-of-bounds content is pruned on
// shrink, and a hex grow generates seam-blended terrain for the new strip.
// GM-only server-side (refuseUnlessGm); the toolbar control hides itself for
// atlas-derived maps, which the server refuses regardless.
export const resizeMap = async (campaignName, mapName, { direction, amount, mode }) => {
  try {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/maps/${mapSegment(mapName)}/resize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ direction, amount, mode }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Failed to resize map');
    }
    return data;
  } catch (error) {
    console.error('Error resizing map:', error);
    throw error;
  }
};

export const deleteMap = async (campaignName, mapName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedMapName = mapSegment(mapName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/maps/${encodedMapName}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to delete map');
    }
    return await response.json();
  } catch (error) {
    console.error('Error deleting map:', error);
    throw error;
  }
};

export const renameMap = async (campaignName, oldMapName, newName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedMapName = mapSegment(oldMapName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/maps/${encodedMapName}/rename`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newName }),
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to rename map');
    }
    return await response.json();
  } catch (error) {
    console.error('Error renaming map:', error);
    throw error;
  }
};

export const activateMap = async (campaignName, mapName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedMapName = mapSegment(mapName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/maps/${encodedMapName}/activate`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to activate map');
    }
    return await response.json();
  } catch (error) {
    console.error('Error activating map:', error);
    throw error;
  }
};

// Deactivate twin of activateMap (backlog 2026-11-04 CQ): PUTs the server's
// /deactivate lane which clears memory activeMaps + '__map__' and broadcasts
// activeMap: null over SSE.
export const deactivateMap = async (campaignName, mapName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedMapName = mapSegment(mapName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/maps/${encodedMapName}/deactivate`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to deactivate map');
    }
    return await response.json();
  } catch (error) {
    console.error('Error deactivating map:', error);
    throw error;
  }
};

export const saveMapData = async (campaignName, mapName, data) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedMapName = mapSegment(mapName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/maps/${encodedMapName}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const { error } = await response.json();
      // Stamp the HTTP status so the map loaders can tell a DETERMINISTIC 4xx
      // validator refusal (fail-fast: no retry-ladder re-knocks — see
      // services/maps/mapSaveFailure.js) from a transient 5xx/network leg.
      const err = new Error(error || 'Failed to save map data');
      err.status = response.status;
      throw err;
    }
    return await response.json();
  } catch (error) {
    console.error('Error saving map data:', error);
    throw error;
  }
};

// Unload-twin of saveMapData for the pagehide flush (backlog 2026-11-24 QE:
// a hard reload/tab-close mid-stroke or inside the 1s autosave debounce
// window dropped the pending document with zero notice — witnessed DOM 15
// walls → reload → disk 12). Same PUT lane and URL builder, only
// `keepalive: true` so the request survives navigation — the exact idiom of
// releaseTvPresenceKeepalive (services/ui/soundOwner.js). Fire-and-forget:
// nothing on a leaving page awaits the response; failures (e.g. the
// keepalive 64KB body budget) log loudly, never silently.
export const saveMapDataKeepalive = (campaignName, mapName, data) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedMapName = mapSegment(mapName);
    return fetch(`/api/campaigns/${encodedCampaign}/maps/${encodedMapName}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      keepalive: true,
    }).catch(error => console.error('Error flushing map data on unload:', error));
  } catch (error) {
    console.error('Error flushing map data on unload:', error);
    return Promise.resolve();
  }
};

export const loadMapData = async (campaignName, mapName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedMapName = mapSegment(mapName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/maps/${encodedMapName}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      // Token positions feed isWithinRange aura gates and range math — never
      // allow a browser-cached document here even if a proxy downgrades the
      // server's Cache-Control: no-store (backlog 2026-11-03 CN).
      cache: 'reload',
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to load map data');
    }
    return await response.json();
  } catch (error) {
    console.error('Error loading map data:', error);
    throw error;
  }
};

// Existence probe — the honest answer to "is a map with this name already
// there?" (bug-mint-probe-expected-404-logs-console-error). The arena
// re-mint door, the hex POI linked-map probe, and the settlement building-
// link probe all ask THIS question: a 404 is the normal "not there (yet)
// anymore" answer and stays QUIET — routing it through loadMapData stamped
// a false `Error loading map data` on every fresh mint. Genuine failures
// (5xx / network) still log loudly and answer false: existence is
// unconfirmed, and the callers' "assume absent" handling is unchanged.
export const mapExists = async (campaignName, mapName) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedMapName = mapSegment(mapName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/maps/${encodedMapName}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      // Same freshness leg as loadMapData: a just-deleted map must probe as
      // absent, never as a browser-cached 200 (the server mirrors with
      // Cache-Control: no-store).
      cache: 'reload',
    });
    if (response.status === 404) return false; // expected absence — no log
    if (!response.ok) {
      console.error(`Error probing map existence (HTTP ${response.status}):`, mapName);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Error probing map existence:', error);
    return false;
  }
};

export const updateMapDescription = async (campaignName, mapName, description) => {
  try {
    const encodedCampaign = encodeURIComponent(campaignName);
    const encodedMapName = mapSegment(mapName);
    const response = await fetch(`/api/campaigns/${encodedCampaign}/maps/${encodedMapName}/description`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description }),
    });
    if (!response.ok) {
      const { error } = await response.json();
      throw new Error(error || 'Failed to update map description');
    }
    return await response.json();
  } catch (error) {
    console.error('Error updating map description:', error);
    throw error;
  }
};

export function formatMapName(name) {
    if (!name) return '';
    return name
        .replace(/\.json$/i, '')
        .split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}
