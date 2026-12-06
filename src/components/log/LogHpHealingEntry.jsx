import { formatTimestamp } from './log-utils.js';

function formatHpDelta(delta) {
  return `${delta > 0 ? '+' : ''}${delta}`;
}

// Threshold-flag rows (ZA 2026-11-23 backlog): the dead flag is TYPE-SPLIT —
// monsters are 'Defeated', players at 0 HP are DYING (5e) and keep the
// 'Knocked Unconscious' copy (same isPlayer discriminator as the dead arm of
// logService.hpThresholdClause). Bloodied/Recovering flags are shared voice.
function ThresholdChangeName({ entry }) {
  return (
    <>
      {entry.threshold === 'dead' && (entry.isPlayer ? 'Knocked Unconscious' : 'Defeated')}
      {entry.threshold === 'bloodied' && 'Bloodied'}
      {entry.threshold === 'recovering' && 'Recovering'}
      {entry.delta !== 0 && ` (${formatHpDelta(entry.delta)})`}
    </>
  );
}

// Label by sign with an honest zero arm (#880): delta<0 damage now RENDERS the
// sourceName/note bytes producers author onto it ('Fire Bolt (multi-target
// spread)' style as multiTargetHandler.js:129-130 used to author — deleted
// 2026-11-29 fix#25, live multi-target producer is the handlePlainDamage lane;
// damageReductionHandler.js:298-299 — the old !isDamage guards swallowed them).
// delta===0 is legitimate in the
// producer census — heals clamped to 0 at full HP (healingRoll.js logHealingToSSE
// 'Already at full HP' path, healService.js:83, spellCast execution/index.js
// applyMaxHeal/applyRolledHeal) and zero damage from full resistance
// (handlePlainDamage.js:1136 -(totalDamageDealt)) — so it renders neutral text,
// never 'Healed'/'Takes Damage' with a 0 byte. Family voice: Title-Case outcome
// labels ('Temporary Hit Points', 'Brought Back to Life').
// Renders the threshold-LESS rows for BOTH creature types; the downed prefix is
// TYPE-SPLIT (ZA 2026-11-23 backlog): 'Knocked Unconscious' is player vocabulary,
// a 0-HP monster reads 'Defeated'.
// Temp-HP absorb disclosure (2026-11-30 temp-HP-absorb-copy backlog): producers
// stamp tempHpAbsorbed/tempHpBefore/tempHpAfter when temporary HP ate part of
// the hit; delta carries only the real-HP movement. A fully absorbed hit
// (delta 0) gets its own shield face — never the zero-CHP 'No HP Change'
// label; a partially absorbed hit appends the absorbed leg to the details.
// Rows without the stamp render the legacy bytes verbatim.
function TempHpAbsorbDetails({ absorb }) {
  return (
    <span className="log-hp-delta">
      {absorb.absorbed} damage absorbed by temp HP <span className="log-dice-formula">({absorb.before}→{absorb.after})</span>
    </span>
  );
}

function AbsorbNote({ absorb }) {
  return (
    <span className="log-dice-formula"> {absorb.absorbed} absorbed by temp HP ({absorb.before}→{absorb.after})</span>
  );
}

// Header note segment (backlog 2026-12-04): the note byte (the spell name —
// spellCastService/execution/index.js:594/:631 and helpers.js:481 author
// `note: spell.name` beside `sourceName: <caster>`) used to glue straight onto
// the source paren: 'Healed (FixtureLandDruid)Cure Wounds', mashed for AT.
// rowAriaLabel idiom (comma-separated segments, CreatureSelectionModal.jsx:119
// law): the note rides as its own ', <note>' segment. The separator is a plain
// text node so the span keeps the authored note bytes verbatim (the
// note-distinguishability pins in LogHpChange.test.jsx stay honest).
function HeaderNote({ note }) {
  return (
    <>
      {', '}
      <span className="log-dice-formula">{note}</span>
    </>
  );
}

