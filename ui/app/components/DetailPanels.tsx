import React from "react";
import { Flex } from "@dynatrace/strato-components/layouts";
import { Link as StratoLink, Text } from "@dynatrace/strato-components/typography";
import { Button } from "@dynatrace/strato-components/buttons";
import { Chip } from "@dynatrace/strato-components/content";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import { TimeseriesChart } from "@dynatrace/strato-components/charts";
import Colors from "@dynatrace/strato-design-tokens/colors";
import {
  ApplicationsIcon,
  CallIcon,
  CriticalIcon,
  HostsIcon,
  NetworkIcon,
} from "@dynatrace/strato-icons";
import { OTEL } from "../config/clients";
import { STATUS_FILL } from "./HexGrid";
import { problemUrl } from "../data/links";
import type {
  AppHealthRow,
  ConnectedPcs,
  PcSeen,
  Issue,
  LinkedIssue,
  Loadable,
  NamedSeries,
  SiteConnectivity,
} from "../data/types";
import { BigStat, Tile, fmt } from "./Tile";

const toTimeseries = (s: NamedSeries[], unit = "%") =>
  s.map((x) => ({
    name: x.name,
    unit,
    datapoints: x.points.map((p) => ({ start: p.start, end: p.end, value: p.value })),
  }));

const mono = { fontVariantNumeric: "tabular-nums" } as const;

/* ------------------------------------------------------------------- issues */

type IssueRow = LinkedIssue & Record<string, unknown>;

const issueColumns: DataTableColumnDef<IssueRow>[] = [
  {
    id: "state",
    header: "State",
    accessor: "active",
    width: 100,
    cell: ({ value }) => (
      <Chip size="condensed" color={value ? "critical" : "success"} variant="emphasized">
        {value ? "Active" : "Recovered"}
      </Chip>
    ),
  },
  {
    id: "severity",
    header: "Severity",
    accessor: "severity",
    width: 100,
    cell: ({ value }) => (
      <Chip size="condensed" color={value === "critical" ? "critical" : "warning"} variant="emphasized">
        {value === "critical" ? "Critical" : "Warning"}
      </Chip>
    ),
  },
  {
    id: "kind",
    header: "Type",
    accessor: (r: IssueRow) => (r.kind === "http" ? "HTTP check" : "Host memory"),
    width: 110,
  },
  { id: "target", header: "Target", accessor: "target", width: "content" },
  { id: "detail", header: "Detail", accessor: "detail", width: 120 },
  { id: "host", header: "Host", accessor: "host" },
  { id: "lob", header: "LOB", accessor: (r: IssueRow) => r.lob || "–", width: 120 },
];

const clientColumn: DataTableColumnDef<IssueRow> = {
  id: "client",
  header: "Client",
  accessor: (r: IssueRow) => r.clientLabel ?? "–",
  width: 160,
};

