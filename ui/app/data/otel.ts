/**
 * Turns OpenTelemetry host and HTTP-check metrics into client health.
 * Pure functions: query rows in, issues, incidents and health out.
 */
import { ALL_SITES, siteOf } from "./sites";
import { OTEL, type ClientConfig } from "../config/clients";
import type {
  AppHealthRow,
  CheckStat,
  ClientOtel,
  ClientRaw,
  ConnectedPcs,
  HealthStatus,
  HostStat,
  Issue,
  NamedSeries,
  PcSeen,
  RawPoint,
  SiteConnectivity,
  Ticket,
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
export function groupByClient(hostRows: Rec[], checkRows: Rec[], hours: number): ClientOtel[] {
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
    const bins = num(r.binCount);
    const hoursSince = (v: unknown) => {
      const bin = numOrNull(v);
      return bin === null || !bins ? null : ((bins - 1 - bin) / bins) * hours;
    };
    get(name).checks.push({
      host: str(r[OTEL.hostDim]),
      lob: str(r[OTEL.lobDim]),
      url: str(r[OTEL.urlDim]),
      code: num(r[OTEL.codeDim]),
      total: num(r.total),
      hoursAgo: hoursSince(r.lastBin),
      ranHoursAgo: hoursSince(r.ranBin),
    });
  }
  return [...map.values()];
}

/** When each PC last reported, from clientSeenQuery. */
export function seenFromRecords(rows: Rec[]): PcSeen[] {
  const byHost = new Map<string, PcSeen>();
  for (const r of rows) {
    const host = str(r[OTEL.hostDim]);
    const bin = numOrNull(r.seen);
    const bins = num(r.binCount);
    const tf = (r.timeframe ?? {}) as { start?: string; end?: string };
    if (!host || bin === null || !bins || !tf.start || !tf.end) continue;
    const start = new Date(tf.start).getTime();
    const end = new Date(tf.end).getTime();
    const lastSeen = start + ((bin + 1) * (end - start)) / bins;
    const cur = byHost.get(host);
    // A PC that moved to another line of business has a row for each: the newest one counts.
    if (cur && cur.lastSeen.getTime() >= lastSeen) continue;
    byHost.set(host, {
      host,
      lob: str(r[OTEL.lobDim]),
      lastSeen: new Date(lastSeen),
      connected: end - lastSeen < OTEL.connectedHours * 3_600_000,
    });
  }
  return [...byHost.values()];
}

