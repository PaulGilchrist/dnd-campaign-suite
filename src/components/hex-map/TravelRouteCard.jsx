import { formatTravelTime } from '../../services/campaign/travelService.js';

/**
 * One route card — the picker option (GM, mode="picker") and the committed
 * route readout (every origin, mode="committed") of the travel-route-choices
 * plan. One component, two faces: the picker card adds the corridor stats
 * (hexes, estimated hours at the party's pace) and the commit affordance;
 * the committed card is read-only (its roll buttons stay GM-gated — the GM
 * rolls knowledge hooks on behalf of the party, Phase 1 ruling).
 *
 * Danger renders as 1–5 stars (the rating's own scale); the archetype line
 * names the challenge flavor; knowledge hooks carry the plan's stable
 * testids (travel-knowledge-hook-<ability>) and three faces: locked (GM roll
 * button / visitor "Not rolled"), revealed (the revelation + any effect
 * hint), and failed (the honest roll result — a failed check stays failed,
 * one roll per hook).
 *
 * The committed face reads travel-route (change-data) — no hexes/estHours
 * live there (the hexes ARE travel-path; the panel's live trip rows carry
 * the walking numbers), so the stats row is picker-only by shape, not by
 * flag.
 *
 * The card's faces live in small hoisted components (the repo's complexity-
 * ceiling law — TravelPanel's TravelHeaderMessage pattern): the main export
 * stays a composition of them.
 */
function DangerStars({ danger }) {
    const rating = Math.max(0, Math.min(5, Number.isFinite(danger) ? danger : 0));
    return (
        <span className="travel-route-stars" title={`Danger ${rating} of 5`} aria-label={`Danger ${rating} of 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
                <i key={n} className={`fa-solid fa-star${n <= rating ? '' : ' travel-route-star-empty'}`}></i>
            ))}
        </span>
    );
}

function KnowledgeHookRow({ hook, index, isLocalhost, onRollKnowledge }) {
    const rolled = typeof hook.roll === 'number';
    const canRoll = isLocalhost && typeof onRollKnowledge === 'function';
    return (
        <div className="travel-route-hook" data-testid={`travel-knowledge-hook-${hook.ability}`}>
            <span className="travel-route-hook-head">
                <i className="fa-solid fa-book-open"></i>
                <span className="travel-route-hook-ability">{hook.ability}</span>
                <span className="travel-route-hook-dc">DC {hook.dc}</span>
            </span>
            {!rolled && (canRoll ? (
                <button
                    type="button"
                    className="travel-route-hook-roll"
                    onClick={(e) => { e.stopPropagation(); onRollKnowledge(index); }}
                    title="GM rolls on behalf of the party"
                >
                    <i className="fa-solid fa-dice-d20"></i> Roll
                </button>
            ) : (
                <span className="travel-route-hook-locked">Not rolled</span>
            ))}
            {rolled && hook.success && (
                <span className="travel-route-hook-result">
                    <span className="travel-route-hook-revelation">{hook.revelation}</span>
                    {hook.effectHint && (
                        <span className="travel-route-hook-effect">
                            <i className="fa-solid fa-circle-info"></i> {hook.effectHint}
                        </span>
                    )}
                </span>
            )}
            {rolled && !hook.success && (
                <span className="travel-route-hook-failed">
                    Rolled {hook.roll} vs DC {hook.dc} — nothing surfaces.
                </span>
            )}
        </div>
    );
}

function TravelRouteCardHead({ route, isPicker, colorIndex }) {
    return (
        <div className="travel-route-card-head">
            {isPicker && colorIndex !== null && (
                // Swatch hue mirrors ROUTE_CANDIDATE_COLORS via the
                // data-color index (CSS owns the hex values — the SVG layer
                // strokes with the JS constant; one comment-pinned mirror,
                // no inline styles).
                <span className="travel-route-swatch" data-color={colorIndex} aria-hidden="true"></span>
            )}
            <span className="travel-route-name">{route.name}</span>
            <DangerStars danger={route.danger} />
        </div>
    );
}

function TravelRouteArchetypeLine({ route }) {
    const archetype = route.archetype;
    if (!archetype) return null;
    return (
        <div className="travel-route-archetype">
            <span className="travel-route-archetype-label">{archetype.label}</span>
            {archetype.description && (
                <span className="travel-route-archetype-desc">{archetype.description}</span>
            )}
        </div>
    );
}

function TravelRouteStats({ route }) {
    if (!Array.isArray(route.hexes)) return null;
    return (
        <div className="travel-route-stats">
            <span className="travel-route-stat">
                <i className="fa-solid fa-shoe-prints"></i>
                {Math.max(0, route.hexes.length - 1)} hexes
            </span>
            {typeof route.estHours === 'number' && (
                <span className="travel-route-stat">
                    <i className="fa-solid fa-hourglass-half"></i>
                    ~{formatTravelTime(route.estHours)}
                </span>
            )}
        </div>
    );
}

export default function TravelRouteCard({
    route,
    colorIndex,
    mode,
    isLocalhost,
    onCommit,
    onRollKnowledge,
}) {
    // No parameter defaults (ESLint 9 counts them toward complexity); the
    // faces below are undefined-safe: mode !== 'picker' renders the committed
    // face, a missing colorIndex hides the swatch, and the roll/commit
    // callbacks are truthiness/typeof-guarded where they render.
    if (!route || typeof route !== 'object') return null;
    const isPicker = mode === 'picker';
    const hookCount = Array.isArray(route.knowledge) ? route.knowledge.length : 0;

    const handleCardClick = (e) => {
        if (!isPicker || !onCommit) return;
        // Nested controls keep their own action (the roll buttons stop
        // propagation AND the button guard here catches any other chrome).
        if (e.target.closest('button')) return;
        onCommit(route);
    };

    const cardClass = isPicker
        ? 'travel-route-card travel-route-card-picker'
        : 'travel-route-card travel-route-card-committed';

    return (
        <div
            className={cardClass}
            data-testid={isPicker ? `travel-route-option-${route.id}` : 'travel-route-card'}
            onClick={handleCardClick}
            title={isPicker ? 'Click to commit this route' : undefined}
        >
            <TravelRouteCardHead route={route} isPicker={isPicker} colorIndex={colorIndex} />
            <TravelRouteArchetypeLine route={route} />
            {isPicker && <TravelRouteStats route={route} />}
            {hookCount > 0 && (
                <div className="travel-route-hooks">
                    {route.knowledge.map((hook, index) => (
                        <KnowledgeHookRow
                            key={hook.id || index}
                            hook={hook}
                            index={index}
                            isLocalhost={isLocalhost}
                            onRollKnowledge={onRollKnowledge}
                        />
                    ))}
                </div>
            )}
            {isPicker && onCommit && (
                <button
                    type="button"
                    className="travel-route-commit"
                    onClick={(e) => { e.stopPropagation(); onCommit(route); }}
                >
                    <i className="fa-solid fa-route"></i> Take this route
                </button>
            )}
        </div>
    );
}