import { POI_MINOR_LABEL_ZOOM, HEX_SIZE } from '../../config/outdoorConfig';
import { hexToPixel } from '../../services/maps/hexMapUtils';
import { normalizeQuestStatus } from '../../services/campaign/questStatusDisplay';

/**
 * Quest status pins (map-campaign-weave plan §3) — small map-marker pins at
 * the POI hex of every quest anchored there, colored by the quest's status
 * so the board reads as a story map at a glance.
 *
 * Color canon: the three hexes below are the QuestStatusPill.css ink tones
 * promoted to SVG fill (active green / completed blue / failed red) — the
 * same palette the GM planner, the player quest board and the popover badges
 * use, so a pin and its badge never disagree. Completed/failed pins FADE
 * (opacity law below) rather than disappear: the map is a history surface.
 *
 * Zoom gating: pins wait for POI_MINOR_LABEL_ZOOM exactly like minor POI
 * labels (a world board's fit-zoom stays clean), EXCEPT in big-picture mode,
 * where the atlas view is the point and every anchor shows.
 *
 * Multiple quests on one POI fan out horizontally above the sprite (centered
 * on the hex), each carrying its own `quest-pin-<questId>` testid.
 */

// QuestStatusPill.css ink tones (see the color canon note above).
const PIN_STATUS_FILL = {
    active: '#34d399',
    completed: '#60a5fa',
    failed: '#f87171',
};

// History-surface fade for settled quests (plan §3).
const SETTLED_PIN_OPACITY = 0.45;

const PIN_FAN_STEP = 10;

function QuestPin({ quest, cx, cy }) {
    const status = normalizeQuestStatus(quest.status);
    const fill = PIN_STATUS_FILL[status] || PIN_STATUS_FILL.active;
    const settled = status !== 'active';
    return (
        <g
            className="quest-pin"
            data-testid={`quest-pin-${quest.id}`}
            transform={`translate(${cx} ${cy})`}
            opacity={settled ? SETTLED_PIN_OPACITY : 1}
        >
            <title>{quest.name} — {status.charAt(0).toUpperCase() + status.slice(1)}</title>
            {/* Tail + head + inner dot: a map marker readable at 9px. */}
            <path d="M-3 -6.5 L0 0 L3 -6.5 Z" fill={fill} />
            <circle cx={0} cy={-9} r={4.5} fill={fill} />
            <circle cx={0} cy={-9} r={1.6} fill="#1a1a1a" opacity={0.55} />
        </g>
    );
}

function QuestPinLayer({ questPins, zoom, bigPicture = false }) {
    if (!bigPicture && zoom < POI_MINOR_LABEL_ZOOM) return null;
    const pins = Array.isArray(questPins) ? questPins : [];
    if (pins.length === 0) return null;

    // Fan per POI: pins sharing a hex spread centered above the sprite so
    // two quests on one settlement read as two markers, not an overlap.
    const byPoi = new Map();
    for (const { quest, poi } of pins) {
        if (!byPoi.has(poi.id)) byPoi.set(poi.id, []);
        byPoi.get(poi.id).push({ quest, poi });
    }

    return (
        <g className="quest-pin-layer" pointerEvents="none">
            {[...byPoi.values()].flatMap((group) => group.map(({ quest, poi }, i) => {
                const center = hexToPixel(poi.col, poi.row, HEX_SIZE);
                const offset = (i - (group.length - 1) / 2) * PIN_FAN_STEP;
                return (
                    <QuestPin
                        // Composite key: the SAME quest bound to two POIs is two
                        // pins (live-proved 2026-12-10 — a quest.id-only key
                        // collided and React logged duplicate-key errors).
                        key={`${poi.id}:${quest.id}`}
                        quest={quest}
                        cx={center.x + offset}
                        cy={center.y - 26}
                    />
                );
            }))}
        </g>
    );
}

export default QuestPinLayer;