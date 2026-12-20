/**
 * DQL used in Live mode. Metric and dimension names come from OTEL in ../config/clients.ts.
 * The OpenTelemetry queries follow the shape of the host extension's metrics:
 * `client`, `lob`, `host.name`, and for HTTP checks `http.url` and `http.status_code`.
 */
import { OTEL, TRACE } from "../config/clients";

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
         event.start, event.end, root_cause_entity_id, root_cause_entity_name, entity_tags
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

/* ------------------------------------------- OpenTelemetry: all clients (honeycomb) */

/** One row per host: memory over the window, split by client. */
export const otelHostsQuery = (hours: number) => `
timeseries mem = avg(${OTEL.memoryMetric}),
  by:{${OTEL.clientDim}, ${OTEL.lobDim}, ${OTEL.hostDim}},
  filter: isNotNull(${OTEL.clientDim}),
  ${from(hours)}
| fieldsAdd memAvg = arrayAvg(mem), memMax = arrayMax(mem), memLast = arrayLast(mem)
| fields ${OTEL.clientDim}, ${OTEL.lobDim}, ${OTEL.hostDim}, memAvg, memMax, memLast`;

/** One row per (host, url, status code): checks over the window, split by client. */
export const otelChecksQuery = (hours: number) => `
timeseries checks = sum(${OTEL.httpMetric}),
  by:{${OTEL.clientDim}, ${OTEL.lobDim}, ${OTEL.hostDim}, ${OTEL.urlDim}, ${OTEL.codeDim}},
  filter: isNotNull(${OTEL.clientDim}),
  ${from(hours)}
| fieldsAdd total = arraySum(checks), last = arrayLast(checks)
| fields ${OTEL.clientDim}, ${OTEL.lobDim}, ${OTEL.hostDim}, ${OTEL.urlDim}, ${OTEL.codeDim}, total, last`;

/* --------------------------------------- OpenTelemetry: one client (detail page) */

/** `null` client = every client (the General view). */
const clientFilter = (name: string | null) =>
  name === null ? `isNotNull(${OTEL.clientDim})` : `${OTEL.clientDim} == ${s(name)}`;

export const clientHostsQuery = (name: string | null, hours: number) => `
timeseries mem = avg(${OTEL.memoryMetric}),
  by:{${OTEL.lobDim}, ${OTEL.hostDim}},
  filter: ${clientFilter(name)},
  ${from(hours)}`;

export const clientChecksQuery = (name: string | null, hours: number) => `
timeseries checks = sum(${OTEL.httpMetric}),
  by:{${OTEL.lobDim}, ${OTEL.hostDim}, ${OTEL.urlDim}, ${OTEL.codeDim}},
  filter: ${clientFilter(name)},
  ${from(hours)}`;

/* ------------------------------------------------------------------ Traceroute */

/**
 * Latency per hop of one client's traces: one row per probe host, trigger and hop. The candidate hop
 * dimensions are all requested; the ones the metric doesn't have come back empty.
 */
export const traceQuery = (name: string, hours: number) => {
  const dims = [TRACE.sourceDim, TRACE.triggerDim, ...TRACE.hopIndexDims, ...TRACE.hopAddrDims];
  return `
timeseries v = avg(${TRACE.latencyMetric}),
  by:{${dims.map((d) => d).join(", ")}},
  filter: ${OTEL.clientDim} == ${s(name)},
  ${from(hours)}
| fieldsAdd avg = arrayAvg(v), last = arrayLast(v), peak = arrayMax(v)
| fields ${dims.join(", ")}, avg, last, peak`;
};

/** Clients that have traceroute data (a handful of rows), for the dropdown. */
export const traceClientsQuery = (hours: number) => `
timeseries n = count(${TRACE.latencyMetric}),
  by:{${OTEL.clientDim}},
  filter: isNotNull(${OTEL.clientDim}),
  ${from(hours)}, interval: 1h
| fields ${OTEL.clientDim}`;

/** HTTP checks of one client summed over all probe hosts: one row per URL and status code. */
export const siteChecksQuery = (name: string, hours: number) => `
timeseries c = sum(${OTEL.httpMetric}),
  by:{${OTEL.urlDim}, ${OTEL.codeDim}},
  filter: ${OTEL.clientDim} == ${s(name)},
  ${from(hours)}, interval: 1h
| fieldsAdd total = arraySum(c)
| fields ${OTEL.urlDim}, ${OTEL.codeDim}, total`;
