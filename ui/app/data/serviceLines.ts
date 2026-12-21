import { NETWORK_ENTITY_TYPES, type ClientConfig } from "../config/clients";
import { hasClientTag } from "./links";
import type { Ticket } from "./types";

const bare = (type: string) => type.toLowerCase().replace(/^dt\.entity\./, "");
const NETWORK = new Set(NETWORK_ENTITY_TYPES.map(bare));

export const isNetworkProblem = (p: Ticket) => (p.entityTypes ?? []).some((t) => NETWORK.has(bare(t)));

const hasAnyClientTag = (p: Ticket) => (p.tags ?? []).some((t) => /^\s*client\s*:/i.test(t));

export interface NetworkProblems {
  /** Active network problems of the client (or of everyone, without a client). */
  problems: Ticket[];
  /** Active network problems that name no client at all, so they cannot be counted for one. */
  untagged: number;
}

/** Active network problems. The tile's count and the list it opens both come from here, so they agree. */
export function networkProblems(all: Ticket[], client?: ClientConfig): NetworkProblems {
  const active = all.filter((p) => p.status === "ACTIVE" && isNetworkProblem(p));
  return {
    problems: client ? active.filter((p) => hasClientTag(p, client)) : active,
    untagged: client ? active.filter((p) => !hasAnyClientTag(p)).length : 0,
  };
}
