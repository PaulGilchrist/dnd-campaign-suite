import { useState, useEffect } from 'react';
import AltarSVG from './AltarSVG.jsx';
import ArrowSlitWallSVG from './ArrowSlitWallSVG.jsx';
import BarrelSVG from './BarrelSVG.jsx';
import BedSVG from './BedSVG.jsx';
import BookshelfSVG from './BookshelfSVG.jsx';
import BoulderSVG from './BoulderSVG.jsx';
import BushSVG from './BushSVG.jsx';
import ChairSVG from './ChairSVG.jsx';
import ChestSVG from './ChestSVG.jsx';
import CrateSVG from './CrateSVG.jsx';
import DoorSVG from './DoorSVG.jsx';
import FirePitSVG from './FirePitSVG.jsx';
import FountainSVG from './FountainSVG.jsx';
import PillarSVG from './PillarSVG.jsx';
import SecretDoorSVG from './SecretDoorSVG.jsx';
import SkeletonSVG from './SkeletonSVG.jsx';
import StairsSVG from './StairsSVG.jsx';
import StatueSVG from './StatueSVG.jsx';
import TableSVG from './TableSVG.jsx';
import TorchSVG from './TorchSVG.jsx';
import TrapSVG from './TrapSVG.jsx';
import TreeSVG from './TreeSVG.jsx';
import WebSVG from './WebSVG.jsx';
import { itemSpriteHref } from '../../services/maps/itemSprites';
import { loadEncounters, formatEncounterName } from '../../services/encounters/encountersService.js';
import { createCharDragGhost } from './charDragGhost.js';

