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
  problemId?: string;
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
  code: number;
  points: RawPoint[];
}

/** Everything the detail page needs for one client. */
export interface ClientRaw {
  hosts: HostSeries[];
  checks: CheckSeries[];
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
  /** Value in the latest bin: > 0 means this status code is happening now. */
  last: number;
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
  /** Short description, e.g. "HTTP 503" or "Memory 97%". */
  detail: string;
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
  availabilityPct: number;
}

export interface EndpointStats {
  onlinePct: number;
  onlineHosts: number;
  totalHosts: number;
  onlineSeries: NamedSeries[];
  hosts: HostStat[];
}

export interface Loadable<T> {
  data: T | undefined;
  isLoading: boolean;
  error?: string;
}