/** One client's timeseries and PCs, from the three detail queries. */
export function rawFromRecords(hostRows: Rec[], checkRows: Rec[], seenRows: Rec[]): ClientRaw {
  return {
    seen: seenFromRecords(seenRows),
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

/** One line of business and one site ("All" = every one) and, optionally, only some PCs. */
export function filterRaw(raw: ClientRaw, lob: string, hosts?: Set<string>, site: string = ALL_SITES): ClientRaw {
  const keep = (x: { lob: string; host: string }) =>
    (lob === "All" || x.lob === lob) && (!hosts || hosts.has(x.host)) && (site === ALL_SITES || siteOf(x.host) === site);
  return { hosts: raw.hosts.filter(keep), checks: raw.checks.filter(keep), seen: raw.seen.filter(keep) };
}

/* ----------------------------------------------------------------- derived data */

export function statsFromRaw(raw: ClientRaw, name: string): ClientOtel {
  const hosts: HostStat[] = raw.hosts.flatMap((h) => {
    const v = present(h.points);
    if (!v.length) return [];
    return [{ host: h.host, lob: h.lob, memAvg: avg(v), memMax: Math.max(...v), memLast: v[v.length - 1] }];
  });
  const checks: CheckStat[] = raw.checks.map((c) => {
    const end = c.points[c.points.length - 1]?.end.getTime();
    const hoursSinceLast = (test: (v: number) => boolean) => {
      const p = c.points.reduce<RawPoint | undefined>((m, x) => (x.value !== null && test(x.value) ? x : m), undefined);
      return p ? (end - p.end.getTime()) / 3_600_000 : null;
    };
    return {
      host: c.host,
      lob: c.lob,
      url: c.url,
      code: c.code,
      total: sum(present(c.points)),
      hoursAgo: hoursSinceLast((v) => v > 0),
      ranHoursAgo: hoursSinceLast(() => true),
    };
  });
  return { name, hosts, checks };
}

/**
 * The checks that show how things are now: the status code each PC got the last time each URL answered it.
 * A status code only has data when it occurs, so an old failure has to be compared with the PC's newer answers.
 * If a PC got several codes in its newest bin they all count. PCs silent for OTEL.knownPcHours don't.
 */
export function currentChecks(checks: CheckStat[]): Set<CheckStat> {
  const key = (c: CheckStat) => `${c.host}|${c.url}`;
  const newest = new Map<string, number>();
  for (const c of checks) {
    if (c.hoursAgo !== null) newest.set(key(c), Math.min(newest.get(key(c)) ?? Infinity, c.hoursAgo));
  }
  return new Set(
    checks.filter((c) => c.hoursAgo !== null && c.hoursAgo <= OTEL.knownPcHours && c.hoursAgo === newest.get(key(c))),
  );
}

/**
 * URLs that give no PC a response now, with the PCs checking them: each PC's latest check, within the last
 * OTEL.checkHours, got no status code. A URL that answered the latest check of at least one PC is not included.
 */
export function noResponseUrls(checks: CheckStat[]): Map<string, { hosts: Set<string>; lob: string }> {
  // Per PC and URL: hours since the newest run and since the newest answer.
  const pairs = new Map<string, { url: string; host: string; lob: string; ran: number; answered: number }>();
  for (const c of checks) {
    if (c.ranHoursAgo === null) continue;
    const key = `${c.host}|${c.url}`;
    const p = pairs.get(key) ?? { url: c.url, host: c.host, lob: c.lob, ran: Infinity, answered: Infinity };
    p.ran = Math.min(p.ran, c.ranHoursAgo);
    if (c.code > 0 && c.hoursAgo !== null) p.answered = Math.min(p.answered, c.hoursAgo);
    pairs.set(key, p);
  }
  const out = new Map<string, { hosts: Set<string>; lob: string }>();
  const answering = new Set<string>();
  for (const p of pairs.values()) {
    if (p.ran > OTEL.checkHours) continue;
    if (p.answered <= p.ran) {
      answering.add(p.url);
      continue;
    }
    const cur = out.get(p.url);
    if (cur) cur.hosts.add(p.host);
    else out.set(p.url, { hosts: new Set([p.host]), lob: p.lob });
  }
  for (const url of answering) out.delete(url);
  return out;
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
      probes: 1,
      probeHosts: [h.host],
    });
  }

  // One issue per URL + status code: the same failure seen from many probe hosts is one problem.
  const http = new Map<string, Issue & { hostSet: Set<string> }>();
  const now = currentChecks(o.checks);
  for (const c of o.checks) {
    if (c.code < OTEL.httpFailFrom || c.total <= 0) continue;
    const id = `http:${c.url}:${c.code}`;
    const cur = http.get(id);
    if (cur) {
      cur.probes += 1;
      cur.hostSet.add(c.host);
      cur.active = cur.active || now.has(c);
      continue;
    }
    http.set(id, {
      id,
      kind: "http",
      severity: c.code >= OTEL.httpCriticalFrom ? "critical" : "warning",
      active: now.has(c),
      target: c.url,
      host: c.host,
      lob: c.lob,
      detail: `HTTP ${c.code}`,
      probes: 1,
      probeHosts: [],
      hostSet: new Set([c.host]),
    });
  }
  for (const { hostSet, ...i } of http.values()) issues.push({
      ...i,
      probeHosts: [...hostSet],
      detail: hostSet.size > 1 ? `${i.detail} · ${hostSet.size} hosts` : i.detail,
    });

  // A site that doesn't respond has no status code, so it isn't covered by the failures above.
  for (const [url, { hosts, lob }] of noResponseUrls(o.checks)) {
    const probeHosts = [...hosts];
    issues.push({
      id: `noresponse:${url}`,
      kind: "http",
      severity: "warning",
      active: true,
      target: url,
      host: probeHosts[0],
      lob,
      detail: probeHosts.length > 1 ? `No response · ${probeHosts.length} hosts` : "No response",
      probes: probeHosts.length,
      probeHosts,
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
  /** Issues that happened in the window but are no longer active. */
  recovered: number;
  /** Raw failing probe series behind the active HTTP issues. */
  activeProbes: number;
  /** Probe hosts affected by active HTTP issues. */
  activeHosts: number;
  critical: number;
  warning: number;
  hosts: number;
  checks: number;
  /** Share of HTTP responses that were errors; null when nothing responded. */
  failedChecksPct: number | null;
  /** URLs that are checked but not responding now. They are not part of failedChecksPct. */
  noResponse: number;
  avgMemPct: number | null;
  /** Most severe active issue. */
  worst?: Issue;
}

/**
 * Traffic light:
 *  - red:   an active critical issue (HTTP check ≥ httpCriticalFrom or host memory ≥ memCritPct)
 *  - amber: an active warning (HTTP check ≥ httpFailFrom, a URL with no response, or host memory ≥ memWarnPct)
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
      recovered: 0,
      activeProbes: 0,
      activeHosts: 0,
      critical: 0,
      warning: 0,
      hosts: 0,
      checks: 0,
      failedChecksPct: null,
      noResponse: 0,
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
    recovered: issues.length - active.length,
    activeProbes: sum(active.filter((i) => i.kind === "http").map((i) => i.probes)),
    activeHosts: new Set(active.filter((i) => i.kind === "http").flatMap((i) => i.probeHosts)).size,
    critical,
    warning,
    hosts: o.hosts.length,
    checks: new Set(o.checks.map((c) => c.url)).size,
    failedChecksPct: allChecks ? (failedChecks / allChecks) * 100 : null,
    noResponse: noResponseUrls(o.checks).size,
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
  const silent = noResponseUrls(stats.checks);
  const now = currentChecks(stats.checks);
  const rows = [...byUrl.entries()].map(([url, cs]) => {
    const total = sum(cs.map((c) => c.total));
    const failed = sum(cs.filter((c) => c.code >= OTEL.httpFailFrom).map((c) => c.total));
    const current = cs.filter((c) => now.has(c)).map((c) => c.code);
    return {
      url,
      kind: client.applications.find((a) => url.includes(a.host))?.kind ?? "application",
      hosts: new Set(cs.map((c) => c.host)).size,
      checks: total,
      failed,
      failurePct: total ? (failed / total) * 100 : 0,
      lastCode: current.length ? Math.max(...current) : null,
      noResponse: silent.has(url),
    };
  });
  // The table sorts by failure %; among equals, the sites that don't respond come first.
  return rows.sort((a, b) => Number(b.noResponse) - Number(a.noResponse));
}

/**
 * Availability % of each URL over time = share of HTTP responses that are below httpFailFrom. Bins without
 * any response have no value; a site that isn't responding now is marked instead.
 */
export function connectivity(raw: ClientRaw): { sites: SiteConnectivity[]; series: NamedSeries[] } {
  const silent = new Set([...noResponseUrls(statsFromRaw(raw, "").checks).keys()].map(shortUrl));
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
      availabilityPct: s.points.length ? avg(s.points.map((p) => p.value)) : null,
      noResponse: silent.has(s.name),
    })),
  };
}