function ItemsPanel({ itemsPanelOpen, onClose, characters = [], players = [], mapVariant = 'indoor', campaignName, isLocalhost }) {
    // Encounters section (encounter-map-bindings Phase 3): GM-gated saved-
    // encounter chips. Loaded ON MOUNT/PANEL-OPEN (the dep-guarded effect
    // below — never per render): Map mounts this panel only while it is open,
    // so mount-load IS panel-open load. loadEncounters owns its network/HTTP
    // console line (single-layer canon); this leg only sets the honest face —
    // loading / failed / empty / list, never a silent stale section.
    const [encountersState, setEncountersState] = useState({ failed: false, encounters: [], loaded: false });

    useEffect(() => {
        if (!itemsPanelOpen || !isLocalhost || !campaignName) return undefined;
        let cancelled = false;
        setEncountersState({ failed: false, encounters: [], loaded: false });
        loadEncounters(campaignName)
            .then((data) => {
                if (cancelled) return;
                // Validate-first: a 200 with a malformed payload is a contract
                // violation — THIS layer detected it, so the loud line lives
                // here and the face stays honest.
                if (!Array.isArray(data?.encounters)) {
                    console.error('[ItemsPanel] loadEncounters returned a malformed payload — expected { encounters: [] }');
                    setEncountersState({ failed: true, encounters: [], loaded: true });
                    return;
                }
                setEncountersState({ failed: false, encounters: data.encounters, loaded: true });
            })
            .catch(() => {
                if (cancelled) return;
                setEncountersState({ failed: true, encounters: [], loaded: true });
            });
        return () => { cancelled = true; };
    }, [itemsPanelOpen, isLocalhost, campaignName]);

    const createDragGhost = (e) => {
        const visualEl = e.currentTarget.querySelector('svg, img.items-panel-thumb');
        if (!visualEl) return;

        const cloned = visualEl.cloneNode(true);
        const origW = parseInt(visualEl.getAttribute('width'), 10) || 36;
        const origH = parseInt(visualEl.getAttribute('height'), 10) || 36;
        const maxSize = 48;
        const scale = Math.min(maxSize / Math.max(origW, origH), 1);
        const ghostW = Math.round(origW * scale);
        const ghostH = Math.round(origH * scale);

        cloned.setAttribute('width', ghostW);
        cloned.setAttribute('height', ghostH);

        const ghost = document.createElement('div');
        ghost.style.position = 'absolute';
        ghost.style.top = '-9999px';
        ghost.style.left = '-9999px';
        ghost.appendChild(cloned);
        document.body.appendChild(ghost);
        e.dataTransfer.setDragImage(ghost, ghostW / 2, ghostH / 2);
        setTimeout(() => document.body.removeChild(ghost), 0);
    };

    if (!itemsPanelOpen) return null;

    // Canonical shape: players is always an array here — the prop default
    // covers the absent-key face, and every mapData seam (loader, SSE merge,
    // editor updaters) lands arrays.
    const playerNames = new Set(players.map(p => p.name));
    const missingChars = characters.filter(c => !playerNames.has(c.name));
    const isOutdoor = mapVariant === 'outdoor';

    // Palette thumbnails show the Blender sprite when its art exists, else
    // the inline SVG symbol (same registry the map itself renders through).
    const Item = ({ type, viewBox, width, children, label }) => {
        const art = itemSpriteHref(type);
        return (
            <div className="items-panel-item" draggable
                onDragStart={(e) => { e.dataTransfer.setData('text/plain', type); createDragGhost(e); }}
            >
                {art ? (
                    <img className="items-panel-thumb" src={art} width={width} height="36" alt="" aria-hidden="true" />
                ) : (
                    <svg viewBox={viewBox} width={width} height="36">{children}</svg>
                )}
                <span>{label}</span>
            </div>
        );
    };

    return (
        <div className="items-panel">
            <button className="items-panel-close" onClick={onClose}>
                <i className="fa-solid fa-times"></i>
            </button>
            <div className="items-panel-content">
                {isOutdoor ? (<>
                    <Item type="barrel" viewBox="0 0 36 36" width="36" label="Barrel"><BarrelSVG /></Item>
                    <Item type="boulder" viewBox="0 0 36 36" width="36" label="Boulder"><BoulderSVG /></Item>
                    <Item type="bush" viewBox="0 0 36 36" width="36" label="Bush"><BushSVG /></Item>
                    <Item type="crate" viewBox="0 0 36 36" width="36" label="Crate"><CrateSVG /></Item>
                    <Item type="firepit" viewBox="0 0 36 36" width="36" label="Fire Pit"><FirePitSVG /></Item>
                    <Item type="torch" viewBox="0 0 36 36" width="36" label="Torch"><TorchSVG /></Item>
                    <Item type="tree" viewBox="0 0 36 36" width="36" label="Tree"><TreeSVG /></Item>
                </>) : (<>
                    <Item type="altar" viewBox="0 0 72 36" width="72" label="Altar"><AltarSVG /></Item>
                    <Item type="arrowSlitWall" viewBox="0 0 36 36" width="36" label="Arrow Slit Wall"><ArrowSlitWallSVG /></Item>
                    <Item type="barrel" viewBox="0 0 36 36" width="36" label="Barrel"><BarrelSVG /></Item>
                    <Item type="bed" viewBox="0 0 72 36" width="72" label="Bed"><BedSVG /></Item>
                    <Item type="bookshelf" viewBox="0 0 72 36" width="72" label="Bookshelf"><BookshelfSVG /></Item>
                    <Item type="chair" viewBox="0 0 36 36" width="36" label="Chair"><ChairSVG /></Item>
                    <Item type="chest" viewBox="0 0 36 36" width="36" label="Treasure Chest"><ChestSVG /></Item>
                    <Item type="crate" viewBox="0 0 36 36" width="36" label="Crate"><CrateSVG /></Item>
                    <Item type="door" viewBox="0 0 36 36" width="36" label="Door"><DoorSVG /></Item>
                    <Item type="firepit" viewBox="0 0 36 36" width="36" label="Fire Pit"><FirePitSVG /></Item>
                    <Item type="fountain" viewBox="0 0 36 36" width="36" label="Fountain"><FountainSVG /></Item>
                    <Item type="pillar" viewBox="0 0 36 36" width="36" label="Pillar"><PillarSVG /></Item>
                    <Item type="secretDoor" viewBox="0 0 36 36" width="36" label="Secret Door"><SecretDoorSVG /></Item>
                    <Item type="skeleton" viewBox="0 0 36 36" width="36" label="Skeleton"><SkeletonSVG /></Item>
                    <Item type="stairs" viewBox="0 0 36 36" width="36" label="Stairs"><StairsSVG /></Item>
                    <Item type="statue" viewBox="0 0 36 36" width="36" label="Statue"><StatueSVG /></Item>
                    <Item type="table" viewBox="0 0 72 36" width="72" label="Table"><TableSVG /></Item>
                    <Item type="torch" viewBox="0 0 36 36" width="36" label="Torch"><TorchSVG /></Item>
                    <Item type="trap" viewBox="0 0 36 36" width="36" label="Trap"><TrapSVG /></Item>
                    <Item type="web" viewBox="0 0 36 36" width="36" label="Spider Web"><WebSVG /></Item>
                </>)}
                {/* NPC - single draggable icon */}
                <div className="items-panel-item" draggable
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', 'npc'); createDragGhost(e); }}
                >
                    <svg viewBox="0 0 36 36" width="36" height="36">
                        <circle cx="18" cy="18" r="16" fill="#c0392b" stroke="#e74c3c" strokeWidth="2" />
                        <text x="18" y="23" textAnchor="middle" fill="#fff" fontSize="16" fontWeight="bold">N</text>
                    </svg>
                    <span>NPC</span>
                </div>
            </div>

            {missingChars.length > 0 && (
                <div className="items-panel-section">
                    <div className="items-panel-section-title">Characters</div>
                    <div className="items-panel-content">
                        {missingChars.map(char => (
                            <div
                                key={char.name}
                                className="items-panel-item items-panel-char"
                                draggable
                                onDragStart={(e) => {
                                    e.dataTransfer.setData('text/plain', `character:${char.name}`);
                                    createCharDragGhost(e, char.name);
                                }}
                            >
                                <div className="items-panel-char-avatar">
                                    {char.imagePath ? (
                                        <img src={char.imagePath.startsWith('http') ? char.imagePath : (campaignName ? `campaigns/${campaignName}/${char.imagePath}` : char.imagePath)} alt={char.name} className="items-panel-char-img" />
                                    ) : (
                                        <span className="items-panel-char-initial">{char.name.charAt(0).toUpperCase()}</span>
                                    )}
                                </div>
                                <span>{char.name}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Encounters section (encounter-map-bindings Phase 3) — GM-only.
                Each saved encounter drags as `encounter:<name>` (the raw saved
                key the drop lane re-loads); the chip DISPLAYS the formatted
                title. Honest faces: loading / failed / empty / list — never a
                silent stale section. The chip icon rides the panel's drag-ghost
                idiom (createDragGhost clones the svg). */}
            {isLocalhost && campaignName && (
                <div className="items-panel-section">
                    <div className="items-panel-section-title">Encounters</div>
                    <div className="items-panel-content">
                        {encountersState.failed ? (
                            <div className="items-panel-encounter-status">Could not load saved encounters.</div>
                        ) : !encountersState.loaded ? (
                            <div className="items-panel-encounter-status">Loading encounters…</div>
                        ) : encountersState.encounters.length === 0 ? (
                            <div className="items-panel-encounter-status">No saved encounters — build one in the Encounter Builder first.</div>
                        ) : (
                            encountersState.encounters.map(encounter => (
                                <div
                                    key={encounter.name}
                                    className="items-panel-item items-panel-encounter"
                                    draggable
                                    onDragStart={(e) => {
                                        e.dataTransfer.setData('text/plain', `encounter:${encounter.name}`);
                                        createDragGhost(e);
                                    }}
                                >
                                    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                                        <circle cx="12" cy="12" r="11" fill="#6c3483" stroke="#a569bd" strokeWidth="2" />
                                        <text x="12" y="16" textAnchor="middle" fill="#fff" fontSize="13">☠</text>
                                    </svg>
                                    <span>{formatEncounterName(encounter.name)}</span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

export default ItemsPanel;
