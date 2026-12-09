/* eslint-disable @next/next/no-img-element -- fixed local asset, nothing to optimise */

// TalentForge symbol. The logo has dark blue lettering and shapes, so it always sits on a white tile
// (readable on the dark bars and in the dark theme alike). Decorative: the company name is written next to it.
export default function BrandMark({ className = "size-8", rounded = "rounded-lg" }: { className?: string; rounded?: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center bg-white p-[3px] ring-1 ring-white/10 ${rounded} ${className}`}>
      <img src="/logo-mark.png" alt="" aria-hidden="true" width={256} height={256} className="size-full object-contain" />
    </span>
  );
}
