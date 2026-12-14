"use client";

import Link from "next/link";
import { Button, Card, Heading, Text, LinkProvider } from "@astryxdesign/core";
import BeforeAfter from "@/components/BeforeAfter";
import Logo from "@/components/Logo";

const FEATURES = [
  {
    num: "01",
    title: "RAW to ready",
    text: "Open CR3, NEF, ARW, DNG, and JPEG files directly in your browser.",
  },
  {
    num: "02",
    title: "Shape the light",
    text: "Work with curves, color, local masks, film halation, and lens flare.",
  },
  {
    num: "03",
    title: "Take it with you",
    text: "Export a finished image or a Lightroom XMP preset when the grade is right.",
  },
];

const EFFECTS = [
  { name: "Film halation", text: "Warm glow that bleeds out from bright highlights." },
  { name: "Pro-Mist halo", text: "Soft diffusion that lifts the area around highlights." },
  { name: "Lens flare", text: "Ghosts, a chromatic halo, and anamorphic streaks." },
  { name: "Chromatic aberration", text: "Colour fringing that grows toward the frame edges." },
  { name: "Bleach bypass", text: "Retained silver for higher contrast and less colour." },
  { name: "Light leak", text: "Fog entering from one edge, with angle and hue." },
  { name: "Corner softness", text: "A sharp centre that softens toward the corners." },
  { name: "Dust and scratches", text: "Specks and transport scratches on the negative." },
  { name: "Film grain", text: "Grain with control over size, roughness, and amount." },
];

export default function LandingHero() {
  return (
    <LinkProvider component={Link}>
    <div className="min-h-screen overflow-x-clip text-gray-100">
      {/* Ambient background glow */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute -top-[300px] left-1/2 h-[800px] w-[1200px] -translate-x-1/2 rounded-full bg-amber-500/[0.04] blur-[120px]" />
        <div className="absolute -top-[100px] right-[10%] h-[500px] w-[600px] rounded-full bg-orange-700/[0.03] blur-[100px]" />
      </div>

      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        {/* ── Header ── */}
        <header className="flex h-20 items-center justify-between">
          <a
            href="#top"
            className="flex items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
          >
            <Logo size={44} tile />
            <span className="text-lg font-semibold tracking-tight text-white">
              CBR Engine
            </span>
          </a>
          <Button label="Open editor" variant="secondary" size="sm" href="/editor" />
        </header>

        {/* ── Hero ── */}
        <section
          id="top"
          className="grid items-center gap-12 pb-24 pt-16 sm:pt-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-20 lg:pb-32 lg:pt-20"
        >
          <div className="grid min-w-0 gap-7">
            <h1 className="max-w-[14ch] text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
              <span className="bg-gradient-to-r from-white via-gray-100 to-gray-400 bg-clip-text text-transparent">
                Professional color grading,{" "}
              </span>
              <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 bg-clip-text text-transparent">
                in your browser.
              </span>
            </h1>
            <Text type="large" className="max-w-lg text-gray-400">
              Grade RAW and JPEG photos with real-time WebGL effects, then export a
              Lightroom preset — all without leaving the tab.
            </Text>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="/editor"
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 px-6 py-3 text-sm font-semibold text-black shadow-[0_0_32px_-4px_rgba(245,158,11,0.5)] transition-all hover:shadow-[0_0_48px_-2px_rgba(245,158,11,0.65)] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0f]"
              >
                Open editor
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </a>
              <Button label="See the effects" variant="secondary" size="lg" href="#effects" />
            </div>
            <Text type="supporting" className="pt-2 text-gray-500">
              Reads CR3, NEF, ARW, DNG, and JPEG files. Decoded on your device, no
              account needed.
            </Text>
          </div>
          <BeforeAfter />
        </section>

        {/* ── Effects grid ── */}
        <section id="effects" className="border-t border-white/[0.06] py-20 lg:py-24">
          <Heading level={2} className="tracking-tight text-white">
            Film and lens effects
          </Heading>
          <Text type="supporting" className="mt-3 max-w-2xl text-gray-400">
            Each effect runs on the GPU as you adjust it, and is baked into the saved
            image.
          </Text>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {EFFECTS.map((effect) => (
              <div
                key={effect.name}
                className="group relative rounded-xl border border-white/[0.06] bg-white/[0.02] p-5 transition-all duration-200 hover:border-amber-500/30 hover:bg-amber-500/[0.04] hover:shadow-[0_0_30px_-8px_rgba(245,158,11,0.15)]"
              >
                <div className="grid gap-1.5">
                  <span className="text-sm font-medium text-gray-100 transition-colors group-hover:text-amber-300">
                    {effect.name}
                  </span>
                  <Text type="supporting" className="text-gray-500">
                    {effect.text}
                  </Text>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Features ── */}
        <section
          aria-labelledby="features-heading"
          id="features"
          className="border-t border-white/[0.06] py-20 lg:py-24"
        >
          <Heading level={2} id="features-heading" className="tracking-tight text-white">
            Built for the whole grade
          </Heading>
          <div className="mt-12 grid gap-12 sm:grid-cols-3 sm:gap-8">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="min-w-0">
                <span className="font-mono text-sm text-amber-500/70">{feature.num}</span>
                <Heading level={3} className="mt-3 text-gray-100">
                  {feature.title}
                </Heading>
                <Text type="supporting" className="mt-2 text-gray-500">
                  {feature.text}
                </Text>
              </article>
            ))}
          </div>
        </section>

        {/* ── CTA ── */}
        <section className="border-t border-white/[0.06] py-20 lg:py-24">
          <div className="flex flex-col items-start gap-8 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <Heading level={2} className="tracking-tight text-white">
                Open a photo to start.
              </Heading>
              <Text type="supporting" className="mt-2 text-gray-500">
                No sign-up, no upload — everything stays in your browser.
              </Text>
            </div>
            <a
              href="/editor"
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 px-6 py-3 text-sm font-semibold text-black shadow-[0_0_32px_-4px_rgba(245,158,11,0.5)] transition-all hover:shadow-[0_0_48px_-2px_rgba(245,158,11,0.65)] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0f]"
            >
              Open editor
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </a>
          </div>
        </section>

        {/* ── Footer ── */}
        <footer className="border-t border-white/[0.06] py-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <Text type="supporting" className="max-w-xl text-gray-600">
              Decoding, analysis, and live rendering run in your browser. The AI
              copilot sends a downscaled preview and your instruction to the model
              provider you configure.
            </Text>
            <div className="flex items-center gap-2 text-gray-600">
              <Logo size={16} />
              <span className="text-xs">CBR Engine</span>
            </div>
          </div>
          <p className="mt-6 text-center text-xs text-gray-500">
            Made with love by contentbyrishi / Rishi Mohan
          </p>
        </footer>
      </div>
    </div>
    </LinkProvider>
  );
}
