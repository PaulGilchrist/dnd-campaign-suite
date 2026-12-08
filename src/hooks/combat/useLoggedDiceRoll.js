import { useRef, useEffect } from 'react';
import useDiceRoll from './useDiceRoll.js';
import { addEntry } from '../../services/ui/logService.js';
import { createLogAndShow } from './useLoggedDiceRollAttack.js';
import { createLogDamageAndShow } from './useLoggedDiceRollDamage.js';
import { createSaves } from './useLoggedDiceRollSaves.js';
import { setupEventListeners } from './useLoggedDiceRollEventHandlers.js';
import { useDiceRollPopup } from './DiceRollContext.js';
import { getRuntimeValue } from '../runtime/useRuntimeState.js';

export default function useLoggedDiceRoll(characterName, campaignName, options = {}) {
  const { setPopupHtml: contextSetPopupHtml, _isShared } = useDiceRollPopup();
  const { popupHtml: internalPopupHtml, setPopupHtml: internalSetPopupHtml } = useDiceRoll();
  const setPopupHtml = _isShared ? contextSetPopupHtml : internalSetPopupHtml;
  const { autoDamageRoll, characters, autoDamageSource } = options;
  // eslint-disable-next-line server-first/no-local-game-state
  const autoDamageRollRef = useRef(null);
  autoDamageRollRef.current = autoDamageRoll || null;
  // eslint-disable-next-line server-first/no-local-game-state
  const autoDamageSourceRef = useRef(autoDamageSource || null);
  autoDamageSourceRef.current = autoDamageSource || null;
  const charactersRef = useRef(characters);
  charactersRef.current = characters || [];

  const pendingSaves = getRuntimeValue('campaign', 'pendingSavePrompts') || {};

  function logEntry(entry) {
    addEntry(campaignName, entry).catch((e) => { console.error("[useLoggedDiceRoll] Error:", e); });
  }

  setupEventListeners({
    characterName, campaignName, logEntry, charactersRef,
  });

  useEffect(() => {
    const handler = (e) => {
      if (autoDamageRollRef.current && e.detail?.autoDamage) {
        if (e.detail.autoDamage.source !== autoDamageSourceRef.current) return;
        if (e.detail.hit === false) return;
        // DONE-PRESS COMMIT ATTRIBUTION (bug-thin-bucket-player-damage-silently-lost):
        // the commit is async and used to fire-and-forget — an engine refusal
        // (applyPlayerHpDamage's last-resort data-hole throw) surfaced only as an
        // anonymous unhandled rejection while the popup had already closed, i.e.
        // silently to the table. The engine choke now records a damage_refused
        // log row BEFORE throwing; this catch keeps the console line attributed
        // to the committing character instead of uncaught.
        Promise.resolve(autoDamageRollRef.current(e.detail.autoDamage, e.detail.isCrit))
          .catch((err) => {
            console.error(`[useLoggedDiceRoll] ${characterName} Done-press damage commit refused (a damage_refused log row was recorded):`, err);
          });
      }
    };
    window.addEventListener('dice-roll-done', handler);
    return () => window.removeEventListener('dice-roll-done', handler);
  }, [characterName]);

  const logAndShow = createLogAndShow({
    characterName, campaignName, characters, setPopupHtml, logEntry, autoDamageSourceRef,
  });

  const logDamageAndShow = createLogDamageAndShow({
    characterName, campaignName, characters, setPopupHtml, logEntry, pendingSaves, charactersRef,
  });

  const { quickRollPlayerSave, triggerGloriousDefenseCounterAttack } = createSaves({
    characterName, campaignName, setPopupHtml, logEntry, logAndShow, pendingSaves, charactersRef,
  });

  return {
    popupHtml: internalPopupHtml,
    setPopupHtml,
    rollAbilityCheck: (name, bonus, context) => logAndShow(name, bonus, 'check', context),
    rollSavingThrow: (name, saveBonus, context) => logAndShow(name, saveBonus, 'save', context),
    rollSkillCheck: (name, bonus, context) => logAndShow(name, bonus, 'skill', context),
    rollInitiative: (initBonus, context) => logAndShow('Initiative', initBonus, 'initiative', context),
    rollAttack: (name, hitBonus, context) => logAndShow(name, hitBonus, 'attack', context),
    rollDamage: logDamageAndShow,
    quickRollPlayerSave,
    triggerGloriousDefenseCounterAttack,
  };
}
