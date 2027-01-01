import { useState, useEffect } from 'react';
import { getMonsterImageUrl } from '../../../services/npcs/monsterUtils.js';

function useNpcImageCache(placedItems, campaignName) {
    const [npcImages, setNpcImages] = useState({});

    useEffect(() => {
        // EVERY creature row resolves its portrait: the GM monster lane stamps
        // type 'monster' while the encounter-spawn lane stamps 'npc' (two
        // types for one concept) — an npc-only filter left monster-type tokens
        // permanently monogrammed (owner 2026-12-31: "why does the Ogre not
        // have the monster's proper image"). PlacedItems' creature lane reads
        // npcImages[item.name] for BOTH types, so the cache must match.
        const npcItems = placedItems.filter(item => item.type === 'npc' || item.type === 'monster');
        const promises = npcItems.map(async (item) => {
            const url = await getMonsterImageUrl(item.name, null, campaignName);
            return { name: item.name, url };
        });
        // Per-item resilience: one unresolvable portrait (a name the bestiary
        // and the campaign roster both miss, a failed load) must not zero the
        // WHOLE cache batch — allSettled keeps the resolved rows and logs the
        // rest once, honestly.
        Promise.allSettled(promises).then(results => {
            const newImages = {};
            for (const r of results) {
                if (r.status === 'fulfilled') newImages[r.value.name] = r.value.url;
                else console.error('[useNpcImageCache] portrait resolution failed:', r.reason);
            }
            setNpcImages(newImages);
        });
    }, [placedItems, campaignName]);

    return { npcImages, setNpcImages };
}

export default useNpcImageCache;
