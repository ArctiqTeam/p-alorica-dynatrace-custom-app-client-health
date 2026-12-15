import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import type { ClientConfig, Priority } from "../config/clients";
import { demoRaw, demoTickets, type Selection } from "./demo";
import { rawFromRecords } from "./otel";
import { clientChecksQuery, clientHostsQuery, ticketsQuery } from "./queries";
import { computeTicketStats } from "./stats";
import type { ClientRaw, Loadable, Ticket, TicketStats } from "./types";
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
  enabled: boolean,
  results: { data?: { records: (Rec | null)[] } | undefined; isLoading: boolean; error?: unknown }[],
  map: (records: Rec[][]) => T,
): Loadable<T> {
  const isLoading = results.some((r) => r.isLoading);
  const error = results.map((r) => errorOf(r.error)).find(Boolean);
  if (!enabled || isLoading || error || results.some((r) => !r.data)) {
    return { data: undefined, isLoading: enabled && isLoading, error };
  }
  return {
    data: map(results.map((r) => (r.data?.records ?? []).filter((x): x is Rec => x !== null))),
    isLoading: false,
  };
}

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
  };
}

/** Davis problems of one client, as tickets. */
export function useTickets(sel: Selection, isLive: boolean): Loadable<TicketStats> {
  const q = useDql(ticketsQuery(sel), { enabled: isLive });
  const demo = useMemo(() => (isLive ? undefined : demoTickets(sel)), [sel, isLive]);
  const l = useMemo(
    () => live(isLive, [q], ([rows]) => computeTicketStats(rows.map(recordToTicket), sel.hours)),
    [isLive, q, sel.hours],
  );
  return isLive ? l : { data: demo, isLoading: false };
}

/** OpenTelemetry host memory and HTTP-check timeseries of one client (General = all clients). */
export function useClientRaw(client: ClientConfig, hours: number, isLive: boolean): Loadable<ClientRaw> {
  const name = client.id === "general" ? null : client.name;
  const hostsQ = useDql(clientHostsQuery(name, hours), { enabled: isLive });
  const checksQ = useDql(clientChecksQuery(name, hours), { enabled: isLive });
  const demo = useMemo(() => (isLive ? undefined : demoRaw(client, hours)), [client, hours, isLive]);
  const l = useMemo(
    () => live(isLive, [hostsQ, checksQ], ([h, c]) => rawFromRecords(h, c)),
    [isLive, hostsQ, checksQ],
  );
  return isLive ? l : { data: demo, isLoading: false };
}
