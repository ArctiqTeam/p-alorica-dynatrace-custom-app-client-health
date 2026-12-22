import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import type { Priority } from "../config/clients";
import { rawFromRecords } from "./otel";
import { clientChecksQuery, clientHostsQuery, clientSeenQuery, problemNamesQuery, problemsQuery, siteRegionsQuery } from "./queries";
import { regionsFromRecords, type SiteRegions } from "./sites";
import type { ClientRaw, Loadable, Ticket } from "./types";
import { date, str, type Rec } from "./util";

/**
 * Davis problem category → ticket priority. Adjust to the client's ITSM
 * priority model (or swap the tickets query for ServiceNow bizevents).
 */
const PRIORITY_BY_CATEGORY: Record<string, [Priority, boolean]> = {
  AVAILABILITY: ["P1", false],
  ERROR: ["P2", false],
  SLOWDOWN: ["P2", true],
  RESOURCE_CONTENTION: ["P3", false],
  CUSTOM_ALERT: ["P3", false],
  MONITORING_UNAVAILABLE: ["P3", false],
  INFO: ["P3", false],
};

const errorOf = (e: unknown) =>
  e instanceof Error ? e.message : typeof e === "string" ? e : e ? "Query failed" : undefined;

/** Combines one or more DQL results into a Loadable; maps their records once all have arrived. */
export function live<T>(
  results: { data?: { records: (Rec | null)[] } | undefined; isLoading: boolean; error?: unknown }[],
  map: (records: Rec[][]) => T,
): Loadable<T> {
  const isLoading = results.some((r) => r.isLoading);
  const error = results.map((r) => errorOf(r.error)).find(Boolean);
  if (isLoading || error || results.some((r) => !r.data)) {
    return { data: undefined, isLoading, error };
  }
  return {
    data: map(results.map((r) => (r.data?.records ?? []).filter((x): x is Rec => x !== null))),
    isLoading: false,
  };
}

const strings = (v: unknown) =>
  Array.isArray(v) ? (v as unknown[]).filter((x): x is string => typeof x === "string") : [];

export function recordToTicket(r: Rec): Ticket {
  const [priority, degradation] = PRIORITY_BY_CATEGORY[str(r["event.category"])] ?? ["P3", false];
  return {
    id: str(r.display_id),
    title: str(r["event.name"]),
    priority,
    degradation,
    status: str(r["event.status"]) === "CLOSED" ? "CLOSED" : "ACTIVE",
    start: date(r["event.start"]) ?? new Date(),
    end: date(r["event.end"]),
    rootCause: str(r.root_cause_entity_name) || undefined,
    rootCauseEntityId: str(r.root_cause_entity_id) || undefined,
    problemId: str(r["event.id"]) || undefined,
    description: str(r["event.description"]) || undefined,
    tags: strings(r.entity_tags),
    entityTypes: strings(r.affected_entity_types),
  };
}

/** Davis problems in the timeframe, from dt.davis.problems. */
export function useProblems(hours: number): Loadable<Ticket[]> {
  const q = useDql({ query: problemsQuery(hours), maxResultRecords: 5000 });
  // Optional: names of the affected entities. If this query fails, problems are still matched by tag.
  const namesQ = useDql({ query: problemNamesQuery(hours), maxResultRecords: 5000 });
  return useMemo(
    () =>
      live([q], ([rows]) => {
        const names = new Map<string, string>();
        for (const r of (namesQ.data?.records ?? []) as (Rec | null)[]) {
          if (r && str(r.display_id) && str(r.affectedName)) names.set(str(r.display_id), str(r.affectedName));
        }
        return rows.map(recordToTicket).map((p) => ({ ...p, affectedName: names.get(p.id) }));
      }),
    [q, namesQ.data],
  );
}

/** OpenTelemetry host memory and HTTP-check timeseries of one client, by its `client` values (null = all clients). */
export function useClientRaw(names: string[] | null, hours: number): Loadable<ClientRaw> {
  const hostsQ = useDql({ query: clientHostsQuery(names, hours), maxResultRecords: 50000 });
  const checksQ = useDql({ query: clientChecksQuery(names, hours), maxResultRecords: 50000 });
  const seenQ = useDql({ query: clientSeenQuery(names), maxResultRecords: 50000 });
  return useMemo(
    () => live([hostsQ, checksQ, seenQ], ([h, c, s]) => rawFromRecords(h, c, s)),
    [hostsQ, checksQ, seenQ],
  );
}

/** The region of each site, from the network devices. */
export function useSiteRegions(): Loadable<SiteRegions> {
  const q = useDql({ query: siteRegionsQuery(), maxResultRecords: 5000 });
  return useMemo(() => live([q], ([rows]) => regionsFromRecords(rows)), [q]);
}
