import React, { useMemo, useState } from "react";
import { Flex, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { Chip, ProgressCircle } from "@dynatrace/strato-components/content";
import { TimeseriesChart } from "@dynatrace/strato-components/charts";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import { getTimezone } from "@dynatrace-sdk/user-preferences";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { DROP } from "../config/clients";
import { useAddresses } from "../data/addresses";
import { chartSeries, findDrops, historyFromRecords, usePingHistory, type Drop } from "../data/pingHistory";
import type { PingScope } from "../data/queries";
import { ALL } from "../data/sites";
import { FilterSelect } from "./FilterSelect";

const STATE: Record<Drop["state"], { label: string; color: "critical" | "success" | "neutral" }> = {
  ongoing: { label: "Ongoing", color: "critical" },
  recovered: { label: "Recovered", color: "success" },
  unknown: { label: "No newer data", color: "neutral" },
};

/** In the time zone of the user's Dynatrace settings, which the chart uses too. */
const time = (d: Date) =>
  d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: getTimezone(),
  });

const dropColumns = (labelOf: (destination: string) => string): DataTableColumnDef<Drop>[] => [
  {
    id: "state",
    header: "Status",
    accessor: (d: Drop) => STATE[d.state].label,
    width: 130,
    cell: ({ rowData }) => (
      <Chip size="condensed" color={STATE[rowData.state].color} variant="emphasized">
        {STATE[rowData.state].label}
      </Chip>
    ),
  },
  { id: "site", header: "Site", accessor: (d: Drop) => d.site, width: 90 },
  { id: "dest", header: "Destination", accessor: (d: Drop) => labelOf(d.destination), width: 380 },
  {
    id: "from",
    header: "From",
    accessor: (d: Drop) => d.from.getTime(),
    width: 150,
    cell: ({ rowData }) => <Text>{time(rowData.from)}</Text>,
  },
  {
    id: "until",
    header: "Until",
    accessor: (d: Drop) => d.until.getTime(),
    width: 150,
    cell: ({ rowData }) => <Text>{rowData.state === "ongoing" ? "–" : time(rowData.until)}</Text>,
  },
  { id: "worst", header: "Worst loss", accessor: (d: Drop) => `${Math.round(d.worst)} %`, width: 110 },
  { id: "pcs", header: "PCs", accessor: (d: Drop) => `${d.bad} of ${d.pcs}`, width: 110 },
];

/** Ping loss over time by site, and the times a site lost a destination. */
export const PingHistoryPanel = ({
  names,
  label,
  hours,
  scope,
  keepPc,
}: {
  /** The client's `client` values in the data. */
  names: string[];
  label: string;
  hours: number;
  /** The page's line of business and PC filters. */
  scope: PingScope;
  /** The page's region and site filters. Gets the start of a PC name, which includes the site code. */
  keepPc: (pc: string) => boolean;
}) => {
  const [wanted, setWanted] = useState("");
  const [wantedSite, setWantedSite] = useState(ALL);
  const addresses = useAddresses(names, hours);
  const history = usePingHistory(names, hours, scope);
  const series = useMemo(() => historyFromRecords(history.data ?? [], keepPc), [history.data, keepPc]);
  // The timeframe ends with the newest result, as the query can cover more than the selected timeframe.
  const since = useMemo(
    () => Math.max(0, ...series.map((s) => s.bins[s.bins.length - 1].end)) - hours * 3_600_000,
    [series, hours],
  );
  const drops = useMemo(() => findDrops(series, since), [series, since]);
  const columns = useMemo(() => dropColumns((d) => addresses.label(d) || "Unknown destination"), [addresses]);

  const destinations = useMemo(() => [...new Set(series.map((s) => s.destination))], [series]);
  // Start on the destination that was lost last.
  const destination = destinations.includes(wanted) ? wanted : (drops[0]?.destination ?? destinations[0] ?? "");
  const atDestination = useMemo(() => series.filter((s) => s.destination === destination), [series, destination]);
  const site = atDestination.some((s) => s.site === wantedSite) ? wantedSite : ALL;
  const minutes = hours > 24 ? 30 : 5;
  const chart = useMemo(
    () => chartSeries(atDestination.filter((s) => site === ALL || s.site === site), since, minutes),
    [atDestination, site, since, minutes],
  );

  return (
    <Surface padding={16}>
      <Flex flexDirection="column" gap={16}>
        <Flex flexDirection="column" gap={2}>
          <Heading level={4}>Ping loss over time</Heading>
          <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
            Average loss of each site&apos;s PCs, every {minutes} minutes. Times are in {getTimezone()}. These results do not affect the client&apos;s
            health.
          </Text>
        </Flex>
        {history.error ? (
          <Text style={{ color: Colors.Text.Critical.Default }}>The ping history query failed: {history.error}</Text>
        ) : history.isLoading ? (
          <Flex justifyContent="center" padding={32}>
            <ProgressCircle aria-label="Loading ping history" />
          </Flex>
        ) : series.length === 0 ? (
          <Text style={{ color: Colors.Text.Neutral.Subdued }}>
            No ping results for {label} and the selected filters.
          </Text>
        ) : (
          <>
            <Flex gap={16} flexWrap="wrap">
              <FilterSelect
                label="Destination"
                value={destination}
                width={360}
                options={destinations.map((d) => ({ value: d, label: addresses.label(d) || "Unknown destination" }))}
                onChange={setWanted}
              />
              <FilterSelect
                label="Site"
                value={site}
                options={[ALL, ...atDestination.map((s) => s.site)].map((v) => ({ value: v, label: v }))}
                onChange={setWantedSite}
              />
            </Flex>
            {chart.length > 0 ? (
              <TimeseriesChart
                data={chart.map((s) => ({ name: s.name, unit: "%", datapoints: s.points }))}
                variant="line"
                gapPolicy="connect"
                height={240}
              >
                <TimeseriesChart.YAxis min={0} max={100} />
              </TimeseriesChart>
            ) : (
              <Text style={{ color: Colors.Text.Neutral.Subdued }}>No results for this destination in the timeframe.</Text>
            )}
            <Flex flexDirection="column" gap={2}>
              <Heading level={5}>Recent drops</Heading>
              <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
                Times a site that normally gets answers lost at least {DROP.startLoss} % of its pings, for every
                destination, to the nearest 5 minutes. Destinations that never answer are not listed.
              </Text>
            </Flex>
            {drops.length > 0 ? (
              <div style={{ height: Math.min(300, 60 + drops.length * 34) }}>
                <DataTable data={drops} columns={columns} sortable resizable fullHeight variant={{ rowDensity: "condensed" }} />
              </div>
            ) : (
              <Text style={{ color: Colors.Text.Neutral.Subdued }}>No drops in the selected timeframe.</Text>
            )}
          </>
        )}
      </Flex>
    </Surface>
  );
};
