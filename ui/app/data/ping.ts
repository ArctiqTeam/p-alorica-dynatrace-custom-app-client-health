import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import { PING } from "../config/clients";
import { pingQuery } from "./queries";
import { OTHER, siteOf } from "./sites";
import type { HealthStatus, Loadable } from "./types";
import { numOrNull, str, type Rec } from "./util";
import { live } from "./useClientHealth";

/** The latest ping result of one PC to one destination. */
export interface PingResult {
  host: string;
  destination: string;
  /** Lost packets, 0 to 100 %. */
  loss: number;
  /** Round-trip time in ms; null when nothing came back. */
  rtt: number | null;
}

/** Ping results of one site's PCs to one destination. */
export interface PingRow {
  id: string;
  destination: string;
  site: string;
  pcs: number;
  /** PCs that got no answer at all. */
  down: string[];
  /** PCs that lost some packets, but not all. */
  lossy: number;
  /** Average over the site's PCs. */
  loss: number;
  rtt: number | null;
  health: HealthStatus;
}

const MAX_ROWS = 50000;

export function pingsFromRecords(records: Rec[]): PingResult[] {
  return records.flatMap((r) => {
    const loss = numOrNull(r.loss);
    const host = str(r[PING.sourceDim]);
    return loss === null || !host ? [] : [{ host, destination: str(r[PING.destDim]), loss, rtt: numOrNull(r.rtt) }];
  });
}

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const SEVERITY: Record<HealthStatus, number> = { red: 0, amber: 1, green: 2, nodata: 3 };

/**
 * One row per destination and site, worst first. Red = no PC there gets an answer. `labelOf` names a destination;
 * tests of the same one by name and by IP share a row.
 */
export function pingRows(results: PingResult[], hosts?: Set<string>, labelOf = (destination: string) => destination): PingRow[] {
  const groups = new Map<string, Map<string, PingResult>>();
  for (const r of results) {
    if (hosts && !hosts.has(r.host)) continue;
    const destination = labelOf(r.destination);
    const key = `${destination}|${siteOf(r.host)}`;
    const byHost = groups.get(key) ?? new Map<string, PingResult>();
    // A PC that pings it both ways counts once, with its worse result.
    const known = byHost.get(r.host);
    if (!known || r.loss > known.loss) byHost.set(r.host, { ...r, destination });
    groups.set(key, byHost);
  }
  const rows = [...groups].map(([id, byHost]): PingRow => {
    const rs = [...byHost.values()];
    const site = siteOf(rs[0].host);
    const down = rs.filter((r) => r.loss >= 100).map((r) => r.host).sort();
    const lossy = rs.filter((r) => r.loss > 0 && r.loss < 100).length;
    return {
      id,
      destination: rs[0].destination,
      site: site === OTHER ? "Other" : site,
      pcs: rs.length,
      down,
      lossy,
      loss: average(rs.map((r) => r.loss)) ?? 0,
      rtt: average(rs.flatMap((r) => (r.rtt === null || r.loss >= 100 ? [] : [r.rtt]))),
      health: down.length === rs.length ? "red" : down.length || lossy ? "amber" : "green",
    };
  });
  return rows.sort(
    (a, b) =>
      SEVERITY[a.health] - SEVERITY[b.health] ||
      b.loss - a.loss ||
      a.destination.localeCompare(b.destination) ||
      a.site.localeCompare(b.site),
  );
}

/** Latest ping results of one client's PCs, by its `client` values. */
export function usePings(names: string[]): Loadable<PingResult[]> {
  const q = useDql({ query: pingQuery(names), maxResultRecords: MAX_ROWS });
  return useMemo(() => live([q], ([rs]) => pingsFromRecords(rs)), [q]);
}
