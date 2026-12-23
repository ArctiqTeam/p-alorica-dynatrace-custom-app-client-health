/** Ping loss over time by destination and site, and the times a site lost a destination. */
import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import { DROP } from "../config/clients";
import { pingHistoryQuery, type PingScope } from "./queries";
import { OTHER, siteOf } from "./sites";
import type { Loadable, NamedSeries } from "./types";
import { str, toRaw, type Rec } from "./util";
import { live } from "./useClientHealth";

const MINUTE = 60_000;

/** One 5-minute bin with results. */
export interface LossBin {
  start: number;
  end: number;
  /** Summed loss (%) of the PCs. */
  total: number;
  /** PCs with a result. */
  pcs: number;
  /** PCs at or above DROP.startLoss. */
  bad: number;
}

/** One site's pings to one destination, oldest bin first. Bins without results are left out. */
export interface LossSeries {
  destination: string;
  site: string;
  bins: LossBin[];
}

export interface Drop {
  id: string;
  destination: string;
  site: string;
  from: Date;
  /** End of the drop, or of the newest result if it isn't over or its end is unknown. */
  until: Date;
  state: "ongoing" | "recovered" | "unknown";
  /** Highest average loss of the site's PCs. */
  worst: number;
  /** PCs affected, out of those with a result, when most were. */
  bad: number;
  pcs: number;
}

const lossOf = (b: LossBin) => b.total / b.pcs;

export function historyFromRecords(records: Rec[], keepPc: (pc: string) => boolean = () => true): LossSeries[] {
  // Bins by start time. A bin can come in two parts of the timeframe, so parts of the same PCs are compared first.
  const byPrefix = new Map<string, { destination: string; site: string; bins: Map<number, LossBin> }>();
  for (const r of records) {
    const prefix = str(r.prefix);
    const destination = str(r.destination);
    if (!prefix || !keepPc(prefix)) continue;
    const key = `${destination}|${prefix}`;
    const group = byPrefix.get(key) ?? { destination, site: siteOf(prefix), bins: new Map<number, LossBin>() };
    byPrefix.set(key, group);
    const pcs = toRaw(r.n, r.timeframe, r.interval);
    const bad = toRaw(r.bad, r.timeframe, r.interval);
    toRaw(r.total, r.timeframe, r.interval).forEach((p, i) => {
      const n = pcs[i]?.value ?? 0;
      const start = p.start.getTime();
      if (p.value === null || n <= (group.bins.get(start)?.pcs ?? 0)) return;
      group.bins.set(start, { start, end: p.end.getTime(), total: p.value, pcs: n, bad: bad[i]?.value ?? 0 });
    });
  }
  const bySite = new Map<string, { destination: string; site: string; bins: Map<number, LossBin> }>();
  for (const { destination, site, bins } of byPrefix.values()) {
    const key = `${destination}|${site}`;
    const group = bySite.get(key) ?? { destination, site, bins: new Map<number, LossBin>() };
    bySite.set(key, group);
    for (const b of bins.values()) {
      const known = group.bins.get(b.start);
      group.bins.set(
        b.start,
        known ? { ...known, total: known.total + b.total, pcs: known.pcs + b.pcs, bad: known.bad + b.bad } : b,
      );
    }
  }
  return [...bySite.values()]
    .map((g) => ({
      destination: g.destination,
      site: g.site === OTHER ? "Other" : g.site,
      bins: [...g.bins.values()].sort((a, b) => a.start - b.start),
    }))
    .filter((g) => g.bins.length > 0)
    .sort((a, b) => a.destination.localeCompare(b.destination) || a.site.localeCompare(b.site));
}

const dropsOf = ({ destination, site, bins }: LossSeries, newest: number): Drop[] => {
  if (bins.filter((b) => lossOf(b) < DROP.endLoss).length < bins.length * DROP.minGoodShare) return [];
  const silent = DROP.silentMinutes * MINUTE;
  const drops: Drop[] = [];
  let open: Drop | undefined;
  for (const b of bins) {
    const loss = lossOf(b);
    if (open && b.start - open.until.getTime() >= silent) {
      open.state = "unknown";
      open = undefined;
    }
    if (open && loss < DROP.endLoss) {
      open.state = "recovered";
      open.until = new Date(b.start);
      open = undefined;
    } else if (open) {
      open.until = new Date(b.end);
      if (b.bad > open.bad) Object.assign(open, { bad: b.bad, pcs: b.pcs });
      open.worst = Math.max(open.worst, loss);
    } else if (loss >= DROP.startLoss) {
      const from = new Date(b.start);
      const id = `${destination}|${site}|${b.start}`;
      open = { id, destination, site, from, until: new Date(b.end), state: "ongoing", worst: loss, bad: b.bad, pcs: b.pcs };
      drops.push(open);
    }
  }
  if (open && newest - open.until.getTime() >= silent) open.state = "unknown";
  return drops;
};

/** Times a site that normally reaches a destination lost it, since `since`. Ongoing first, then newest. */
export function findDrops(series: LossSeries[], since: number): Drop[] {
  const newest = series.reduce((max, s) => Math.max(max, s.bins[s.bins.length - 1].end), 0);
  return series
    .flatMap((s) => dropsOf(s, newest))
    .filter((d) => d.until.getTime() > since)
    .sort(
      (a, b) =>
        Number(b.state === "ongoing") - Number(a.state === "ongoing") || b.from.getTime() - a.from.getTime(),
    );
}

/** Average loss per site since `since`, in points of `minutes`. Times without results have no point. */
export function chartSeries(series: LossSeries[], since: number, minutes: number): NamedSeries[] {
  const step = minutes * MINUTE;
  const shown = series.map((s) => ({ ...s, bins: s.bins.filter((b) => b.end > since) })).filter((s) => s.bins.length > 0);
  const slot = (b: LossBin) => Math.floor(b.start / step);
  return shown.map((s) => {
    const sums = new Map<number, { total: number; pcs: number }>();
    for (const b of s.bins) {
      const sum = sums.get(slot(b)) ?? { total: 0, pcs: 0 };
      sums.set(slot(b), { total: sum.total + b.total, pcs: sum.pcs + b.pcs });
    }
    return {
      name: s.site,
      points: [...sums].map(([i, sum]) => ({
        start: new Date(i * step),
        end: new Date((i + 1) * step),
        value: sum.total / sum.pcs,
      })),
    };
  });
}

/** Ping history of one client, by its `client` values. Covers at least DROP.minHours. */
export function usePingHistory(names: string[], hours: number, scope: PingScope): Loadable<Rec[]> {
  const q = useDql({ query: pingHistoryQuery(names, Math.max(hours, DROP.minHours), scope), maxResultRecords: 5000 });
  return useMemo(() => live([q], ([rs]) => rs), [q]);
}
