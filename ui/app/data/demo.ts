/**
 * Deterministic demo data. Everything is seeded from the client (and timeframe), so
 * switching clients visibly changes every tile while staying stable across re-renders.
 * OpenTelemetry demo data has the same shape as the live data, so both go through the
 * same health logic.
 */
import { REAL_CLIENTS, SLA_HOURS, type ClientConfig, type Priority } from "../config/clients";
import { computeTicketStats } from "./stats";
import type { CheckSeries, ClientRaw, HostSeries, RawPoint, Ticket, TicketStats } from "./types";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 PRNG */
function rng(seed: string) {
  let a = hash(seed);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Selection {
  client: ClientConfig;
  hours: number;
}

/* ------------------------------------------------------------------ Davis tickets */

const TITLES: [string, Priority, boolean][] = [
  ["Network availability monitor global outage", "P1", false],
  ["Softphone registration failures", "P1", false],
  ["SLA breached: IVR call routing latency", "P1", true],
  ["High memory", "P2", true],
  ["Citrix session launch slowdown", "P2", true],
  ["JavaScript error rate increase", "P2", false],
  ["Low disk space", "P3", false],
  ["CPU saturation on agent PC pool", "P3", false],
  ["Response time degradation", "P2", true],
  ["Failure rate increase", "P2", false],
  ["Host unavailable", "P3", false],
];

const ROOT_CAUSES = [
  "astroshop-payment",
  "softphone-gw",
  "citrix-storefront",
  "ivr-router",
  "contact-center-api",
  "agent-desktop-pool",
];

/** How many Davis tickets are open per priority. */
function ticketProfile(id: string): Record<Priority, number> {
  if (id === "tmo") return { P1: 2, P2: 3, P3: 2 };
  if (id === "uhg") return { P1: 0, P2: 2, P3: 3 };
  if (id === "general") return { P1: 2, P2: 5, P3: 6 };
  const x = rng(`profile|${id}`)();
  if (x < 0.12) return { P1: 1, P2: 1, P3: 0 };
  if (x < 0.35) return { P1: 0, P2: 1 + (x > 0.25 ? 1 : 0), P3: 1 };
  return { P1: 0, P2: 0, P3: x > 0.7 ? 1 : 0 };
}

export function demoTickets(sel: Selection): TicketStats {
  const r = rng(`tickets|${sel.client.id}|${sel.hours}`);
  const now = Date.now();
  const scale = sel.client.id === "general" ? 1 : 0.35 + r() * 0.3;
  const count = Math.round((120 + r() * 90) * scale * (sel.hours / 24));
  const ticketId = () => `P-2611${String(8000 + Math.floor(r() * 2000)).padStart(4, "0")}`;
  const tickets: Ticket[] = [];

  // Resolved tickets: nearly all fixed within SLA.
  for (let i = 0; i < count; i++) {
    const [title, priority, degradation] = TITLES[Math.floor(r() * TITLES.length)];
    const start = new Date(now - Math.sqrt(r()) * sel.hours * 3600_000);
    const durH = SLA_HOURS[priority] * (r() < 0.04 ? 1.1 + r() * 0.5 : 0.05 + r() * 0.6);
    const end = new Date(Math.min(now, start.getTime() + durH * 3600_000));
    tickets.push({
      id: ticketId(),
      title,
      priority,
      degradation,
      status: "CLOSED",
      start,
      end,
      rootCause: ROOT_CAUSES[Math.floor(r() * ROOT_CAUSES.length)],
    });
  }

  // Open tickets, per the client's profile.
  const profile = ticketProfile(sel.client.id);
  for (const priority of ["P1", "P2", "P3"] as Priority[]) {
    const pool = TITLES.filter((t) => t[1] === priority);
    for (let i = 0; i < profile[priority]; i++) {
      const [title, , degradation] = pool[Math.floor(r() * pool.length)];
      const ageH = Math.min(
        sel.hours,
        SLA_HOURS[priority] * (sel.client.id === "tmo" && priority === "P1" && i === 0 ? 1.3 : 0.15 + r() * 0.75),
      );
      tickets.push({
        id: ticketId(),
        title,
        priority,
        degradation,
        status: "ACTIVE",
        start: new Date(now - ageH * 3600_000),
        rootCause: ROOT_CAUSES[Math.floor(r() * ROOT_CAUSES.length)],
      });
    }
  }
  return computeTicketStats(tickets, sel.hours, now);
}

/* ------------------------------------------------------- OpenTelemetry (host + checks) */

interface OtelProfile {
  /** Hosts whose memory is critical / warning at the end of the window. */
  memCrit: number;
  memWarn: number;
  /** URLs returning 5xx / 4xx at the end of the window. */
  e5xx: number;
  e4xx: number;
  /** A URL that returned 502 in the middle of the window and has since recovered. */
  recovered: number;
}

function otelProfile(id: string): OtelProfile {
  if (id === "tmo") return { memCrit: 1, memWarn: 1, e5xx: 1, e4xx: 0, recovered: 0 };
  if (id === "uhg") return { memCrit: 0, memWarn: 1, e5xx: 0, e4xx: 1, recovered: 1 };
  const x = rng(`otel|${id}`)();
  if (x < 0.12) return { memCrit: 1, memWarn: 0, e5xx: 0, e4xx: 0, recovered: 0 };
  if (x < 0.35) return { memCrit: 0, memWarn: 1, e5xx: 0, e4xx: 0, recovered: x > 0.28 ? 1 : 0 };
  return { memCrit: 0, memWarn: 0, e5xx: 0, e4xx: 0, recovered: 0 };
}

const bins = (hours: number) => Math.min(96, Math.max(24, hours * 2));

function makePoints(hours: number, value: (i: number, n: number) => number | null): RawPoint[] {
  const n = bins(hours);
  const step = (hours * 3600_000) / n;
  const t0 = Date.now() - hours * 3600_000;
  return Array.from({ length: n }, (_, i) => ({
    start: new Date(t0 + i * step),
    end: new Date(t0 + (i + 1) * step),
    value: value(i, n),
  }));
}

function demoClientRaw(client: ClientConfig, hours: number): ClientRaw {
  const r = rng(`raw|${client.id}|${hours}`);
  const p = otelProfile(client.id);
  const short = client.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase();
  const lobs = client.lobs.length ? client.lobs : ["All"];
  const count = 8 + Math.floor(r() * 8);
  const late = (i: number, n: number, share: number) => i >= Math.floor(n * (1 - share));

  const hosts: HostSeries[] = Array.from({ length: count }, (_, h) => {
    const base = 45 + r() * 25;
    const crit = h < p.memCrit;
    const warn = !crit && h < p.memCrit + p.memWarn;
    return {
      host: `${short}-AGT-${String(h + 1).padStart(3, "0")}`,
      lob: lobs[h % lobs.length],
      points: makePoints(hours, (i, n) => {
        if (crit && late(i, n, 0.35)) return 96 + r() * 3;
        if (warn && late(i, n, 0.4)) return 86 + r() * 4;
        return base + (r() - 0.5) * 8;
      }),
    };
  });

  const probes = hosts.slice(0, 2);
  const checks: CheckSeries[] = [];
  client.applications.forEach((app, a) => {
    const url = `https://${app.host}/health`;
    const fail5xx = a === 0 && p.e5xx > 0;
    const fail4xx = a === 1 && p.e4xx > 0;
    const recovered = a === 0 && p.recovered > 0;
    for (const probe of probes) {
      const bad = fail5xx || fail4xx;
      checks.push({
        host: probe.host,
        lob: probe.lob,
        url,
        code: 200,
        points: makePoints(hours, (i, n) => (bad && late(i, n, 0.3) ? 0 : recovered && i >= n * 0.4 && i < n * 0.6 ? 0 : 1)),
      });
      if (bad) {
        checks.push({
          host: probe.host,
          lob: probe.lob,
          url,
          code: fail5xx ? 503 : 404,
          points: makePoints(hours, (i, n) => (late(i, n, 0.3) ? 1 : 0)),
        });
      }
      if (recovered) {
        checks.push({
          host: probe.host,
          lob: probe.lob,
          url,
          code: 502,
          points: makePoints(hours, (i, n) => (i >= n * 0.4 && i < n * 0.6 ? 1 : 0)),
        });
      }
    }
  });
  return { hosts, checks };
}

/** Demo OpenTelemetry timeseries of one client. General = every real client together. */
export function demoRaw(client: ClientConfig, hours: number): ClientRaw {
  if (client.id !== "general") return demoClientRaw(client, hours);
  const parts = REAL_CLIENTS.map((c) => demoClientRaw(c, hours));
  return { hosts: parts.flatMap((x) => x.hosts), checks: parts.flatMap((x) => x.checks) };
}
