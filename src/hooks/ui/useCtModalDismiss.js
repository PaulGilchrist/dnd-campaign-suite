// @maintained-by-ai 2026-12-05
// One shared Escape + pure-backdrop wiring for the six planner .ct-modal
// editors (Quests/Factions/Sessions/Notes/NPCs/Settlements — 2026-12-05
// planner-dismiss backlog). It composes the app-standard hooks/ui/
// useModalDismiss lane (no new mechanism: Escape goes to the host's ×-lane
// onClose, a mousedown+click fully on the overlay is the same pure alias,
// and the drag guard keeps a panel-started selection released over the
// backdrop from dismissing) and adds the planner family's stacked-dialog
// gate: the host passes the truthy values of every role="dialog" tier it
// may stack above the editor (delete-confirm, the useReloadGuard discard
// toll, mark-played, …) via `stackedDialogs`, and the modal's OWN local
// tiers (e.g. the NPC avatar viewer) via `localStacked` — while any of them
// is open the editor's lanes go inert and the dialog's own contract answers.
// `modalOpen` supports persistent hosts that render the modal inline
// (Factions): the hook's window Escape-rescue must not answer while the
// editor is unmounted (CampaignSelection persistent-host precedent).
// Mid-save is deliberately NOT gated: dismiss mirrors the live × button
// exactly, which routes through the toll and lets clearDraft answer a
// still-armed ask KEEP (Settlements run-Q law). The branch composition also
// lives HERE so every host component keeps its eslint complexity headroom.
import { useModalDismiss } from './useModalDismiss.js';

export function useCtModalDismiss(onClose, {
  panelSelector,
  modalOpen = true,
  stackedDialogs = [],
  localStacked = [],
} = {}) {
  const disabled = !modalOpen || stackedDialogs.some(Boolean) || localStacked.some(Boolean);
  return useModalDismiss(onClose, { disabled, panelSelector });
}

export default useCtModalDismiss;
