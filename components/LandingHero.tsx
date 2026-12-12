"use client";

import Logo from "@/components/Logo";

const FEATURES = [
  { number: "01", title: "RAW to ready", text: "Open CR3, NEF, ARW, DNG, and JPEG files directly in your browser." },
  { number: "02", title: "Shape the light", text: "Work with curves, color, local masks, film halation, and lens flare." },
  { number: "03", title: "Take it with you", text: "Export a finished image or a Lightroom XMP preset when the grade is right." },
];

function PreviewArtwork() {
  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#111418] shadow-[0_28px_80px_-30px_rgba(0,0,0,.85)]">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-amber-400" />
          <span className="text-[10px] font-medium uppercase tracking-[.18em] text-white/55">Preview · 01</span>
        </div>
        <span className="font-mono text-[10px] text-white/35">RAW / 24 MP</span>
      </div>
      <div className="relative aspect-[1.32] overflow-hidden bg-[#20252a]">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustrated mountain landscape in warm evening light">
          <defs>
            <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#8a6248"/><stop offset=".55" stopColor="#d99a5c"/><stop offset="1" stopColor="#f2c783"/></linearGradient>
            <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#697c77"/><stop offset="1" stopColor="#293c3d"/></linearGradient>
            <linearGradient id="ridge" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#424b43"/><stop offset="1" stopColor="#1e2a29"/></linearGradient>
          </defs>
          <rect width="800" height="600" fill="url(#sky)"/>
          <circle cx="570" cy="200" r="68" fill="#ffd497" opacity=".82"/>
          <path d="M0 360 118 246l77 76 112-143 135 172 95-121 91 116 78-91 94 119v226H0Z" fill="#6c6651" opacity=".8"/>
          <path d="m0 407 126-99 102 78 132-147 119 147 99-89 111 103 111-80v281H0Z" fill="url(#ridge)"/>
          <path d="M0 402c135-20 224 18 351-2s250-31 449-3v203H0Z" fill="url(#water)"/>
          <path d="M0 442c111-14 219 19 339 2s283-29 461-4M0 497c146-12 225 16 365 0s257-22 435-4M0 548c112-6 233 13 366 0s275-14 434-2" fill="none" stroke="#e7c18f" strokeOpacity=".22" strokeWidth="3"/>
          <path d="m0 400 126-99 102 78 132-147 119 147 99-89 111 103 111-80" fill="none" stroke="#d8b07d" strokeOpacity=".48" strokeWidth="2"/>
          <rect width="800" height="600" fill="#17120d" opacity=".13"/>
        </svg>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-white/[0.03]" />
        <div className="absolute bottom-4 left-4 rounded-md border border-white/15 bg-black/25 px-2.5 py-1.5 text-[10px] uppercase tracking-[.14em] text-white/75 backdrop-blur-sm">Golden hour · warm film</div>
      </div>
      <div className="grid grid-cols-[1fr_auto] items-center gap-4 px-4 py-3.5">
        <div>
          <div className="mb-2 flex items-center justify-between text-[9px] uppercase tracking-[.16em] text-white/35"><span>Light</span><span>−1&nbsp;&nbsp; 0&nbsp;&nbsp; +1</span></div>
          <div className="relative h-px bg-white/15"><span className="absolute left-[62%] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border border-amber-200 bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,.5)]" /></div>
        </div>
        <div className="flex h-9 items-end gap-[3px]" aria-hidden="true">
          {[5, 9, 15, 22, 30, 38, 45, 49, 44, 36, 29, 21, 15, 10, 6].map((h, i) => <i key={i} className="block w-[3px] rounded-t-sm bg-amber-400/65" style={{ height: `${h}px` }} />)}
        </div>
      </div>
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

        <section id="top" className="grid items-center gap-12 py-12 sm:py-16 lg:grid-cols-[1.05fr_.95fr] lg:gap-16 lg:py-[74px]">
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

          <div className="relative mx-auto w-full max-w-[570px] lg:ml-auto">
            <div className="pointer-events-none absolute -inset-10 rounded-full bg-amber-300/[0.045] blur-3xl" />
            <div className="relative"><PreviewArtwork /></div>
            <div className="absolute -bottom-5 -left-5 hidden rounded-md border border-white/10 bg-[#101317] px-4 py-3 shadow-xl sm:block"><div className="font-mono text-[9px] uppercase tracking-[.16em] text-white/38">Color pipeline</div><div className="mt-1 text-xs text-white/80">Linear light <span className="px-1 text-amber-300">→</span> filmic tone</div></div>
          </div>
        </section>

        <section className="grid gap-px border-t border-white/[.08] bg-white/[.08] sm:grid-cols-3" aria-label="Features">
          {FEATURES.map((feature) => <article key={feature.number} className="bg-[#090b0e] py-6 sm:px-5 lg:py-7"><p className="font-mono text-[10px] text-amber-300/70">{feature.number}</p><h2 className="mt-2 text-[13px] font-medium text-white/85">{feature.title}</h2><p className="mt-1.5 max-w-[310px] text-[11px] leading-5 text-white/42">{feature.text}</p></article>)}
        </section>
      </div>
    </div>
  );
}
