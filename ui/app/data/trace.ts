import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import { OTEL, REAL_CLIENTS, TRACE, findClient, makeClient, type ClientConfig } from "../config/clients";
import { siteChecksQuery, traceClientsQuery, traceQuery } from "./queries";
import type { HealthStatus, Loadable } from "./types";
import { num, numOrNull, str, type Rec } from "./util";
import { live } from "./useClientHealth";

export interface Hop {
  /** 1-based position when the data has one; otherwise the order by latency. */
  position: number;
  index: number | null;
  address: string;
  /** Latest latency (falls back to the average); null = the hop did not answer. */
  latency: number | null;
  avg: number | null;
  peak: number | null;
  health: HealthStatus;
}

export interface TracePath {
  id: string;
  source: string;
  trigger: string;
  hops: Hop[];
  /** Latency of the last hop that answered. */
  endToEnd: number | null;
  silent: number;
  slowest: Hop | undefined;
  health: HealthStatus;
}

export interface TraceResult {
  paths: TracePath[];
  /** Which candidate dimension held the hop number / address (undefined = none had values). */
  indexDim?: string;
  addrDim?: string;
}

const MAX_ROWS = 50000;

export const hopHealth = (latency: number | null): HealthStatus =>
  latency === null
    ? "nodata"
    : latency >= TRACE.latencyCritMs
      ? "red"
      : latency >= TRACE.latencyWarnMs
        ? "amber"
        : "green";

const firstWith = (records: Rec[], dims: string[], test: (v: unknown) => boolean) =>
  dims.find((d) => records.some((r) => test(r[d])));

const hasText = (v: unknown) => str(v) !== "";
const hasNumber = (v: unknown) => numOrNull(v) !== null;

export function pathsFromRecords(records: Rec[]): TraceResult {
  const indexDim = firstWith(records, TRACE.hopIndexDims, hasNumber);
  const addrDim = firstWith(records, TRACE.hopAddrDims, hasText);

  const groups = new Map<string, { source: string; trigger: string; rows: Rec[] }>();
  for (const r of records) {
    const source = str(r[TRACE.sourceDim]);
    const trigger = str(r[TRACE.triggerDim]);
    const key = `${source}\u0000${trigger}`;
    const g = groups.get(key) ?? { source, trigger, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }

  const paths: TracePath[] = [];
  for (const [id, g] of groups) {
    const hops: Hop[] = g.rows.map((r) => {
      const last = numOrNull(r.last);
      const avg = numOrNull(r.avg);
      const latency = last ?? avg;
      return {
        position: 0,
        index: indexDim ? numOrNull(r[indexDim]) : null,
        address: addrDim ? str(r[addrDim]) : "",
        latency,
        avg,
        peak: numOrNull(r.peak),
        health: hopHealth(latency),
      };
    });
    // Order by hop number; without one, by latency (a hop further away is usually slower).
    hops.sort((a, b) =>
      indexDim ? (a.index ?? 1e9) - (b.index ?? 1e9) : (a.latency ?? 1e9) - (b.latency ?? 1e9),
    );
    hops.forEach((h, i) => (h.position = h.index ?? i + 1));

    const answered = hops.filter((h) => h.latency !== null);
    const endToEnd = answered.length ? (answered[answered.length - 1]?.latency ?? null) : null;
    const slowest = answered.reduce<Hop | undefined>((m, h) => (!m || (h.latency ?? 0) > (m.latency ?? 0) ? h : m), undefined);
    paths.push({
      id,
      source: g.source,
      trigger: g.trigger,
      hops,
      endToEnd,
      silent: hops.length - answered.length,
      slowest,
      health: hopHealth(endToEnd),
    });
  }
  paths.sort((a, b) => `${a.source} ${a.trigger}`.localeCompare(`${b.source} ${b.trigger}`));
  return { paths, indexDim, addrDim };
}

/** Hop-by-hop latency of one client's traceroutes. */
export function useTrace(clientName: string, hours: number): Loadable<TraceResult> {
  const q = useDql({ query: traceQuery(clientName, hours), maxResultRecords: MAX_ROWS });
  return useMemo(() => live([q], ([rs]) => pathsFromRecords(rs)), [q]);
}

/** A client as it appears in the data: the configured client plus the exact `client` value to filter on. */
export interface TraceClient {
  client: ClientConfig;
  value: string;
}

/**
 * Clients for the dropdown: a small query for the clients that have traceroute data, plus the configured
 * ones, so the dropdown is there at once and does not depend on the heavy portfolio queries.
 */
export function useTraceClients(hours: number): { clients: TraceClient[]; isLoading: boolean } {
  const q = useDql({ query: traceClientsQuery(hours), maxResultRecords: 1000 });
  const clients = useMemo(() => {
    const out = new Map<string, TraceClient>();
    for (const r of q.data?.records ?? []) {
      const value = str(r?.[OTEL.clientDim]);
      if (!value) continue;
      const cfg = findClient(value) ?? makeClient(value);
      if (!out.has(cfg.id)) out.set(cfg.id, { client: cfg, value });
    }
    for (const cfg of REAL_CLIENTS) if (!out.has(cfg.id)) out.set(cfg.id, { client: cfg, value: cfg.name });
    return [...out.values()];
  }, [q.data]);
  return { clients, isLoading: q.isLoading };
}

export interface SiteConnectivityRow {
  url: string;
  pct: number;
  checks: number;
}

/** Connectivity of a client's most checked sites: the share of HTTP checks below the failure code. */
export function useSites(clientName: string, hours: number, top = 10): Loadable<SiteConnectivityRow[]> {
  const q = useDql({ query: siteChecksQuery(clientName, hours), maxResultRecords: 5000 });
  return useMemo(
    () =>
      live([q], ([rs]) => {
        const by = new Map<string, { all: number; failed: number }>();
        for (const r of rs) {
          const url = str(r[OTEL.urlDim]);
          const total = num(r.total);
          if (!url || total <= 0) continue;
          const cur = by.get(url) ?? { all: 0, failed: 0 };
          cur.all += total;
          if (num(r[OTEL.codeDim]) >= OTEL.httpFailFrom) cur.failed += total;
          by.set(url, cur);
        }
        return [...by.entries()]
          .map(([url, v]) => ({ url: url.replace(/^https?:\/\//, ""), pct: 100 - (v.failed / v.all) * 100, checks: v.all }))
          .sort((a, b) => b.checks - a.checks)
          .slice(0, top);
      }),
    [q, top],
  );
}
