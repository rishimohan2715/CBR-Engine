"use client";

import Logo from "@/components/Logo";

const FEATURES = [
  { number: "01", title: "RAW to ready", text: "Open CR3, NEF, ARW, DNG, and JPEG files directly in your browser." },
  { number: "02", title: "Shape the light", text: "Work with curves, color, local masks, film halation, and lens flare." },
  { number: "03", title: "Take it with you", text: "Export a finished image or a Lightroom XMP preset when the grade is right." },
];

function StudioGraphics() {
  return (
    <div className="relative mx-auto flex h-[300px] w-full max-w-[560px] items-center justify-center sm:h-[390px]" aria-hidden="true">
      <div className="absolute h-48 w-48 rounded-full bg-amber-400/[0.08] blur-[72px] sm:h-64 sm:w-64" />
      <div className="absolute h-52 w-52 rounded-full border border-amber-200/[0.08] sm:h-72 sm:w-72" />
      <div className="absolute h-64 w-64 rounded-full border border-white/[0.05] sm:h-[22rem] sm:w-[22rem]" />
      <div className="absolute h-px w-[80%] bg-gradient-to-r from-transparent via-white/[0.08] to-transparent" />
      <div className="absolute h-[80%] w-px bg-gradient-to-b from-transparent via-white/[0.08] to-transparent" />
      <div className="relative flex h-32 w-32 items-center justify-center rounded-full border border-amber-300/30 bg-[#0d0f11]/80 shadow-[0_0_70px_-14px_rgba(245,158,11,.45)] sm:h-40 sm:w-40">
        <div className="absolute inset-2 rounded-full border border-amber-100/10" />
        <div className="hero-logo-spin text-amber-300 drop-shadow-[0_0_18px_rgba(251,191,36,.7)]">
          <Logo size={92} />
        </div>
      </div>
      <span className="absolute bottom-[7%] font-mono text-[9px] uppercase tracking-[.22em] text-white/30">CBR · Color, brought to life</span>
    </div>
  );
}

interface Props { onGetStarted: () => void }

export default function LandingHero({ onGetStarted }: Props) {
  return (
    <div className="relative overflow-hidden border-b border-white/[0.07] bg-[#090b0e] text-white">
      <div className="pointer-events-none absolute inset-0 opacity-[.07] [background-image:linear-gradient(rgba(255,255,255,.07)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.07)_1px,transparent_1px)] [background-size:96px_96px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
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

        <section id="top" className="grid min-h-[520px] items-center gap-6 py-8 sm:min-h-[560px] sm:py-10 lg:grid-cols-[1.05fr_.95fr] lg:gap-10 lg:py-12">
          <div className="max-w-[610px]">
            <p className="mb-5 flex items-center gap-3 text-[10px] font-medium uppercase tracking-[.22em] text-amber-300/85"><span className="h-px w-8 bg-amber-300/60" /> A considered photo workflow</p>
            <h1 className="text-[clamp(2.8rem,5.7vw,4.8rem)] font-semibold leading-[1.02] tracking-[-.06em] text-[#f0efec]">Make the image<br />feel like <span className="font-serif font-normal italic tracking-[-.05em] text-[#e7bd63]">yours.</span></h1>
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
