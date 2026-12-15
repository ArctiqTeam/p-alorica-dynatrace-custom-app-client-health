/**
 * Turns OpenTelemetry host and HTTP-check metrics into client health.
 * Pure functions, shared by live mode and demo mode.
 */
import { OTEL, type ClientConfig } from "../config/clients";
import type {
  AppHealthRow,
  CheckStat,
  ClientOtel,
  ClientRaw,
  EndpointStats,
  HealthStatus,
  HostStat,
  Issue,
  NamedSeries,
  RawPoint,
  SiteConnectivity,
} from "./types";
import { num, numOrNull, str, toRaw, type Rec } from "./util";

/**
 * OpenTelemetry's system.memory.utilization is a fraction (0–1); some pipelines
 * already convert it to a percentage. Anything up to 1.5 is treated as a fraction.
 */
export const normMem = (v: number) => (v <= 1.5 ? v * 100 : v);

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);
const present = (points: RawPoint[]) => points.flatMap((p) => (p.value === null ? [] : [p.value]));

/* ---------------------------------------------------------------- parsing (live) */

/** Per-client scalars from the two portfolio queries (one row per host / per check series). */
export function groupByClient(hostRows: Rec[], checkRows: Rec[]): ClientOtel[] {
  const map = new Map<string, ClientOtel>();
  const get = (name: string) => {
    let o = map.get(name);
    if (!o) {
      o = { name, hosts: [], checks: [] };
      map.set(name, o);
    }
    return o;
  };
  for (const r of hostRows) {
    const name = str(r[OTEL.clientDim]);
    const a = numOrNull(r.memAvg);
    if (!name || a === null) continue;
    get(name).hosts.push({
      host: str(r[OTEL.hostDim]),
      lob: str(r[OTEL.lobDim]),
      memAvg: normMem(a),
      memMax: normMem(numOrNull(r.memMax) ?? a),
      memLast: normMem(numOrNull(r.memLast) ?? a),
    });
  }
  for (const r of checkRows) {
    const name = str(r[OTEL.clientDim]);
    if (!name) continue;
    get(name).checks.push({
      host: str(r[OTEL.hostDim]),
      lob: str(r[OTEL.lobDim]),
      url: str(r[OTEL.urlDim]),
      code: num(r[OTEL.codeDim]),
      total: num(r.total),
      last: num(r.last),
    });
  }
  return [...map.values()];
}

/** Per-client timeseries from the two detail queries. */
export function rawFromRecords(hostRows: Rec[], checkRows: Rec[]): ClientRaw {
  return {
    hosts: hostRows.map((r) => ({
      host: str(r[OTEL.hostDim]),
      lob: str(r[OTEL.lobDim]),
      points: toRaw(r.mem, r.timeframe, r.interval).map((p) => ({
        ...p,
        value: p.value === null ? null : normMem(p.value),
      })),
    })),
    checks: checkRows.map((r) => ({
      host: str(r[OTEL.hostDim]),
      lob: str(r[OTEL.lobDim]),
      url: str(r[OTEL.urlDim]),
      code: num(r[OTEL.codeDim]),
      points: toRaw(r.checks, r.timeframe, r.interval),
    })),
  };
}

/* --------------------------------------------------------------------- filters */

export function filterRaw(raw: ClientRaw, lob: string, host: string): ClientRaw {
  const keep = (x: { lob: string; host: string }) =>
    (lob === "All" || x.lob === lob) && (host === "All" || x.host === host);
  return { hosts: raw.hosts.filter(keep), checks: raw.checks.filter(keep) };
}

/* ----------------------------------------------------------------- derived data */

export function statsFromRaw(raw: ClientRaw, name: string): ClientOtel {
  const hosts: HostStat[] = raw.hosts.flatMap((h) => {
    const v = present(h.points);
    if (!v.length) return [];
    return [{ host: h.host, lob: h.lob, memAvg: avg(v), memMax: Math.max(...v), memLast: v[v.length - 1] }];
  });
  const checks: CheckStat[] = raw.checks.map((c) => {
    const v = present(c.points);
    return { host: c.host, lob: c.lob, url: c.url, code: c.code, total: sum(v), last: v.length ? v[v.length - 1] : 0 };
  });
  return { name, hosts, checks };
}

export function issuesOf(o: ClientOtel): Issue[] {
  const issues: Issue[] = [];

  for (const h of o.hosts) {
    const active = h.memLast >= OTEL.memWarnPct;
    // An active issue is rated by the current value, a recovered one by its peak.
    const level = active ? h.memLast : h.memMax;
    if (level < OTEL.memWarnPct) continue;
    issues.push({
      id: `memory:${h.host}`,
      kind: "memory",
      severity: level >= OTEL.memCritPct ? "critical" : "warning",
      active,
      target: h.host,
      host: h.host,
      lob: h.lob,
      detail: `Memory ${Math.round(level)}%`,
    });
  }

  for (const c of o.checks) {
    if (c.code < OTEL.httpFailFrom || c.total <= 0) continue;
    issues.push({
      id: `http:${c.host}:${c.url}:${c.code}`,
      kind: "http",
      severity: c.code >= OTEL.httpCriticalFrom ? "critical" : "warning",
      active: c.last > 0,
      target: c.url,
      host: c.host,
      lob: c.lob,
      detail: `HTTP ${c.code}`,
    });
  }

  // Active before recovered, critical before warning.
  const rank = (i: Issue) => (i.active ? 0 : 2) + (i.severity === "critical" ? 0 : 1);
  return issues.sort((a, b) => rank(a) - rank(b) || a.target.localeCompare(b.target));
}

