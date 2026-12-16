// ScrollStory — the lightweight, scroll-driven animation layer added
// 2026-12-15 at the owner's request, modelled on the reference reel he
// sent (a logistics site where one container travels through the whole
// page: crane lifts it off the stack, it lands on a truck, the truck
// drives into a dark services scene, two panels open like doors, and
// headings reveal letter by letter over giant faded background words).
//
// Deliberately NOT a second 3D scene: the real 360° truck at the top of
// the page (Truck3D.tsx) is untouched and stays the only heavy piece.
// Everything here is one inline SVG plus CSS transforms/opacity driven
// by scroll progress read in a rAF loop that only runs while the
// journey is on screen — cheap on
// phones, no extra downloads, no libraries.
//
// prefers-reduced-motion gets a static version: no tall sticky scroll
// track, no scramble, no parallax — the container simply sits on the
// truck with all the words readable at once. Headings elsewhere also
// render plain for reduced-motion visitors, and every heading's real
// text is present in the DOM before any animation runs (the reveal is
// an entrance animation added when the heading approaches the
// viewport), so nothing is ever hidden waiting on JavaScript.

import { useEffect, useRef, useState } from "react";

/* ------------------------------ small helpers ------------------------------ */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Smooth 0→1 ramp of progress `p` between `a` and `b`. */
function seg(p: number, a: number, b: number): number {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function mixHex(c1: string, c2: string, t: number): string {
  const n = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
  const r = Math.round(lerp(n(c1, 1), n(c2, 1), t));
  const g = Math.round(lerp(n(c1, 3), n(c2, 3), t));
  const b = Math.round(lerp(n(c1, 5), n(c2, 5), t));
  return `rgb(${r},${g},${b})`;
}

/** Opacity for a caption that fades in at `start` and out at `end`. */
function windowOpacity(p: number, start: number, end: number): number {
  return seg(p, start, start + 0.05) * (1 - seg(p, end - 0.05, end));
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/** True once the referenced element approaches the viewport (once only). */
function useInView<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      // Start a little before the heading scrolls into sight so the
      // reveal is already playing as it enters, never after.
      { rootMargin: "0px 0px 80px 0px", threshold: 0.1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, inView };
}

/* --------------------------- heading text reveal --------------------------- */

export type HeadingSegment = { text: string; className?: string };

const SCRAMBLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#/";

/**
 * Staggered word-rise reveal for section headings, with an optional
 * scramble (letters cycle, then settle left-to-right into the real
 * text) for the biggest headings — the reel's text treatment.
 * The exact heading text is always in the DOM (sr-only copy for
 * assistive tech, visual copy aria-hidden), and before the reveal
 * triggers the visual copy is simply the plain heading, so a
 * no-JavaScript or reduced-motion visit loses nothing.
 */
export function AnimatedHeadingText({
  segments,
  scramble = false,
}: {
  segments: HeadingSegment[];
  scramble?: boolean;
}) {
  const reduced = usePrefersReducedMotion();
  const { ref, inView } = useInView<HTMLSpanElement>();
  const fullText = segments.map((s) => s.text).join("");
  const [display, setDisplay] = useState(fullText);

  useEffect(() => {
    if (!scramble || reduced || !inView) return;
    let frame = 0;
    const totalFrames = 26; // ~0.7s at 28ms
    const id = window.setInterval(() => {
      frame += 1;
      const resolved = Math.floor((frame / totalFrames) * fullText.length);
      if (frame >= totalFrames) {
        setDisplay(fullText);
        window.clearInterval(id);
        return;
      }
      setDisplay(
        fullText
          .split("")
          .map((ch, i) => {
            if (i < resolved || !/[A-Za-z0-9]/.test(ch)) return ch;
            const pick =
              SCRAMBLE_CHARS[
                Math.floor(Math.random() * SCRAMBLE_CHARS.length)
              ] ?? "#";
            return ch === ch.toLowerCase() ? pick.toLowerCase() : pick;
          })
          .join(""),
      );
    }, 28);
    return () => window.clearInterval(id);
  }, [scramble, reduced, inView, fullText]);

  if (reduced) {
    return (
      <>
        {segments.map((s, i) => (
          <span key={i} className={s.className}>
            {s.text}
          </span>
        ))}
      </>
    );
  }

  let offset = 0;
  let wordIndex = 0;
  return (
    <>
      <span className="sr-only">{fullText}</span>
      <span ref={ref} aria-hidden="true">
        {segments.map((s, si) => {
          const start = offset;
          offset += s.text.length;
          if (scramble) {
            return (
              <span key={si} className={s.className}>
                {display.slice(start, start + s.text.length)}
              </span>
            );
          }
          return (
            <span key={si} className={s.className}>
              {s.text.split(/(\s+)/).map((part, pi) => {
                if (!part.trim()) return part;
                const delay = wordIndex * 70;
                wordIndex += 1;
                return (
                  <span
                    key={pi}
                    className={`inline-block ${s.className ?? ""} ${inView ? "rx-word-rise" : ""}`}
                    style={{ animationDelay: `${delay}ms` }}
                  >
                    {part}
                  </span>
                );
              })}
            </span>
          );
        })}
      </span>
    </>
  );
}

/* ------------------------- giant background word --------------------------- */

/**
 * The reel's oversized faded typography behind a section. Purely
 * decorative (aria-hidden, pointer-events-none); drifts sideways as
 * the section passes through the viewport via a CSS scroll-driven
 * animation where supported, and simply sits still everywhere else
 * (including reduced-motion — see theme.css).
 */
export function GiantWord({
  word,
  className = "",
}: {
  word: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`rx-giant pointer-events-none absolute select-none whitespace-nowrap font-condensed font-bold uppercase leading-none ${className}`}
    >
      {word}
    </span>
  );
}

