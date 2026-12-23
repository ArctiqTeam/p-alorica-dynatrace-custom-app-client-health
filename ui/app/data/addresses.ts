/**
 * Names and IP addresses of test destinations. A traceroute only has the address it was set up with, which is either
 * a name or an IP. Pings have both, so they supply the other one.
 */
import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";
import { KNOWN_NAMES, PING } from "../config/clients";
import { addressQuery } from "./queries";
import { numOrNull, str, type Rec } from "./util";
import { live } from "./useClientHealth";

export interface Destination {
  name?: string;
  ip?: string;
}

const isIp = (v: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(v) || v.includes(":");

export class Addresses {
  /** IPs by destination name. */
  private ips = new Map<string, Set<string>>();
  /** Names by IP. */
  private names = new Map<string, Set<string>>();
  /** The IP each PC reached last, by `host|name`. */
  private latest = new Map<string, { ip: string; seen: number }>();

  constructor(rows: Rec[] = []) {
    const add = (m: Map<string, Set<string>>, k: string, v: string) => m.set(k, (m.get(k) ?? new Set()).add(v));
    for (const r of rows) {
      const name = str(r[PING.destDim]);
      const ip = str(r[PING.destIpDim]);
      if (!name || !isIp(ip) || isIp(name)) continue;
      add(this.ips, name, ip);
      add(this.names, ip, name);
      const key = `${str(r[PING.sourceDim])}|${name}`;
      const seen = numOrNull(r.seen) ?? -1;
      if (seen > (this.latest.get(key)?.seen ?? -2)) this.latest.set(key, { ip, seen });
    }
  }

  /** What is known about a destination; `host` gives the IP that PC reached, as a name can have several. */
  find(address: string, host?: string): Destination {
    if (!isIp(address)) {
      const own = host === undefined ? undefined : this.latest.get(`${host}|${address}`)?.ip;
      const all = [...(this.ips.get(address) ?? [])];
      // Not in the pings: the tests may only use its IP.
      const known = Object.keys(KNOWN_NAMES).find((ip) => KNOWN_NAMES[ip] === address);
      return { name: address || undefined, ip: own ?? (all.length === 1 ? all[0] : all.length ? undefined : known) };
    }
    // Several sites can share an IP: then its name is unknown.
    const names = [...(this.names.get(address) ?? [])];
    return { name: KNOWN_NAMES[address] ?? (names.length === 1 ? names[0] : undefined), ip: address };
  }

  /** "name (IP)", or whichever of the two is known. */
  label(address: string, host?: string): string {
    const { name, ip } = this.find(address, host);
    return name && ip ? `${name} (${ip})` : (name ?? ip ?? "");
  }
}

const NONE = new Addresses();

/** Destination names and IPs from one client's pings. Empty while loading or if the query fails: they are only labels. */
export function useAddresses(names: string[], hours: number): Addresses {
  const q = useDql({ query: addressQuery(names, hours), maxResultRecords: 50000 });
  return useMemo(() => live([q], ([rs]) => new Addresses(rs)).data ?? NONE, [q]);
}
