
import { tokenStackTransform } from '../../services/maps/tokenStackOffsets.js';
import { isTokenOwnedHere } from '../../services/maps/tokenOwnership.js';
import { deconflictTokenLabels } from '../../services/maps/labelDeconflict.js';
import { getAltitudeFt } from '../../services/maps/tokenAltitude.js';
import { TOOL_SELECT } from '../../config/mapConfig';
import { useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import {
    TOKEN_COSMETICS_KEY,
    getTokenRingClass,
    normalizeTokenCosmetics,
} from '../../config/tokenCosmetics.js';
import { classRingClass } from '../../config/tokenClassRings.js';

const RADIUS = 20;

// Select-tool exclusion cue (backlog RH 2026-11-24): the marquee lane
// (useSelectMove.js) selects WALL CELLS + placedItems only — players live in
// players[] and are deliberately never group-selectable (documented lane
// split, useSelectMove.test.js header). While Select is armed the tokens wore
// NO chrome explaining the exclusion, so a box over a mixed selection looked
// like it silently dropped them. Cause-naming copy; the marquee law itself is
// unchanged — this is spectacle only, zero writes, pointer-events: none.
const NOT_GROUP_SELECTABLE_TITLE =
    'Player tokens aren\u2019t group-selectable \u2014 drag them individually';

// Ownership tint predicate (roadmap Item 6) lives in
// services/maps/tokenOwnership.js (isTokenOwnedHere) — exported there so the
// context-menu cosmetics lane shares the ONE ownership law.

// Player-token chrome (context-menu selection rect + visitor ownership ring
// + Select-tool exclusion cue) — hoisted out of the token renderer to keep it
// under the complexity ratchet; all three are inert overlays
// (pointer-events: none).
function PlayerTokenOverlays({ cx, cy, isSelected, isOwnedHere, selectArmed }) {
    return (
        <>
            {isSelected && (
                <rect
                    x={cx - RADIUS - 3}
                    y={cy - RADIUS - 3}
                    width={(RADIUS + 3) * 2}
                    height={(RADIUS + 3) * 2}
                    fill="none"
                    stroke="#FFD700"
                    strokeWidth={2}
                    rx={4}
                    strokeDasharray="4 2"
                    pointerEvents="none"
                />
            )}
            {isOwnedHere && (
                <circle
                    cx={cx}
                    cy={cy}
                    r={RADIUS + 3}
                    className="owned-token-ring"
                    pointerEvents="none"
                />
            )}
            {/* Drawn last: the armed-tool cue outranks the passive chrome. */}
            {selectArmed && (
                <circle
                    cx={cx}
                    cy={cy}
                    r={RADIUS + 4}
                    className="not-group-select-ring"
                    pointerEvents="none"
                />
            )}
        </>
    );
}

// Token <g> class list — hoisted to keep the renderer under the complexity
// ratchet (same lane as PlayerTokenOverlays). Base .creature-group bytes are
// byte-unchanged; .not-group-selectable is the armed-Select cue marker.
function tokenGroupClass({ stack, selectArmed }) {
    let cls = 'creature-group';
    if (stack) cls += ' token-buried';
    if (selectArmed) cls += ' not-group-selectable';
    return cls;
}

// Disc class list: the pre-Item-5 bytes (base + drag/selected states) first,
// plus the personal RING COLOR class from the palette (config/tokenCosmetics
// .js — CSS owns the color, never an inline style). Unset adds nothing.
function tokenDiscClass({ dragging, player, isSelected, ringClass }) {
    let cls = `creature-circle ${dragging?.playerId === player.id ? 'dragging' : ''} ${dragging?.playerId === player.id && dragging?.invalid ? 'drag-invalid' : ''} ${isSelected ? 'selected' : ''}`;
    if (ringClass) cls += ` ${ringClass}`;
    return cls;
}

function characterFor(player, characters) {
    if (!characters || !player) return null;
    return characters.find((c) => c.name === player.name) || null;
}

function getPlayerImage(player, characters, campaignName) {
    const character = characterFor(player, characters);
    if (!character) return null;
    const relativePath = character.imagePath;
    if (!relativePath) return null;
    if (relativePath.startsWith('http')) return relativePath;
    if (!campaignName) return null;
    return `campaigns/${campaignName}/${relativePath}`;
}

// One player token. Extracted per-token (Item 5) so the personalization read
// is a legal per-component hook: the cosmetics row rides the CHARACTER
// runtime bucket (tokenCosmetics — see config/tokenCosmetics.js for the full
// lane-trace rationale), subscribed read-only via useRuntimeValue exactly
// like the TokenStatusIndicators sibling lane, so an SSE echo of another
// creature's bucket never re-renders this token and an unset row renders the
// pre-Item-5 bytes untouched.
function PlayerToken({ player, characters, gridCenterX, gridCenterY, isLocalhost, dragging, handlePointerDown, selectedPlayer, setSelectedPlayer, campaignName, stack, selectArmed, localCharacterName }) {
    const cosmetics = normalizeTokenCosmetics(
        useRuntimeValue(player.name, TOKEN_COSMETICS_KEY, campaignName),
    );
    // One ring per token: a personal cosmetics ring (deliberate choice) wins;
    // otherwise the derived CLASS ring (audit item 16) so the board reads
    // class identity instead of identical discs.
    const ringClass = getTokenRingClass(cosmetics.ringColor)
        || classRingClass(characterFor(player, characters));
    const cx = gridCenterX(player.gridX);
    const cy = gridCenterY(player.gridY);
    const img = getPlayerImage(player, characters, campaignName);
    const isSelected = selectedPlayer?.id === player.id;
    const isOwnedHere = isTokenOwnedHere({ isLocalhost, localCharacterName, playerName: player.name });
    // Context-menu opener (Item 5 amendment to the visitor authoring gate,
    // bug-visitor-map-token-menu-phantom-authoring): the GM still opens the
    // full authoring menu. A VISITOR may now open it for THEIR OWN token
    // only (same isTokenOwnedHere law) — and the menu itself then renders
    // just the cosmetics section (PlayerContextMenu.jsx), because every
    // authoring row (Remove/Light) writes the map doc, a lane flushSave
    // drops and the server 403s from a non-GM origin (phantom edits are the
    // bug this gate was born from). Foreign tokens stay fully opener-less:
    // the right-click bubbles to the svg root's preventDefault — no browser
    // menu, no menu at all (honest read-only face unchanged).
    const canOpenMenu = isLocalhost || isOwnedHere;

    return (
        // Grab cursor: Map.css's `.map .creature-group` family rule owns it
        // (batch-8 inline-style sweep — the redundant inline `cursor: grab`
        // was removed; the family rule + its :active `grabbing` state win).
        <g
            onPointerDown={(e) => handlePointerDown(e, player.id)}
            className={tokenGroupClass({ stack, selectArmed })}
            transform={stack}
        >
            {/* First child = the group's accessible name/tooltip
              (SVG <title> idiom) while Select is armed. */}
            {selectArmed && <title>{NOT_GROUP_SELECTABLE_TITLE}</title>}
            <defs>
                <clipPath id={`creature-clip-${player.id}`}>
                    <circle cx={cx} cy={cy} r={RADIUS} />
                </clipPath>
            </defs>
            <circle
                cx={cx}
                cy={cy}
                r={RADIUS}
                className={tokenDiscClass({ dragging, player, isSelected, ringClass })}
                onContextMenu={canOpenMenu ? (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedPlayer(player);
                } : undefined}
            />
            <PlayerTokenOverlays
                cx={cx}
                cy={cy}
                isSelected={isSelected}
                isOwnedHere={isOwnedHere}
                selectArmed={selectArmed}
            />
            {img ? (
                <image
                    xlinkHref={img}
                    x={cx - RADIUS + 2}
                    y={cy - RADIUS + 2}
                    width={RADIUS * 2 - 4}
                    height={RADIUS * 2 - 4}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath={`url(#creature-clip-${player.id})`}
                    className="creature-image"
                />
            ) : (
                <text
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#fff"
                    fontSize="16"
                    fontWeight="bold"
                    className="creature-initial"
                >
                    {player.name.charAt(0).toUpperCase()}
                </text>
            )}
            {/* P2-01: the name label lives in its OWN component (PlayerTokenLabel,
                rendered by the container AFTER every token body) so labels paint
                ABOVE all discs — the hoisted-TokenStatusLayer occlusion law. The
                stack/offset/hide slot rides in as a prop. */}
            {/* Status chips + the uniform condition ring paint in the hoisted
                TokenStatusLayer (Map.jsx) above every token disc — RG 2026-11-19
                occlusion fix; this lane keeps no chip DOM. */}
        </g>
    );
}

// P2-01: one token's name label, hoisted above every disc by the container's
// two-pass render. Keeps its OWN cosmetics hook (the per-token reactivity law:
// an SSE echo of another bucket never re-renders this token) and renders
// NOTHING when hideLabel is set or the deconflict slot hid the label.
function PlayerTokenLabel({ player, cx, cy, campaignName, labelSlot }) {
    const cosmetics = normalizeTokenCosmetics(
        useRuntimeValue(player.name, TOKEN_COSMETICS_KEY, campaignName),
    );
    // Phase 6 flight (owner ruling 2026-12-31): an airborne token wears an
    // altitude chip ABOVE the disc — the hoisted label lane is the occlusion-
    // safe home (the chip must paint above every disc below it, the same law
    // the name label follows). The chip survives hideLabel cosmetics (it is
    // status, not a name); the name still obeys the hide law verbatim.
    const altitudeFt = getAltitudeFt(player);
    const labelHidden = cosmetics.hideLabel || !labelSlot || labelSlot.hidden;
    if (labelHidden && altitudeFt <= 0) return null;
    const chipText = `↑${altitudeFt} ft`;
    const chipWidth = chipText.length * 7 + 14;
    return (
        <>
            {altitudeFt > 0 && (
                <g className="token-altitude-chip" pointerEvents="none">
                    <title>{player.name} is airborne at {altitudeFt} ft</title>
                    <rect
                        x={cx - chipWidth / 2}
                        y={cy - RADIUS - 24}
                        width={chipWidth}
                        height={18}
                        rx={9}
                    />
                    <text x={cx} y={cy - RADIUS - 15} textAnchor="middle" dominantBaseline="central">
                        {chipText}
                    </text>
                </g>
            )}
            {!labelHidden && (
                <text
                    x={cx}
                    y={cy + RADIUS + labelSlot.dy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="18"
                    fontWeight="bold"
                    className="creature-name"
                >
                    {player.name}
                </text>
            )}
        </>
    );
}

const Players = ({ players, characters, gridCenterX, gridCenterY, isLocalhost, fog, dragging, handlePointerDown, selectedPlayer, setSelectedPlayer, campaignName, tokenOffsets, localCharacterName, tool }) => {
    // The cue gates on the toolbar tool ONLY (Ruler/Spell are separate
    // booleans that never set tool, Paint/Erase carry their own values) —
    // exactly one armed state produces the cue.
    const selectArmed = tool === TOOL_SELECT;

    // P2-01: the deterministic label-collision pass over every VISIBLE token
    // (selected/dragging first; stack/offset/hide per labelDeconflict.js).
    // hideLabel cosmetics stay a per-token read — a hidden-label token still
    // reserves its slot (documented conservative edge in the service).
    // `players` is consumed DIRECTLY (the loud-fail contract: a non-array is
    // a contract violation that throws here, as the Players suite pins).
    const visiblePlayers = players
        .filter((p) => isLocalhost || !fog?.has(`${p.gridX},${p.gridY}`));
    const labelLayout = deconflictTokenLabels(visiblePlayers.map((p) => {
        const offset = tokenOffsets?.get(p.id);
        return {
            id: p.id,
            cx: gridCenterX(p.gridX) + (offset?.dx || 0),
            cy: gridCenterY(p.gridY) + (offset?.dy || 0),
            radius: RADIUS,
            name: p.name,
            priority: (selectedPlayer?.id === p.id || dragging?.playerId === p.id) ? 1 : 0,
        };
    }));

    return (
        <>
            {/* Canonical array read (no-legacy law, fixpass#49 method): every
              indoor creation path stamps `players` (the server builders, the
              fresh-map lane), the write seam refuses any non-array shape (the
              erasure guard's players arm + the create-leg container gate), and
              the SSE lane coerces null/absent to [] — the 2026-10-27-M
              stripping-PUT lane is closed server-side, so the render path
              consumes the prop directly. */}
            {visiblePlayers.map((player) => {
                // Same-cell stacking: a non-zero offset (buried token) rides a
                // transform AND the .token-buried fade class; stack tops and
                // single tokens keep no transform attribute and the plain
                // class (byte-unchanged). Map.css owns the fade value.
                const stack = tokenStackTransform(tokenOffsets, player.id);
                return (
                    <PlayerToken
                        key={player.id}
                        player={player}
                        characters={characters}
                        gridCenterX={gridCenterX}
                        gridCenterY={gridCenterY}
                        isLocalhost={isLocalhost}
                        dragging={dragging}
                        handlePointerDown={handlePointerDown}
                        selectedPlayer={selectedPlayer}
                        setSelectedPlayer={setSelectedPlayer}
                        campaignName={campaignName}
                        stack={stack}
                        selectArmed={selectArmed}
                        localCharacterName={localCharacterName}
                    />
                );
            })}
            {/* P2-01 second pass: every name label AFTER every token body, so
                stacked labels paint above the discs below them (the hoisted
                status-layer occlusion law). Coordinates carry the stack-fan
                offset exactly like the deconflict geometry. */}
            {visiblePlayers.map((player) => {
                const offset = tokenOffsets?.get(player.id);
                return (
                    <PlayerTokenLabel
                        key={`label-${player.id}`}
                        player={player}
                        cx={gridCenterX(player.gridX) + (offset?.dx || 0)}
                        cy={gridCenterY(player.gridY) + (offset?.dy || 0)}
                        campaignName={campaignName}
                        labelSlot={labelLayout.get(player.id)}
                    />
                );
            })}
        </>
    );
};

export default Players;
