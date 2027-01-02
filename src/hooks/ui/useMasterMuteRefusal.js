import { useCallback } from 'react';
import { isMasterMuted } from '../../services/ui/soundMaster.js';

// The transport's honest master-mute gate (owner ask 2027-01-02): returns a
// memoized refusal predicate — TRUE + a named error toast when this device is
// muted, FALSE when sound is on. Hoisted out of SoundPlayer for its
// complexity/statement budget so the transport callbacks stay lean
// (`if (refuseIfMasterMuted()) return;`). A muted device must never arm the
// table's ambience: it holds the only frame, so arming here would put sound
// on a device the user just silenced (or none, silently).
export default function useMasterMuteRefusal(showToast) {
    return useCallback(() => {
        if (!isMasterMuted()) return false;
        showToast('Sound is muted on this device — unmute to play ambience', true);
        return true;
    }, [showToast]);
}
