/**
 * DQL used in Live mode. Metric and dimension names come from OTEL in ../config/clients.ts.
 * The OpenTelemetry queries follow the shape of the host extension's metrics:
 * `client`, `lob`, `host.name`, and for HTTP checks `http.url` and `http.status_code`.
 */
import { OTEL, type ClientConfig } from "../config/clients";

/** DQL string literal. */
const s = (v: string) => JSON.stringify(v);
const from = (hours: number) => `from: now()-${hours}h`;

/* ------------------------------------------------------------ Davis problems */

export const ticketsQuery = ({ client, hours }: { client: ClientConfig; hours: number }) => `
fetch dt.davis.problems, ${from(hours)}
| filter not(dt.davis.is_duplicate == true)${client.tag ? `\n| filter in(${s(client.tag)}, entity_tags)` : ""}
| dedup {display_id}, sort:{timestamp desc}
| fields display_id, event.id, event.name, event.category, event.status,
         event.start, event.end, root_cause_entity_id, root_cause_entity_name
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
