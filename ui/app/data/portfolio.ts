import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import { REAL_CLIENTS, findClient, makeClient, type ClientConfig } from "../config/clients";
import { groupByClient, summarise, type ClientHealthSummary } from "./otel";
import { otelChecksQuery, otelHostsQuery } from "./queries";
import type { HealthStatus, Loadable } from "./types";
import { live } from "./useClientHealth";

/** Grail returns at most 1000 records unless asked: with many clients the later ones were cut off. */
const MAX_ROWS = 50000;

const SEVERITY: Record<HealthStatus, number> = { red: 0, amber: 1, green: 2, nodata: 3 };

export const bySeverity = (a: ClientHealthSummary, b: ClientHealthSummary) =>
  SEVERITY[a.status] - SEVERITY[b.status] ||
  b.critical - a.critical ||
  b.active - a.active ||
  a.client.name.localeCompare(b.client.name);

/**
 * Health of every client, for the honeycomb.
 *
 * Clients are discovered from the OpenTelemetry `client` dimension (one query for host memory, one for
 * HTTP checks). Configured clients with no data show as "No data" so a mismatch is visible.
 */
export function usePortfolio(hours: number): Loadable<ClientHealthSummary[]> {
  const hostsQ = useDql({ query: otelHostsQuery(hours), maxResultRecords: MAX_ROWS });
  const checksQ = useDql({ query: otelChecksQuery(hours), maxResultRecords: MAX_ROWS });
  return useMemo(
    () =>
      live([hostsQ, checksQ], ([h, c]) => {
        const out: ClientHealthSummary[] = [];
        const seen = new Set<string>();
        for (const o of groupByClient(h, c)) {
          const cfg = findClient(o.name) ?? makeClient(o.name);
          seen.add(cfg.id);
          out.push(summarise(cfg, o));
        }
        for (const cfg of REAL_CLIENTS) if (!seen.has(cfg.id)) out.push(summarise(cfg, undefined));
        return out.sort(bySeverity);
      }),
    [hostsQ, checksQ],
  );
}

/** Looks a client up among the portfolio (so clients found only in the data resolve too). */
export const clientById = (list: ClientHealthSummary[] | undefined, id: string): ClientConfig | undefined =>
  list?.find((h) => h.client.id === id)?.client;
