// Line icons for the SOLACE field-kit UI (24-unit grid, 1.6 stroke, currentColor), plus a filter that keeps
// colour emoji out of UI text so every message reads in the same voice as the rest of the interface.
const svg = (d, extra = '') => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter"${extra}>${d}</svg>`;

export const IC = {
  lock: svg('<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>'),
  pin: svg('<path d="m14 3 7 7-3 1-4 4v4l-9-9h4l4-4zM9 15l-6 6"/>'),
  power: svg('<path d="M13 2 5 13h6l-1 9 8-11h-6z"/>'),
  battery: svg('<rect x="3" y="7" width="16" height="10"/><path d="M21 10v4M6 10v4M9.5 10v4"/>'),
  people: svg('<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 10 0v2M16 5.5a3 3 0 0 1 0 5.5M17 14a5 5 0 0 1 4 4.5V20"/>'),
  build: svg('<path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6"/>'),
  shard: svg('<path d="M12 2 15 9l7 3-7 3-3 7-3-7-7-3 7-3z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
  check: svg('<path d="m4 12.5 5 5L20 6.5"/>'),
  warn: svg('<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 17.5v.5"/>'),
  leaf: svg('<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19 13 11"/>'),
  wrench: svg('<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 0-2-2z"/>'),
  comet: svg('<circle cx="16" cy="8" r="3.5"/><path d="M13.5 10.5 3 21M12 8.5 5 15.5M15.5 12 8.5 19"/>'),
  antenna: svg('<path d="M12 13v8M8 21h8M5.5 6.5a9 9 0 0 0 13 0M8.5 9.5a5 5 0 0 0 7 0"/><circle cx="12" cy="12" r="1.2"/>'),
  rocket: svg('<path d="M12 2c3 2.5 4.5 6 4.5 10v5h-9v-5C7.5 8 9 4.5 12 2z"/><path d="M7.5 13 4 17v3l3.5-2M16.5 13 20 17v3l-3.5-2M10.5 20.5 12 22l1.5-1.5"/><circle cx="12" cy="9.5" r="1.6"/>'),
  home: svg('<path d="M3 11 12 4l9 7M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>'),
  flask: svg('<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path d="M7 15h10"/>'),
  crust: svg('<path d="M2 18 8 9l4 5 3-4 7 8z"/><path d="M9 18l2-3 1.5 1.5"/>'),
  eye: svg('<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  germ: svg('<circle cx="12" cy="12" r="5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.5 3.5M15.5 15.5 19 19M5 19l3.5-3.5M15.5 8.5 19 5"/>'),
  magnet: svg('<path d="M6 3v9a6 6 0 0 0 12 0V3h-4v9a2 2 0 0 1-4 0V3z"/><path d="M6 7h4M14 7h4"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
};

// colour emoji (pictographs, transport, symbols with emoji presentation) and their variation selectors;
// the plain text dingbats the UI uses on purpose (✦ ✶ ✓ ✔) are kept
const EMOJI_RE = /(?![\u2726\u2736\u2713\u2714])[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{23E9}-\u{23FA}\u{231A}\u{231B}]\u{FE0F}?\u{200D}?\s?|\u{FE0F}/gu;
export const noEmoji = (s) => (typeof s === 'string' ? s.replace(EMOJI_RE, '') : s);
