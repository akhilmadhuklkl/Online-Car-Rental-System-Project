"use client";

import Image, { type ImageProps } from "next/image";
import { useEffect, useState } from "react";

type VehicleImageProps = Pick<ImageProps, "alt" | "className" | "sizes" | "unoptimized" | "loading" | "fetchPriority"> & {
  src?: string | null;
  vehicleName: string;
};

/** Keeps car-photo slots useful when a listing has no image or its image fails. */
function VehiclePhotoFallback({ alt, vehicleName, className }: Pick<VehicleImageProps, "alt" | "vehicleName" | "className">) {
  return (
    <div
      className={`vehicle-photo-fallback${className ? ` ${className}` : ""}`}
      role="img"
      aria-label={`${alt || vehicleName}. Vehicle photo unavailable.`}
    >
      <svg viewBox="0 0 64 40" aria-hidden="true" focusable="false">
        <path d="m9 25 4-10c.8-2 2.5-3.2 4.7-3.2h27.5c2.1 0 3.9 1.1 4.8 3l5 10.2c1.5.5 2.5 1.8 2.5 3.4v4.2h-5.2a5.8 5.8 0 0 1-11.5 0H23.2a5.8 5.8 0 0 1-11.5 0H6.5v-4.2c0-1.7 1-3 2.5-3.4Zm5.2-.7h35.5l-3.7-7.5a2.2 2.2 0 0 0-2-1.2H18.7a2.2 2.2 0 0 0-2 1.4l-2.5 7.3Zm3.3 10.5a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4Zm29.3 0a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4Z" />
      </svg>
      <span aria-hidden="true">Vehicle photo unavailable</span>
      <strong aria-hidden="true">{vehicleName}</strong>
    </div>
  );
}

export default function VehicleImage({ src, alt, vehicleName, className, ...imageProps }: VehicleImageProps) {
  const [failedSource, setFailedSource] = useState("");
  const unavailable = !src || failedSource === src;

  if (unavailable) return <VehiclePhotoFallback alt={alt} vehicleName={vehicleName} className={className} />;

  return <Image src={src} alt={alt || vehicleName} fill onError={() => setFailedSource(src)} className={className} {...imageProps} />;
}

export function VehicleStudioImage({ src, position, alt, vehicleName, className }: { src: string; position: string; alt: string; vehicleName: string; className: string }) {
  const [failedSource, setFailedSource] = useState("");

  useEffect(() => {
    let current = true;
    const image = new window.Image();
    image.onerror = () => {
      if (current) setFailedSource(src);
    };
    image.src = src;
    return () => {
      current = false;
      image.onerror = null;
    };
  }, [src]);

  if (failedSource === src) return <VehiclePhotoFallback alt={alt} vehicleName={vehicleName} className={className} />;

  return <div className={className} role="img" aria-label={alt} style={{ backgroundImage: `url("${src}")`, backgroundPosition: position }} />;
}
