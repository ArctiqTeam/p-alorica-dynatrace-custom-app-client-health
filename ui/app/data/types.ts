import type { Priority } from "../config/clients";

/* ------------------------------------------------------------------ Davis tickets */

export interface Ticket {
  id: string;
  title: string;
  priority: Priority;
  /** Degradation = performance/slowdown rather than full outage. */
  degradation: boolean;
  status: "ACTIVE" | "CLOSED";
  start: Date;
  end?: Date;
  rootCause?: string;
  rootCauseEntityId?: string;
  /** Long internal Davis id (event.id); the Problems app card is keyed by it. */
  problemId?: string;
  description?: string;
  /** Name of the first affected entity (resolved separately; the problem itself only carries ids). */
  affectedName?: string;
  /** Entity tags of the problem, e.g. "Client:T-Mobile". */
  tags?: string[];
  /** Types of the affected entities, e.g. "dt.entity.host". */
  entityTypes?: string[];
}

export interface TicketStats {
  total: number;
  open: number;
  closed: number;
  resolvedPct: number;
  medianMttrHours: number | null;
  p95MttrHours: number | null;
  withinSlaPct: number | null;
  breachedCount: number;
  /** Share of all tickets in the window, by bucket. */
  mix: {
    p1: number;
    p1Degradation: number;
    p2: number;
    p2Degradation: number;
    p3: number;
  };
  hourly: number[];
  openTickets: Ticket[];
  closedTickets: Ticket[];
}

/* ------------------------------------------------------------ OpenTelemetry health */

export type HealthStatus = "green" | "amber" | "red" | "nodata";

/** One timeseries bin; `value` is null when the source reported nothing in that bin. */
export interface RawPoint {
  start: Date;
  end: Date;
  value: number | null;
}

/** Memory utilisation (%) of one host over time. */
export interface HostSeries {
  host: string;
  lob: string;
  points: RawPoint[];
}

/** httpcheck.status of one (host, url, status code) over time. */
export interface CheckSeries {
  host: string;
  lob: string;
  url: string;
  /** 0 when the row has no status code: the check ran but its result was not in that row (see `CheckStat.ranHoursAgo`). */
  code: number;
  points: RawPoint[];
}

/** When a PC last reported. */
export interface PcSeen {
  host: string;
  lob: string;
  lastSeen: Date;
  /** Reported in the last OTEL.connectedHours. */
  connected: boolean;
}

/** Everything the detail page needs for one client. */
export interface ClientRaw {
  hosts: HostSeries[];
  checks: CheckSeries[];
  /** When each PC last reported; covers OTEL.knownPcHours, not the selected timeframe. */
  seen: PcSeen[];
}

export interface HostStat {
  host: string;
  lob: string;
  memAvg: number;
  memMax: number;
  memLast: number;
}

export interface CheckStat {
  host: string;
  lob: string;
  url: string;
  code: number;
  /** Sum of httpcheck.status over the window. */
  total: number;
  /** Hours since this PC last got this status code from the URL; null = never in the window. */
  hoursAgo: number | null;
  /**
   * Hours since the check last wrote this row, whatever its value. A check that gets no response still writes
   * rows, with the value 0 and no status code, so a PC whose newest run has no code got no response.
   */
  ranHoursAgo: number | null;
}

/** Scalar OpenTelemetry stats of one client (what the honeycomb needs). */
export interface ClientOtel {
  name: string;
  hosts: HostStat[];
  checks: CheckStat[];
}

export interface Issue {
  id: string;
  kind: "http" | "memory";
  severity: "critical" | "warning";
  /** Still happening at the end of the window (otherwise it recovered). */
  active: boolean;
  /** URL or host name. */
  target: string;
  host: string;
  lob: string;
  /** Short description, e.g. "HTTP 503", "No response" or "Memory 97%". */
  detail: string;
  /** Failing probe series merged into this issue (hosts x checks); 1 for memory. */
  probes: number;
  /** Distinct hosts affected. */
  probeHosts: string[];
}

/** An issue plus the Davis problem it was matched to, if any. */
export interface LinkedIssue extends Issue {
  problem?: Ticket;
  /** Client the issue belongs to, for lists that cover all clients. */
  clientLabel?: string;
}

/* ------------------------------------------------------------------ Detail panels */

export interface AppHealthRow {
  url: string;
  kind: "application" | "telephony";
  hosts: number;
  checks: number;
  failed: number;
  failurePct: number;
  lastCode: number | null;
  /** The check runs, but no PC is getting a response from the URL now. */
  noResponse: boolean;
}

export interface SeriesPoint {
  start: Date;
  end: Date;
  value: number;
}

export interface NamedSeries {
  name: string;
  points: SeriesPoint[];
}

export interface SiteConnectivity {
  site: string;
  /** Share of responses that were not errors; null when nothing responded in the timeframe. */
  availabilityPct: number | null;
  /** The check runs, but no PC is getting a response from the site now. */
  noResponse: boolean;
}

/** PCs (hosts running the OpenTelemetry collector) of a client, and how many are connected now. */
export interface ConnectedPcs {
  total: number;
  connected: number;
  pct: number;
  /** PCs seen in the last OTEL.knownPcHours but not in the last OTEL.connectedHours, newest first. */
  offline: PcSeen[];
}

export interface Loadable<T> {
  data: T | undefined;
  isLoading: boolean;
  error?: string;
}
