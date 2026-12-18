import { isSafeTelegramProxyPath, parseSafeExternalUrl } from "@/lib/security/url";

const MAP_KEY = /^map-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function parseMapProjectionKey(key: string): string | null {
  return MAP_KEY.exec(key)?.[1] ?? null;
}

export function mapProjectionImageUrl(value: string | null): string | null {
  if (!value) return null;
  return isSafeTelegramProxyPath(value) ? value.trim() : parseSafeExternalUrl(value);
}
