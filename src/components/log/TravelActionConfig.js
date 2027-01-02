export const TRAVEL_ACTION_CONFIG = {
  advance:           { icon: 'fa-person-walking',     label: 'Advanced to',        color: '#4a90d9' },
  advance_with_event:{ icon: 'fa-bolt',               label: 'Event triggered at', color: '#e87040' },
  arrived:           { icon: 'fa-flag-checkered',     label: 'Arrived at',         color: '#4CAF50' },
  camp:              { icon: 'fa-campground',          label: 'Camped at',          color: '#8ab' },
  forced_march:      { icon: 'fa-person-running',     label: 'Forced march at',    color: '#e87040' },
  event_accept:      { icon: 'fa-check',              label: 'Accepted event at',  color: '#4CAF50' },
  event_skip:        { icon: 'fa-xmark',              label: 'Skipped event at',   color: '#888' },
  event_reroll:      { icon: 'fa-dice',               label: 'Re-rolled event at', color: '#b99' },
  // Visitor-origin combat-accept refusal (the visitor half-apply gate): the
  // refusal-family face (route_refused precedent) — the row's own authored
  // `message` speaks the gm-only reason; never the advance fallback.
  event_accept_refused:{ icon: 'fa-ban',              label: 'Event accept refused at', color: '#888' },
  extreme_weather:   { icon: 'fa-triangle-exclamation', label: 'Weather halted travel at', color: '#f44336' },
  day_exhausted:     { icon: 'fa-tent',               label: 'Budget exhausted at', color: '#e87040' },
  cancel:            { icon: 'fa-ban',                label: 'Travel cancelled at', color: '#888' },
  // Journey route choices (travel-route-choices plan): the commit row speaks
  // the route name through its authored `message` (TravelEntry's message
  // line); the knowledge row is the GM's rolled group check; the refusal row
  // is the visitor-origin named refusal (route choice is GM-only).
  route_committed:   { icon: 'fa-route',              label: 'Route committed',    color: '#6ec6ff' },
  knowledge_check:   { icon: 'fa-book-open',          label: 'Route knowledge',    color: '#b388ff' },
  route_refused:     { icon: 'fa-ban',                label: 'Route choice refused', color: '#888' },
  // POI Enter refusal (stale POI-link gate): the refusal-family face
  // (event_accept_refused precedent) — the row's own authored `message`
  // names the reason (linked map gone / unverifiable) and the map; never
  // the advance fallback.
  enter_refused:     { icon: 'fa-ban',                label: 'POI enter refused at', color: '#888' },
  // Travel-events-expansion plan: the challenge lifecycle rows (opened / one
  // row per approach roll / resolved — the opened + resolved rows speak through
  // the narration lane's `challenge` stub) and the GM's Provoke Event row. The
  // challenge rows author their own canonical `message` (the roll math, the
  // outcome + effects summary).
  challenge_opened:  { icon: 'fa-dungeon',            label: 'Challenge opened at', color: '#b388ff' },
  challenge_roll:    { icon: 'fa-dice-d20',           label: 'Challenge roll',      color: '#6ec6ff' },
  challenge_resolved:{ icon: 'fa-flag-checkered',     label: 'Challenge resolved at', color: '#4CAF50' },
  event_provoke:     { icon: 'fa-bullhorn',           label: 'Event provoked at',   color: '#e87040' },
  // R7 (hex-crawl-travel-rework Phase 3): a placed encounter fired at the
  // traveled hex — the ambush row (the march row is the step's advance).
  placed_fired:      { icon: 'fa-crosshairs',         label: 'Placed encounter fired at', color: '#e87040' },
  // The camp night watch (owner ask 2027-01-02): a combat encounter the camp
  // seam's roll fired — the ambush row (the camp row is the day refresh).
  camp_encounter:    { icon: 'fa-moon',               label: 'Night encounter at',  color: '#e87040' },
};
