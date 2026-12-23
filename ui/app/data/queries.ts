/**
 * DQL used in Live mode. Metric and dimension names come from OTEL in ../config/clients.ts.
 * The OpenTelemetry queries follow the shape of the host extension's metrics:
 * `client`, `lob`, `host.name`, and for HTTP checks `http.url` and `http.status_code`.
 */
import { DROP, KNOWN_NAMES, OTEL, PING, TRACE } from "../config/clients";

/** DQL string literal. */
const s = (v: string) => JSON.stringify(v);
const from = (hours: number) => `from: now()-${hours}h`;

/* ------------------------------------------------------------ Davis problems */

/** Every Davis problem in the timeframe; the app matches them to issues by host / URL. */
export const problemsQuery = (hours: number) => `
fetch dt.davis.problems, ${from(hours)}
| filter not(dt.davis.is_duplicate == true)
| dedup {display_id}, sort:{timestamp desc}
| fields display_id, event.id, event.name, event.description, event.category, event.status,
         event.start, event.end, root_cause_entity_id, root_cause_entity_name, entity_tags,
         affected_entity_types
| limit 5000`;

/**
 * Names of the first affected entity of each problem. Davis problems only carry entity ids, so this
 * lets the app match hosts and monitors by name. Optional: if it fails, matching still works by tag.
 */
export const problemNamesQuery = (hours: number) => `
fetch dt.davis.problems, ${from(hours)}
| filter not(dt.davis.is_duplicate == true)
| dedup {display_id}, sort:{timestamp desc}
| fieldsAdd affectedName = entityName(affected_entity_ids[0])
| fields display_id, affectedName
| limit 5000`;

/* ------------------------------------------------------------------- Regions */

/**
 * The region of each site, from the names ("EMEA-EGY01-R-V-MDF-001") and tags ("Site:APAC-CUB02") of the network
 * devices. PCs only carry their site.
 */
export const siteRegionsQuery = () => `
fetch \`dt.entity.network:device\`, from: now()-7d
| fieldsAdd src = arrayConcat(array(entity.name), tags)
| expand src
| fieldsAdd parts = splitString(trim(arrayLast(splitString(src, ":"))), "-")
| fieldsAdd region = upper(parts[0]), site = upper(parts[1])
| filter in(region, {${OTEL.regions.map(s).join(", ")}}) and isNotNull(site)
| summarize devices = count(), by:{site, region}
| fields site, region`;

/* ------------------------------------------- OpenTelemetry: all clients (honeycomb) */

/** One row per host: memory over the window, split by client. */
export const otelHostsQuery = (hours: number) => `
timeseries mem = avg(${OTEL.memoryMetric}),
  by:{${OTEL.clientDim}, ${OTEL.lobDim}, ${OTEL.hostDim}},
  filter: isNotNull(${OTEL.clientDim}),
  ${from(hours)}
| fieldsAdd memAvg = arrayAvg(mem), memMax = arrayMax(mem), memLast = arrayLast(mem)
| fields ${OTEL.clientDim}, ${OTEL.lobDim}, ${OTEL.hostDim}, memAvg, memMax, memLast`;

/**
 * One row per (host, url, status code): checks over the window, split by client. Of `binCount` bins, `lastBin` is
 * the newest in which the status code occurred and `ranBin` the newest with any data: a check that gets no
 * response still writes rows, with the value 0.
 */
export const otelChecksQuery = (hours: number) => `
timeseries checks = sum(${OTEL.httpMetric}),
  by:{${OTEL.clientDim}, ${OTEL.lobDim}, ${OTEL.hostDim}, ${OTEL.urlDim}, ${OTEL.codeDim}},
  filter: isNotNull(${OTEL.clientDim}),
  ${from(hours)}
| fieldsAdd total = arraySum(checks), binCount = arraySize(checks),
            hits = if(checks[] > 0, iIndex()), runs = if(isNotNull(checks[]), iIndex())
| fieldsAdd lastBin = arrayMax(hits), ranBin = arrayMax(runs)
| fields ${OTEL.clientDim}, ${OTEL.lobDim}, ${OTEL.hostDim}, ${OTEL.urlDim}, ${OTEL.codeDim}, total, lastBin, ranBin, binCount`;

/* --------------------------------------- OpenTelemetry: one client (detail page) */

/** The `client` values of one client (it can have several, e.g. per LOB); `null` = every client (the General view). */
const clientFilter = (names: string[] | null) =>
  names === null ? `isNotNull(${OTEL.clientDim})` : `(${names.map((n) => `${OTEL.clientDim} == ${s(n)}`).join(" or ")})`;

export const clientHostsQuery = (names: string[] | null, hours: number) => `
timeseries mem = avg(${OTEL.memoryMetric}),
  by:{${OTEL.lobDim}, ${OTEL.hostDim}},
  filter: ${clientFilter(names)},
  ${from(hours)}`;

/**
 * One row per PC: the newest 5-minute bin in which it reported. Always covers the last OTEL.knownPcHours, so
 * that which PCs are connected does not depend on the selected timeframe.
 */
export const clientSeenQuery = (names: string[] | null) => `
timeseries mem = avg(${OTEL.memoryMetric}),
  by:{${OTEL.lobDim}, ${OTEL.hostDim}},
  filter: ${clientFilter(names)},
  ${from(OTEL.knownPcHours)}, interval: 5m
| fieldsAdd bins = if(isNotNull(mem[]), iIndex())
| fieldsAdd seen = arrayMax(bins), binCount = arraySize(mem)
| fields ${OTEL.lobDim}, ${OTEL.hostDim}, seen, binCount, timeframe`;

