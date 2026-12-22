import React, { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Flex, Grid, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Link as StratoLink, Paragraph, Text } from "@dynatrace/strato-components/typography";
import { Button } from "@dynatrace/strato-components/buttons";
import { Breadcrumbs } from "@dynatrace/strato-components/navigation";
import { Chip } from "@dynatrace/strato-components/content";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { openApp } from "@dynatrace-sdk/navigation";
import { GENERAL, TIMEFRAMES, clientLabel, type Priority } from "../config/clients";
import { FilterSelect } from "../components/FilterSelect";
import { IssuesTable } from "../components/DetailPanels";
import { Logo, STATUS_FILL } from "../components/HexGrid";
import { BigStat, Tile, fmt } from "../components/Tile";
import { hasClientTag, linkIssues, problemUrl } from "../data/links";
import { usePortfolio, type PortfolioEntry } from "../data/portfolio";
import { networkProblems } from "../data/serviceLines";
import type { HealthStatus, Ticket } from "../data/types";
import { useProblems } from "../data/useClientHealth";

type Row = Ticket & Record<string, unknown>;

const PRIORITY_COLOR: Record<Priority, "critical" | "warning" | "neutral"> = {
  P1: "critical",
  P2: "warning",
  P3: "neutral",
};

const davisColumns: DataTableColumnDef<Row>[] = [
  {
    id: "status",
    header: "Status",
    accessor: "status",
    width: 90,
    cell: ({ value }) => (
      <Chip size="condensed" color={value === "ACTIVE" ? "critical" : "success"} variant="emphasized">
        {value === "ACTIVE" ? "Open" : "Closed"}
      </Chip>
    ),
  },
  {
    id: "priority",
    header: "Priority",
    accessor: "priority",
    width: 90,
    cell: ({ value }) => (
      <Chip size="condensed" color={PRIORITY_COLOR[value as Priority]} variant="emphasized">
        {String(value)}
      </Chip>
    ),
  },
  {
    id: "id",
    header: "Problem",
    accessor: "id",
    width: 140,
    cell: ({ value, rowData }) => (
      <StratoLink href={problemUrl(rowData)} target="_blank" rel="noopener noreferrer" aria-label={`Open problem ${String(value)} in the Problems app`}>
        {String(value)}
      </StratoLink>
    ),
  },
  { id: "title", header: "Description", accessor: (r: Row) => r.title + (r.degradation ? " (degradation)" : "") },
  { id: "rootCause", header: "Root cause", accessor: (r: Row) => r.rootCause ?? "–" },
  {
    id: "start",
    header: "Started",
    accessor: "start",
    width: 150,
    cell: ({ value }) => (
      <Text style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
        {(value as Date).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
      </Text>
    ),
  },
];

export const Problems = () => {
  const { clientId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const hoursParam = params.get("hours");
  const hours = TIMEFRAMES.some((t) => String(t.hours) === hoursParam) ? Number(hoursParam) : 24;
  const [state, setState] = useState("active");

  const isGeneral = clientId === GENERAL.id;
  /** Opened from the Network service-line tile: only the active network problems. */
  const networkOnly = params.get("service") === "network";

  const portfolio = usePortfolio(hours);
  // One client, or all of them in the General view.
  const entries = useMemo(
    () => (portfolio.data ?? []).filter((h) => isGeneral || h.client.id === clientId),
    [portfolio.data, isGeneral, clientId],
  );
  const client = isGeneral ? GENERAL : entries[0]?.client;

  // Davis problems in the timeframe. Each issue is matched to its problem, so the row links to the card.
  const problems = useProblems(hours);
  const linkedIssues = useMemo(
    () =>
      networkOnly
        ? []
        : entries.flatMap((e) =>
            linkIssues(e.issues, problems.data ?? [], e.client).map((i) => ({ ...i, clientLabel: clientLabel(e.client) })),
          ),
    [networkOnly, entries, problems.data],
  );
  const network = useMemo(
    () => networkProblems(problems.data ?? [], isGeneral ? undefined : client),
    [problems.data, isGeneral, client],
  );

  const issues = useMemo(
    () => (state === "all" ? linkedIssues : linkedIssues.filter((i) => i.active === (state === "active"))),
    [linkedIssues, state],
  );

  // Problems shown below: the ones matched to an issue, plus any tagged for this client (General: all).
  const davisRows = useMemo(() => {
    if (networkOnly) return network.problems as Row[];
    const matched = new Set(linkedIssues.flatMap((i) => (i.problem ? [i.problem.id] : [])));
    const mine = (problems.data ?? []).filter(
      (p) => isGeneral || matched.has(p.id) || (!!client && hasClientTag(p, client)),
    );
    return mine.sort((a, b) => Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") || b.start.getTime() - a.start.getTime()) as Row[];
  }, [networkOnly, network, isGeneral, linkedIssues, problems.data, client]);

  const homeSearch = `hours=${hours}`;

  if (portfolio.isLoading) {
    return (
      <Flex padding={32}>
        <Text>Loading…</Text>
      </Flex>
    );
  }

  if (!client || portfolio.error) {
    return (
      <Flex flexDirection="column" gap={12} padding={32} alignItems="flex-start">
        <Heading level={2}>{portfolio.error ? "The query failed" : "Client not found"}</Heading>
        <Paragraph>
          {portfolio.error ?? `No client “${clientId}” was found in the OpenTelemetry data.`}
        </Paragraph>
        <Button onClick={() => navigate(`/?${homeSearch}`)}>Back to customer health</Button>
      </Flex>
    );
  }

  const label = clientLabel(client);
  const total = (pick: (e: PortfolioEntry) => number) => entries.reduce((n, e) => n + pick(e), 0);
  const active = total((e) => e.active);
  const critical = total((e) => e.critical);
  const warning = total((e) => e.warning);
  const hosts = total((e) => e.hosts);
  // The General view takes the worst status of any client.
  const status: HealthStatus =
    (["red", "amber", "green"] as const).find((x) => entries.some((e) => e.status === x)) ?? "nodata";
  // Shares and averages of a single client; they do not add up across clients.
  const single = isGeneral ? undefined : entries[0];
  const statusLabel = { green: "Healthy", amber: "At risk", red: "Critical", nodata: "No data" }[status];

  return (
    <Flex flexDirection="column" gap={16} padding={16}>
      <Breadcrumbs aria-label="Breadcrumb">
        <Breadcrumbs.Item as={Link} to={`/?${homeSearch}`}>
          Customer health
        </Breadcrumbs.Item>
        <Breadcrumbs.Item as={Link} to={`/client?client=${client.id}&hours=${hours}`}>
          {label}
        </Breadcrumbs.Item>
        <Breadcrumbs.Item>{networkOnly ? "Network problems" : "Issues"}</Breadcrumbs.Item>
      </Breadcrumbs>

      <Surface padding={16}>
        <Flex justifyContent="space-between" alignItems="center" gap={16} flexWrap="wrap">
          <Flex alignItems="center" gap={16}>
            <Logo src={client.logo} label={label} width={96} height={56} />
            <Flex flexDirection="column" gap={4}>
              <Flex alignItems="center" gap={8}>
                <Heading level={2}>{label} {networkOnly ? "network problems" : "issues"}</Heading>
                <Chip
                  size="condensed"
                  color={status === "green" ? "success" : status === "amber" ? "warning" : status === "red" ? "critical" : "neutral"}
                  variant="emphasized"
                >
                  <Chip.Prefix>
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: STATUS_FILL[status], display: "inline-block" }} />
                  </Chip.Prefix>
                  {statusLabel}
                </Chip>
              </Flex>
              <Text style={{ color: Colors.Text.Neutral.Subdued }}>{client.description !== label ? client.description : ""}</Text>
            </Flex>
          </Flex>
          <Flex gap={8} flexWrap="wrap">
            <Button onClick={() => navigate(`/client?client=${client.id}&hours=${hours}`)}>
              Client dashboard
            </Button>
            <Button onClick={() => openApp("dynatrace.davis.problems")}>Open in Problems app</Button>
          </Flex>
        </Flex>
      </Surface>

      {!networkOnly && (
        <>
          <Grid gridTemplateColumns="repeat(auto-fit, minmax(200px, 1fr))" gap={16}>
            <Tile
              title="Active issues"
              tone={critical ? "critical" : warning ? "warning" : status === "nodata" ? "neutral" : "success"}
              minHeight={120}
            >
              <BigStat value={active} caption={`${critical} critical · ${warning} warning · ${total((e) => e.recovered)} recovered`} />
            </Tile>
            {single && (
              <Tile title="HTTP checks failing" tone="neutral" minHeight={120}>
                <BigStat
                  value={single.failedChecksPct === null ? "–" : fmt.pct(single.failedChecksPct)}
                  caption={`of HTTP responses in the last ${hours}h · ${single.checks} URLs${single.noResponse > 0 ? `, ${single.noResponse} not responding` : ""}`}
                />
              </Tile>
            )}
            <Tile title="Hosts" tone="neutral" minHeight={120}>
              <BigStat
                value={hosts}
                caption={
                  !single
                    ? `across ${entries.length} clients`
                    : single.avgMemPct === null
                      ? "no memory data"
                      : `average memory ${single.avgMemPct.toFixed(0)}%`
                }
              />
            </Tile>
          </Grid>

          <Tile title="Issues · from OpenTelemetry metrics" minHeight={300} isLoading={problems.isLoading}>
            <Flex gap={16} flexWrap="wrap" alignItems="flex-end">
              <FilterSelect
                label="State"
                value={state}
                width={150}
                options={[
                  { value: "active", label: "Active" },
                  { value: "recovered", label: "Recovered" },
                  { value: "all", label: "All" },
                ]}
                onChange={setState}
              />
              <FilterSelect
                label="Timeframe"
                value={String(hours)}
                width={150}
                options={TIMEFRAMES.map((t) => ({ value: String(t.hours), label: t.label }))}
                onChange={(v) => {
                  const next = new URLSearchParams(params);
                  next.set("hours", v);
                  setParams(next, { replace: true });
                }}
              />
            </Flex>
            <Text textStyle="small" style={{ color: problems.error ? Colors.Text.Critical.Default : Colors.Text.Neutral.Subdued }}>
              {problems.error
                ? `Davis problems could not be loaded: ${problems.error}`
                : `Each issue links to the Davis problem for its host or URL, or else to a problem tagged for its client that fits the issue. “none” means no problem matches. Loaded ${problems.data?.length ?? 0} Davis problems${isGeneral ? "" : ` (${(problems.data ?? []).filter((p) => hasClientTag(p, client)).length} tagged Client:${client.name})`}.`}
            </Text>
            <IssuesTable issues={issues} height={360} linked showClient={isGeneral} />
          </Tile>
        </>
      )}

      <Tile title={networkOnly ? "Active network problems" : "Davis problems"} isLoading={problems.isLoading} error={problems.error} minHeight={240}>
        <div style={{ height: 300 }}>
          <DataTable data={davisRows} columns={davisColumns} sortable fullHeight variant={{ rowDensity: "condensed" }}>
            <DataTable.EmptyState>
              {networkOnly ? "No active network problems" : "No Davis problems matched"}
              {isGeneral ? "." : ` for this client (tagged Client:${client.name}).`}
            </DataTable.EmptyState>
          </DataTable>
        </div>
        {networkOnly && network.untagged > 0 && (
          <Flex gap={8} alignItems="center" flexWrap="wrap">
            <Text>
              {network.untagged} more active network {network.untagged === 1 ? "problem has" : "problems have"} no Client tag.
            </Text>
            <Button onClick={() => navigate(`/problems/${GENERAL.id}?hours=${hours}&service=network`)}>
              View all network problems
            </Button>
          </Flex>
        )}
      </Tile>
    </Flex>
  );
};
