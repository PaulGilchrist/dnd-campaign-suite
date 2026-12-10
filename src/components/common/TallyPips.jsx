// Shared tally pips (player-experience-polish P3): the travel challenge
// modal's success/failure pip row (travel-events-expansion §1), extracted
// verbatim so the death-save ladder face speaks the SAME visual language as
// the challenge tally it was audited against. Pure presentational: count of
// filled pips out of `needed`, toned success/fail.

export default function TallyPips({ count, needed, tone }) {
  const pips = [];
  for (let i = 0; i < needed; i += 1) {
    pips.push(<span key={i} className={`tally-pip tally-pip-${tone}${i < count ? ' filled' : ''}`}></span>);
  }
  return <span className="tally-pips">{pips}</span>;
}