export const clientChecksQuery = (names: string[] | null, hours: number) => `
timeseries checks = sum(${OTEL.httpMetric}),
  by:{${OTEL.lobDim}, ${OTEL.hostDim}, ${OTEL.urlDim}, ${OTEL.codeDim}},
  filter: ${clientFilter(names)},
  ${from(hours)}`;

/* ------------------------------------------------------------------------ Ping */

/** One row per PC and destination: the newest loss, and the newest round-trip time (none if nothing came back). */
export const pingQuery = (names: string[]) => `
timeseries {l = avg(${PING.lossMetric}), r = avg(${PING.rttMetric})}, union: true,
  by:{${PING.sourceDim}, ${PING.destDim}},
  filter: ${clientFilter(names)},
  ${from(PING.hours)}, interval: 5m
| fieldsAdd loss = arrayLast(arrayRemoveNulls(l)), rtt = arrayLast(arrayRemoveNulls(r))
| fields ${PING.sourceDim}, ${PING.destDim}, loss, rtt`;

/** Which PCs a ping history covers. */
export interface PingScope {
  host?: string;
  lob?: string;
  /** Only these lines of business, or all but these. */
  lobs?: { values: string[]; exclude: boolean };
}

/** Dynatrace makes bins longer than 5 minutes when a query has more than about 1,500 of them (5 days). */
const MAX_HOURS_PER_QUERY = 96;

/**
 * Ping loss in 5-minute bins, by destination and start of the PC name (the site code and one more character):
 * summed loss, PCs with a result and PCs at or above DROP.startLoss. Long timeframes return several rows per group,
 * one for each part of the timeframe.
 */
export const pingHistoryQuery = (names: string[], hours: number, { host, lob, lobs }: PingScope) => {
  const known = Object.entries(KNOWN_NAMES).flatMap(([ip, name]) => (name ? [[ip, name]] : []));
  const destination = known.reduce(
    (rest, [ip, name]) => `if(${PING.destDim} == ${s(ip)}, ${s(name)}, else: ${rest})`,
    PING.destDim,
  );
  const inLobs = lobs && (lobs.values.length ? `in(${OTEL.lobDim}, {${lobs.values.map(s).join(", ")}})` : "false");
  const filters = [
    clientFilter(names),
    host && `${PING.sourceDim} == ${s(host)}`,
    lob && `${OTEL.lobDim} == ${s(lob)}`,
    inLobs && (lobs.exclude ? `(isNull(${OTEL.lobDim}) or not(${inLobs}))` : inLobs),
  ].filter(Boolean);
  const part = (start: number, end: number) => `timeseries l = avg(${PING.lossMetric}),
  by:{${PING.sourceDim}, ${PING.destDim}},
  filter: ${filters.join(" and ")},
  from: now()-${start}h, to: now()-${end}h, interval: 5m
| fieldsAdd destination = ${destination}
| summarize {l = max(l[]), timeframe = takeAny(timeframe), interval = takeAny(interval)}, by:{${PING.sourceDim}, destination}
| fieldsAdd prefix = substring(${PING.sourceDim}, to: 6)
| summarize {total = sum(l[]), n = sum(if(isNotNull(l[]), 1, else: 0)), bad = sum(if(l[] >= ${DROP.startLoss}, 1, else: 0)),
    timeframe = takeAny(timeframe), interval = takeAny(interval)}, by:{prefix, destination}`;
  const parts: string[] = [];
  for (let start = hours; start > 0; start -= MAX_HOURS_PER_QUERY) {
    parts.push(part(start, Math.max(0, start - MAX_HOURS_PER_QUERY)));
  }
  return parts.map((p, i) => (i ? `| append [${p}]` : p)).join("\n");
};

/** The IP address behind each destination, per PC. `seen` is the newest time bin with data. */
export const addressQuery = (names: string[], hours: number) => `
timeseries l = avg(${PING.lossMetric}),
  by:{${PING.sourceDim}, ${PING.destDim}, ${PING.destIpDim}},
  filter: ${clientFilter(names)},
  ${from(hours)}
| fieldsAdd bins = if(isNotNull(l[]), iIndex())
| fieldsAdd seen = arrayMax(bins)
| fields ${PING.sourceDim}, ${PING.destDim}, ${PING.destIpDim}, seen`;

/* ------------------------------------------------------------------ Traceroute */

/**
 * Latency per hop of one client's traces: one row per probe host, destination, trigger and hop. The candidate hop
 * dimensions are all requested; the ones the metric doesn't have come back empty. `seen` is the newest time
 * bin with data: routes change over the day, so it tells the current hops from earlier ones.
 */
export const traceQuery = (names: string[], hours: number) => {
  const dims = [TRACE.sourceDim, TRACE.destDim, TRACE.triggerDim, ...TRACE.hopIndexDims, ...TRACE.hopAddrDims];
  return `
timeseries v = avg(${TRACE.latencyMetric}),
  by:{${dims.map((d) => d).join(", ")}},
  filter: ${clientFilter(names)},
  ${from(hours)}
| fieldsAdd avg = arrayAvg(v), last = arrayLast(arrayRemoveNulls(v)), peak = arrayMax(v),
            bins = if(isNotNull(v[]), iIndex())
| fieldsAdd seen = arrayMax(bins)
| fields ${dims.join(", ")}, avg, last, peak, seen`;
};
