// Sleep "Shake Awake" lane (#1957–#1959) — thin config wrapper over the
// shared wake-on-damage shake factory. Public exports (handle, handleConfirm)
// and file path are unchanged for automation/index.js (sleep_shake
// registration imports handle only; handleConfirm stays exported per the
// #1957 confirm lane — LIVE since the Q5-C door 2026-11-29: CharActions
// 'Shake Awake' row → executeHandler('sleep_shake') → SleepShakeModal, which
// direct-imports handleConfirm after sleepService.wakeSleepTarget strips the
// sleep_staged te); every per-spell literal the twin split required now lives
// in this config.
import { createWakeOnDamageShake } from './wakeOnDamageShake.js';

// G12a (owner discretion, ledger 2026-11-30): the ability-name literal is
// UNIFIED to 'Shake Awake' — the name the CharActions row, the modal header,
// the error face, and the shake_awake_refused row all already use (the former
// 'Shake Asleep' log literal was the documented wakeOnDamageShake.js:178
// divergence, closed here). Per-lane config: the hypnotic twin keeps its own
// 'Shake Out Stupor' default untouched.
const { handle, handleConfirm } = createWakeOnDamageShake({
    defaultFeatureName: 'Shake Awake',
    modalName: 'sleepShake',
    awakenConditions: ['incapacitated', 'unconscious'],
    removalConditions: ['incapacitated', 'unconscious'],
    conditionReason: 'Shake Awake (Sleep spell)',
    logTag: '[sleepShake]',
    slumberPhrase: 'magical slumber',
    spellName: 'Sleep',
});

export { handle, handleConfirm };
