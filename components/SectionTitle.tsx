export default function SectionTitle({ step, title }: { step: string; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-6 min-w-6 items-center justify-center rounded-md border border-edge bg-black/40 px-1.5 font-mono text-[11px] text-neon">
        {step}
      </span>
      <h2 className="text-sm font-semibold text-gray-200">{title}</h2>
    </div>
  );
}
