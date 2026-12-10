export const TRAVEL_ACTION_CONFIG = {
  advance:           { icon: 'fa-person-walking',     label: 'Advanced to',        color: '#4a90d9' },
  advance_with_event:{ icon: 'fa-bolt',               label: 'Event triggered at', color: '#e87040' },
  arrived:           { icon: 'fa-flag-checkered',     label: 'Arrived at',         color: '#4CAF50' },
  camp:              { icon: 'fa-campground',          label: 'Camped at',          color: '#8ab' },
  forced_march:      { icon: 'fa-person-running',     label: 'Forced march at',    color: '#e87040' },
  event_accept:      { icon: 'fa-check',              label: 'Accepted event at',  color: '#4CAF50' },
  event_skip:        { icon: 'fa-xmark',              label: 'Skipped event at',   color: '#888' },
  event_reroll:      { icon: 'fa-dice',               label: 'Re-rolled event at', color: '#b99' },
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
};
