"use client";

import Image from "next/image";

// The client logo is the supplied house-cover lockup. The raster image is used
// everywhere so the wordmark can never drift from the approved artwork; the
// width is driven by the requested height and the 1427x1102 aspect ratio.
export function Brand({ dark = false, size = "md" }) {
  const height = size === "sm" ? "h-14" : "h-16";
  return (
    <Image
      src="/brand/rent-hub-cover-web.jpg"
      alt="Rent Hub, Landlords & Tenants Direct"
      width={1427}
      height={1102}
      sizes="(max-width: 640px) 120px, 180px"
      priority={size === "sm"}
      className={`${height} w-auto object-contain`}
    />
  );
}

export function BrandImage({ dark = false, className = "h-14 w-auto" }) {
  return (
    <Image
      src="/brand/rent-hub-cover-web.jpg"
      alt="Rent Hub, Landlords & Tenants Direct"
      width={1427}
      height={1102}
      sizes="(max-width: 640px) 140px, 240px"
      className={className}
    />
  );
}
