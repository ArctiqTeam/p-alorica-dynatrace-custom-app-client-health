/**
 * Prime and General PCs of a client, and which of them the detail panels show.
 * A PC is Prime when its line of business ends in "_Prime" (OTEL.primeLob); every other PC is General.
 */
import { OTEL } from "../config/clients";
import { connectedPcs } from "./otel";
import type { ClientRaw } from "./types";

export interface Pc {
  host: string;
  /** Sent data in the latest bins. */
  connected: boolean;
}

export interface PcGroups {
  prime: Pc[];
  general: Pc[];
}

/** Values of the `host` URL parameter that mean a group of PCs rather than one PC. */
export const ALL_PCS = "All";
export const ALL_PRIME = "prime";
export const ALL_GENERAL = "general";

export const isPrimeLob = (lob: string) => OTEL.primeLob.test(lob);

export function pcGroups(raw: ClientRaw): PcGroups {
  const offline = new Set(connectedPcs(raw).offline.map((o) => o.host));
  const reporting = new Set(raw.hosts.map((h) => h.host));
  const prime = new Map<string, boolean>();
  for (const x of [...raw.hosts, ...raw.checks]) {
    if (x.host) prime.set(x.host, (prime.get(x.host) ?? false) || isPrimeLob(x.lob));
  }
  const groups: PcGroups = { prime: [], general: [] };
  for (const [host, isPrime] of [...prime].sort(([a], [b]) => a.localeCompare(b))) {
    groups[isPrime ? "prime" : "general"].push({ host, connected: reporting.has(host) && !offline.has(host) });
  }
  return groups;
}

/**
 * The PC (or group) to show: the one in the URL if this client has it, else the source PC of a linked trace,
 * else the first connected Prime PC. Clients without one, and the General view, start with every PC.
 */
export function selectedPc(
  wanted: string | null,
  pathId: string | null,
  { prime, general }: PcGroups,
  allClients: boolean,
): string {
  const has = (host: string) => [...prime, ...general].some((p) => p.host === host);
  if (wanted === ALL_PCS) return ALL_PCS;
  if (wanted === ALL_PRIME && prime.length) return ALL_PRIME;
  if (wanted === ALL_GENERAL && general.length) return ALL_GENERAL;
  if (wanted && has(wanted)) return wanted;
  // A trace path id starts with its source PC.
  const source = pathId?.split("|")[0];
  if (source && has(source)) return source;
  if (allClients) return ALL_PCS;
  return prime.find((p) => p.connected)?.host ?? ALL_PCS;
}

/** The PCs a selection stands for; undefined = every PC. */
export function hostsOf(selection: string, { prime, general }: PcGroups): Set<string> | undefined {
  if (selection === ALL_PCS) return undefined;
  if (selection === ALL_PRIME) return new Set(prime.map((p) => p.host));
  if (selection === ALL_GENERAL) return new Set(general.map((p) => p.host));
  return new Set([selection]);
}