/* ------------------------------ the journey -------------------------------- */

const JOURNEY_SERVICES = [
  "Load Finding",
  "Rate Negotiation",
  "Paperwork Handled",
  "24/7 Dispatcher Support",
];

/** One container box in the stack / on the truck. */
function ContainerBox({
  x,
  y,
  fill,
  stripe,
  label,
}: {
  x: number;
  y: number;
  fill: string;
  stripe: string;
  label?: string;
}) {
  return (
    <g>
      <rect x={x} y={y} width={300} height={72} rx={4} fill={fill} stroke="rgba(255,255,255,0.55)" strokeWidth={2} />
      <rect x={x} y={y} width={300} height={10} fill={stripe} />
      {Array.from({ length: 9 }, (_, i) => (
        <line
          key={i}
          x1={x + 34 + i * 30}
          y1={y + 14}
          x2={x + 34 + i * 30}
          y2={y + 66}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth={5}
        />
      ))}
      {label ? (
        <text
          x={x + 150}
          y={y + 50}
          textAnchor="middle"
          fill="#0a1f3d"
          fontSize={27}
          fontWeight={700}
          fontFamily="'Barlow Condensed', sans-serif"
          letterSpacing={2}
        >
          {label}
        </text>
      ) : null}
    </g>
  );
}

function Wheel({ cx, cy, r, rotate }: { cx: number; cy: number; r: number; rotate: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#0b1526" stroke="rgba(255,255,255,0.7)" strokeWidth={3} />
      <g transform={`rotate(${rotate} ${cx} ${cy})`} stroke="rgba(255,255,255,0.65)" strokeWidth={4}>
        <line x1={cx - r + 5} y1={cy} x2={cx + r - 5} y2={cy} />
        <line x1={cx} y1={cy - r + 5} x2={cx} y2={cy + r - 5} />
      </g>
      <circle cx={cx} cy={cy} r={6} fill="#c8102e" />
    </g>
  );
}

/**
 * The 2D scene at journey progress `p` (0 = container on the stack,
 * ~0.46 = landed on the truck, 0.68 = truck driven off to the right).
 * `staticMode` freezes the landed moment with the crane gone, for the
 * reduced-motion version.
 */
