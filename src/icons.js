const shapes = {
  tv: '<rect x="2" y="3.5" width="20" height="14" rx="3"/><path d="M8 21h8M12 18v3"/>',
  heart: '<path d="M20.5 5.6a5.55 5.55 0 0 0-8.5.7 5.55 5.55 0 0 0-8.5-.7C-.3 9.5 3 15 12 21c9-6 12.3-11.5 8.5-15.4Z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 2.5v5m9-5v5M3 10h18M8 14h2m4 0h2m-8 3.5h2"/>',
  settings: '<path d="m9.5 4 .6-2h3.8l.6 2 2.3 1.4 2.1-.5 1.9 3.3-1.5 1.6v4.4l1.5 1.6-1.9 3.3-2.1-.5-2.3 1.4-.6 2h-3.8l-.6-2-2.3-1.4-2.1.5-1.9-3.3 1.5-1.6V9.8L3.2 8.2l1.9-3.3 2.1.5Z"/><circle cx="12" cy="12" r="3.3"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  play: '<path d="M7 4.8v14.4c0 .9.9 1.35 1.7.88l11-7.2a1 1 0 0 0 0-1.76l-11-7.2C7.9 3.45 7 3.9 7 4.8Z" fill="currentColor" stroke-width="1.2"/>',
  pause: '<path d="M8.5 5.5v13m7-13v13" stroke-width="4.2" stroke-linecap="butt"/>',
  sound: '<path d="M11 4 5.5 9H2v6h3.5l5.5 5V4Zm4.3 4.5a5 5 0 0 1 0 7M18.5 5a9.7 9.7 0 0 1 0 14"/>',
  muted: '<path d="M11 4 5.5 9H2v6h3.5l5.5 5V4Zm5 5 6 6m0-6-6 6"/>',
  expand: '<path d="M4 10V5a1 1 0 0 1 1-1h5m4 0h5a1 1 0 0 1 1 1v5M4 14v5a1 1 0 0 0 1 1h5m4 0h5a1 1 0 0 0 1-1v-5" stroke-width="2.2"/>',
  shrink: '<path d="M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6" stroke-width="2.2"/>',
  refresh: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  radio: '<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M8 7.5a6 6 0 0 0 0 9m8-9a6 6 0 0 1 0 9M5 4a10.6 10.6 0 0 0 0 16M19 4a10.6 10.6 0 0 1 0 16"/>',
  external: '<path d="M10 5H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4M10 14 21 3m-7 0h7v7"/>',
};
const fifteen = '<path stroke-width="1.5" d="m7.6 11 1.7-1v6M16 10h-3.3v2.7h1.6a1.75 1.75 0 1 1 0 3.5h-1.8"/>';
const arc = '<path stroke-width="1.65" d="M7.4 5a9 9 0 1 1-3.8 4M7.5 1.3V5H3.7"/>';
shapes.back = arc + fifteen;
shapes.forward = '<g transform="translate(24 0) scale(-1 1)">' + arc + '</g>' + fifteen;

// SVG fragments are fixed literals. All programme data goes through textContent.
export function icon(name) {
  return '<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" ' +
    'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    shapes[name] + '</svg>';
}
export function decorate() {
  document.querySelectorAll('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));
}
