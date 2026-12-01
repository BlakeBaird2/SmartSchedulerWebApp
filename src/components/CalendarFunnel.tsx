/**
 * The home page's picture: the calendars a student juggles (Google Calendar,
 * Canvas, Apple Calendar, Learning Suite) as icons in a low arch, with arrows
 * from each down into the laptop below (passed in as children).
 *
 * Drawn on the server. Where the browser supports scroll-driven animations, the
 * arrows draw themselves in as the section scrolls into view; otherwise, and for
 * anyone who prefers less motion, they're simply there.
 *
 * The icons (public/landing/*.webp) are sketches that name the calendars
 * Schedule Smart reads, not an endorsement by their makers.
 */

/** The picture's coordinates: about as wide as the laptop below (1000), 290 tall; the laptop's lid starts at the bottom edge. */
const W = 1000;
const H = 290;

/** Which arrows to draw (being chosen). */
export type ArrowStyle = "flow" | "dots" | "merge";
const ARROWS: ArrowStyle = "flow";

type Point = [number, number];
type Curve = [Point, Point, Point, Point];
type Source = { id: string; src: string; at: Point; tilt: number; arrow: Curve; color: string };

/** Left to right in a low arch, each with its arrow: from under it, curving down onto the laptop's lid. */
const SOURCES: Source[] = [
  {
    id: "google",
    src: "/landing/google-calendar.webp",
    at: [160, 118],
    tilt: -6,
    color: "#4f8df5",
    arrow: [
      [196, 196],
      [212, 246],
      [318, 232],
      [346, 276],
    ],
  },
  {
    id: "canvas",
    src: "/landing/canvas.webp",
    at: [388, 76],
    tilt: 0,
    color: "#e5483a",
    arrow: [
      [404, 152],
      [426, 196],
      [446, 230],
      [446, 276],
    ],
  },
  {
    id: "apple",
    src: "/landing/apple-calendar.webp",
    at: [612, 76],
    tilt: 3,
    color: "#8e8e93",
    arrow: [
      [596, 152],
      [574, 196],
      [554, 230],
      [554, 276],
    ],
  },
  {
    id: "learning-suite",
    src: "/landing/learning-suite.webp",
    at: [840, 118],
    // Mirrors Google Calendar's tilt on the other side.
    tilt: 6,
    color: "#2563d9",
    arrow: [
      [804, 196],
      [788, 246],
      [682, 232],
      [654, 276],
    ],
  },
];

/** Merge: where the four lines meet before one arrow goes on into the laptop. */
const JOIN: Point = [500, 236];
const TRUNK_END: Point = [500, 278];

const path = ([a, b, c, d]: Curve) => `M${a[0]} ${a[1]} C${b[0]} ${b[1]} ${c[0]} ${c[1]} ${d[0]} ${d[1]}`;

/** Each source's line for "merge": down from its icon, arriving straight down at the join so the four become one. */
const toJoin = ({ arrow: [a] }: Source): Curve => [a, [a[0], a[1] + 34], [JOIN[0] + (a[0] - JOIN[0]) * 0.2, JOIN[1] - 30], JOIN];

const unit = (from: Point, to: Point): Point => {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
};
const r1 = (v: number) => Math.round(v * 10) / 10;

/** A filled, rounded arrowhead with its tip at the curve's end, pointing the way the curve arrives. */
function filledHead(c: Curve, size = 17): string {
  const [, , from, tip] = c;
  const [ux, uy] = unit(from, tip);
  const base: Point = [tip[0] - ux * size, tip[1] - uy * size];
  const half = size * 0.62;
  const l: Point = [base[0] - uy * half, base[1] + ux * half];
  const r: Point = [base[0] + uy * half, base[1] - ux * half];
  return `M${r1(l[0])} ${r1(l[1])} L${tip[0]} ${tip[1]} L${r1(r[0])} ${r1(r[1])} Z`;
}

/** An open chevron at the curve's end. */
function chevron(c: Curve, size = 16): string {
  const [, , from, tip] = c;
  const [ux, uy] = unit(from, tip);
  const side = (angle: number) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return [tip[0] - size * (ux * cos - uy * sin), tip[1] - size * (ux * sin + uy * cos)].map(r1);
  };
  const [l, r] = [side(0.6), side(-0.6)];
  return `M${l[0]} ${l[1]} L${tip[0]} ${tip[1]} L${r[0]} ${r[1]}`;
}

/** The curve stopped short of its tip, so a filled head covers the end cleanly. */
function shortened([a, b, c, d]: Curve, by = 10): Curve {
  const [ux, uy] = unit(c, d);
  return [a, b, c, [r1(d[0] - ux * by), r1(d[1] - uy * by)]];
}

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

function Arrows({ style }: { style: ArrowStyle }) {
  if (style === "merge") {
    const trunk: Curve = [JOIN, [JOIN[0], JOIN[1] + 14], [TRUNK_END[0], TRUNK_END[1] - 14], TRUNK_END];
    return (
      <>
        {SOURCES.map((s) => (
          <g key={s.id} className="ss-funnel-arrow ss-funnel-feed">
            <path d={path(toJoin(s))} pathLength={1} style={{ stroke: s.color }} />
          </g>
        ))}
        <g className="ss-funnel-arrow ss-funnel-trunk">
          <path d={path(shortened(trunk, 12))} pathLength={1} />
          <path className="ss-funnel-head" d={filledHead(trunk, 20)} />
        </g>
      </>
    );
  }
  return SOURCES.map((s) => (
    <g key={s.id} className="ss-funnel-arrow">
      <path d={path(style === "flow" ? shortened(s.arrow) : s.arrow)} pathLength={1} />
      <path className="ss-funnel-head" d={style === "flow" ? filledHead(s.arrow) : chevron(s.arrow)} />
    </g>
  ));
}

export function CalendarFunnel({ children }: { children: React.ReactNode }) {
  return (
    <div className="ss-funnel" data-arrows={ARROWS}>
      <div
        className="ss-funnel-art"
        role="img"
        aria-label="Google Calendar, Canvas, Apple Calendar and Learning Suite, with arrows from each pointing down into Schedule Smart on a laptop."
      >
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden>
          <Arrows style={ARROWS} />
        </svg>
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