function SignChangeName({ entry, isDamage, isZero, isTemp, absorb }) {
  const label = isZero && absorb
    ? 'Damage Absorbed by Temp HP'
    : isDamage
      ? (entry.sourceName ? `Takes Damage (${entry.sourceName})` : 'Takes Damage')
      : isZero
        ? (entry.sourceName ? `No HP Change (${entry.sourceName})` : 'No HP Change')
        : isTemp
          ? 'Temporary Hit Points'
          : (entry.sourceName ? `Healed (${entry.sourceName})` : 'Healed');
  return (
    <>
      {entry.isUnconscious && (entry.isPlayer ? 'Knocked Unconscious — ' : 'Defeated — ')}
      {label}
      {entry.note && <HeaderNote note={entry.note} />}
      {entry.maximizeHealingDice && !isDamage && ' — Dice maximized by Supreme Healing'}
    </>
  );
}

function DamageBreakdown({ entry }) {
  return (
    <span className="log-hp-delta">
      {formatHpDelta(entry.delta)} HP
      {entry.damageBreakdown.map((db, i) => (
        <span key={i} className="log-damage-breakdown-item">
          {i > 0 && <span className="log-damage-breakdown-sep">, </span>}
          <span className="log-damage-type">{db.damageType}</span>
          {db.status === 'resistant' && <span className="log-resistance-badge">Resistance</span>}
          {db.status === 'immune' && <span className="log-immunity-badge">Immune</span>}
          {db.status === 'reduced' && (
            <span className="log-resistance-badge" title={`${db.source} reduces ${db.damageType} damage from ${db.reducedFrom} to ${db.amount}`}>{db.source} {db.reducedFrom}→{db.amount}</span>
          )}
        </span>
      ))}
    </span>
  );
}

function BonusHealing({ details }) {
  return (
    <span className="log-bonus-healing">
      {' plus '}
      {details.map((d, i) => (
        <span key={i}>{i > 0 && ', '}{d.amount} [{d.name}]</span>
      ))}
    </span>
  );
}

function PlayerHpDetails({ entry, isDamage, isTemp, absorb }) {
  return (
    <>
      {entry.damageBreakdown && entry.damageBreakdown.length > 0 ? (
        <DamageBreakdown entry={entry} />
      ) : (
        <span className="log-hp-delta">{formatHpDelta(entry.delta)} HP</span>
      )}
      {absorb && <AbsorbNote absorb={absorb} />}
      {!isTemp && <span className="log-hp-current"> {entry.currentHp}/{entry.maxHp} remaining</span>}
      {entry.rollInfo && !isDamage && <span className="log-roll-info"> ({entry.rollInfo})</span>}
      {entry.formula && !isDamage && <span className="log-dice-formula">{entry.formula}</span>}
      {entry.bonusDetails && entry.bonusDetails.length > 0 && !isDamage && <BonusHealing details={entry.bonusDetails} />}
    </>
  );
}

// Polarity chrome (2026-11-30 hoist for the §45 complexity cap): tri-state
// (#880/#877 house shape) — zero delta is neither red damage nor green healing;
// a fully THP-absorbed hit rides the temp-hp shield chrome; resurrection keeps
// the dove. Rows without the absorb stamp keep the legacy bytes verbatim.
function hpChangeChrome({ isDamage, isZero, isTemp, isResurrection, isFullAbsorb }) {
  const polarityCls = isFullAbsorb ? 'log-temp-hp'
    : isDamage ? 'log-hp-damage'
      : isZero ? 'log-hp-neutral'
        : isTemp ? 'log-temp-hp' : 'log-healing';
  const iconCls = isResurrection ? 'fa-dove'
    : isDamage ? 'fa-heart-crack'
      : isFullAbsorb ? 'fa-shield'
        : isZero ? 'fa-circle-info'
          : isTemp ? 'fa-shield' : 'fa-heart';
  return { polarityCls, iconCls };
}

