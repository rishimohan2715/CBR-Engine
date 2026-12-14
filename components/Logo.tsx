"use client";

import { useId } from "react";

interface LogoProps {
  size?: number;
  className?: string;
  tile?: boolean;
}

export default function Logo({ size = 26, className = "", tile = false }: LogoProps) {
  const gradientId = useId();
  const iris = (
    <svg
      width={tile ? size * 0.55 : size}
      height={tile ? size * 0.55 : size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={tile ? "" : `drop-shadow-[0_0_6px_rgba(245,158,11,0.55)] ${className}`}
    >
      <defs>
        <linearGradient id={gradientId} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fbbf24" />
          <stop offset="0.55" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="9.25" stroke={`url(#${gradientId})`} strokeWidth="1.6" />
      <g stroke={`url(#${gradientId})`} strokeWidth="1.6" strokeLinecap="round">
        <line x1="14.31" y1="8" x2="19.4" y2="16.8" />
        <line x1="9.69" y1="8" x2="20.4" y2="8" />
        <line x1="7.85" y1="11.5" x2="13.2" y2="2.9" />
        <line x1="9.69" y1="16" x2="4.6" y2="7.2" />
        <line x1="14.31" y1="16" x2="3.6" y2="16" />
        <line x1="16.15" y1="12.5" x2="10.8" y2="21.1" />
      </g>
    </svg>
  );

  if (!tile) return iris;

  return (
    <div
      className={`relative flex items-center justify-center rounded-2xl border border-amber-700/50 bg-gradient-to-br from-amber-950/40 via-stone-950/80 to-stone-950 shadow-[0_0_24px_-4px_rgba(245,158,11,0.3)] ${className}`}
      style={{ width: size, height: size }}
    >
      {iris}
    </div>
  );
}