function JourneyScene({ p, staticMode = false }: { p: number; staticMode?: boolean }) {
  const lift = seg(p, 0.04, 0.2);
  const carry = seg(p, 0.2, 0.4);
  const lower = seg(p, 0.36, 0.46);
  const drive = staticMode ? 0 : seg(p, 0.48, 0.68);

  // The travelling container: stack top → lifted → across → onto trailer.
  const cx = lerp(60, 585, carry) + drive * 330;
  const cy = lerp(lerp(268, 138, lift), 326, lower);

  const gantryOpacity = staticMode ? 0 : 1 - seg(p, 0.46, 0.56);
  const stackOpacity = 1 - drive * 0.75;
  const trolleyX = cx + 150;
  const dashOffset = -((p * 900) % 120);

  return (
    <svg
      viewBox="0 0 1200 560"
      className="h-auto w-full"
      role="img"
      aria-label="Animation: a container is lifted from a stack by a crane, placed on a RoadxSolutions truck, and the truck drives away"
    >
      {/* gantry crane */}
      <g opacity={gantryOpacity} stroke="rgba(255,255,255,0.75)" strokeWidth={7}>
        <line x1={36} y1={470} x2={36} y2={84} />
        <line x1={990} y1={470} x2={990} y2={84} />
        <line x1={20} y1={84} x2={1010} y2={84} />
        <line x1={36} y1={150} x2={110} y2={84} strokeWidth={4} />
        <line x1={990} y1={150} x2={916} y2={84} strokeWidth={4} />
      </g>
      <g opacity={gantryOpacity}>
        <rect x={trolleyX - 34} y={66} width={68} height={30} rx={4} fill="#c8102e" />
        <line x1={trolleyX - 110} y1={96} x2={cx + 26} y2={cy} stroke="rgba(255,255,255,0.8)" strokeWidth={3} />
        <line x1={trolleyX + 110} y1={96} x2={cx + 274} y2={cy} stroke="rgba(255,255,255,0.8)" strokeWidth={3} />
        <rect x={cx + 8} y={cy - 12} width={284} height={12} fill="#c8102e" />
      </g>

      {/* container stack (left) */}
      <g opacity={stackOpacity} transform={`translate(${-drive * 110} 0)`}>
        <ContainerBox x={60} y={398} fill="#12294d" stripe="#c8102e" />
        <ContainerBox x={60} y={322} fill="#1b3a68" stripe="rgba(255,255,255,0.35)" />
        <ContainerBox x={392} y={398} fill="#0e2242" stripe="rgba(255,255,255,0.3)" />
      </g>

      {/* speed lines while driving */}
      <g opacity={drive * (1 - drive) * 2.4} stroke="rgba(255,255,255,0.5)" strokeWidth={5} strokeLinecap="round">
        <line x1={180} y1={330} x2={330} y2={330} />
        <line x1={120} y1={372} x2={320} y2={372} />
        <line x1={200} y1={414} x2={340} y2={414} />
      </g>

      {/* truck: trailer chassis + cab, container lands on the trailer */}
      <g transform={`translate(${drive * 330} 0)`}>
        <rect x={560} y={398} width={380} height={16} fill="#e8eef6" />
        <rect x={560} y={414} width={380} height={8} fill="#c8102e" />
        {/* cab */}
        <path
          d="M940 470 L940 330 Q940 316 954 316 L1006 316 L1058 372 Q1066 380 1078 382 L1108 388 Q1122 391 1122 406 L1122 470 Z"
          fill="#f4f7fb"
          stroke="rgba(10,31,61,0.35)"
          strokeWidth={2}
        />
        <path d="M956 332 L1000 332 L1042 376 L956 376 Z" fill="#0a1f3d" />
        <rect x={940} y={398} width={182} height={14} fill="#c8102e" />
        <rect x={1096} y={414} width={26} height={16} rx={3} fill="#ffd34d" />
        <Wheel cx={648} cy={446} r={27} rotate={drive * 560} />
        <Wheel cx={716} cy={446} r={27} rotate={drive * 560} />
        <Wheel cx={1016} cy={446} r={29} rotate={drive * 560} />
      </g>

      {/* the travelling container (drawn last, above crane cables' load) */}
      <ContainerBox x={cx} y={cy} fill="#ffffff" stripe="#c8102e" label="RoadxSolutions" />

      {/* road */}
      <line x1={0} y1={474} x2={1200} y2={474} stroke="rgba(255,255,255,0.55)" strokeWidth={3} />
      <g stroke="#c8102e" strokeWidth={6} strokeLinecap="round">
        {Array.from({ length: 12 }, (_, i) => (
          <line key={i} x1={i * 120 + dashOffset} y1={498} x2={i * 120 + dashOffset + 62} y2={498} />
        ))}
      </g>
    </svg>
  );
}