export function HpChangeEntry({ entry }) {
  const isDamage = entry.delta < 0;
  const isZero = entry.delta === 0;
  const absorb = typeof entry.tempHpAbsorbed === 'number' && entry.tempHpAbsorbed > 0 ? entry.tempHpAbsorbed : 0;
  const absorbInfo = absorb ? { absorbed: absorb, before: entry.tempHpBefore, after: entry.tempHpAfter } : null;
  // Fully absorbed (no real-HP movement) rides its own shield face; a
  // partially absorbed hit stays on the damage face with the absorb note.
  const isFullAbsorb = !!absorbInfo && isZero;
  // Threshold-flag rows ride the ThresholdChangeName face (delta-only details);
  // every other row rides the sign-labeled face. Neither face is type-blind any
  // more — the dead/downed legs split monster vs player off entry.isPlayer.
  const isThresholdRow = !!entry.threshold;
  const isTemp = entry.isTempHp;
  // Resurrection face (2026-11-14 resurrection log-family split): HoUoM moved
  // from type:'healing' into this family, retaining its resurrection:true
  // discriminator — carry the 'Brought Back to Life' chrome (dove icon + badge,
  // reuse of the HealingEntry classes) the old rows rendered.
  const isResurrection = entry.resurrection === true;
  const { polarityCls, iconCls } = hpChangeChrome({ isDamage, isZero, isTemp, isResurrection, isFullAbsorb });
  return (
    <div className={`log-entry log-hp-change ${polarityCls}${isResurrection ? ' log-resurrection' : ''}`}>
      <div className="log-entry-header">
        <span className="log-icon">
          <i className={`fas ${iconCls}`}></i>
        </span>
        <span className="log-character">{entry.targetName}</span>
        <span className="log-name">
          {isThresholdRow ? (
            <ThresholdChangeName entry={entry} />
          ) : isResurrection ? (
            <>Brought Back to Life{entry.note && <HeaderNote note={entry.note} />}</>
          ) : (
            <SignChangeName entry={entry} isDamage={isDamage} isZero={isZero} isTemp={isTemp} absorb={absorbInfo} />
          )}
        </span>
        {isResurrection && <span className="log-resurrection-badge">Resurrection</span>}
        <span className="log-time">{formatTimestamp(entry.timestamp)}</span>
      </div>
      <div className="log-hp-details">
        {isThresholdRow ? (
          <>
            <span className="log-hp-delta">{formatHpDelta(entry.delta)} HP</span>
            {absorbInfo && <AbsorbNote absorb={absorbInfo} />}
          </>
        ) : isFullAbsorb ? (
          <TempHpAbsorbDetails absorb={absorbInfo} />
        ) : (
          <PlayerHpDetails entry={entry} isDamage={isDamage} isTemp={isTemp} absorb={absorbInfo} />
        )}
      </div>
    </div>
  );
}

export function HealingEntry({ entry }) {
  const isResurrection = entry.resurrection;
  return (
    <div className={`log-entry log-healing${isResurrection ? ' log-resurrection' : ''}`}>
      <div className="log-entry-header">
        <span className="log-icon">
          <i className={`fas ${isResurrection ? 'fa-dove' : 'fa-heart'}`}></i>
        </span>
        <span className="log-character">{entry.targetName}</span>
        <span className="log-name">{isResurrection ? 'Brought Back to Life' : `Healed (${entry.sourceName || entry.healingName})`}</span>
        {isResurrection && <span className="log-resurrection-badge">Resurrection</span>}
        <span className="log-time">{formatTimestamp(entry.timestamp)}</span>
      </div>
      <div className="log-hp-details">
        {entry.popupText && <span>{entry.popupText}</span>}
        {entry.amount !== undefined && <span>{isResurrection ? 'Returns to life with' : 'Healed for'} {entry.amount} HP</span>}
      </div>
    </div>
  );
}
