import { useState, useEffect } from 'react';
import SymbolTriggerModal from './SymbolTriggerModal.jsx';

/**
 * THEME 3 (owner ruling 2026-12-21 — Symbol build) — the GM trigger-surface
 * HOST (bug-symbol-trigger-modal-vanishes-player-saves-unresolvable, leg A).
 *
 * WHY THE HOST EXISTS: the initiative board re-keys every CreatureCard on
 * each per-character SSE echo (Initiative.jsx `key={`${creature.name}-${runtimeStateTick}`}`,
 * bumped by sseHandlers.js on ANY character-level change). The trigger's own
 * confirm round-trip writes the caster bucket three times over (phase flip +
 * once-per-turn latch + the save-prompt arrival key), so the echo storm
 * remounts the card MID-CONFIRM. Any modal state parked INSIDE a card — the
 * old SymbolGlyphBadges `triggerRecord` — was destroyed by that remount: the
 * whole SymbolTriggerModal unmounted (the picker's own overlay vanished), the
 * resolving stage never mounted, and the player's save prompt was left with no
 * owner. The host lives OUTSIDE the keyed card list (Initiative renders it
 * once per board), so the trigger request survives the echo storm: the caster's
 * badge dispatches SYMBOL_TRIGGER_REQUEST_EVENT, this host owns the open
 * modal, and the card remount is irrelevant to it.
 *
 * The window-event transport is the fleet idiom (save-result / save-dismissed
 * / flesh-to-stone-result all ride window CustomEvents); the request is
 * transient UI intent — never game state, zero writes, and it evaporates with
 * the view (no module-scoped residue to ghost a later mount).
 */
export const SYMBOL_TRIGGER_REQUEST_EVENT = 'symbol-trigger-request';

export default function SymbolTriggerLane({ campaignName, creatures, characters }) {
    const [request, setRequest] = useState(null);

    useEffect(() => {
        const handleRequest = (event) => {
            const detail = event.detail;
            // This campaign's requests only (a foreign-campaign or malformed
            // event never opens a lane), and a record is the payload's whole
            // point — both halves validated before the state flips.
            if (!detail || detail.campaignName !== campaignName || !detail.record) return;
            setRequest(detail);
        };
        window.addEventListener(SYMBOL_TRIGGER_REQUEST_EVENT, handleRequest);
        return () => window.removeEventListener(SYMBOL_TRIGGER_REQUEST_EVENT, handleRequest);
    }, [campaignName]);

    if (!request) return null;

    return (
        <SymbolTriggerModal
            record={request.record}
            casterName={request.casterName}
            campaignName={campaignName}
            creatures={creatures || []}
            characters={characters || []}
            onClose={() => setRequest(null)}
        />
    );
}