export interface ClientHealthSummary {
  client: ClientConfig;
  status: HealthStatus;
  issues: Issue[];
  /** Issues still happening. The badge on the honeycomb. */
  active: number;
  critical: number;
  warning: number;
  hosts: number;
  checks: number;
  failedChecksPct: number;
  avgMemPct: number | null;
  /** Most severe active issue. */
  worst?: Issue;
}

/**
 * Traffic light:
 *  - red:   an active critical issue (HTTP check ≥ httpCriticalFrom or host memory ≥ memCritPct)
 *  - amber: an active warning (HTTP check ≥ httpFailFrom or host memory ≥ memWarnPct)
 *  - green: nothing active
 *  - nodata: no OpenTelemetry metrics found for the client
 */
export function summarise(client: ClientConfig, o: ClientOtel | undefined): ClientHealthSummary {
  if (!o || (o.hosts.length === 0 && o.checks.length === 0)) {
    return {
      client,
      status: "nodata",
      issues: [],
      active: 0,
      critical: 0,
      warning: 0,
      hosts: 0,
      checks: 0,
      failedChecksPct: 0,
      avgMemPct: null,
    };
  }
  const issues = issuesOf(o);
  const active = issues.filter((i) => i.active);
  const critical = active.filter((i) => i.severity === "critical").length;
  const warning = active.length - critical;
  const allChecks = sum(o.checks.map((c) => c.total));
  const failedChecks = sum(o.checks.filter((c) => c.code >= OTEL.httpFailFrom).map((c) => c.total));
  return {
    client,
    status: critical > 0 ? "red" : warning > 0 ? "amber" : "green",
    issues,
    active: active.length,
    critical,
    warning,
    hosts: o.hosts.length,
    checks: new Set(o.checks.map((c) => c.url)).size,
    failedChecksPct: allChecks ? (failedChecks / allChecks) * 100 : 0,
    avgMemPct: o.hosts.length ? avg(o.hosts.map((h) => h.memAvg)) : null,
    worst: active[0],
  };
}

/* --------------------------------------------------------- detail page panels */

const shortUrl = (u: string) => u.replace(/^https?:\/\//, "");

export function appRows(client: ClientConfig, raw: ClientRaw): AppHealthRow[] {
  const stats = statsFromRaw(raw, client.name);
  const byUrl = new Map<string, CheckStat[]>();
  for (const c of stats.checks) byUrl.set(c.url, [...(byUrl.get(c.url) ?? []), c]);
  return [...byUrl.entries()].map(([url, cs]) => {
    const total = sum(cs.map((c) => c.total));
    const failed = sum(cs.filter((c) => c.code >= OTEL.httpFailFrom).map((c) => c.total));
    const current = cs.filter((c) => c.last > 0).map((c) => c.code);
    return {
      url,
      kind: client.applications.find((a) => url.includes(a.host))?.kind ?? "application",
      hosts: new Set(cs.map((c) => c.host)).size,
      checks: total,
      failed,
      failurePct: total ? (failed / total) * 100 : 0,
      lastCode: current.length ? Math.max(...current) : null,
    };
  });
}

/** Availability % of each URL over time = share of check results that are below httpFailFrom. */
export function connectivity(raw: ClientRaw): { sites: SiteConnectivity[]; series: NamedSeries[] } {
  const byUrl = new Map<string, ClientRaw["checks"]>();
  for (const c of raw.checks) byUrl.set(c.url, [...(byUrl.get(c.url) ?? []), c]);

  const series: NamedSeries[] = [...byUrl.entries()].map(([url, cs]) => {
    const bins = Math.max(...cs.map((c) => c.points.length));
    const points = [];
    for (let i = 0; i < bins; i++) {
      let ok = 0;
      let all = 0;
      for (const c of cs) {
        const v = c.points[i]?.value ?? 0;
        all += v;
        if (c.code < OTEL.httpFailFrom) ok += v;
      }
      const ref = cs.find((c) => c.points[i])?.points[i];
      if (ref && all > 0) points.push({ start: ref.start, end: ref.end, value: (ok / all) * 100 });
    }
    return { name: shortUrl(url), points };
  });

  return {
    series,
    sites: series.map((s) => ({
      site: s.name,
      availabilityPct: s.points.length ? avg(s.points.map((p) => p.value)) : 0,
    })),
  };
}

/** Share of the client's hosts that reported memory in each bin. */
export function endpointStats(raw: ClientRaw): EndpointStats {
  const total = raw.hosts.length;
  const bins = Math.max(0, ...raw.hosts.map((h) => h.points.length));
  const points = [];
  for (let i = 0; i < bins; i++) {
    const ref = raw.hosts.find((h) => h.points[i])?.points[i];
    if (!ref) continue;
    const online = raw.hosts.filter((h) => h.points[i]?.value != null).length;
    points.push({ start: ref.start, end: ref.end, value: total ? (online / total) * 100 : 0 });
  }
  // The newest bin is often still filling up, so read "now" from the one before it.
  const now = points.length > 2 ? points[points.length - 2] : points[points.length - 1];
  const onlinePct = now?.value ?? 0;
  return {
    onlinePct,
    onlineHosts: Math.round((onlinePct / 100) * total),
    totalHosts: total,
    onlineSeries: [{ name: "Hosts reporting %", points }],
    hosts: statsFromRaw(raw, "").hosts,
  };
}