/** Phase caption with a short scramble as each new phase arrives. */
function PhaseCaption({ text }: { text: string }) {
  const [display, setDisplay] = useState(text);
  useEffect(() => {
    let frame = 0;
    const totalFrames = 16;
    const id = window.setInterval(() => {
      frame += 1;
      const resolved = Math.floor((frame / totalFrames) * text.length);
      if (frame >= totalFrames) {
        setDisplay(text);
        window.clearInterval(id);
        return;
      }
      setDisplay(
        text
          .split("")
          .map((ch, i) =>
            i < resolved || ch === " "
              ? ch
              : (SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)] ?? "#"),
          )
          .join(""),
      );
    }, 30);
    return () => window.clearInterval(id);
  }, [text]);
  return <>{display}</>;
}

const PHASES = [
  { until: 0.34, caption: "FROM THE STACK", note: "Your freight, picked up and handled with care." },
  { until: 0.62, caption: "ONTO YOUR TRUCK", note: "Loaded, secured and ready to roll." },
  { until: 0.86, caption: "ON THE ROAD", note: "We find the loads. You keep the wheels turning." },
  { until: 1.01, caption: "WE DISPATCH. YOU DRIVE.", note: "" },
];
const JOURNEY_STEPS = ["Stack", "Truck", "Road", "Services"];

/**
 * The scroll journey between the hero and the Services section:
 * container stack → crane lift → onto the truck → truck drives into
 * the dark, service words stagger in → two trailer-door panels close
 * and open again onto a light panel that hands over to Services.
 * Background colour travels navy → near-black navy → white with it.
 */
