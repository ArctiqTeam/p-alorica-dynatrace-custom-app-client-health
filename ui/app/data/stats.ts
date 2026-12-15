import { SLA_HOURS } from "../config/clients";
import type { Ticket, TicketStats } from "./types";

const quantile = (sorted: number[], q: number): number | null => {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[idx];
};

/** Derives every ticket KPI shown on the page from a flat ticket list. */
export function computeTicketStats(
  tickets: Ticket[],
  hours: number,
  now = Date.now(),
): TicketStats {
  const closed = tickets.filter((t) => t.status === "CLOSED");
  const open = tickets.filter((t) => t.status === "ACTIVE");
  const durations = closed
    .filter((t) => t.end)
    .map((t) => ((t.end as Date).getTime() - t.start.getTime()) / 3600_000)
    .sort((a, b) => a - b);

  const withinSla = closed.filter(
    (t) => t.end && (t.end.getTime() - t.start.getTime()) / 3600_000 <= SLA_HOURS[t.priority],
  ).length;
  const breachedOpen = open.filter(
    (t) => (now - t.start.getTime()) / 3600_000 > SLA_HOURS[t.priority],
  ).length;

  const total = tickets.length || 1;
  const share = (pred: (t: Ticket) => boolean) =>
    (tickets.filter(pred).length / total) * 100;

  const buckets = Math.max(1, Math.round(hours));
  const hourly = new Array<number>(buckets).fill(0);
  const from = now - hours * 3600_000;
  for (const t of tickets) {
    const b = Math.floor((t.start.getTime() - from) / 3600_000);
    if (b >= 0 && b < buckets) hourly[b]++;
  }

  const byPriorityThenNewest = (a: Ticket, b: Ticket) =>
    a.priority.localeCompare(b.priority) || b.start.getTime() - a.start.getTime();

  return {
    total: tickets.length,
    open: open.length,
    closed: closed.length,
    resolvedPct: tickets.length ? (closed.length / tickets.length) * 100 : 100,
    medianMttrHours: quantile(durations, 0.5),
    p95MttrHours: quantile(durations, 0.95),
    withinSlaPct: closed.length ? (withinSla / closed.length) * 100 : null,
    breachedCount: breachedOpen,
    mix: {
      p1: share((t) => t.priority === "P1" && !t.degradation),
      p1Degradation: share((t) => t.priority === "P1" && t.degradation),
      p2: share((t) => t.priority === "P2" && !t.degradation),
      p2Degradation: share((t) => t.priority === "P2" && t.degradation),
      p3: share((t) => t.priority === "P3"),
    },
    hourly,
    openTickets: [...open].sort(byPriorityThenNewest),
    closedTickets: [...closed].sort(
      (a, b) => (b.end?.getTime() ?? 0) - (a.end?.getTime() ?? 0),
    ),
  };
}
