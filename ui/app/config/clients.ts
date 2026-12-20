/**
 * Client catalogue and tenant-specific settings for the Operations Client Health app.
 *
 * Health comes from OpenTelemetry metrics in Grail, split by the `client` dimension
 * (see OTEL below). Clients found in that data show up on the honeycomb even if they
 * are not listed here; listing one only adds a logo, LOB names and an alias.
 */

export interface ClientApplication {
  /** Hostname of an HTTP-checked application (marks it as telephony or a web application). */
  host: string;
  kind: "application" | "telephony";
}

export interface ClientConfig {
  id: string;
  /** Must match the value of the `client` dimension in the OpenTelemetry metrics. */
  name: string;
  description: string;
  lobs: string[];
  /**
   * Names this client goes by in Dynatrace entity tags. Davis problems carry the tags of the entities
   * they affect, e.g. "Client:T-Mobile". A problem belongs to the client if its `Client` tag value
   * equals one of these (ignoring case and punctuation). The `name` itself always counts.
   */
  aliases: string[];
  applications: ClientApplication[];
  /**
   * Company logo shown on the honeycomb tile and problems screen. Drop the file in
   * ui/assets/logos/ and point to it, e.g. "./assets/logos/tmo.svg". Without one
   * (or if it fails to load) a monogram is shown.
   */
  logo?: string;
}

/**
 * OpenTelemetry metric and dimension names. These come from the OpenTelemetry host
 * extension (hostmetrics + httpcheck receivers). Change them here if they differ.
 */
export const OTEL = {
  clientDim: "client",
  lobDim: "lob",
  hostDim: "host.name",
  memoryMetric: "system.memory.utilization",
  httpMetric: "httpcheck.status",
  urlDim: "http.url",
  codeDim: "http.status_code",
  /** Host memory utilisation (%) from which a host counts as a warning / critical issue. */
  memWarnPct: 85,
  memCritPct: 95,
  /** HTTP status code from which a check counts as failing / as a critical failure. */
  httpFailFrom: 400,
  httpCriticalFrom: 500,
};

/**
 * Traceroute metric (OpenTelemetry via Bindplane): `traceroute.hop.latency`, one series per hop.
 * Dimensions: client, host.name, traceroute.trigger, traceroute.hop.index, traceroute.hop.address.
 */
export const TRACE = {
  latencyMetric: "traceroute.hop.latency",
  /** The probe host the trace starts from, and what started the trace. */
  sourceDim: "host.name",
  triggerDim: "traceroute.trigger",
  /** The hop's position (1, 2, 3, ...) and its IP / host name. */
  hopIndexDims: ["traceroute.hop.index"],
  hopAddrDims: ["traceroute.hop.address"],
  /** Latency (ms) from which a hop counts as slow (amber) / very slow (red). */
  latencyWarnMs: 150,
  latencyCritMs: 300,
};

/** Ticket SLA targets (time-to-resolve) per priority, in hours. Used by the Davis ticket tiles. */
export type Priority = "P1" | "P2" | "P3";
export const SLA_HOURS: Record<Priority, number> = { P1: 4, P2: 8, P3: 24 };

export const TIMEFRAMES = [
  { label: "Last 2 hours", hours: 2 },
  { label: "Last 24 hours", hours: 24 },
  { label: "Last 7 days", hours: 168 },
];

const GENERIC_APPS: ClientApplication[] = [
  { host: "softphone.alorica.com", kind: "telephony" },
  { host: "contact.alorica.com", kind: "telephony" },
];

const CONFIGURED_CLIENTS: ClientConfig[] = [
  {
    id: "general",
    name: "General",
    description: "All clients – operations-wide view",
    lobs: [],
    aliases: [],
    applications: [
      { host: "softphone.alorica.com", kind: "telephony" },
      { host: "contact.alorica.com", kind: "telephony" },
      { host: "www.accountinfo.com", kind: "application" },
    ],
  },
  {
    id: "tmo",
    name: "TMO",
    description: "T-Mobile care & retention programs",
    lobs: ["Care", "Retention", "Prepaid", "Business"],
    aliases: ["T-Mobile", "TMobile", "T-Mobile US", "TMUS"],
    applications: [
      { host: "softphone.alorica.com", kind: "telephony" },
      { host: "contact.alorica.com", kind: "telephony" },
      { host: "magenta.t-mobile.com", kind: "application" },
      { host: "citrix.tmo.alorica.com", kind: "application" },
    ],
    logo: "./assets/logos/tmo.svg",
  },
  {
    id: "uhg",
    name: "UHG",
    description: "UnitedHealth Group member services",
    lobs: ["Member Services", "Provider Services", "Pharmacy"],
    aliases: ["United Health Group", "UnitedHealth Group", "UnitedHealth", "UnitedHealthcare", "UHC"],
    applications: [
      { host: "softphone.alorica.com", kind: "telephony" },
      { host: "www.accountinfo.com", kind: "application" },
      { host: "uhg-citrix.alorica.com", kind: "application" },
    ],
    logo: "./assets/logos/uhg.svg",
  },
  {
    id: "bby",
    name: "BBY",
    description: "Best Buy",
    lobs: [],
    aliases: ["Best Buy", "BestBuy"],
    applications: [],
    logo: "./assets/logos/BBY.png",
  },
  {
    id: "cvs",
    name: "CVS",
    description: "CVS Health",
    lobs: [],
    aliases: ["CVS Health", "CVS Pharmacy"],
    applications: [],
    logo: "./assets/logos/cvs.svg",
  },
  {
    id: "wal",
    name: "WAL",
    description: "Walmart",
    lobs: [],
    aliases: ["WMT", "Wal-Mart"],
    applications: [],
    logo: "./assets/logos/wal.svg",
  },
  {
    id: "ttk",
    name: "TTK",
    description: "ByteDance",
    lobs: [],
    aliases: ["Tik Tok", "TikTok Inc"],
    applications: [],
    logo: "./assets/logos/ttk.svg",
  },
  {
    id: "att",
    name: "ATT",
    description: "AT&T",
    lobs: [],
    aliases: ["AT&T", "AT and T"],
    applications: [],
    logo: "./assets/logos/att.svg",
  },
];

export const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Builds a client for a name found in the data that has no entry above. */
export const makeClient = (name: string, extra: Partial<ClientConfig> = {}): ClientConfig => ({
  id: slug(name),
  name,
  description: "Found in OpenTelemetry data",
  lobs: [],
  aliases: [],
  applications: GENERIC_APPS,
  ...extra,
});

export const CLIENTS: ClientConfig[] = CONFIGURED_CLIENTS;

/** The configured clients, without the General view. */
export const REAL_CLIENTS = CLIENTS.filter((c) => c.id !== "general");

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * A configured client by the name used in the data: exact match on name, id or alias first, then a tolerant
 * match (the data value contains a name/alias, e.g. "TMO-Care" or "UHG_prod", or the reverse).
 */
export const findClient = (name: string): ClientConfig | undefined => {
  const n = normName(name);
  if (!n) return undefined;
  const cands = CLIENTS.filter((c) => c.id !== "general");
  const keys = (c: ClientConfig) => [c.name, c.id, ...c.aliases].map(normName).filter((k) => k.length >= 3);
  return (
    cands.find((c) => keys(c).some((k) => k === n)) ??
    cands.find((c) => keys(c).some((k) => n.includes(k) || (n.length >= 3 && k.includes(n))))
  );
};

export const GENERAL = CLIENTS[0];