export function ScrollJourney({ onSkip }: { onSkip: () => void }) {
  const reduced = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [p, setP] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const section = sectionRef.current;
    if (!section) return;
    let raf = 0;
    let running = false;
    let lastP = -1;

    // Progress is read in a rAF loop while the journey is on screen
    // rather than from scroll events: scroll events can be coalesced,
    // retargeted to an inner scroller, or simply not delivered by
    // some webviews, and a missed event would freeze the container
    // mid-journey. One rect read per frame, and state only changes
    // when progress actually moved, keeps this cheap on phones.
    const tick = () => {
      if (!running) return;
      const rect = section.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      if (travel > 0) {
        const next = clamp01(-rect.top / travel);
        if (Math.abs(next - lastP) > 0.0005) {
          lastP = next;
          setP(next);
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    const start = () => {
      if (running) return;
      running = true;
      raf = window.requestAnimationFrame(tick);
    };
    const stop = () => {
      running = false;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    };

    if (typeof IntersectionObserver === "undefined") {
      start();
      return stop;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) start();
        else stop();
      },
      { rootMargin: "120px 0px" },
    );
    io.observe(section);
    return () => {
      io.disconnect();
      stop();
    };
  }, [reduced]);

  if (reduced) {
    // Static fallback: same story in one still frame, all words
    // readable, no sticky scroll track to travel through.
    return (
      <section aria-label="From the stack to the road" className="relative overflow-hidden bg-[#0a1f3d] py-14 sm:py-20">
        <GiantWord word="Dispatch" className="right-0 top-2 text-[24vw] text-white/[0.05] lg:text-[15rem]" />
        <div className="relative mx-auto max-w-6xl px-4">
          <p className="font-condensed text-sm font-bold uppercase tracking-[0.3em] text-white/70">
            From the stack to the road
          </p>
          <h2 className="mt-3 font-condensed text-4xl font-bold uppercase leading-none text-white sm:text-6xl">
            We Dispatch. <span className="text-[#c8102e]">You Drive.</span>
          </h2>
          <div className="mt-8">
            <JourneyScene p={0.46} staticMode />
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-8 gap-y-2 font-condensed text-xl font-bold uppercase tracking-wide text-white">
            {JOURNEY_SERVICES.map((s) => (
              <li key={s} className="flex items-center gap-2">
                <span className="h-2 w-2 bg-[#c8102e]" aria-hidden="true" /> {s}
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }

  const light = seg(p, 0.68, 0.88);
  const bg =
    p < 0.5
      ? mixHex("#0a1f3d", "#050f22", seg(p, 0.1, 0.5))
      : mixHex("#050f22", "#ffffff", light);
  const phase = PHASES.find((ph) => p < ph.until) ?? PHASES[PHASES.length - 1]!;
  const doorsClose = seg(p, 0.7, 0.84);
  const doorsOpen = seg(p, 0.885, 1);
  const doorShift = (1 - doorsClose + doorsOpen) * 102;
  const finalOpacity = seg(p, 0.83, 0.89);

  return (
    <section
      ref={sectionRef}
      aria-label="Scroll animation: a container travels from the stack onto a RoadxSolutions truck"
      className="relative h-[300svh] sm:h-[330svh]"
    >
      <div
        className="sticky top-16 flex h-[calc(100svh-4rem)] flex-col overflow-hidden"
        style={{ backgroundColor: bg }}
      >
        {/* giant faded word, crossfading as the section lightens */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-[6%] select-none whitespace-nowrap font-condensed text-[26vw] font-bold uppercase leading-none text-white/[0.06] lg:text-[17rem]"
          style={{
            opacity: 1 - light,
            transform: `translateX(${-p * 12}%)`,
          }}
        >
          Dispatch
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-[6%] select-none whitespace-nowrap font-condensed text-[26vw] font-bold uppercase leading-none text-[#0a1f3d]/[0.06] lg:text-[17rem]"
          style={{
            opacity: light,
            transform: `translateX(${-p * 12}%)`,
          }}
        >
          Dispatch
        </span>

        <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between px-4 pb-20 pt-8 sm:pt-10">
          <div>
          <p
            aria-hidden="true"
            className="font-condensed text-sm font-bold uppercase tracking-[0.35em]"
            style={{ color: mixHex("#ffffff", "#0a1f3d", light), opacity: 0.75 }}
          >
            Keep scrolling
          </p>
          <h2
            className="mt-2 min-h-[1.05em] font-condensed text-4xl font-bold uppercase leading-[1.02] sm:text-6xl lg:text-7xl"
            style={{ color: mixHex("#ffffff", "#0a1f3d", light) }}
          >
            <span className="sr-only">From the stack, onto your truck, on the road — we dispatch, you drive.</span>
            <span aria-hidden="true">
              <PhaseCaption key={phase.caption} text={phase.caption} />
            </span>
          </h2>
          <p
            aria-hidden="true"
            className="mt-3 min-h-[1.6em] text-lg font-medium sm:text-xl"
            style={{ color: mixHex("#ffffff", "#0a1f3d", light), opacity: 0.8 }}
          >
            {phase.note}
          </p>
          </div>

          <div aria-hidden="true" className="mt-2 sm:mt-4">
            <JourneyScene p={p} />
          </div>

          <div>
          {/* service words stagger in as the truck drives */}
          <ul aria-hidden="true" className="flex min-h-[3.4em] flex-wrap content-start gap-x-7 gap-y-1.5 font-condensed text-lg font-bold uppercase tracking-wide text-white sm:min-h-[1.7em] sm:text-2xl">
            {JOURNEY_SERVICES.map((s, i) => {
              const on = seg(p, 0.5 + i * 0.045, 0.56 + i * 0.045);
              return (
                <li
                  key={s}
                  className="flex items-center gap-2"
                  style={{
                    opacity: on * (1 - seg(p, 0.68, 0.76)),
                    transform: `translateY(${(1 - on) * 16}px)`,
                  }}
                >
                  <span className="h-2 w-2 shrink-0 bg-[#c8102e]" /> {s}
                </li>
              );
            })}
          </ul>
          {/* step rail: where the container is in its journey */}
          <ol aria-hidden="true" className="mt-5 flex items-center gap-2 font-condensed text-sm font-bold uppercase tracking-[0.18em] sm:gap-3 sm:text-base">
            {JOURNEY_STEPS.map((step, i) => {
              const activeStep = Math.min(3, Math.floor(p * 4));
              const on = i <= activeStep;
              return (
                <li key={step} className="flex items-center gap-2 sm:gap-3">
                  <span
                    className="flex items-center gap-2"
                    style={{
                      color: on ? "#c8102e" : mixHex("#ffffff", "#0a1f3d", light),
                      opacity: on ? 1 : 0.45,
                    }}
                  >
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-[11px] ${on ? "border-[#c8102e]" : "border-current"}`}>
                      {i + 1}
                    </span>
                    <span className="hidden min-[420px]:inline">{step}</span>
                  </span>
                  {i < JOURNEY_STEPS.length - 1 ? (
                    <span className="h-px w-5 bg-current opacity-30 sm:w-10" style={{ color: mixHex("#ffffff", "#0a1f3d", light) }} />
                  ) : null}
                </li>
              );
            })}
          </ol>
          </div>
        </div>

        {/* final light panel the doors open onto */}
        <div
          aria-hidden={finalOpacity < 0.5}
          className="absolute inset-0 flex flex-col items-center justify-center bg-white px-4 text-center"
          style={{ opacity: finalOpacity, pointerEvents: finalOpacity > 0.9 ? "auto" : "none" }}
        >
          <p className="font-condensed text-sm font-bold uppercase tracking-[0.35em] text-[#c8102e]">
            RoadxSolutions
          </p>
          <p className="mt-3 font-condensed text-5xl font-bold uppercase leading-[0.98] text-[#0a1f3d] sm:text-7xl">
            We Dispatch.
            <span className="block text-[#c8102e]">You Drive.</span>
          </p>
          <p className="mt-4 max-w-md text-lg text-[#4c5a70]">
            Every service your truck needs is right below — loads, paperwork, compliance and support.
          </p>
          <span aria-hidden="true" className="rx-bob mt-7 text-3xl font-bold text-[#c8102e]">↓</span>
        </div>

        {/* two trailer-door panels: close over the scene, then open */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex">
          <div
            className="relative flex w-1/2 items-center justify-end overflow-hidden border-r-4 border-[#c8102e] bg-[#0a1f3d]"
            style={{
              transform: `translateX(${-doorShift}%)`,
              backgroundImage:
                "repeating-linear-gradient(90deg, rgba(255,255,255,0.05) 0 3px, transparent 3px 56px)",
            }}
          >
            <span className="pr-1 font-condensed text-4xl font-bold text-white sm:text-6xl">Roadx</span>
          </div>
          <div
            className="relative flex w-1/2 items-center justify-start overflow-hidden border-l-4 border-[#c8102e] bg-[#0a1f3d]"
            style={{
              transform: `translateX(${doorShift}%)`,
              backgroundImage:
                "repeating-linear-gradient(90deg, rgba(255,255,255,0.05) 0 3px, transparent 3px 56px)",
            }}
          >
            <span className="pl-1 font-condensed text-4xl font-bold text-white sm:text-6xl">Solutions</span>
          </div>
        </div>

        {/* progress + skip */}
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-white/15">
          <div className="h-full bg-[#c8102e]" style={{ width: `${p * 100}%` }} />
        </div>
        <button
          type="button"
          onClick={onSkip}
          className="absolute bottom-4 left-4 z-10 rounded-md bg-[var(--accent)] px-4 py-2 font-condensed text-base font-bold uppercase tracking-wider text-[var(--on-accent)] shadow-lg shadow-black/30 hover:brightness-110"
        >
          Skip to Services ↓
        </button>
      </div>
    </section>
  );
}
