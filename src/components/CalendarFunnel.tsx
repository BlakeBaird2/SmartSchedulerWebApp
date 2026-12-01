/**
 * The home page's picture: the calendars a student juggles (Google Calendar,
 * Canvas, Apple Calendar, Learning Suite) as icons in a low arch, sitting just
 * above Schedule Smart on a laptop (passed in as children).
 *
 * Drawn on the server. Where the browser supports scroll-driven animations, the
 * icons settle in as the section scrolls into view; otherwise, and for anyone
 * who prefers less motion, they're simply there.
 *
 * The icons (public/landing/*.webp) are sketches that name the calendars
 * Schedule Smart reads, not an endorsement by their makers.
 */

/** The picture's coordinates: about as wide as the laptop below (1000), 205 tall; the laptop's lid starts at the bottom edge. */
const W = 1000;
const H = 205;

type Source = { id: string; src: string; at: [number, number]; tilt: number };

/** Left to right in a low arch. */
const SOURCES: Source[] = [
  { id: "google", src: "/landing/google-calendar.webp", at: [170, 116], tilt: -6 },
  { id: "canvas", src: "/landing/canvas.webp", at: [390, 82], tilt: 0 },
  { id: "apple", src: "/landing/apple-calendar.webp", at: [610, 82], tilt: 3 },
  // Mirrors Google Calendar's tilt on the other side.
  { id: "learning-suite", src: "/landing/learning-suite.webp", at: [830, 116], tilt: 6 },
];

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

export function CalendarFunnel({ children }: { children: React.ReactNode }) {
  return (
    <div className="ss-funnel">
      <div className="ss-funnel-art" role="img" aria-label="Google Calendar, Canvas, Apple Calendar and Learning Suite, above Schedule Smart on a laptop.">
        {SOURCES.map((s) => (
          // Plain <img>: small fixed sketches; nothing for the image optimiser to do.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={s.id}
            className="ss-funnel-icon"
            src={s.src}
            alt=""
            width={180}
            height={180}
            decoding="async"
            style={{ left: pct(s.at[0], W), top: pct(s.at[1], H), rotate: `${s.tilt}deg` }}
          />
        ))}
      </div>

      {children}
    </div>
  );
}
