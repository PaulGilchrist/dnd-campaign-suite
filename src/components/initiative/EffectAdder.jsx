import React from 'react'
import { CONDITIONS, CONDITION_SAVE_DC, getDefaultAbility, conditionDeclaresSave } from '../../services/combat/conditions/conditionUtils.js'
import { TARGET_EFFECT_DEFINITIONS } from '../../services/combat/conditions/targetEffectDefinitions.js'
import { isCreaturePresent } from '../../services/combat/creaturePresence.js'
import './EffectAdder.css'

const SOURCE_OTHER = '__other__'

const ABILITY_OPTIONS = [
  { value: 'str', label: 'Strength' },
  { value: 'dex', label: 'Dexterity' },
  { value: 'con', label: 'Constitution' },
  { value: 'int', label: 'Intelligence' },
  { value: 'wis', label: 'Wisdom' },
  { value: 'cha', label: 'Charisma' },
]

// Zone-effect honesty hint (QA 2026-11-19): manual adds of cast-armed zones are inert
// markers — the recurring turn-start saves arm only from the cast lane, which seeds the
// caster `_<prefix>_<source>` tracking key processZoneTurnStartSaves reads. Rendered from
// the registry flag (castArmedSaves), never inferred from the dc field. Owner decision:
// informational only — no caster key is seeded here. Module-level so the modal's branch
// count (and lint complexity ceiling) stays untouched.
function CastArmedSavesHint({ def }) {
  if (!def.castArmedSaves) return null
  return (
    <div className='ea-dc-hint'>
      Recurring saves only when cast — GM manual add marks the zone.
    </div>
  )
}

// Away-refusal notice (QA run CH 2026-12-09): the stale-modal race — target
// parked away by Split Party while this modal dwelled — refuses Apply with zero
// writes (owner ruling 2026-11-10); the refusal now stays visible INLINE instead
// of silently unmounting the modal (CLA-019 "refusal must be visible" doctrine).
// Shown only after an Apply came back with {awayRefusal} AND the row is still
// away — so it self-clears the moment the target rejoins and the apply lane
// works again. Hoisted with its presence derivation (precedent
// CastArmedSavesHint) so the modal's branch count stays under the complexity cap.
function isRowAway(name, creatures) {
  if (!name) return false
  const row = (creatures || []).find(c => c.name === name)
  return !!row && !isCreaturePresent(row)
}

function AwayRefusalNotice({ shown, targetName, creatures }) {
  if (!shown || !isRowAway(targetName, creatures)) return null
  return (
    <div className='ea-away-notice' role='alert'>
      {`${targetName} is away from the party — rejoin them before adding effects`}
    </div>
  )
}

