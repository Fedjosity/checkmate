"use client";

import Image from "next/image";

const OPTIMIZED_HOSTS = new Set([
  "storage.googleapis.com",
  "lh3.googleusercontent.com",
]);

function shouldBypassOptimization(src: string): boolean {
  if (!src) return true;
  if (src.startsWith("blob:") || src.startsWith("data:")) return true;
  if (src.startsWith("/") && !src.startsWith("//")) return false;
  try {
    const parsed = new URL(src);
    // Only optimize HTTPS images from trusted storage/OAuth hosts; bypass SVGs & unknown hosts
    return parsed.protocol !== "https:" || !OPTIMIZED_HOSTS.has(parsed.hostname);
  } catch {
    return true;
  }
}

interface AvatarImageProps {
  src: string;
  alt: string;
  size: number;
  className?: string;
}

export function AvatarImage({ src, alt, size, className }: AvatarImageProps) {
  return (
    <Image
      src={src}
      alt={alt}
      width={size}
      height={size}
      unoptimized={shouldBypassOptimization(src)}
      className={className}
    />
  );
}
