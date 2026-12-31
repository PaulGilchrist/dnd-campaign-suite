// Loose Threads section (visual-enhancement plan P3-02) — the GM's continuity
// digest inside the session planner: open quests, NPCs the party has not met
// yet (owner ruling: the `met` flag), faction influence drift since the most
// recent played-session snapshot (owner ruling: stamped at Mark-as-Played),
// and leftovers from the previous session (owner ruling: its unchecked custom
// checklist items + notes). PURE presentation over the digest built by
// sessionDigest.js — it never fetches and never writes; the only action is
// "add to checklist", which rides the planner's existing custom-item lane.
// A failed lane leg renders an honest retry line, never an empty list (a dead
// leg read as empty would fabricate "no open quests").

// One thread row: a name chip plus the optional "add to checklist" door.
// Drift rows pass no onAdd (influence numbers are not tasks).
function ThreadRow({ label, delta, onAdd, addTitle }) {
    return (
        <div className="sessions-threads-row">
            <span className="sessions-link-chip">
                {label}
                {delta && (
                    <span className="sessions-threads-delta">
                        {delta.from} <i className="fa-solid fa-arrow-right" aria-hidden="true" /> {delta.to}
                    </span>
                )}
            </span>
            {onAdd && (
                <button
                    type="button"
                    className="ct-btn ct-btn-sm"
                    onClick={onAdd}
                    title={addTitle}
                >
                    <i className="fa-solid fa-plus" aria-hidden="true" /> Checklist
                </button>
            )}
        </div>
    );
}

function ThreadGroup({ label, children }) {
    return (
        <div className="sessions-threads-group">
            <span className="sessions-threads-group-label">{label}</span>
            {children}
        </div>
    );
}

// Faction drift is informational — no checklist door. Renders whenever the
// factions leg loaded: rows, the no-drift note, or the honest "no baseline
// yet" note.
function DriftGroup({ drift }) {
    const hasDrift = drift.rows.length > 0;
    return (
        <ThreadGroup label="Faction drift">
            {hasDrift ? (
                drift.rows.map(row => (
                    <ThreadRow key={row.name} label={row.name} delta={row} />
                ))
            ) : drift.baselineSession ? (
                <div className="sessions-threads-note">
                    No faction influence has drifted since {drift.baselineSession}.
                </div>
            ) : (
                <div className="sessions-threads-note">
                    No drift baseline yet — marking a session as played starts tracking.
                </div>
            )}
        </ThreadGroup>
    );
}

// Leftovers from the previous session (owner ruling 2026-12-31): its
// unchecked CUSTOM checklist items (each with a carry-forward door) + its
// notes (read-only context).
function HooksGroup({ hooks, onAddToChecklist }) {
    return (
        <ThreadGroup label={`Leftovers from ${hooks.sessionName}`}>
            {hooks.unchecked.map(item => (
                <ThreadRow
                    key={item.id}
                    label={item.label}
                    onAdd={() => onAddToChecklist(item.label)}
                    addTitle="Carry this leftover into the current session's checklist"
                />
            ))}
            {hooks.notes !== '' && (
                <div className="sessions-threads-notes">{hooks.notes}</div>
            )}
        </ThreadGroup>
    );
}

// A named-list group (open quests / unseen NPCs): every row carries the
// "add to checklist" door. `addLabel` builds the checklist item text.
function NameGroup({ label, names, onAddToChecklist, addLabel, addTitle }) {
    return (
        <ThreadGroup label={label}>
            {names.map(name => (
                <ThreadRow
                    key={name}
                    label={name}
                    onAdd={() => onAddToChecklist(addLabel(name))}
                    addTitle={addTitle(name)}
                />
            ))}
        </ThreadGroup>
    );
}

function LooseThreadsSection({ threads, onAddToChecklist }) {
    if (!threads) return null;
    const { failedLegs, openQuests, unseenNpcs, factionDrift, carriedHooks } = threads;

    const hasQuests = openQuests.length > 0;
    const hasNpcs = unseenNpcs.length > 0;
    const hasDrift = factionDrift.rows.length > 0;
    const hasHooks = Boolean(carriedHooks)
        && (carriedHooks.unchecked.length > 0 || carriedHooks.notes !== '');
    const hasFailed = failedLegs.length > 0;
    const hasAnyContent = hasQuests || hasNpcs || hasDrift || hasHooks;

    return (
        <div className="sessions-threads-section">
            <h4 className="sessions-section-title">
                <i className="fa-solid fa-compass" /> Loose Threads
            </h4>

            {/* Failed legs first: the GM must be able to tell "nothing open"
                from "we could not look". */}
            {hasFailed && (
                <div className="sessions-threads-failed">
                    <i className="fa-solid fa-circle-exclamation" aria-hidden="true" />
                    {' '}{failedLegs.join(', ')} could not be loaded — reopen the planner to retry.
                </div>
            )}

            {!hasAnyContent && !hasFailed && (
                <div className="sessions-threads-empty">
                    No loose threads — everything is tied up.
                </div>
            )}

            {hasQuests && (
                <NameGroup
                    label="Open quests"
                    names={openQuests}
                    onAddToChecklist={onAddToChecklist}
                    addLabel={name => `Follow up on "${name}"`}
                    addTitle={name => `Add "${name}" to this session's checklist`}
                />
            )}

            {hasNpcs && (
                <NameGroup
                    label="Unseen NPCs"
                    names={unseenNpcs}
                    onAddToChecklist={onAddToChecklist}
                    addLabel={name => `Introduce "${name}"`}
                    addTitle={name => `Plan how "${name}" enters the story — add to this session's checklist`}
                />
            )}

            {/* Faction drift is informational — no checklist door. */}
            {!failedLegs.includes('factions') && <DriftGroup drift={factionDrift} />}

            {hasHooks && <HooksGroup hooks={carriedHooks} onAddToChecklist={onAddToChecklist} />}
        </div>
    );
}

export default LooseThreadsSection;