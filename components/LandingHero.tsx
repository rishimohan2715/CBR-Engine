"use client";

import Logo from "@/components/Logo";

const FEATURES = [
  { number: "01", title: "RAW to ready", text: "Open CR3, NEF, ARW, DNG, and JPEG files directly in your browser." },
  { number: "02", title: "Shape the light", text: "Work with curves, color, local masks, film halation, and lens flare." },
  { number: "03", title: "Take it with you", text: "Export a finished image or a Lightroom XMP preset when the grade is right." },
];

function StudioGraphics() {
  const curve = "M12 118 C48 116 58 100 82 96 S118 94 136 78 S165 57 184 53 S214 50 238 14";
  return (
    <div className="relative mx-auto h-[390px] w-full max-w-[560px] sm:h-[440px]" aria-hidden="true">
      <div className="absolute inset-[8%_5%] rounded-full bg-amber-300/[0.045] blur-[70px]" />
      <div className="absolute left-[12%] top-[12%] h-[74%] w-[74%] rounded-full border border-white/[0.055]" />
      <div className="absolute left-[22%] top-[22%] h-[54%] w-[54%] rounded-full border border-white/[0.05]" />
      <div className="absolute left-[32%] top-[32%] h-[34%] w-[34%] rounded-full border border-amber-300/10" />
      <div className="absolute left-[48%] top-[1%] h-[96%] w-px bg-gradient-to-b from-transparent via-white/[0.08] to-transparent" />
      <div className="absolute left-[1%] top-[50%] h-px w-[96%] bg-gradient-to-r from-transparent via-white/[0.08] to-transparent" />

      <div className="absolute left-[5%] top-[15%] w-[250px] rounded-lg border border-white/10 bg-[#101317]/95 p-4 shadow-2xl backdrop-blur-md sm:left-[8%]">
        <div className="flex items-center justify-between text-[9px] uppercase tracking-[.18em] text-white/40"><span>Tone curve</span><span className="text-amber-300/80">RGB</span></div>
        <svg viewBox="0 0 250 132" className="mt-3 w-full overflow-visible">
          <path d="M12 12V118H238" fill="none" stroke="rgba(255,255,255,.12)" />
          <path d="M12 92H238M12 65H238M68 12V118M124 12V118M181 12V118" fill="none" stroke="rgba(255,255,255,.055)" />
          <path d={curve} fill="none" stroke="#f6bd42" strokeWidth="2.5" />
          <circle cx="136" cy="78" r="4" fill="#101317" stroke="#f6bd42" strokeWidth="2" />
        </svg>
      </div>

      <div className="absolute right-[2%] top-[38%] w-[205px] rounded-lg border border-white/10 bg-[#101317]/95 p-4 shadow-2xl backdrop-blur-md sm:right-[1%]">
        <div className="flex items-center justify-between text-[9px] uppercase tracking-[.18em] text-white/40"><span>Color balance</span><span>3-way</span></div>
        <div className="mt-5 flex justify-between">
          {[["#d48f42", "Shadows"], ["#9ca8aa", "Midtones"], ["#d9b96d", "Highlights"]].map(([color, label]) => (
            <div key={label} className="text-center">
              <div className="mx-auto h-10 w-10 rounded-full border border-white/15 shadow-[inset_0_0_12px_rgba(0,0,0,.45)]" style={{ background: `radial-gradient(circle at 36% 30%, ${color}, #22272a 72%)` }} />
              <span className="mt-2 block text-[8px] text-white/40">{label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute bottom-[10%] left-[12%] w-[210px] rounded-lg border border-white/10 bg-[#101317]/95 p-4 shadow-2xl backdrop-blur-md">
        <div className="flex items-center justify-between text-[9px] uppercase tracking-[.18em] text-white/40"><span>Light analysis</span><span className="text-emerald-300/70">Live</span></div>
        <div className="mt-4 flex h-12 items-end justify-center gap-[3px]">
          {[8, 12, 18, 25, 33, 41, 46, 42, 36, 29, 21, 16, 11, 7, 4].map((h, i) => <i key={i} className="block w-[5px] rounded-t-sm bg-gradient-to-t from-amber-500/30 to-amber-300/80" style={{ height: `${h}px` }} />)}
        </div>
        <div className="mt-2 flex justify-between font-mono text-[8px] text-white/30"><span>SHADOW</span><span>MID</span><span>HIGHLIGHT</span></div>
      </div>

      <div className="absolute right-[19%] top-[15%] flex h-11 w-11 items-center justify-center rounded-full border border-amber-300/25 bg-amber-200/[0.06] text-amber-200/80 shadow-[0_0_36px_rgba(245,158,11,.1)]">
        <span className="h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,.8)]" />
      </div>
      <span className="absolute bottom-[6%] right-[16%] font-mono text-[9px] uppercase tracking-[.2em] text-white/25">01 / Develop</span>
    </div>
  );
}

interface Props { onGetStarted: () => void }

export default function LandingHero({ onGetStarted }: Props) {
  return (
    <div className="relative overflow-hidden border-b border-white/[0.07] bg-[#090b0e] text-white">
      <div className="pointer-events-none absolute inset-0 opacity-[.12] [background-image:linear-gradient(rgba(255,255,255,.08)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.08)_1px,transparent_1px)] [background-size:72px_72px] [mask-image:linear-gradient(to_bottom,black,transparent_82%)]" />
      <div className="relative mx-auto max-w-[1280px] px-5 sm:px-8">
        <header className="flex h-[76px] items-center justify-between border-b border-white/[0.08]">
          <a href="#top" className="flex items-center gap-3" aria-label="CBR Engine home">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-300/[0.08]"><Logo size={23} /></span>
            <span className="text-[13px] font-semibold tracking-[.08em]">CBR <span className="font-normal text-white/45">/ ENGINE</span></span>
          </a>
          <div className="flex items-center gap-5 sm:gap-8">
            <span className="hidden items-center gap-2 text-[11px] text-white/45 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Runs on your device</span>
            <button onClick={onGetStarted} className="rounded-md border border-white/15 px-4 py-2 text-xs font-medium text-white/80 transition hover:border-amber-300/50 hover:text-white">Open editor <span aria-hidden="true">↗</span></button>
          </div>
        </header>

        <section id="top" className="grid min-h-[580px] items-center gap-8 py-10 sm:min-h-[620px] sm:py-12 lg:grid-cols-[1.05fr_.95fr] lg:gap-10 lg:py-14">
          <div className="max-w-[610px]">
            <p className="mb-5 flex items-center gap-3 text-[10px] font-medium uppercase tracking-[.22em] text-amber-300/85"><span className="h-px w-8 bg-amber-300/60" /> A considered photo workflow</p>
            <h1 className="text-[clamp(2.8rem,6.2vw,5.3rem)] font-semibold leading-[.99] tracking-[-.065em] text-[#f5f3ef]">Make the image<br />feel like <span className="font-serif font-normal italic tracking-[-.055em] text-amber-300">yours.</span></h1>
            <p className="mt-6 max-w-[490px] text-[15px] leading-7 text-[#a5a8ad] sm:text-base">A thoughtful RAW editor with precise color tools, local masks, and a live GPU preview. Your photographs stay in your browser.</p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button onClick={onGetStarted} className="group inline-flex items-center gap-3 rounded-md bg-amber-400 px-5 py-3 text-[13px] font-semibold text-[#19130a] transition hover:bg-amber-300">Start with a photo <span className="transition-transform group-hover:translate-x-1" aria-hidden="true">→</span></button>
              <span className="text-[11px] text-white/40">No account · No upload</span>
            </div>
            <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/[0.09] pt-5 text-[10px] uppercase tracking-[.14em] text-white/38"><span>CR3 · NEF · ARW · DNG</span><span>WebGL2 rendering</span><span>Lightroom XMP</span></div>
          </div>

          <StudioGraphics />
        </section>

        <section className="grid gap-px border-t border-white/[.08] bg-white/[.08] sm:grid-cols-3" aria-label="Features">
          {FEATURES.map((feature) => <article key={feature.number} className="bg-[#090b0e] py-6 sm:px-5 lg:py-7"><p className="font-mono text-[10px] text-amber-300/70">{feature.number}</p><h2 className="mt-2 text-[13px] font-medium text-white/85">{feature.title}</h2><p className="mt-1.5 max-w-[310px] text-[11px] leading-5 text-white/42">{feature.text}</p></article>)}
        </section>
      </div>
    </div>
  );
}