/** How many of the client's PCs are connected, and which are not. */
export function connectedPcs({ seen }: ClientRaw): ConnectedPcs {
  const offline = seen
    .filter((p) => !p.connected)
    .sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime());
  const total = seen.length;
  const connected = total - offline.length;
  return { total, connected, pct: total ? (connected / total) * 100 : 0, offline };
}

/* ------------------------------------------------------------------ incidents */

interface Run {
  from: number;
  to: number;
  peak: number;
}

/**
 * Stretches of bins where `bad` holds. A one-bin gap is bridged so a flapping check
 * counts as one incident, not many.
 */
function runsOf(points: RawPoint[], bad: (v: number) => boolean): Run[] {
  const hits: number[] = [];
  points.forEach((p, i) => {
    if (p.value !== null && bad(p.value)) hits.push(i);
  });
  const out: Run[] = [];
  for (const i of hits) {
    const last = out[out.length - 1];
    const v = points[i].value ?? 0;
    if (last && i - last.to <= 2) {
      last.to = i;
      last.peak = Math.max(last.peak, v);
    } else {
      out.push({ from: i, to: i, peak: v });
    }
  }
  return out;
}

const lastDataIndex = (points: RawPoint[]) => {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].value !== null) return i;
  return -1;
};

/**
 * For one URL, 1 in the bins where no PC's latest check had been answered, 0 where one had, null when no PC had
 * checked it within OTEL.checkHours. PCs check at different times, some only every few hours, so each PC's
 * result holds until its next check, for up to OTEL.checkHours; its first result also counts for as long before.
 */
