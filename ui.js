const shapes = {
  book: '<path d="M4 5.5a2 2 0 0 1 2-2h4.5L12 5l1.5-1.5H18a2 2 0 0 1 2 2V19h-5.5L12 20.5 9.5 19H4Z"/><path d="M12 5v15.5M7 8h2m6 0h2M7 12h2m6 0h2"/>',
  archive: '<rect x="4" y="4" width="16" height="5" rx="1"/><path d="M5 9v11h14V9M9 13h6"/>',
  sheet: '<path d="M7 3h7l4 4v14H6V4a1 1 0 0 1 1-1Z"/><path d="M14 3v5h4M9 12h6m-6 4h6"/>',
  progress: '<path d="M4 19V5m0 14h16M8 15l4-5 3 2 4-6"/>',
  pen: '<path d="m4 16 12-12 4 4L8 20l-5 1ZM14 6l4 4"/>',
  highlight: '<path d="m4 14 9-10 5 4-9 10H4Zm9-8 4 4M4 21h14"/>',
  erase: '<path d="m4 13 9-9a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-8 9H8l-4-4a2 2 0 0 1 0-3Z"/><path d="m8 9 7 7m-3 4h9"/>',
  hand: '<path d="M8 12V5a1.5 1.5 0 0 1 3 0v5-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-13 4l-4-5a1.5 1.5 0 0 1 2-2l3 3"/>',
  undo: '<path d="M8 5 4 9l4 4M4 9h9a5 5 0 0 1 0 10h-2"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  note: '<path d="M5 3h14v13l-5 5H5ZM14 21v-5h5M8 8h8m-8 4h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>'
};

export function icon(name) {
  return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + (shapes[name] ?? '') + '</svg>';
}

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
