import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import { TRACE } from "../config/clients";
import { traceQuery } from "./queries";
import type { HealthStatus, Loadable } from "./types";
import { numOrNull, str, type Rec } from "./util";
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
  /** Host the trace goes to. */
  destination: string;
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

  const groups = new Map<string, { source: string; destination: string; trigger: string; rows: Rec[] }>();
  for (const r of records) {
    const source = str(r[TRACE.sourceDim]);
    const destination = str(r[TRACE.destDim]);
    const trigger = str(r[TRACE.triggerDim]);
    const key = `${source}|${destination}|${trigger}`;
    const g = groups.get(key) ?? { source, destination, trigger, rows: [] };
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
      destination: g.destination,
      trigger: g.trigger,
      hops,
      endToEnd,
      silent: hops.length - answered.length,
      slowest,
      health: hopHealth(endToEnd),
    });
  }
  paths.sort((a, b) => a.id.localeCompare(b.id));
  return { paths, indexDim, addrDim };
}

/** Hop-by-hop latency of one client's traceroutes, by its `client` values. */
export function useTrace(names: string[], hours: number): Loadable<TraceResult> {
  const q = useDql({ query: traceQuery(names, hours), maxResultRecords: MAX_ROWS });
  return useMemo(() => live([q], ([rs]) => pathsFromRecords(rs)), [q]);
}
