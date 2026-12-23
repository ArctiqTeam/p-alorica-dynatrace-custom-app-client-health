import React, { useCallback, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Flex, Grid, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { ProgressCircle } from "@dynatrace/strato-components/content";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { CLIENTS, GENERAL, TIMEFRAMES, clientLabel, type ClientConfig } from "../config/clients";
import { FilterSelect } from "../components/FilterSelect";
import {
  ApplicationsPanel,
  ConnectivityPanel,
  ConnectedPcsPanel,
  IssuesPanel,
} from "../components/DetailPanels";
import { ServiceLineTiles } from "../components/ServiceLineTiles";
import { PingHistoryPanel } from "../components/PingHistoryPanel";
import { PingPanel } from "../components/PingPanel";
import { TracePanel } from "../components/TracePanel";
import {
  ClientHealthTile,
  ClosedTicketsTile,
  MttrTile,
  OpenTicketsTile,
  SlaTile,
} from "../components/TicketTiles";
import {
  appRows,
  connectivity,
  connectedPcs,
  filterRaw,
  incidentsFromRaw,
  issuesOf,
  statsFromRaw,
  summarise,
} from "../data/otel";
import { ALL_GENERAL, ALL_PCS, ALL_PRIME, hostsOf, isPrimeLob, pcGroups, selectedPc, type Pc } from "../data/pcs";
import { queryNames, usePortfolio } from "../data/portfolio";
import type { PingScope } from "../data/queries";
import { networkProblems } from "../data/serviceLines";
import { computeTicketStats } from "../data/stats";
import { ALL, OTHER, countPcs, filterPcs, regionOf, siteOf, type PcCount } from "../data/sites";
import { mapLoadable } from "../data/util";
import { useClientRaw, useProblems, useSiteRegions } from "../data/useClientHealth";

const unique = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();

const NO_PC = "none";

/** Options of a PC dropdown: none, the whole group, then each PC. */
const pcOptions = (kind: string, all: string, pcs: Pc[]) =>
  pcs.length
    ? [
        { value: NO_PC, label: "None" },
        { value: all, label: `All ${kind} PCs (${pcs.length})` },
        ...pcs.map((p) => ({ value: p.host, label: p.connected ? p.host : `${p.host} · not reporting` })),
      ]
    : [{ value: NO_PC, label: `No ${kind} PCs` }];

/** Options of the region and site dropdowns, with their number of PCs. */
const countOptions = (counts: PcCount[], other: string) => [
  { value: ALL, label: "All" },
  ...counts.map((c) => ({ value: c.id, label: `${c.id === OTHER ? other : c.id} (${c.pcs})` })),
];

/** Resolves the client in the URL first, so its details are queried once, for the right client. */
export const ClientHealth = () => {
  const [params] = useSearchParams();
  const hoursParam = params.get("hours");
  const hours = TIMEFRAMES.some((t) => String(t.hours) === hoursParam) ? Number(hoursParam) : 24;

  // Clients come from the OpenTelemetry data, so ones found only there are selectable too.
  const portfolio = usePortfolio(hours);
  const id = params.get("client") ?? GENERAL.id;
  const entry = portfolio.data?.find((h) => h.client.id === id);
  const client = entry?.client ?? CLIENTS.find((c) => c.id === id) ?? GENERAL;
  const clients = useMemo(() => {
    const found = (portfolio.data ?? []).map((h) => h.client);
    return [GENERAL, ...(found.length ? found : CLIENTS.filter((c) => c.id !== GENERAL.id))];
  }, [portfolio.data]);

  if (id !== GENERAL.id && portfolio.isLoading) {
    return (
      <Flex justifyContent="center" padding={48}>
        <ProgressCircle aria-label="Loading client details" />
      </Flex>
    );
  }
  const names = client.id === GENERAL.id ? null : entry ? queryNames(entry) : [client.name];
  return <ClientDetails key={client.id} client={client} names={names} clients={clients} hours={hours} />;
};

const ClientDetails = ({
  client,
  names,
  clients,
  hours,
}: {
  client: ClientConfig;
  /** The client's `client` values in the data; null = all clients. */
  names: string[] | null;
  clients: ClientConfig[];
  hours: number;
}) => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const label = clientLabel(client);

  const raw = useClientRaw(names, hours);
  const regionsQ = useSiteRegions();
  const problems = useProblems(hours);
  const network = useMemo(
    () => mapLoadable(problems, (ps) => networkProblems(ps, names ? client : undefined)),
    [problems, names, client],
  );
  const lobOptions = useMemo(
    () => ["All", ...unique([...(raw.data?.hosts ?? []), ...(raw.data?.checks ?? [])].map((x) => x.lob))],
    [raw.data],
  );
  const lob = lobOptions.includes(params.get("lob") ?? "") ? (params.get("lob") as string) : "All";

  // Filters are applied here, so changing them does not re-run any query. The line of business, region and site
  // apply to the whole page; the PC only to what one PC sees, so that a healthy PC can't make a client in trouble look fine.
  const inLob = useMemo(() => mapLoadable(raw, (r) => filterRaw(r, lob)), [raw, lob]);
  const siteRegions = regionsQ.data;
  const regionOfPc = useCallback((host: string) => (siteRegions ? regionOf(host, siteRegions) : OTHER), [siteRegions]);
  const regions = useMemo(
    () => (inLob.data && siteRegions ? countPcs(inLob.data, regionOfPc) : []),
    [inLob.data, siteRegions, regionOfPc],
  );
  const wantedRegion = params.get("region") ?? ALL;
  const region = regions.find((r) => r.id === wantedRegion)?.id ?? ALL;
  // A linked region can't be applied yet: keep loading instead of showing every region's PCs first.
  const waiting = regionsQ.isLoading && wantedRegion !== ALL;
  const inRegion = useMemo(
    () => (waiting ? { data: undefined, isLoading: true } : mapLoadable(inLob, (r) => filterPcs(r, regionOfPc, region))),
    [inLob, regionOfPc, region, waiting],
  );
  const sites = useMemo(() => (inRegion.data ? countPcs(inRegion.data, siteOf) : []), [inRegion.data]);
  const site = sites.find((s) => s.id === params.get("site"))?.id ?? ALL;
  const filtered = useMemo(() => mapLoadable(inRegion, (r) => filterPcs(r, siteOf, site)), [inRegion, site]);
  const groups = useMemo(() => pcGroups(filtered.data ?? { hosts: [], checks: [], seen: [] }), [filtered.data]);
  const pc = selectedPc(params.get("host"), params.get("path"), groups, names === null);
  const pcHosts = useMemo(() => hostsOf(pc, groups), [pc, groups]);
  const pcRaw = useMemo(() => mapLoadable(filtered, (r) => filterRaw(r, "All", pcHosts)), [filtered, pcHosts]);
  const inGroup = (all: string, pcs: Pc[]) => (pc === all || pcs.some((p) => p.host === pc) ? pc : NO_PC);
  const primeValue = inGroup(ALL_PRIME, groups.prime);
  const generalValue = inGroup(ALL_GENERAL, groups.general);
  const pcLabel =
    pc === ALL_PCS
      ? "all PCs"
      : pc === ALL_PRIME
        ? "all Prime PCs"
        : pc === ALL_GENERAL
          ? "all General PCs"
          : `${pc} (${primeValue === pc ? "Prime" : "General"})`;
  const everything = names === null ? "all clients" : "the whole client";
  const regionLabel = region === ALL ? "" : region === OTHER ? "PCs with no known region" : `region ${region}`;
  const siteLabel = site === ALL ? "" : site === OTHER ? "PCs without a site code" : `site ${site}`;
  const scope = [lob === "All" ? "" : lob, regionLabel, siteLabel].filter(Boolean).join(", ") || everything;
  const summary = useMemo(
    () => mapLoadable(filtered, (r) => summarise(client, statsFromRaw(r, client.name))),
    [filtered, client],
  );
  const issues = useMemo(() => mapLoadable(filtered, (r) => issuesOf(statsFromRaw(r, client.name))), [filtered, client]);
  const apps = useMemo(() => mapLoadable(pcRaw, (r) => appRows(client, r)), [pcRaw, client]);
  const links = useMemo(() => mapLoadable(pcRaw, connectivity), [pcRaw]);
  const pcs = useMemo(() => mapLoadable(filtered, connectedPcs), [filtered]);
  const tickets = useMemo(
    () => mapLoadable(filtered, (r) => computeTicketStats(incidentsFromRaw(r), hours)),
    [filtered, hours],
  );

  // Source PCs left by the filters, for the traceroutes (which carry a PC but no LOB, region or site).
  const hosts = useMemo(() => {
    if (lob === "All" && region === ALL && site === ALL && !pcHosts) return undefined;
    const r = pcRaw.data;
    return new Set([...(r?.hosts ?? []), ...(r?.checks ?? [])].map((x) => x.host));
  }, [pcRaw.data, lob, region, site, pcHosts]);

  // The same filters for the ping history, which is added up per site before it reaches the app.
  const pingScope = useMemo((): PingScope => {
    const prime = lobOptions.filter((l) => l !== "All" && isPrimeLob(l));
    const isGroup = pc === ALL_PCS || pc === ALL_PRIME || pc === ALL_GENERAL;
    return {
      lob: lob === "All" ? undefined : lob,
      host: isGroup ? undefined : pc,
      lobs: isGroup && pc !== ALL_PCS ? { values: prime, exclude: pc === ALL_GENERAL } : undefined,
    };
  }, [lobOptions, lob, pc]);
  const keepPc = useCallback(
    (host: string) => (region === ALL || regionOfPc(host) === region) && (site === ALL || siteOf(host) === site),
    [region, regionOfPc, site],
  );

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) next.set(k, v);
    setParams(next, { replace: true });
  };

  // Choosing a Prime PC clears the General one and the reverse: both dropdowns set the same parameter.
  const choosePc = (v: string) => update({ host: v === NO_PC ? ALL_PCS : v, path: "" });

  return (
    <Flex flexDirection="column" gap={16} padding={16}>
      {/* ---- Header / customer selector ------------------------------------ */}
      <Surface padding={16}>
        <Flex justifyContent="space-between" alignItems="flex-end" gap={16} flexWrap="wrap">
          <Flex flexDirection="column" gap={4}>
            <Flex alignItems="center" gap={8}>
              <Heading level={2}>{label}</Heading>
            </Flex>
            {client.description !== label && (
              <Text style={{ color: Colors.Text.Neutral.Subdued }}>{client.description}</Text>
            )}
            {(lob !== "All" || region !== ALL || site !== ALL) && (
              <Text style={{ fontWeight: 600 }}>Showing only {scope}, not {everything}</Text>
            )}
          </Flex>
          <Flex gap={16} alignItems="flex-end" flexWrap="wrap">
            <FilterSelect
              label="Customer"
              value={client.id}
              width={200}
              options={clients.map((c) => ({ value: c.id, label: clientLabel(c) }))}
              // Reset dependent filters when the customer changes.
              onChange={(v) => update({ client: v, lob: "All", region: ALL, site: ALL, host: "", path: "" })}
            />
            <FilterSelect
              label="Timeframe"
              value={String(hours)}
              width={150}
              options={TIMEFRAMES.map((t) => ({ value: String(t.hours), label: t.label }))}
              onChange={(v) => update({ hours: v })}
            />
          </Flex>
        </Flex>
      </Surface>

      {/* ---- KPI row ------------------------------------------------------- */}
      <Grid gridTemplateColumns="minmax(220px, 1fr) minmax(320px, 2fr) minmax(320px, 2fr)" gap={16}>
        <div style={{ gridRow: "span 2" }}>
          <ClientHealthTile q={summary} hours={hours} />
        </div>
        <MttrTile q={tickets} />
        <OpenTicketsTile q={tickets} hours={hours} />
        <SlaTile q={tickets} />
        <ClosedTicketsTile q={tickets} />
      </Grid>

      <ServiceLineTiles
        network={network}
        onOpenNetwork={() => navigate(`/problems/${client.id}?hours=${hours}&service=network`)}
      />

      {/* ---- Scope filters ------------------------------------------------- */}
      <Flex gap={16} flexWrap="wrap" alignItems="flex-end">
        <FilterSelect
          label="Client / LOB"
          value={lob}
          width={280}
          options={lobOptions.map((x) => ({ value: x, label: x }))}
          onChange={(v) => update({ lob: v, region: ALL, site: ALL, host: "", path: "" })}
        />
        <FilterSelect
          label="Region"
          value={region}
          width={180}
          disabled={!siteRegions}
          options={siteRegions || regionsQ.isLoading ? countOptions(regions, "Unknown") : [{ value: ALL, label: "Unavailable" }]}
          onChange={(v) => update({ region: v, site: ALL, host: "", path: "" })}
        />
        <FilterSelect
          label="Site"
          value={site}
          width={180}
          options={countOptions(sites, "Other")}
          onChange={(v) => update({ site: v, host: "", path: "" })}
        />
        <FilterSelect
          label="Prime PC"
          value={primeValue}
          width={240}
          disabled={groups.prime.length === 0}
          options={pcOptions("Prime", ALL_PRIME, groups.prime)}
          onChange={choosePc}
        />
        <FilterSelect
          label="General PC"
          value={generalValue}
          width={240}
          disabled={groups.general.length === 0}
          options={pcOptions("General", ALL_GENERAL, groups.general)}
          onChange={choosePc}
        />
        <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
          Application health, availability, pings and network path show {pcLabel}. Health, incidents, issues and connected
          PCs cover {scope}.
        </Text>
      </Flex>

      {/* ---- Detail panels ------------------------------------------------- */}
      <Grid gridTemplateColumns="repeat(auto-fit, minmax(520px, 1fr))" gap={16}>
        <IssuesPanel
          issues={issues.data}
          isLoading={issues.isLoading}
          error={issues.error}
          onViewAll={() => navigate(`/problems/${client.id}?hours=${hours}`)}
        />
        <ApplicationsPanel q={apps} />
        <ConnectivityPanel q={links} />
        <ConnectedPcsPanel q={pcs} />
      </Grid>

      {names && <PingPanel names={names} label={label} hours={hours} hosts={hosts} />}

      {names && !raw.isLoading && !waiting && (
        <PingHistoryPanel names={names} label={label} hours={hours} scope={pingScope} keepPc={keepPc} />
      )}

      {names ? (
        <TracePanel
          names={names}
          label={label}
          hours={hours}
          hosts={hosts}
          pathId={params.get("path")}
          onPathChange={(v) => update({ path: v })}
        />
      ) : (
        <Surface padding={16}>
          <Flex flexDirection="column" gap={2}>
            <Heading level={4}>Network path</Heading>
            <Text style={{ color: Colors.Text.Neutral.Subdued }}>Select a customer to see its trace routes.</Text>
          </Flex>
        </Surface>
      )}
    </Flex>
  );
};
