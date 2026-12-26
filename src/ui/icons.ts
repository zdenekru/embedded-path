/** Static stroke icons (24×24), inserted as trusted markup. */

const icon = (body: string): string =>
  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  // PCB editor tools.
  pointer: icon('<path d="M6 3l12 9-5.5 1.2L16 20l-2.6 1.2-3.2-6.6L6 18.5z"/>'),
  route: icon('<path d="M3 18h6l6-6h6"/><circle cx="3" cy="18" r="1.5"/><circle cx="21" cy="12" r="1.5"/>'),
  via: icon('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/>'),
  back: icon('<path d="M10 7l-5 5 5 5M5 12h14"/>'),
  posture: icon('<path d="M3 17h9l7-7"/><path d="M15 10h4v4"/>'),
  width: icon('<path d="M3 7h18M3 12h18" stroke-width="1.5"/><path d="M3 18h18" stroke-width="4"/>'),
  wire: icon('<path d="M3 18h7V6h11"/><circle cx="3" cy="18" r="1.5"/><circle cx="21" cy="6" r="1.5"/>'),
  powerSym: icon('<path d="M12 4v9M6 13h12M8.5 16.5h7M11 20h2"/>'),
  grid: icon('<path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>'),
  part: icon('<rect x="7" y="5" width="10" height="14" rx="1"/><path d="M4 8h3M4 12h3M4 16h3M17 8h3M17 12h3M17 16h3"/>'),
  zone: icon('<path d="M4 5h16v14H4z"/><path d="M4 10l5-5M4 15l10-10M6 19L20 5M11 19l9-9M16 19l4-4"/>'),
  undo: icon('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
  fullscreen: icon('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  exitFullscreen: icon('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  moon: icon('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  sun: icon(
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  ),
  map: icon('<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>'),
  menu: icon('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  trash: icon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  // A quarter turn, clockwise.
  rotate: icon('<path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5"/><path d="M20 4v4.5h-4.5"/>'),
  flow: icon('<path d="M3 12h14M14 8l4 4-4 4"/><circle cx="5" cy="7" r="1.3"/><circle cx="10" cy="7" r="1.3"/><circle cx="5" cy="17" r="1.3"/><circle cx="10" cy="17" r="1.3"/>'),
  flip: icon('<path d="M7 7h11l-3-3M17 17H6l3 3"/>'),
  calculator: icon('<rect x="5" y="2.5" width="14" height="19" rx="2"/><rect x="8" y="5.5" width="8" height="4" rx="0.5"/><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"/>'),
  power: icon('<path d="M12 3v8M7.5 6.5a7 7 0 1 0 9 0"/>'),
  reset: icon('<path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5"/><path d="M4 4v4.5h4.5"/>'),
  check: icon('<path d="M5 12l5 5 9-10"/>'),
  circle: icon('<circle cx="12" cy="12" r="7"/>'),
  close: icon('<path d="M6 6l12 12M18 6 6 18"/>'),
  chevronLeft: icon('<path d="M15 5l-7 7 7 7"/>'),
  chevronRight: icon('<path d="M9 5l7 7-7 7"/>'),
  info: icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  warning: icon('<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/>'),
  move: icon('<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>'),
  eye: icon('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  challenges: icon('<path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.5 1.5 2.5-3M3.5 12l1.5 1.5 2.5-3M3.5 18l1.5 1.5 2.5-3"/>'),
  lock: icon('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  // A shovel in a pile of sand.
  /** A rung of a ladder diagram: a contact and a coil between two rails. */
  ladder: icon('<path d="M3 4v16M21 4v16M3 12h4M10 12h3M7 8v8M10 8v8"/><path d="M15 8q-3 4 0 8M18 8q3 4 0 8"/>'),
  /** An electrical cabinet: two DIN rails with modules on them. */
  cabinet: icon('<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M4 9h16M4 15h16"/><path d="M8 6.5v5M11 6.5v5M8.5 12.5v5M14 12.5v5M17 12.5v5"/>'),
  sandbox: icon('<path d="M3 20h18M5 20c1.5-4 4-6 7-6s5.5 2 7 6"/><path d="M15 15 19 4M17.5 3.5l3 1"/>'),
  // A floppy disk, and an open folder.
  save: icon('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>'),
  open: icon('<path d="M3 6a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v2"/><path d="M3 6v13h15l3-9H6l-3 9"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  minus: icon('<path d="M5 12h14"/>'),
  play: icon('<path d="M7 4l13 8-13 8V4z"/>'),
  soundOn: icon('<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  soundOff: icon('<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  book: icon('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>'),
} as const;
