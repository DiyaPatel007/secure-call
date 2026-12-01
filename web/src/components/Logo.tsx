import Image from "next/image";

// The official Dhirubhai Ambani University logos (as used on the college ERP).
//   "color": for white backgrounds        "white": for the charcoal header
//   "auto" (default): colour in light mode, white in dark mode
const LOGOS = {
  color: { src: "/dau-logo.png", width: 300, height: 76 },
  white: { src: "/dau-logo-white.png", width: 242, height: 80 },
} as const;

function LogoImage({ kind, className }: { kind: "color" | "white"; className: string }) {
  const logo = LOGOS[kind];
  return (
    <Image
      src={logo.src}
      alt="Dhirubhai Ambani University"
      width={logo.width}
      height={logo.height}
      unoptimized
      priority
      className={className}
    />
  );
}

export function Logo({
  variant = "auto",
  className = "h-10 w-auto",
}: {
  variant?: "auto" | "color" | "white";
  className?: string;
}) {
  if (variant !== "auto") return <LogoImage kind={variant} className={className} />;
  return (
    <>
      <LogoImage kind="color" className={`hidden light:block ${className}`} />
      <LogoImage kind="white" className={`block light:hidden ${className}`} />
    </>
  );
}
