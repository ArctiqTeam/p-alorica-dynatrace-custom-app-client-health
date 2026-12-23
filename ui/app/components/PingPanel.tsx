import React, { useMemo } from "react";
import { Flex, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { Chip, ProgressCircle } from "@dynatrace/strato-components/content";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { PING } from "../config/clients";
import { useAddresses } from "../data/addresses";
import { pingRows, usePings, type PingRow } from "../data/ping";
import type { HealthStatus } from "../data/types";

const LABEL: Record<HealthStatus, string> = { green: "OK", amber: "Losing pings", red: "No answer", nodata: "No data" };
const CHIP: Record<HealthStatus, "success" | "warning" | "critical" | "neutral"> = {
  green: "success",
  amber: "warning",
  red: "critical",
  nodata: "neutral",
};

const columns: DataTableColumnDef<PingRow>[] = [
  {
    id: "health",
    header: "Status",
    accessor: (r: PingRow) => LABEL[r.health],
    width: 130,
    cell: ({ rowData }) => (
      <Chip size="condensed" color={CHIP[rowData.health]} variant="emphasized">
        {LABEL[rowData.health]}
      </Chip>
    ),
  },
  { id: "dest", header: "Destination", accessor: (r: PingRow) => r.destination || "Unknown destination", width: 340 },
  { id: "site", header: "Site", accessor: (r: PingRow) => r.site, width: 90 },
  { id: "pcs", header: "PCs", accessor: (r: PingRow) => r.pcs, width: 80 },
  { id: "down", header: "No answer", accessor: (r: PingRow) => r.down.length, width: 110 },
  { id: "loss", header: "Average loss", accessor: (r: PingRow) => `${Math.round(r.loss)} %`, width: 120 },
  { id: "rtt", header: "Response time", accessor: (r: PingRow) => (r.rtt === null ? "–" : `${Math.round(r.rtt)} ms`), width: 130 },
  { id: "hosts", header: "PCs without an answer", accessor: (r: PingRow) => r.down.join(", ") || "–", width: 420 },
];

/** Latest ping results of a client's PCs, by destination and site. */
export const PingPanel = ({
  names,
  label,
  hours,
  hosts,
}: {
  /** The client's `client` values in the data. */
  names: string[];
  label: string;
  /** The page's timeframe; only used to look up destination names. */
  hours: number;
  /** PCs left by the page's filters; undefined = no filter. */
  hosts?: Set<string>;
}) => {
  const pings = usePings(names);
  const addresses = useAddresses(names, hours);
  const rows = useMemo(
    () => pingRows(pings.data ?? [], hosts, (d) => addresses.label(d)),
    [pings.data, hosts, addresses],
  );

  return (
    <Surface padding={16}>
      <Flex flexDirection="column" gap={16}>
        <Flex flexDirection="column" gap={2}>
          <Heading level={4}>Ping results</Heading>
          <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
            Each PC&apos;s latest ping in the last {PING.hours} hours, whatever timeframe is selected, by destination
            and site. Worst first. These results do not affect the client&apos;s health.
          </Text>
        </Flex>
        {pings.error ? (
          <Text style={{ color: Colors.Text.Critical.Default }}>The ping query failed: {pings.error}</Text>
        ) : pings.isLoading ? (
          <Flex justifyContent="center" padding={32}>
            <ProgressCircle aria-label="Loading ping results" />
          </Flex>
        ) : rows.length === 0 ? (
          <Text style={{ color: Colors.Text.Neutral.Subdued }}>
            No ping results for {label}
            {hosts ? " and the selected filters" : ""} in the last {PING.hours} hours.
          </Text>
        ) : (
          <div style={{ height: Math.min(360, 60 + rows.length * 34) }}>
            <DataTable data={rows} columns={columns} sortable resizable fullHeight variant={{ rowDensity: "condensed" }} />
          </div>
        )}
      </Flex>
    </Surface>
  );
};