function EffectAdder({ targetName, titleSuffix, initialTab, onCancel, onApply, creatures }) {
  const [activeTab, setActiveTab] = React.useState(initialTab || 'conditions')

  // Conditions tab state
  const [selectedCondition, setSelectedCondition] = React.useState(null)
  // condition-badge-saveless-dc-noise (2026-10-29-Y): '' = no DC wired — the badge
  // then renders bare ("Poisoned", not "Poisoned DC 10"). Conditions that declare a
  // saving throw pre-fill CONDITION_SAVE_DC on select; typing any number stamps a DC
  // even for a saveless condition (GM intent wins).
  const [conditionDc, setConditionDc] = React.useState('')
  const [conditionAbility, setConditionAbility] = React.useState('con')

  // Effects tab state
  const [selectedEffectKey, setSelectedEffectKey] = React.useState(null)
  const [searchQuery, setSearchQuery] = React.useState('')
  const [effectSource, setEffectSource] = React.useState('')
  const [sourceCustom, setSourceCustom] = React.useState('')
  const [effectValue, setEffectValue] = React.useState(10)
  const [effectAbility, setEffectAbility] = React.useState('wis')
  const [effectDc, setEffectDc] = React.useState(15)
  const [effectNotes, setEffectNotes] = React.useState('')

  // Concentration tab state
  const [spellName, setSpellName] = React.useState('')
  const [concentrationDc, setConcentrationDc] = React.useState(10)

  // Escape closes the modal from any tab (benign UI dismissal listener, mirrors
  // the DiceTray convention; the parent's onCancel only clears local modal state).
  React.useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  // CLA-019: immunity-suppressed condition adds keep the modal open with a
  // visible inline notice naming the condition + immunity source.
  const [immunityNotice, setImmunityNotice] = React.useState(null)
  // QA run CH 2026-12-09: an Apply refused by the away presence gate keeps the
  // modal open too — this flag arms the inline AwayRefusalNotice (rendered on
  // every tab, self-clearing once the row is present again).
  const [awayNoticeShown, setAwayNoticeShown] = React.useState(false)

  const creatureNames = React.useMemo(() => {
    // Owner ruling 2026-11-10 (improve gate-away-condition-add): AWAY creatures
    // are excluded from every manual-add candidate list — the same presence law
    // the automated target lanes enforce (§13, isCreaturePresent). The modal's
    // one candidate list is the effects-tab Source dropdown; filtering here (not
    // at a call site) keeps the law inside the flow for every future opener.
    const names = (creatures || []).filter(isCreaturePresent).map(c => c.name).filter(Boolean)
    return [...new Set(names)].sort((a, b) => a.localeCompare(b))
  }, [creatures])

  const selectedEffectDef = TARGET_EFFECT_DEFINITIONS.find(d => d.effect === selectedEffectKey)

  // Reset effects config when selection changes
  const handleSelectEffect = (effectKey) => {
    const def = TARGET_EFFECT_DEFINITIONS.find(d => d.effect === effectKey)
    setSelectedEffectKey(effectKey)
    setEffectSource(def?.defaults?.source || '')
    setSourceCustom('')
    setEffectValue(def?.defaults?.value ?? 10)
    setEffectAbility(def?.defaults?.ability || 'wis')
    setEffectDc(def?.defaults?.dc ?? 15)
    setEffectNotes('')
  }

  // Determine which fields to show for the selected effect
  const hasField = (field) => selectedEffectDef?.fields?.includes(field)

  // Filter effects by search query: whitespace tokens AND-match against each
  // effect's combined searchable text (label + description + group + effect
  // key), so word order is irrelevant ("speed half" === "half speed").
  // Single-token queries behave exactly like the old whole-string substring.
  const filteredDefinitions = React.useMemo(() => {
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!tokens.length) return TARGET_EFFECT_DEFINITIONS
    return TARGET_EFFECT_DEFINITIONS.filter(def => {
      const haystack = `${def.label} ${def.description} ${def.group} ${def.effect}`.toLowerCase()
      return tokens.every(token => haystack.includes(token))
    })
  }, [searchQuery])

  // Group effects, filtering out empty groups when searching
  const groupedEffects = React.useMemo(() => {
    const groups = {}
    const groupOrder = ['Attack', 'Defensive', 'Saves & Checks', 'Spells', 'Movement', 'Lair']
    for (const def of filteredDefinitions) {
      if (!groups[def.group]) groups[def.group] = []
      groups[def.group].push(def)
    }
    return groupOrder.filter(g => groups[g]?.length).map(g => ({ group: g, effects: groups[g] }))
  }, [filteredDefinitions])

  // One refusal-dispatch lane for every tab: the away gate answers with
  // {awayRefusal} (zero writes) — arm the inline notice; the modal stays open
  // because the parent never cleared the target on that outcome.
  const handleApplyOutcome = (outcome) => {
    if (outcome?.awayRefusal) setAwayNoticeShown(true)
  }

  const handleApplyCondition = async () => {
    if (!selectedCondition) return
    const outcome = await onApply('conditions', { target: targetName, conditionKey: selectedCondition, dc: conditionDc === '' ? undefined : conditionDc, ability: conditionAbility })
    // Suppressed add: the modal stays open (parent did not clear the target) and
    // the refusal is shown inline. Success closes the modal via the parent — no notice.
    if (outcome?.suppressed) {
      setImmunityNotice(`${outcome.conditionLabel} not applied — immune via ${outcome.immunitySource}`)
    } else {
      handleApplyOutcome(outcome)
    }
  }

  const handleApplyEffect = async () => {
    if (!selectedEffectKey) return
    const outcome = await onApply('effects', {
      target: targetName,
      effectKey: selectedEffectKey,
      source: effectSource === SOURCE_OTHER ? (sourceCustom || undefined) : (effectSource || undefined),
      value: hasField('value') ? effectValue : undefined,
      ability: hasField('ability') ? effectAbility : undefined,
      dc: hasField('dc') ? effectDc : undefined,
      notes: effectNotes || undefined,
    })
    handleApplyOutcome(outcome)
  }

  const handleApplyConcentration = async () => {
    if (!spellName.trim()) return
    const outcome = await onApply('concentration', { target: targetName, spellName: spellName.trim(), dc: concentrationDc })
    handleApplyOutcome(outcome)
  }

  return (
    <div className='ea-overlay'>
      <div className='ea-modal'>
        {/* titleSuffix: display-only provenance hint (e.g. " (second turn)") set by
            the container when the modal was opened from a synthetic twin card — the
            header names the HOLDER (the write subject) while marking WHICH card's
            modal is open. Absent on holder/normal opens (byte-identical header). */}
        <h3>{targetName}{titleSuffix}</h3>

        {/* ── Tab Bar ── */}
        <div className='ea-tabs'>
          {[
            { key: 'conditions', label: 'Conditions' },
            { key: 'effects', label: 'Effects' },
            { key: 'concentration', label: 'Concentration' },
          ].map(tab => (
            <button
              key={tab.key}
              className={`ea-tab ${activeTab === tab.key ? 'ea-tab--active' : ''}`}
              onClick={() => { setActiveTab(tab.key); setImmunityNotice(null) }}
              type='button'
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Away refusal renders above every tab (the gate answers before tab
            dispatch, so any tab's Apply can be refused). */}
        <AwayRefusalNotice shown={awayNoticeShown} targetName={targetName} creatures={creatures} />

        {/* ── Conditions Tab ── */}
        {activeTab === 'conditions' && (
          <div>
            {immunityNotice && (
              <div className='ea-immunity-notice' role='alert'>{immunityNotice}</div>
            )}
            <div className='ea-grid'>
              {CONDITIONS.map(({ key, label }) => (
                <button
                  key={key}
                  className={`ea-badge ${selectedCondition === key ? 'ea-badge--selected' : ''}`}
                  onClick={() => {
                    setSelectedCondition(key)
                    setImmunityNotice(null)
                    const defaultAb = getDefaultAbility(key)
                    if (defaultAb) setConditionAbility(defaultAb)
                    // Pre-fill the default DC only for conditions that declare a
                    // saving throw; saveless conditions start with an empty DC
                    // (badge then renders without any "DC n" suffix).
                    setConditionDc(conditionDeclaresSave(key) ? CONDITION_SAVE_DC : '')
                  }}
                  type='button'
                >
                  {label}
                </button>
              ))}
            </div>
            <div className='ea-fields'>
              <label>
                DC
                <input
                  type='number'
                  min='1'
                  placeholder='none'
                  value={conditionDc}
                  onChange={e => {
                    // Empty/invalid input = no DC wired (badge renders bare);
                    // a typed number always stamps one (GM intent wins).
                    const parsed = parseInt(e.target.value, 10)
                    setConditionDc(Number.isFinite(parsed) && parsed > 0 ? parsed : '')
                  }}
                />
              </label>
              <label>
                Save
                <select
                  value={conditionAbility}
                  onChange={e => setConditionAbility(e.target.value)}
                >
                  {ABILITY_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className='ea-dc-hint'>
              {selectedCondition && !conditionDeclaresSave(selectedCondition)
                ? 'No saving throw — the badge shows no DC unless you type one.'
                : 'DC is optional — an empty DC renders the badge without one.'}
            </div>
            <div className='ea-actions'>
              <button onClick={onCancel} type='button'>Cancel</button>
              <button onClick={handleApplyCondition} disabled={!selectedCondition} type='button'>Apply</button>
            </div>
          </div>
        )}

        {/* ── Effects Tab ── */}
        {activeTab === 'effects' && (
          <div>
            <input
              className='ea-search'
              type='text'
              placeholder='Search effects…'
              value={searchQuery}
              onChange={e => { setSearchQuery(e.target.value); setSelectedEffectKey(null) }}
              autoFocus
            />

            {!selectedEffectKey ? (
              <>
                <div className='ea-scroll'>
                  {groupedEffects.map(({ group, effects }) => (
                    <div key={group}>
                      <div className='ea-group-label'>{group}</div>
                      <div className='ea-group-effects'>
                        {effects.map(def => (
                          <button
                            key={def.effect}
                            className='ea-badge'
                            onClick={() => handleSelectEffect(def.effect)}
                            type='button'
                            title={def.description}
                          >
                            <i className={`fa-solid ${def.icon}`}></i> {def.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  {groupedEffects.length === 0 && (
                    <div className='ea-empty'>No effects match "{searchQuery}"</div>
                  )}
                </div>
                {/* Exit affordance parity (2026-10-29-Y): the browse pane had no
                    Cancel — the exit trap. Mirrors the Conditions/Concentration rows. */}
                <div className='ea-actions'>
                  <button onClick={onCancel} type='button'>Cancel</button>
                </div>
              </>
            ) : (
              <div className='ea-config'>
                <div className='ea-config-header'>
                  <i className={`fa-solid ${selectedEffectDef.icon}`}></i>
                  <strong>{selectedEffectDef.label}</strong>
                </div>
                <p className='ea-config-desc'>{selectedEffectDef.description}</p>

                <CastArmedSavesHint def={selectedEffectDef} />

                {hasField('source') && (
                  <label className='ea-config-field'>
                    Source (who caused this):
                    <select
                      value={effectSource}
                      onChange={e => setEffectSource(e.target.value)}
                    >
                      <option value='' disabled>Select source…</option>
                      {creatureNames.map(name => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                      <option value={SOURCE_OTHER}>Other…</option>
                    </select>
                    {effectSource === SOURCE_OTHER && (
                      <input
                        type='text'
                        value={sourceCustom}
                        onChange={e => setSourceCustom(e.target.value)}
                        placeholder='Custom source name'
                      />
                    )}
                  </label>
                )}

                {hasField('value') && (
                  <label className='ea-config-field'>
                    Value:
                    <input
                      type='number'
                      min='1'
                      value={effectValue}
                      onChange={e => setEffectValue(parseInt(e.target.value) || 0)}
                    />
                  </label>
                )}

                {hasField('ability') && (
                  <label className='ea-config-field'>
                    Ability:
                    <select value={effectAbility} onChange={e => setEffectAbility(e.target.value)}>
                      {ABILITY_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                )}

                {hasField('dc') && (
                  <label className='ea-config-field'>
                    Save DC:
                    <input
                      type='number'
                      min='1'
                      value={effectDc}
                      onChange={e => setEffectDc(parseInt(e.target.value) || 10)}
                    />
                  </label>
                )}

                <label className='ea-config-field'>
                  Notes (optional):
                  <textarea
                    value={effectNotes}
                    onChange={e => setEffectNotes(e.target.value)}
                    placeholder='GM notes about this effect…'
                    rows={2}
                  />
                </label>

                <div className='ea-actions'>
                  <button onClick={() => setSelectedEffectKey(null)} type='button'>Back</button>
                  <button onClick={onCancel} type='button'>Cancel</button>
                  <button onClick={handleApplyEffect} type='button'>Apply</button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Concentration Tab ── */}
        {activeTab === 'concentration' && (
          <div>
            <div className='ea-fields'>
              <label>
                Spell Name
                <input
                  type='text'
                  value={spellName}
                  onChange={e => setSpellName(e.target.value)}
                  placeholder='e.g. Hold Person'
                  autoFocus
                />
              </label>
              <label>
                DC
                <input
                  type='number'
                  min='1'
                  value={concentrationDc}
                  onChange={e => setConcentrationDc(parseInt(e.target.value) || 10)}
                />
              </label>
            </div>
            <div className='ea-actions'>
              <button onClick={onCancel} type='button'>Cancel</button>
              <button onClick={handleApplyConcentration} disabled={!spellName.trim()} type='button'>Apply</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default EffectAdder
