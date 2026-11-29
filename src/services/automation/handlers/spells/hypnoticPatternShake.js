// Hypnotic Pattern "Shake Out Stupor" lane (#1926) — thin config wrapper over
// the shared wake-on-damage shake factory. Exports handle() only for
// automation/index.js (hypnotic_pattern_shake registration); the factory's
// handleConfirm was never registered for this spell and was DEAD-DELETED
// here 2026-11-29. Every per-spell literal the twin split required now lives
// in this config.
import { createWakeOnDamageShake } from './wakeOnDamageShake.js';

const { handle } = createWakeOnDamageShake({
    defaultFeatureName: 'Shake Out Stupor',
    modalName: 'hypnoticPatternShake',
    awakenConditions: ['charmed', 'incapacitated'],
    removalConditions: ['charmed', 'incapacitated', 'speed_zero'],
    conditionReason: 'Shake Out Stupor (Hypnotic Pattern)',
    logTag: '[hypnoticPatternShake]',
    slumberPhrase: 'hypnotic stupor',
    spellName: 'Hypnotic Pattern',
});

export { handle };
