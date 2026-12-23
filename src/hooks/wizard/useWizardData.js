import { useState, useEffect } from 'react';

function useWizardData(ruleset) {
  const [backgrounds, setBackgrounds] = useState([]);
  const [racesData, setRacesData] = useState([]);
  const [allRacesData, setAllRacesData] = useState([]);
  const [classSubtypes, setClassSubtypes] = useState([]);
  const [allClassesData, setAllClassesData] = useState([]);
  const [feats, setFeats] = useState([]);
  const [magicItems, setMagicItems] = useState([]);

  useEffect(() => {
    // Ruleset-switch cancellation guard (backlog useWizardData ruleset-switch
    // DATA RACE, fixpass#817 follow-on; owner ruling 2026-12-19 BATCH 1):
    // switching rulesets mid-flight leaves the PREVIOUS run's fetches in
    // flight. Without the guard their late settles — success payloads AND
    // the failure [] writes — call setData with OLD-ruleset content and
    // overwrite the fresh slice the new run's fetches applied. Cleanup runs
    // before the new run's fetches are issued, so a late settle from the
    // cancelled run is discarded at the write. Effect-local closure flag —
    // the same idiom as useCampaignMeta and useTravelChallengeLanes (no
    // timers, no refs, no compat branches).
    let cancelled = false;

    const loadData = async (url, setData) => {
      try {
        const response = await fetch(url);
        const data = await response.json();
        if (!cancelled) setData(data);
      } catch (error) {
        console.error(`Failed to load ${url}:`, error);
        if (!cancelled) setData([]);
      }
    };

    if (ruleset === '2024') {
      loadData('/data/2024/backgrounds.json', setBackgrounds);
      // ONE fetch supplies both race views (mirrors the single classes fetch
      // below): racesData and allRacesData load the SAME file and can never
      // diverge, so the second same-URL GET was pure duplicate traffic
      // (live census 2026-11-24: 2× GET /data/2024/races.json per wizard open).
      loadData('/data/2024/races.json', (data) => {
        setRacesData(data);
        setAllRacesData(data);
      });
      loadData('/data/2024/classes.json', (data) => {
        setClassSubtypes(data.map(cls => ({
          className: cls.name,
          subtypes: cls.subclasses || cls.majors || []
        })));
        setAllClassesData(data);
      });
      loadData('/data/2024/feats.json', setFeats);
      loadData('/data/magic-items.json', setMagicItems);
    } else {
      setBackgrounds([]);
      loadData('/data/races.json', (data) => {
        setRacesData(data);
        setAllRacesData(data);
      });
      loadData('/data/classes.json', (data) => {
        setClassSubtypes(data.map(cls => ({
          className: cls.name,
          subtypes: cls.subclasses || []
        })));
        setAllClassesData(data);
      });
      loadData('/data/feats.json', setFeats);
      loadData('/data/magic-items.json', setMagicItems);
    }

    return () => { cancelled = true; };
  }, [ruleset]);

  return {
    backgrounds,
    racesData,
    allRacesData,
    classSubtypes,
    allClassesData,
    feats,
    magicItems,
  };
}

export default useWizardData;