/** Link to the Davis problem an issue was matched to (the Problems app card). */
const problemColumn: DataTableColumnDef<IssueRow> = {
  id: "problem",
  header: "Davis problem",
  accessor: (r: IssueRow) => r.problem?.id ?? "–",
  width: 300,
  cell: ({ rowData }) =>
    rowData.problem ? (
      <Flex gap={6} alignItems="baseline" style={{ minWidth: 0 }}>
        <StratoLink
          href={problemUrl(rowData.problem)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open problem ${rowData.problem.id} in the Problems app`}
          style={{ whiteSpace: "nowrap" }}
        >
          {rowData.problem.id}
        </StratoLink>
        <Text
          textStyle="small"
          style={{ color: Colors.Text.Neutral.Subdued, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          title={rowData.problem.title}
        >
          {rowData.problem.title}
        </Text>
      </Flex>
    ) : (
      <Text style={{ color: Colors.Text.Neutral.Subdued }} title="No Davis problem matches this host, URL or client">
        none
      </Text>
    ),
};

/**
 * OpenTelemetry issues: failing HTTP checks and hosts with high memory. With `linked`, each row also
 * shows the Davis problem it belongs to, as a link to the problem card.
 */
export const IssuesTable = ({
  issues,
  height = 300,
  linked = false,
  showClient = false,
}: {
  issues: (Issue | LinkedIssue)[];
  height?: number;
  linked?: boolean;
  showClient?: boolean;
}) => (
  <div style={{ height }}>
    <DataTable
      data={issues as IssueRow[]}
      columns={[
        issueColumns[0],
        ...(showClient ? [clientColumn] : []),
        ...(linked ? [problemColumn] : []),
        ...issueColumns.slice(1),
      ]}
      sortable
      fullHeight
      variant={{ rowDensity: "condensed" }}
    >
      <DataTable.EmptyState>No issues: no failing or unanswered HTTP checks and no host over the memory limit.</DataTable.EmptyState>
    </DataTable>
  </div>
);

export const IssuesPanel = ({
  issues,
  isLoading,
  error,
  onViewAll,
}: {
  issues: Issue[] | undefined;
  isLoading?: boolean;
  error?: string;
  onViewAll?: () => void;
}) => (
  <Tile
    title="Issues · failing checks and hosts"
    icon={<CriticalIcon />}
    isLoading={isLoading}
    error={error}
    minHeight={260}
    aside={
      onViewAll && (
        <Button variant="default" size="condensed" onClick={onViewAll}>
          View all issues
        </Button>
      )
    }
  >
    <IssuesTable issues={issues ?? []} />
  </Tile>
);

/* ------------------------------------------------------------- applications */

type AppRow = AppHealthRow & Record<string, unknown>;

const appColumns: DataTableColumnDef<AppRow>[] = [
  {
    id: "url",
    header: "Application (HTTP check)",
    accessor: "url",
    width: "content",
    cell: ({ value, rowData }) => (
      <Flex alignItems="center" gap={6}>
        {rowData.kind === "telephony" ? <CallIcon /> : <ApplicationsIcon />}
        <Text>{String(value).replace(/^https?:\/\//, "")}</Text>
      </Flex>
    ),
  },
  {
    id: "lastCode",
    header: "Status now",
    accessor: "lastCode",
    // Wide enough for "No response".
    width: 110,
    cell: ({ value, rowData }) => {
      if (rowData.noResponse)
        return <Text style={{ fontWeight: 600, color: Colors.Text.Warning.Default }}>No response</Text>;
      if (value == null) return <Text style={{ color: Colors.Text.Neutral.Subdued }}>No data</Text>;
      const v = Number(value);
      const failing = v >= OTEL.httpFailFrom;
      return (
        <Text
          style={{
            ...mono,
            fontWeight: failing ? 600 : undefined,
            color: !failing
              ? Colors.Text.Neutral.Subdued
              : v >= OTEL.httpCriticalFrom
                ? Colors.Text.Critical.Default
                : Colors.Text.Warning.Default,
          }}
        >
          HTTP {v}
        </Text>
      );
    },
  },
  { id: "hosts", header: "Probe hosts", accessor: "hosts", columnType: "number" },
  { id: "checks", header: "Checks", accessor: "checks", columnType: "number" },
  { id: "failed", header: "Failed checks", accessor: "failed", columnType: "number" },
  {
    id: "failurePct",
    header: "Failure %",
    accessor: "failurePct",
    alignment: "right",
    cell: ({ value, rowData }) => {
      // Without any response there is no failure rate; 0.00 would look healthy.
      if (rowData.checks === 0) return <Text style={{ color: Colors.Text.Neutral.Subdued }}>–</Text>;
      const v = Number(value);
      return (
        <Text
          style={{
            ...mono,
            fontWeight: v >= 5 ? 600 : undefined,
            color: v >= 5 ? Colors.Text.Critical.Default : v >= 1 ? Colors.Text.Warning.Default : undefined,
          }}
        >
          {v.toFixed(2)}
        </Text>
      );
    },
  },
];

export const ApplicationsPanel = ({ q }: { q: Loadable<AppHealthRow[]> }) => (
  <Tile
    title="Client-specific application / telephony health"
    icon={<CallIcon />}
    isLoading={q.isLoading}
    error={q.error}
    minHeight={260}
  >
    {/* Fixed height, like the issues table beside it: a client with many URLs scrolls inside the panel. */}
    <div style={{ height: 300 }}>
      <DataTable
        data={(q.data ?? []) as AppRow[]}
        columns={appColumns}
        sortable
        fullHeight
        variant={{ rowDensity: "condensed" }}
        defaultSortBy={[{ id: "failurePct", desc: true }]}
      >
        <DataTable.EmptyState>No HTTP check results (httpcheck.status) for this client.</DataTable.EmptyState>
      </DataTable>
    </div>
  </Tile>
);

/* ------------------------------------------------------------ connectivity */

export const ConnectivityPanel = ({
  q,
}: {
  q: Loadable<{ sites: SiteConnectivity[]; series: NamedSeries[] }>;
}) => (
  <Tile
    title="HTTP application connectivity · availability"
    icon={<NetworkIcon />}
    isLoading={q.isLoading}
    error={q.error}
    minHeight={340}
  >
    {q.data && q.data.series.length > 0 ? (
      <Flex flexDirection="column" gap={12}>
        <Flex gap={8} flexWrap="wrap">
          {q.data.sites.map((s) => (
            <Chip
              key={s.site}
              size="condensed"
              color={
                s.noResponse
                  ? "warning"
                  : s.availabilityPct === null
                    ? "neutral"
                    : s.availabilityPct >= 99
                      ? "success"
                      : s.availabilityPct >= 95
                        ? "warning"
                        : "critical"
              }
            >
              <Chip.Key>{s.site}</Chip.Key>
              {s.noResponse ? "No response" : s.availabilityPct === null ? "No data" : fmt.pct(s.availabilityPct)}
            </Chip>
          ))}
        </Flex>
        <TimeseriesChart data={toTimeseries(q.data.series)} variant="line" gapPolicy="connect" height={220}>
          <TimeseriesChart.YAxis min="data-min" max={100} />
        </TimeseriesChart>
      </Flex>
    ) : (
      <Text style={{ color: Colors.Text.Neutral.Subdued }}>No HTTP check results to chart.</Text>
    )}
  </Tile>
);

/* --------------------------------------------------------------- endpoints */

/** Connected PCs: how many of the client's PCs reported recently, and the share. Ignores the timeframe. */
export const ConnectedPcsPanel = ({ q }: { q: Loadable<ConnectedPcs> }) => {
  const d = q.data;
  const color = !d ? undefined : d.pct >= 95 ? STATUS_FILL.green : d.pct >= 80 ? STATUS_FILL.amber : STATUS_FILL.red;
  return (
    <Tile title="Connected PCs" icon={<HostsIcon />} isLoading={q.isLoading} error={q.error} minHeight={340}>
      {d && d.total > 0 ? (
        <Flex flexDirection="column" gap={16}>
          <Flex alignItems="flex-end" justifyContent="space-between" gap={16} flexWrap="wrap">
            <BigStat
              value={fmt.int(d.connected)}
              caption={`of ${fmt.int(d.total)} PCs seen in the last ${OTEL.knownPcHours} h${d.offline.length ? ` · ${fmt.int(d.offline.length)} not reporting` : ""}`}
            />
            <BigStat value={fmt.pct(d.pct, d.pct === 100 || d.pct === 0 ? 0 : 1)} color={color} caption={`reported in the last ${OTEL.connectedHours} h`} />
          </Flex>
          <div
            role="progressbar"
            aria-label="Connected PCs"
            aria-valuenow={Math.round(d.pct)}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{
              height: 14,
              borderRadius: 7,
              overflow: "hidden",
              background: Colors.Background.Surface.Default,
              border: `1px solid ${Colors.Border.Neutral.Default}`,
            }}
          >
            <div style={{ width: `${d.pct}%`, height: "100%", background: color, transition: "width 0.3s" }} />
          </div>
          {d.offline.length > 0 && (
            <Flex flexDirection="column" gap={4}>
              <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued, fontWeight: 600 }}>
                Not reporting
              </Text>
              <div style={{ maxHeight: 180 }}>
                <DataTable
                  data={d.offline}
                  columns={offlineColumns}
                  sortable
                  fullHeight
                  variant={{ rowDensity: "condensed" }}
                />
              </div>
            </Flex>
          )}
        </Flex>
      ) : (
        <Text style={{ color: Colors.Text.Neutral.Subdued }}>No PCs report {OTEL.memoryMetric} for this client.</Text>
      )}
    </Tile>
  );
};

type OfflineRow = Pick<PcSeen, keyof PcSeen>;

const offlineColumns: DataTableColumnDef<OfflineRow>[] = [
  { id: "host", header: "PC", accessor: "host" },
  { id: "lob", header: "LOB", accessor: (r: OfflineRow) => r.lob || "–", width: 120 },
  {
    id: "lastSeen",
    header: "Last seen",
    accessor: (r: OfflineRow) => fmt.ago(r.lastSeen),
    width: 170,
  },
];
