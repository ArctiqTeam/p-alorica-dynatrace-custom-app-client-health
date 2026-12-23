/**
 * Client catalogue and tenant-specific settings for the Operations Client Health app.
 *
 * Health comes from OpenTelemetry metrics in Grail, split by the `client` dimension
 * (see OTEL below). Clients found in that data show up on the honeycomb even if they
 * are not listed here; listing one only adds a full name, a logo and aliases.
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
  /** Full name shown to people. `name` is the key used in queries and tags, so do not change it for display. */
  displayName?: string;
  description: string;
  /**
   * Names this client goes by in Dynatrace entity tags. Davis problems carry the tags of the entities
   * they affect, e.g. "Client:T-Mobile". A problem belongs to the client if its `Client` tag value
   * equals one of these (ignoring case and punctuation). `name` and `displayName` always count.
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
  /** Lines of business whose PCs are Prime, e.g. "ABF_Prime". Every other PC is General. */
  primeLob: /(^|[^a-z0-9])prime$/i,
  /** The site code a PC name starts with: three letters and two digits, e.g. "GDL02" in "GDL02ABFDA03HBL". */
  siteCode: /^[a-z]{3}\d{2}(?=[a-z0-9])/i,
  /** Regions that network device names and `Site` tags start with, e.g. "APAC-CUB02". */
  regions: ["APAC", "EMEA", "LATAM", "NA"],
  /** Regions of sites without network devices in Dynatrace. A region found there takes precedence. */
  siteRegions: {
    WAH01: "NA",
    WAH02: "APAC",
    WAH03: "EMEA",
    WAH04: "LATAM",
    ALP01: "APAC",
    CUT01: "NA",
    KNG04: "LATAM",
    MXC02: "LATAM",
  } as Partial<Record<string, string>>,
  memoryMetric: "system.memory.utilization",
  httpMetric: "httpcheck.status",
  /**
   * A PC counts as connected if it reported in the last `connectedHours`, out of the PCs seen in the last
   * `knownPcHours`, whatever timeframe is selected. PCs report about once an hour, so a shorter window
   * would count working PCs as disconnected.
   */
  connectedHours: 2,
  knownPcHours: 24,
  /**
   * Whether a URL responds is judged by the checks of the last `checkHours`. Some PCs run them only about every
   * 4 hours. After this long without a check, nobody knows whether the URL responds.
   */
  checkHours: 6,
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
 * Dimensions: client, host.name, server.address, traceroute.trigger, traceroute.hop.index, traceroute.hop.address.
 */
export const TRACE = {
  latencyMetric: "traceroute.hop.latency",
  /** The probe host the trace starts from, and what started the trace. */
  sourceDim: "host.name",
  triggerDim: "traceroute.trigger",
  /** The host the trace goes to. */
  destDim: "server.address",
  /** The hop's position (1, 2, 3, ...) and its IP / host name. */
  hopIndexDims: ["traceroute.hop.index"],
  hopAddrDims: ["traceroute.hop.address"],
  /** Latency (ms) from which a hop counts as slow (amber) / very slow (red). */
  latencyWarnMs: 150,
  latencyCritMs: 300,
};

/** Ping metrics (OpenTelemetry via Bindplane), one series per PC and destination. */
export const PING = {
  /** Lost packets, 0 to 100 %. */
  lossMetric: "ping.loss.ratio",
  rttMetric: "ping.rtt.avg",
  sourceDim: "host.name",
  destDim: "net.peer.name",
  destIpDim: "net.peer.ip",
  /** Only results of the last `hours` count, so that they show the situation now. */
  hours: 2,
};

/** When a site counts as having lost a destination, from the average loss of its PCs. */
export const DROP = {
  /** Loss (%) at which a drop starts. */
  startLoss: 80,
  /** It is over once the loss is below this. */
  endLoss: 20,
  /**
   * Destinations that never answer, or always lose pings, have no drops: the site must have been below `endLoss`
   * in at least this share of the results.
   */
  minGoodShare: 0.25,
  /** The timeframe is extended to this many hours, to know how a site usually does. */
  minHours: 24,
  /** A drop without newer results for this long has an unknown end. */
  silentMinutes: 60,
};

/** Names of IP addresses that tests use directly. Other names come from pings that have both. */
export const KNOWN_NAMES: Partial<Record<string, string>> = {
  "51.8.41.220": "softphone.alorica.com",
  "208.54.159.119": "magentaportal01.euv04.t-mobile.com",
  "208.54.120.151": "magentaportal02.euv04.t-mobile.com",
};

/**
 * Entity types of network devices, as listed in a Davis problem's `affected_entity_types` (with or without
 * the `dt.entity.` prefix). A problem that affects one of these counts as a Network incident.
 */
export const NETWORK_ENTITY_TYPES = ["network:device", "network:interface"];

