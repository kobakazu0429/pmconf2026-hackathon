// Icons from the design mockup: outlined circles in the accent colour, filled pictograms.

export function MoreIcon() {
  return (
    <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
      <circle cx="14" cy="14" r="12.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="9.5" cy="14" r="1.3" fill="currentColor" />
      <circle cx="14" cy="14" r="1.3" fill="currentColor" />
      <circle cx="18.5" cy="14" r="1.3" fill="currentColor" />
    </svg>
  );
}

// A plain arrow, as on the timeline and detail mockups
export function BackIcon() {
  return (
    <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
      <path
        d="M23 14H6m7-7-7 7 7 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// A speech bubble with three dots: more actions for the record (detail screen)
export function MoreBubbleIcon() {
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <path
        d="M7 5h18a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H13l-6 5v-5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="10.5" cy="14" r="1.6" fill="currentColor" />
      <circle cx="16" cy="14" r="1.6" fill="currentColor" />
      <circle cx="21.5" cy="14" r="1.6" fill="currentColor" />
    </svg>
  );
}

// A box with an arrow out of it: save / share
export function ShareIcon() {
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <path
        d="M11 12H7.5v16h17V12H21"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M16 20V3.5m-5.5 5.5L16 3.5l5.5 5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function UploadIcon() {
  return (
    <svg viewBox="0 0 40 32" width="40" height="32" aria-hidden="true">
      <path
        fill="currentColor"
        d="M11 29h19a8 8 0 0 0 1.4-15.9A11 11 0 0 0 10.2 11 9 9 0 0 0 11 29z"
      />
      <path
        d="M20.5 25v-9.5m-4 4 4-4 4 4"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TimelineIcon() {
  return (
    <svg viewBox="0 0 32 36" width="32" height="36" aria-hidden="true">
      <rect x="10" y="3" width="19" height="30" rx="1.5" fill="currentColor" />
      {[10, 18, 26].map((y) => (
        <path
          key={y}
          d={`M12 ${y - 2.5}H7.5a2.5 2.5 0 0 0 0 5H12`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      ))}
      {[10, 18, 26].map((y) => (
        <path key={`gap${y}`} d={`M10 ${y - 1.2}v2.4`} stroke="#fff" strokeWidth="2" />
      ))}
    </svg>
  );
}
