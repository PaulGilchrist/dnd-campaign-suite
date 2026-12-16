// @maintained-by-ai 2026-12-16
// SettlementTokenPanel — the GM token authoring panel (Phase 3, plan §4). The
// ItemsPanel "Characters" section's shape, slung for the settlement board:
//
//   • Characters — campaign characters NOT yet on the map (dedupe by NAME,
//     the ItemsPanel law), as draggable chips carrying the `character:<name>`
//     payload the board's drop lane parses (the same HTML5 drag-and-drop the
//     indoor board uses; the ghost is the shared createCharDragGhost);
//   • Creatures — the GM's NPC/monster chips (`npc` / `monster` payloads):
//     the drop lands a {type, name: 'NPC'} placedItems row the GM renames via
//     the token menu's MonsterNameAutocomplete (bestiary image resolves by
//     name through useNpcImageCache — the indoor lane).
//
// GM-only by mounting (SettlementMap gates the toggle); visitors never see the
// panel — player token placement stays the GM's lane (indoor precedent) while
// MOVEMENT is the all-tab law (ruling 8).
import { createCharDragGhost } from '../map/charDragGhost.js';

const charAvatarSrc = (char, campaignName) => {
    if (!char.imagePath) return null;
    return char.imagePath.startsWith('http')
        ? char.imagePath
        : (campaignName ? `campaigns/${campaignName}/${char.imagePath}` : char.imagePath);
};

function SettlementTokenPanel({ characters = [], players = [], campaignName, onClose }) {
    const playerNames = new Set(players.map((p) => p.name));
    const missingChars = characters.filter((c) => !playerNames.has(c.name));

    return (
        <div className="settlement-token-panel no-print" data-testid="settlement-token-panel">
            <button className="settlement-token-panel-close" onClick={onClose} aria-label="Close token panel">
                <i className="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
            <div className="settlement-token-panel-content">
                <div className="settlement-token-panel-section">Characters</div>
                {missingChars.map((char) => {
                    const src = charAvatarSrc(char, campaignName);
                    return (
                        <div
                            key={char.name}
                            className="settlement-token-chip"
                            draggable
                            data-testid={`settlement-char-chip-${char.name}`}
                            onDragStart={(e) => {
                                e.dataTransfer.setData('text/plain', `character:${char.name}`);
                                createCharDragGhost(e, char.name);
                            }}
                        >
                            <span className="settlement-token-chip-avatar">
                                {src
                                    ? <img src={src} alt="" aria-hidden="true" />
                                    : <span>{char.name.charAt(0).toUpperCase()}</span>}
                            </span>
                            <span className="settlement-token-chip-name">{char.name}</span>
                        </div>
                    );
                })}
                {missingChars.length === 0 && (
                    <div className="settlement-token-panel-empty">All characters are on the map.</div>
                )}
                <div className="settlement-token-panel-section">Creatures</div>
                <div
                    className="settlement-token-chip"
                    draggable
                    data-testid="settlement-npc-chip"
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', 'npc')}
                >
                    <span className="settlement-token-chip-avatar settlement-token-chip-npc">
                        <i className="fa-solid fa-user" aria-hidden="true"></i>
                    </span>
                    <span className="settlement-token-chip-name">NPC</span>
                </div>
                <div
                    className="settlement-token-chip"
                    draggable
                    data-testid="settlement-monster-chip"
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', 'monster')}
                >
                    <span className="settlement-token-chip-avatar settlement-token-chip-monster">
                        <i className="fa-solid fa-skull" aria-hidden="true"></i>
                    </span>
                    <span className="settlement-token-chip-name">Monster</span>
                </div>
            </div>
        </div>
    );
}

export default SettlementTokenPanel;
