/* eslint-disable @next/next/no-img-element -- fixed local asset, nothing to optimise */

// TalentForge symbol, for the always-dark bars and the sign-in page. Transparent, so it takes the bar's own color.
// Decorative: the company name is written next to it.
export default function BrandMark({ className = "size-8" }: { className?: string }) {
  return (
    <img src="/logo-mark.png" alt="" aria-hidden="true" width={256} height={256} className={`shrink-0 object-contain ${className}`} />
  );
}

// Full logo (symbol + lettering) for light and dark panels: the lettering is dark blue on light panels and white on dark ones.
export function BrandLogo({ className = "h-24" }: { className?: string }) {
  return (
    <>
      <img src="/logo.png" alt="TalentForge" className={`dark:hidden w-auto ${className}`} />
      <img src="/logo-dark.png" alt="TalentForge" className={`hidden dark:block w-auto ${className}`} />
    </>
  );
}
