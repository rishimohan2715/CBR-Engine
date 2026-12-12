"use client";

import Logo from "@/components/Logo";

const FEATURES = [
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
      </svg>
    ),
    title: "Real-Time WebGL2 Pipeline",
    desc: "Multi-pass GPU rendering with clarity, texture, dehaze, bloom, film halation, and lens flare — all at 60fps.",
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </svg>
    ),
    title: "AI Copilot Grading",
    desc: "Describe the look you want. The AI analyzes your image and dials in every slider — exposure, color wheels, HSL, curves.",
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
        <circle cx="12" cy="13" r="3" />
      </svg>
    ),
    title: "RAW File Support",
    desc: "Load CR3, NEF, ARW, DNG, and JPEG files directly in the browser. EXIF extraction, pixel analysis — all client-side.",
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
    ),
    title: "Lightroom .xmp Export",
    desc: "Every edit maps to Adobe Camera Raw parameters. Export a .xmp preset file and apply it in Lightroom instantly.",
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <polyline points="21 15 16 10 5 21" />
      </svg>
    ),
    title: "Film Halation & Lens Flare",
    desc: "Authentic film halation with tunable tint, plus screen-space lens flare with ghost images and anamorphic streaks.",
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
        <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
      </svg>
    ),
    title: "RGB Parade & Scopes",
    desc: "Live RGB Parade scope reads the graded canvas at 8fps. See clipping, color balance, and exposure in real time.",
  },
];

interface Props {
  onGetStarted: () => void;
}

export default function LandingHero({ onGetStarted }: Props) {
  return (
    <div className="relative overflow-hidden">
      {/* Animated gradient orbs */}
      <div className="pointer-events-none absolute -top-40 left-1/4 h-[500px] w-[500px] rounded-full bg-amber-500/10 blur-[120px] animate-pulse" />
      <div className="pointer-events-none absolute -top-20 right-1/4 h-[400px] w-[400px] rounded-full bg-orange-600/8 blur-[100px] animate-pulse [animation-delay:1s]" />

      <div className="mx-auto max-w-5xl px-6 py-24 sm:py-32 text-center">
        {/* Logo */}
        <div className="mx-auto mb-8 flex h-20 w-20 items-center justify-center rounded-3xl border border-neon/25 bg-gradient-to-br from-neon/15 to-transparent shadow-[0_0_60px_-12px_rgba(245,158,11,0.5)]">
          <Logo size={44} />
        </div>

        {/* Badge */}
        <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-neon/30 bg-neon/10 px-4 py-1.5">
          <span className="h-2 w-2 rounded-full bg-neon animate-pulse" />
          <span className="font-mono text-xs uppercase tracking-widest text-neon">
            RAW &middot; Live &middot; AI &middot; WebGL2
          </span>
        </div>

        {/* Headline */}
        <h1 className="mx-auto max-w-3xl bg-gradient-to-b from-white via-white to-gray-400 bg-clip-text text-5xl font-bold tracking-tight text-transparent sm:text-7xl leading-[1.1]">
          Color Grade Photos{" "}
          <span className="bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-transparent">
            In Your Browser
          </span>
        </h1>

        {/* Subheadline */}
        <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-gray-400 sm:text-xl">
          A professional RAW photo editor with AI copilot grading, real-time GPU
          rendering, film halation, lens flare, and instant Lightroom .xmp export.
          Everything runs locally — your photos never leave your device.
        </p>

        {/* CTA */}
        <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
          <button
            onClick={onGetStarted}
            className="group relative inline-flex items-center gap-2 rounded-2xl bg-neon px-8 py-4 text-base font-bold text-black shadow-[0_0_40px_-8px_rgba(245,158,11,0.6)] transition hover:bg-amber-400 hover:shadow-[0_0_50px_-6px_rgba(245,158,11,0.8)]"
          >
            Start Editing
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="transition group-hover:translate-x-0.5"
            >
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </button>
          <span className="text-sm text-gray-500">
            No sign-up. No upload. 100% client-side.
          </span>
        </div>

        {/* Tech badges */}
        <div className="mt-16 flex flex-wrap justify-center gap-3">
          {["Next.js 16", "React 19", "WebGL2", "Vercel AI SDK", "Zustand", "TypeScript"].map((t) => (
            <span
              key={t}
              className="rounded-full border border-edge bg-black/40 px-3 py-1 text-xs text-gray-500 backdrop-blur"
            >
              {t}
            </span>
          ))}
        </div>
      </div>

      {/* Features grid */}
      <div className="mx-auto max-w-6xl px-6 pb-24">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="group rounded-2xl border border-edge bg-panel/60 p-6 transition hover:border-neon/30 hover:bg-neon/[0.03]"
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-edge bg-black/40 text-neon transition group-hover:border-neon/40 group-hover:shadow-[0_0_20px_-6px_rgba(245,158,11,0.4)]">
                {f.icon}
              </div>
              <h3 className="text-sm font-semibold text-gray-200 transition group-hover:text-neon">
                {f.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-gray-500">
                {f.desc}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Divider */}
      <div className="mx-auto max-w-5xl px-6">
        <div className="h-px bg-gradient-to-r from-transparent via-edge to-transparent" />
      </div>
    </div>
  );
}
