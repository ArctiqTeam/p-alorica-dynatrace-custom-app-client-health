/**
 * Sites and regions of a client's PCs. A PC's site is the code its name starts with (OTEL.siteCode); the region of
 * a site comes from the network devices there, or from OTEL.siteRegions if it has none.
 */
import { OTEL } from "../config/clients";
import type { ClientRaw } from "./types";
import { str, type Rec } from "./util";

/** Values of the `region` and `site` URL parameters that aren't a region or site code. */
export const ALL = "All";
export const OTHER = "other";

/** Region by site code. */
export type SiteRegions = Map<string, string>;

/** A site whose devices name more than one region gets none. */
export function regionsFromRecords(rows: Rec[]): SiteRegions {
  const found = new Map<string, Set<string>>();
  for (const r of rows) {
    const site = str(r.site);
    const region = str(r.region);
    if (site && region) found.set(site, (found.get(site) ?? new Set()).add(region));
  }
  return new Map([...found].flatMap(([site, regions]) => (regions.size === 1 ? [[site, [...regions][0]]] : [])));
}

export const siteOf = (host: string) => OTEL.siteCode.exec(host)?.[0].toUpperCase() ?? OTHER;

/** A PC's region: from the network devices at its site, else from OTEL.siteRegions, else OTHER. */
export const regionOf = (host: string, regions: SiteRegions) => {
  const site = siteOf(host);
  return regions.get(site) ?? OTEL.siteRegions[site] ?? OTHER;
};

export interface PcCount {
  id: string;
  /** Number of PCs. */
  pcs: number;
}

/** Number of PCs per site or region, by name, with OTHER last. */
export function countPcs(raw: ClientRaw, groupOf: (host: string) => string): PcCount[] {
  const hosts = new Set([...raw.hosts, ...raw.checks, ...raw.seen].map((x) => x.host).filter(Boolean));
  const count = new Map<string, number>();
  for (const host of hosts) count.set(groupOf(host), (count.get(groupOf(host)) ?? 0) + 1);
  return [...count]
    .map(([id, pcs]) => ({ id, pcs }))
    .sort((a, b) => Number(a.id === OTHER) - Number(b.id === OTHER) || a.id.localeCompare(b.id));
}

/** Only the PCs of one site or region; ALL keeps every PC. */
export function filterPcs(raw: ClientRaw, groupOf: (host: string) => string, id: string): ClientRaw {
  if (id === ALL) return raw;
  const keep = (x: { host: string }) => groupOf(x.host) === id;
  return { hosts: raw.hosts.filter(keep), checks: raw.checks.filter(keep), seen: raw.seen.filter(keep) };
}
