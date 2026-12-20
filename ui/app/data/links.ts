import { getEnvironmentUrl } from "@dynatrace-sdk/app-environment";
import type { ClientConfig } from "../config/clients";
import type { Issue, LinkedIssue, Ticket } from "./types";

const environmentUrl = () => {
  try {
    return getEnvironmentUrl().replace(/\/$/, "");
  } catch {
    return window.location.origin;
  }
};

/**
 * Deep link to a problem card in the Dynatrace Problems app. The card is keyed by the long
 * internal problem id (event.id), not the P-... number. A problem without one opens the
 * Problems app list instead.
 */
export const problemUrl = (t: Pick<Ticket, "problemId">) =>
  `${environmentUrl()}/ui/apps/dynatrace.davis.problems/${t.problemId ? `problem/${encodeURIComponent(t.problemId)}` : ""}`;

const hostOf = (url: string) => url.replace(/^[a-z]+:\/\//i, "").split(/[/?#:]/)[0];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** True if the problem carries a `Client:<name>` tag whose value is the client's name or an alias. */
export function hasClientTag(p: Pick<Ticket, "tags">, client: Pick<ClientConfig, "name" | "aliases">): boolean {
  const names = new Set([client.name, ...client.aliases].map(norm));
  return (p.tags ?? []).some((tag) => {
    const i = tag.indexOf(":");
    return i > 0 && tag.slice(0, i).trim().toLowerCase() === "client" && names.has(norm(tag.slice(i + 1)));
  });
}

/** What kind of problem fits an issue, judged by the problem's title. */
const KIND_WORDS: Record<Issue["kind"], RegExp> = {
  http: /http|monitor|availab|response|failure rate|synthetic|web|url/i,
  memory: /memory|swap|ram/i,
};

/**
 * Finds the Davis problem that belongs to an issue, in two steps:
 *  1. by name: the problem's root cause, affected entity, title or description mentions the issue's host
 *     (memory) or the checked URL's hostname / probe host (HTTP check);
 *  2. by client: otherwise a problem tagged for the same client (`Client:<name>`) whose title fits the
 *     kind of issue (an HTTP monitor problem for a failing HTTP check, a memory problem for a memory issue).
 * Prefers an open problem for an active issue (closed for a recovered one), then the most recent.
 */
export function matchProblem(issue: Issue, problems: Ticket[], client?: Pick<ClientConfig, "name" | "aliases">): Ticket | undefined {
  const needles = (issue.kind === "memory" ? [issue.host] : [hostOf(issue.target), issue.host])
    .filter(Boolean)
    .map((n) => n.toLowerCase());
  const rank = (p: Ticket) => (p.status === (issue.active ? "ACTIVE" : "CLOSED") ? 0 : 1);
  const best = (xs: Ticket[]) => xs.sort((a, b) => rank(a) - rank(b) || b.start.getTime() - a.start.getTime())[0];

  const byName = problems.filter((p) => {
    const text = `${p.rootCause ?? ""} ${p.affectedName ?? ""} ${p.title} ${p.description ?? ""}`.toLowerCase();
    return needles.some((n) => text.includes(n));
  });
  if (byName.length) return best(byName);

  if (!client) return undefined;
  return best(problems.filter((p) => hasClientTag(p, client) && KIND_WORDS[issue.kind].test(p.title)));
}

export const linkIssues = (
  issues: Issue[],
  problems: Ticket[],
  client?: Pick<ClientConfig, "name" | "aliases">,
): LinkedIssue[] => issues.map((i) => ({ ...i, problem: matchProblem(i, problems, client) }));
