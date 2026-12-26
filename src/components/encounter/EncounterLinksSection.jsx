// Encounter Links section (dungeons-lane plan Phase 1 + 3) — the presentational
// face of the Encounter Builder's dungeon/quest/room link controls. The
// encounter is the REFERENCING side: it names the dungeon it belongs to, the
// quests it advances, and (Phase 3) the room row inside that dungeon, so the GM
// reaches the same details from the Dungeons planner's Linked-encounters
// section and the Quests planner.
//
// Pure presentation: every value + handler rides in as a prop (the state lives
// in useEncounterLinks, hoisted out of EncounterBuilder's statement ceiling).
// The room select cascades from the selected dungeon (its rooms[] rows); a
// dungeon change clears the room. Both dropdowns read the GM-only lanes (the
// builder view is localhostOnly).
function EncounterLinksSection({
  dungeonOptions, questOptions,
  dungeonId, onDungeonChange,
  questIds, onQuestIdsChange,
  roomId, onRoomChange,
}) {
  // The selected dungeon's rooms[] (the anchor rows the room select lists).
  const selectedDungeon = dungeonOptions.find((d) => d.name === dungeonId);
  const rooms = selectedDungeon && Array.isArray(selectedDungeon.rooms) ? selectedDungeon.rooms : [];
  return (
    <div className="encounter-links-section">
      <label htmlFor="encounter-dungeon-link" className="ct-label">Dungeon</label>
      <select
        id="encounter-dungeon-link"
        className="ct-select"
        value={dungeonId}
        onChange={(e) => { onDungeonChange(e.target.value); onRoomChange(''); }}
        data-testid="encounter-dungeon-link"
      >
        <option value="">None</option>
        {dungeonOptions.map((d) => (
          <option key={d.name} value={d.name}>{d.name}</option>
        ))}
      </select>
      {rooms.length > 0 && (
        <>
          <label htmlFor="encounter-room-link" className="ct-label">Room</label>
          <select
            id="encounter-room-link"
            className="ct-select"
            value={roomId}
            onChange={(e) => onRoomChange(e.target.value)}
            data-testid="encounter-room-link"
          >
            <option value="">None</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </>
      )}
      {questOptions.length > 0 && (
        <div className="encounter-quest-links" role="group" aria-label="Linked quests">
          <span className="ct-label">Quests</span>
          {questOptions.map((q) => (
            <label key={q.id} className="encounter-quest-link-row">
              <input
                type="checkbox"
                checked={questIds.includes(q.id)}
                onChange={(e) => onQuestIdsChange(e.target.checked
                  ? [...questIds, q.id]
                  : questIds.filter((id) => id !== q.id))}
              />
              {q.name}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export default EncounterLinksSection;