function silentPoints(rows: ClientRaw["checks"]): RawPoint[] {
  const bins = rows[0]?.points ?? [];
  const results = new Map<string, (boolean | undefined)[]>();
  for (const c of rows) {
    const seen = results.get(c.host) ?? [];
    results.set(c.host, seen);
    c.points.forEach((p, i) => {
      if (p.value !== null) seen[i] = seen[i] === true || (c.code > 0 && p.value > 0);
    });
  }
  const pcs = [...results.values()].flatMap((seen) => {
    const at = seen.findIndex((x) => x !== undefined);
    return at < 0 ? [] : [{ seen, answered: seen[at] === true, at }];
  });
  return bins.map((b, i) => {
    let known = false;
    let answered = false;
    for (const pc of pcs) {
      const result = pc.seen[i];
      if (result !== undefined) {
        pc.answered = result;
        pc.at = i;
      }
      if (Math.abs(b.end.getTime() - bins[pc.at].end.getTime()) > OTEL.checkHours * 3_600_000) continue;
      known = true;
      answered = answered || pc.answered;
    }
    return { ...b, value: known ? (answered ? 0 : 1) : null };
  });
}

/**
 * Incidents of one client (or of all clients) over the timeframe, from the OpenTelemetry series:
 * every stretch of a failing HTTP check (status >= httpFailFrom) or of a host at/over the memory
 * warning level, or of a URL that answers no PC. A host incident is active if it runs up to the host's newest
 * data; an HTTP incident if it is the latest one and a PC still gets that status code (see currentChecks); a
 * no-response incident if the URL is still silent (see noResponseUrls). Otherwise it has recovered.
 * Critical (HTTP >= httpCriticalFrom, or memory >= memCritPct) is a P1, anything else a P2.
 * Returns tickets so the same time-to-fix and SLA maths as before applies.
 */
export function incidentsFromRaw(raw: ClientRaw): Ticket[] {
  const found: Omit<Ticket, "id">[] = [];

  for (const h of raw.hosts) {
    const end = lastDataIndex(h.points);
    for (const r of runsOf(h.points, (v) => v >= OTEL.memWarnPct)) {
      const active = r.to >= end;
      found.push({
        title: `Host memory ${Math.round(r.peak)}% · ${h.host}`,
        priority: r.peak >= OTEL.memCritPct ? "P1" : "P2",
        degradation: false,
        status: active ? "ACTIVE" : "CLOSED",
        start: h.points[r.from].start,
        end: active ? undefined : h.points[r.to].end,
        rootCause: h.host,
      });
    }
  }

  // One incident per URL and status code, however many probe hosts see it: their bins are added up.
  const byUrlCode = new Map<string, { url: string; code: number; hosts: Set<string>; points: RawPoint[] }>();
  for (const c of raw.checks) {
    if (c.code < OTEL.httpFailFrom) continue;
    const key = `${c.url}|${c.code}`;
    const g = byUrlCode.get(key);
    if (!g) {
      byUrlCode.set(key, { url: c.url, code: c.code, hosts: new Set([c.host]), points: c.points });
      continue;
    }
    g.hosts.add(c.host);
    g.points = g.points.map((p, i) => {
      const o = c.points[i]?.value ?? null;
      return { ...p, value: p.value === null && o === null ? null : (p.value ?? 0) + (o ?? 0) };
    });
  }
  const { checks } = statsFromRaw(raw, "");
  const now = new Set([...currentChecks(checks)].map((c) => `${c.url}|${c.code}`));
  for (const [key, g] of byUrlCode) {
    const runs = runsOf(g.points, (v) => v > 0);
    for (const r of runs) {
      const active = now.has(key) && r === runs[runs.length - 1];
      found.push({
        title: `HTTP ${g.code} · ${shortUrl(g.url)}`,
        priority: g.code >= OTEL.httpCriticalFrom ? "P1" : "P2",
        degradation: false,
        status: active ? "ACTIVE" : "CLOSED",
        start: g.points[r.from].start,
        end: active ? undefined : g.points[r.to].end,
        rootCause: [...g.hosts].join(", "),
      });
    }
  }

  // No response: the stretches in which no PC's latest check of a URL had been answered.
  const silent = noResponseUrls(checks);
  const byUrl = new Map<string, ClientRaw["checks"]>();
  for (const c of raw.checks) byUrl.set(c.url, [...(byUrl.get(c.url) ?? []), c]);
  for (const [url, rows] of byUrl) {
    const points = silentPoints(rows);
    const runs = runsOf(points, (v) => v > 0);
    for (const r of runs) {
      const active = silent.has(url) && r === runs[runs.length - 1];
      found.push({
        title: `No response · ${shortUrl(url)}`,
        priority: "P2",
        degradation: false,
        status: active ? "ACTIVE" : "CLOSED",
        start: points[r.from].start,
        end: active ? undefined : points[r.to].end,
        rootCause: [...new Set(rows.map((c) => c.host))].join(", "),
      });
    }
  }

  return found
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .map((t, i) => ({ ...t, id: `INC-${String(i + 1).padStart(3, "0")}` }));
}
