/**
 * Client catalogue and tenant-specific settings for the Operations Client Health app.
 *
 * Health comes from OpenTelemetry metrics in Grail, split by the `client` dimension
 * (see OTEL below). Clients found in that data show up on the honeycomb even if they
 * are not listed here; listing one only adds a logo, LOB names and demo details.
 */

export interface ClientApplication {
  /** Hostname of an HTTP-checked application (used to label demo checks). */
  host: string;
  kind: "application" | "telephony";
}

export interface ClientConfig {
  id: string;
  /** Must match the value of the `client` dimension in the OpenTelemetry metrics. */
  name: string;
  description: string;
  lobs: string[];
  /** Tag (key:value) on Dynatrace entities that Davis problems are filtered by. Empty = all. */
  tag: string;
  applications: ClientApplication[];
  /**
   * Company logo shown on the honeycomb tile and problems screen. Drop the file in
   * ui/assets/logos/ and point to it, e.g. "./assets/logos/tmo.svg". Without one
   * (or if it fails to load) a monogram is shown.
   */
  logo?: string;
  /** Demo-only stand-in client. Hidden when "Live data" is on. */
  placeholder?: boolean;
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
    tag: "",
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
    tag: "client:TMO",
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
    tag: "client:UHG",
    applications: [
      { host: "softphone.alorica.com", kind: "telephony" },
      { host: "www.accountinfo.com", kind: "application" },
      { host: "uhg-citrix.alorica.com", kind: "application" },
    ],
    logo: "./assets/logos/uhg.svg",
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
  tag: `client:${name}`,
  applications: GENERIC_APPS,
  ...extra,
});

/** Demo-only stand-ins so the honeycomb has enough tiles to look at. Replace with real clients. */
const PLACEHOLDERS = "ABCDEFGHIJKL"
  .split("")
  .map((l) =>
    makeClient(`Customer ${l}`, {
      description: "Placeholder client (demo only)",
      lobs: ["All"],
      placeholder: true,
    }),
  );

export const CLIENTS: ClientConfig[] = [...CONFIGURED_CLIENTS, ...PLACEHOLDERS];

/** Clients that are real (not General, not a demo placeholder). */
export const REAL_CLIENTS = CLIENTS.filter((c) => c.id !== "general" && !c.placeholder);

export const findClient = (name: string): ClientConfig | undefined =>
  CLIENTS.find((c) => c.id !== "general" && (c.name.toLowerCase() === name.toLowerCase() || c.id === slug(name)));

export const GENERAL = CLIENTS[0];
