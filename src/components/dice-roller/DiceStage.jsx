import { useEffect, useRef, useState } from 'react';
import { diceCues } from './diceCues.js';
import { DiceScene } from './diceScene';
import './DiceStage.css';

/**
 * Full-window transparent overlay that hosts the rolled die above page
 * content. The die stays until dismissed (click it); rolling another die
 * swaps it in place. The d100 throws a percentile pair (two d10s). The scene
 * moves the hit-box and result badge imperatively so the 60fps loop never
 * re-renders React. onResult(value) fires exactly once per roll with the
 * SETTLED value (the pair's combined total for d100) — the owner stamps the
 * campaign log from it, so the logged value is always the face shown.
 */
function DiceStage({ dieType, rollToken, onResult, onDismiss }) {
    const canvasRef = useRef(null);
    const hitRef = useRef(null);
    const badgeRef = useRef(null);
    const sceneRef = useRef(null);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);

    // The roll effect keys on [dieType, rollToken] only, so the result
    // callback rides a ref (ToolbeltSettings' saveRef idiom) — a parent
    // re-render with a fresh closure never re-fires the roll.
    const onResultRef = useRef(onResult);
    onResultRef.current = onResult;

    // A failed die-asset load leaves the error message on screen with no die to
    // click (the hit-box is never placed), so the error gets its own escape
    // hatch: a dismiss button in the message plus Escape. Scoped to the error
    // state — a successfully rolled die is still dismissed by clicking it.
    useEffect(() => {
        if (!error) return undefined;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onDismiss();
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [error, onDismiss]);

    useEffect(() => {
        const scene = new DiceScene(canvasRef.current, hitRef.current, badgeRef.current, diceCues);
        sceneRef.current = scene;
        return () => {
            scene.dispose();
            sceneRef.current = null;
        };
    }, []);

    useEffect(() => {
        const scene = sceneRef.current;
        if (!scene) {
            return undefined;
        }
        setResult(null);
        setError(null);
        scene.roll(dieType, {
            onResult: (value) => {
                setResult({ type: dieType, value });
                onResultRef.current?.(value);
            },
            onError: (err) => setError(err.message || 'Could not load the die.'),
        });
        return undefined;
    }, [dieType, rollToken]);

    return (
        <div className="dice-stage no-print" data-testid="dice-stage">
            <canvas ref={canvasRef} className="dice-canvas"></canvas>
            <button
                type="button"
                ref={hitRef}
                className="dice-hit"
                data-testid="dice-hit"
                aria-label={`Dismiss the ${dieType}`}
                title="Dismiss die"
                onClick={onDismiss}
            ></button>
            <div
                ref={badgeRef}
                className={`dice-result${result && !error ? ' shown' : ''}`}
                data-testid="dice-result-badge"
                aria-live="polite"
            >
                {result && !error ? `${result.type}: ${result.value}` : ''}
            </div>
            {error && (
                <div className="dice-stage-message" data-testid="dice-stage-error" role="alert">
                    <span>{error}</span>
                    <button
                        type="button"
                        className="dice-stage-message-close"
                        aria-label="Dismiss"
                        title="Dismiss"
                        onClick={onDismiss}
                    >
                        <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                </div>
            )}
        </div>
    );
}

export default DiceStage;