/** Service lines on the client details page. Only the ones marked active have data behind them. */
export const SERVICE_LINES: { id: string; label: string; active: boolean }[] = [
  { id: "network", label: "Network", active: true },
  { id: "azure", label: "Azure Cloud", active: false },
  { id: "app-db", label: "Application / Database", active: false },
  { id: "server", label: "Server / Host", active: false },
  { id: "circuit", label: "Circuit", active: false },
  { id: "eus", label: "EUS Endpoint", active: false },
  { id: "telephony", label: "Telephony / Telecom", active: false },
];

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
    displayName: "T-Mobile",
    description: "T-Mobile care & retention programs",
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
    displayName: "UnitedHealth Group",
    description: "UnitedHealth Group member services",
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
    displayName: "Best Buy",
    description: "Best Buy",
    aliases: ["Best Buy", "BestBuy"],
    applications: [],
    logo: "./assets/logos/BBY.png",
  },
  {
    id: "cvs",
    name: "CVS",
    displayName: "CVS Health",
    description: "CVS Health",
    aliases: ["CVS Health", "CVS Pharmacy"],
    applications: [],
    logo: "./assets/logos/cvs.svg",
  },
  {
    id: "wal",
    name: "WAL",
    displayName: "Walmart",
    description: "Walmart",
    aliases: ["WMT", "Wal-Mart"],
    applications: [],
    logo: "./assets/logos/wal.svg",
  },
  {
    id: "ttk",
    name: "TTK",
    displayName: "ByteDance",
    description: "ByteDance",
    aliases: ["Tik Tok", "TikTok Inc"],
    applications: [],
    logo: "./assets/logos/ttk.svg",
  },
  {
    id: "att",
    name: "ATT",
    displayName: "AT&T",
    description: "AT&T",
    aliases: ["AT&T", "AT and T"],
    applications: [],
    logo: "./assets/logos/att.svg",
  },
  {
    id: "cnc",
    name: "CNC",
    displayName: "Centene",
    description: "Centene",
    aliases: ["Centene Corp", "Centene Corporation"],
    applications: [],
    logo: "./assets/logos/cnc.svg",
  },
  {
    id: "mac",
    name: "MAC",
    displayName: "Macy's",
    description: "Macy's",
    aliases: [],
    applications: [],
    logo: "./assets/logos/mac.svg",
  },
  {
    id: "cro",
    name: "CRO",
    displayName: "Credit One Bank",
    description: "Credit One Bank",
    aliases: ["Credit One"],
    applications: [],
    logo: "./assets/logos/cro.svg",
  },
  {
    id: "drd",
    name: "DRD",
    displayName: "DoorDash",
    description: "DoorDash",
    aliases: [],
    applications: [],
    logo: "./assets/logos/drd.svg",
  },
  {
    id: "dtv",
    name: "DTV",
    displayName: "DIRECTV",
    description: "DIRECTV",
    aliases: ["Direct TV"],
    applications: [],
    logo: "./assets/logos/dtv.svg",
  },
  {
    id: "esi",
    name: "ESI",
    displayName: "Express Scripts",
    description: "Express Scripts",
    aliases: [],
    applications: [],
    logo: "./assets/logos/esi.svg",
  },
  {
    id: "int",
    name: "INT",
    displayName: "Intuit",
    description: "Intuit",
    aliases: [],
    applications: [],
    logo: "./assets/logos/int.svg",
  },
  {
    id: "lyf",
    name: "LYF",
    displayName: "Lyft",
    description: "Lyft",
    aliases: [],
    applications: [],
    logo: "./assets/logos/lyf.svg",
  },
  {
    id: "usb",
    name: "USB",
    displayName: "U.S. Bank",
    description: "U.S. Bank",
    aliases: ["US Bank"],
    applications: [],
    logo: "./assets/logos/usb.svg",
  },
  {
    id: "abf",
    name: "ABF",
    displayName: "Abercrombie & Fitch",
    description: "Abercrombie & Fitch",
    aliases: ["Abercrombie and Fitch", "Abercrombie"],
    applications: GENERIC_APPS,
    logo: "./assets/logos/abf.svg",
  },
  {
    id: "aly",
    name: "ALY",
    displayName: "Ally Bank",
    description: "Ally Bank DCC",
    aliases: ["Ally", "Ally Bank DCC"],
    applications: GENERIC_APPS,
    logo: "./assets/logos/aly.svg",
  },
  {
    id: "bcb",
    name: "BCB",
    displayName: "Blue Cross Blue Shield",
    description: "Blue Cross Blue Shield of Michigan",
    aliases: ["BCBS", "BCBSM", "Blue Cross Blue Shield of Michigan"],
    applications: GENERIC_APPS,
    logo: "./assets/logos/bcb.svg",
  },
  {
    id: "jpm",
    name: "JPM",
    displayName: "JPMorgan Chase",
    description: "JPMorgan Chase",
    aliases: ["JP Morgan", "JPMorgan", "JPMC", "JP Morgan Chase", "Chase"],
    applications: GENERIC_APPS,
    logo: "./assets/logos/jpm.svg",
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
  aliases: [],
  applications: GENERIC_APPS,
  ...extra,
});

export const CLIENTS: ClientConfig[] = CONFIGURED_CLIENTS;

/** The configured clients, without the General view. */
export const REAL_CLIENTS = CLIENTS.filter((c) => c.id !== "general");

/** The name to show people. */
export const clientLabel = (c: Pick<ClientConfig, "name" | "displayName">) => c.displayName ?? c.name;

/** Every name a client goes by in the data and in tags. */
export const clientNames = (c: Pick<ClientConfig, "name" | "displayName" | "aliases">) => [
  c.name,
  ...(c.displayName ? [c.displayName] : []),
  ...c.aliases,
];

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * A configured client by the name used in the data: an exact match on name, id or alias, or a value whose
 * leading words are one of those, e.g. "TMO-Care" or "UHG_prod". Whole words only, so that "Walgreens" is
 * not taken for WAL: clients that share an entry also share a tile.
 */
export const findClient = (name: string): ClientConfig | undefined => {
  const words = name.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  // Longest first: "tmobilecare", "tmobile", "t".
  const prefixes = words.map((_, i) => normName(words.slice(0, words.length - i).join("")));
  for (const prefix of prefixes) {
    const hit = REAL_CLIENTS.find((c) => [c.id, ...clientNames(c)].some((k) => normName(k) === prefix));
    if (hit) return hit;
  }
  return undefined;
};

export const GENERAL = CLIENTS[0];
