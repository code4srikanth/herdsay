/* eslint-disable @next/next/no-img-element */
// Shared brand pieces: logo, cow avatar (photo or silhouette on her collar colour), phone frame.
// A cow's colour, photo and local name come from the database — nothing here is per-cow.

export const IMG = {
  logo: "/images/logo.webp",
  bgStandby: "/images/bg-phone-standby.webp",
  bgRinging: "/images/bg-phone-ringing.webp",
  bgEnded: "/images/bg-call-ended.webp",
  allCalm: "/images/empty-all-calm.webp",
  bgHerdWalk: "/images/bg-dashboard-header.webp",
};

export type CowLook = { name: string; colour: string; photoUrl?: string | null };

export const BRAND_WHITE = "#F7F3EA";
export const BRAND_BROWN = "#C27C3E"; // cow brown, bright enough to read on the dark page

/** The Herdsay wordmark: "Herd" in white, "say" in brown. `size` is the font size in px. */
export function Logo({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <span role="img" aria-label="Herdsay" className={`inline-block select-none font-black leading-none tracking-tight ${className}`} style={{ fontSize: size }}>
      <span style={{ color: BRAND_WHITE }}>Herd</span>
      <span style={{ color: BRAND_BROWN }}>say</span>
    </span>
  );
}

/** A cow head, for cows without a photo — drawn on a disc of her collar colour. */
function CowSilhouette({ colour }: { colour: string }) {
  return (
    <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden>
      <rect width="64" height="64" fill={colour} />
      <rect width="64" height="64" fill="#0A0D0C" opacity="0.28" />
      <g fill="#F4EFE6">
        <path d="M14 20c-5-1-9 1-10 4 4 2 8 2 12 0z" />
        <path d="M50 20c5-1 9 1 10 4-4 2-8 2-12 0z" />
        <path d="M20 14c-2-4-1-8 2-9 1 3 1 6 0 9z" />
        <path d="M44 14c2-4 1-8-2-9-1 3-1 6 0 9z" />
        <path d="M32 13c-10 0-16 6-16 15 0 6 2 10 3 14 1 6 2 13 13 13s12-7 13-13c1-4 3-8 3-14 0-9-6-15-16-15z" />
      </g>
      <ellipse cx="32" cy="47" rx="9" ry="6" fill="#0A0D0C" opacity="0.35" />
      <circle cx="25" cy="29" r="2.2" fill="#0A0D0C" />
      <circle cx="39" cy="29" r="2.2" fill="#0A0D0C" />
    </svg>
  );
}

/** Round cow photo with a ring in her collar colour. */
export function CowAvatar({ cow, size = 56, ring = 3, className = "" }: { cow: CowLook; size?: number; ring?: number; className?: string }) {
  const c = cow.colour;
  return (
    <span
      className={`relative inline-block shrink-0 overflow-hidden rounded-full bg-surface2 ${className}`}
      style={{ width: size, height: size, boxShadow: ring ? `0 0 0 ${ring}px ${c}, 0 0 ${ring * 6}px ${c}55` : undefined }}
    >
      {cow.photoUrl ? (
        <img src={cow.photoUrl} alt={cow.name} className="h-full w-full object-cover object-[center_25%]" draggable={false} />
      ) : (
        <CowSilhouette colour={c} />
      )}
    </span>
  );
}

/** Big portrait for the ringing screen: photo, or the silhouette filling the space. */
export function CowPortrait({ cow, className = "" }: { cow: CowLook; className?: string }) {
  return cow.photoUrl ? (
    <img src={cow.photoUrl} alt={cow.name} className={`object-cover object-[center_30%] ${className}`} />
  ) : (
    <div className={`flex items-center justify-center ${className}`} style={{ background: `radial-gradient(circle at 50% 40%, ${cow.colour}, #07090C 75%)` }}>
      <span className="h-56 w-56 overflow-hidden rounded-full">
        <CowSilhouette colour={cow.colour} />
      </span>
    </div>
  );
}

/** The collar LED: a small glowing dot in her colour. */
export function CollarDot({ colour, size = 10 }: { colour: string; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: colour, boxShadow: `0 0 12px ${colour}` }} />;
}

/** Locale for dates on a labourer's phone. */
export const LOCALE: Record<string, string> = { hi: "hi-IN", or: "or-IN", bn: "bn-IN", te: "te-IN" };
