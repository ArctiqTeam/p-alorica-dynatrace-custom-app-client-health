/** Sites of a client. A PC's site is the code its name starts with (OTEL.siteCode). */
import { OTEL } from "../config/clients";
import type { ClientRaw } from "./types";

/** Values of the `site` URL parameter that aren't a site code. */
export const ALL_SITES = "All";
export const OTHER_SITE = "other";

export const siteOf = (host: string) => OTEL.siteCode.exec(host)?.[0].toUpperCase() ?? OTHER_SITE;

export interface Site {
  id: string;
  /** Number of PCs. */
  pcs: number;
}

/** The sites with PCs in the data, by code; PCs without a site code come last, as OTHER_SITE. */
export function sitesOf(raw: ClientRaw): Site[] {
  const hosts = new Set([...raw.hosts, ...raw.checks, ...raw.seen].map((x) => x.host).filter(Boolean));
  const count = new Map<string, number>();
  for (const host of hosts) count.set(siteOf(host), (count.get(siteOf(host)) ?? 0) + 1);
  return [...count]
    .map(([id, pcs]) => ({ id, pcs }))
    .sort((a, b) => Number(a.id === OTHER_SITE) - Number(b.id === OTHER_SITE) || a.id.localeCompare(b.id));
}
