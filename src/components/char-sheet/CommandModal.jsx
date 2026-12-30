import React, { useState } from 'react';
import { triggerCommand } from '../../services/rules/features/commandService.js';
import './CommandModal.css';

const COMMAND_OPTIONS = [
    { value: 'Approach', label: 'Approach', description: 'Target moves toward you by the shortest route, ending turn within 5 ft' },
    { value: 'Drop', label: 'Drop', description: 'Target drops held items and ends turn' },
    { value: 'Flee', label: 'Flee', description: 'Target spends turn moving away from you by fastest means' },
    { value: 'Grovel', label: 'Grovel', description: 'Target falls prone and ends turn' },
    { value: 'Halt', label: 'Halt', description: 'Target doesn\'t move or take actions on its next turn' },
];

function CommandModal({ spell, metaCtx, playerStats, campaignName, mapName, setPopupHtml, onClose }) {
    const [selectedCommand, setSelectedCommand] = useState('Approach');
    const [casting, setCasting] = useState(false);

    const handleCast = async () => {
        if (casting) return;
        setCasting(true);

        try {
            const result = await triggerCommand({
                spell,
                commandChoice: selectedCommand,
                metaCtx,
                playerStats,
                campaignName,
                mapName,
            });

            // CLA-389 (the Telekinetic-Movement sibling idiom,
            // CharActionModals.SecondaryModals.jsx): a popup-type handler
            // result must REACH the sheet popup — never be discarded. The
            // handler's no-target face ("No target selected. Command has no
            // effect.", reachable when the armed target is cleared between
            // modal open and confirm) was thrown away here, leaving the cast
            // silent (bug-command-no-target-silent-slot-consumption).
            if (result?.type === 'popup') {
                setPopupHtml(result.payload);
                onClose();
            }
        } catch (e) {
            console.error('[CommandModal] Error casting Command:', e);
            onClose();
        } finally {
            setCasting(false);
        }
    };

    return (
        <div className="command-overlay">
            <div className="command-modal">
                <h3>
                    <i className="fa-solid fa-volume-high"></i> Command
                </h3>
                <p className="command-description">
                    Choose a one-word command for the target to follow on its next turn.
                    The target must succeed on a WIS save (DC {metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || '—'}) or follow the command.
                </p>

                <div className="command-options">
                    {COMMAND_OPTIONS.map((option) => (
                        <label
                            key={option.value}
                            className={`command-option ${selectedCommand === option.value ? 'selected' : ''}`}
                        >
                            <input
                                type="radio"
                                name="commandChoice"
                                value={option.value}
                                checked={selectedCommand === option.value}
                                onChange={() => setSelectedCommand(option.value)}
                            />
                            <div className="command-option-content">
                                <span className="command-option-label">{option.label}</span>
                                <span className="command-option-description">{option.description}</span>
                            </div>
                        </label>
                    ))}
                </div>

                <div className="command-actions">
                    <button
                        className="char-btn ct-btn ct-btn-primary"
                        onClick={handleCast}
                        disabled={casting}
                    >
                        <i className="fa-solid fa-hands"></i>
                        {casting ? 'Casting...' : 'Cast Spell'}
                    </button>
                    <button
                        className="char-btn ct-btn"
                        onClick={onClose}
                        disabled={casting}
                    >
                        <i className="fa-solid fa-times"></i> Cancel
                    </button>
                </div>
            </div>
        </div>
    );
}

export default CommandModal;
