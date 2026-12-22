import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import { REAL_CLIENTS, clientLabel, findClient, makeClient, type ClientConfig } from "../config/clients";
import { groupByClient, summarise, type ClientHealthSummary } from "./otel";
import { otelChecksQuery, otelHostsQuery } from "./queries";
import type { ClientOtel, HealthStatus, Loadable } from "./types";
import { live } from "./useClientHealth";

/** Grail returns at most 1000 records unless asked: with many clients the later ones were cut off. */
const MAX_ROWS = 50000;

const SEVERITY: Record<HealthStatus, number> = { red: 0, amber: 1, green: 2, nodata: 3 };

export const bySeverity = (a: ClientHealthSummary, b: ClientHealthSummary) =>
  SEVERITY[a.status] - SEVERITY[b.status] ||
  b.critical - a.critical ||
  b.active - a.active ||
  clientLabel(a.client).localeCompare(clientLabel(b.client));

/** A client's health plus the `client` values it was found under (empty = no data). */
export interface PortfolioEntry extends ClientHealthSummary {
  dataNames: string[];
}

/** The `client` values to query for a client; falls back to its configured name when it has no data. */
export const queryNames = (e: PortfolioEntry) => (e.dataNames.length ? e.dataNames : [e.client.name]);

/**
 * Health of every client, for the honeycomb.
 *
 * Clients are discovered from the OpenTelemetry `client` dimension (one query for host memory, one for
 * HTTP checks). Configured clients with no data show as "No data" so a mismatch is visible.
 */
export function usePortfolio(hours: number): Loadable<PortfolioEntry[]> {
  const hostsQ = useDql({ query: otelHostsQuery(hours), maxResultRecords: MAX_ROWS });
  const checksQ = useDql({ query: otelChecksQuery(hours), maxResultRecords: MAX_ROWS });
  return useMemo(
    () =>
      live([hostsQ, checksQ], ([h, c]) => {
        // Several `client` values can belong to one client (e.g. "TMO" and "TMO-Care"): they share a tile.
        const byId = new Map<string, { client: ClientConfig; parts: ClientOtel[] }>();
        for (const cfg of REAL_CLIENTS) byId.set(cfg.id, { client: cfg, parts: [] });
        for (const o of groupByClient(h, c, hours)) {
          const client = findClient(o.name) ?? makeClient(o.name);
          const cur = byId.get(client.id) ?? { client, parts: [] };
          cur.parts.push(o);
          byId.set(client.id, cur);
        }
        return [...byId.values()]
          .map(({ client, parts }): PortfolioEntry => {
            const merged = parts.length
              ? { name: client.name, hosts: parts.flatMap((p) => p.hosts), checks: parts.flatMap((p) => p.checks) }
              : undefined;
            return { ...summarise(client, merged), dataNames: parts.map((p) => p.name) };
          })
          .sort(bySeverity);
      }),
    [hostsQ, checksQ, hours],
  );
}
