"use client";

import { useRef, useEffect, useCallback } from "react";
import { DualSourceImage } from "@/components/dual-source-image";
import { recordAppearance } from "@/app/campaigns/extra-actions";

export function ProjectedPortrait({
  campaign,
  session,
  id,
  name,
  url,
}: {
  campaign: string;
  session: string;
  id: string;
  name: string;
  url: string;
}) {
  const logged = useRef(false);
  const holder = useRef<HTMLSpanElement>(null);
  const shown = useCallback(async () => {
    if (logged.current) return;
    logged.current = true;
    const ok = await recordAppearance(campaign, session, id).catch(() => false);
    try {
      localStorage.setItem(
        "regia-extra:" + campaign,
        (ok ? "saved" : "failed") + crypto.randomUUID(),
      );
    } catch {}
  }, [campaign, session, id]);
  useEffect(() => {
    // A cached image may have finished loading before hydration.
    const image = holder.current?.querySelector("img");
    if (image?.complete && image.naturalWidth > 0) void shown();
  }, [shown]);
  return (
    <span ref={holder} className="contents">
      <DualSourceImage
        driveUrl={url}
        alt={name}
        preserveOriginal
        className="max-h-full max-w-full object-contain"
        onLoad={shown}
      />
    </span>
  );
}
