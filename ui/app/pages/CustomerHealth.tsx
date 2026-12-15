import React, { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Flex, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Paragraph, Text } from "@dynatrace/strato-components/typography";
import { Switch } from "@dynatrace/strato-components/forms";
import { Chip, ProgressCircle } from "@dynatrace/strato-components/content";
import { ChartSeriesAction, HoneycombChart } from "@dynatrace/strato-components/charts";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { OTEL, TIMEFRAMES } from "../config/clients";
import { FilterSelect } from "../components/FilterSelect";
import { HexGrid, STATUS_FILL, type HexItem } from "../components/HexGrid";
import type { ClientHealthSummary } from "../data/otel";
import { usePortfolio } from "../data/portfolio";
import type { HealthStatus } from "../data/types";

const STATUS_LABEL: Record<HealthStatus, string> = {
  green: "Healthy",
  amber: "At risk",
  red: "Critical",
  nodata: "No data",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Canvas can't resolve CSS variables, so turn a `var(--x, #fallback)` token into a real colour. */
const resolveColor = (token: string): string => {
  const m = /var\((--[^,)]+)(?:,\s*([^)]+))?\)/.exec(token);
  if (!m) return token;
  const v = getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim();
  return v || m[2]?.trim() || "#888";
};

const toItem = (h: ClientHealthSummary): HexItem => ({
  id: h.client.id,
  label: h.client.name,
  logo: h.client.logo,
  status: h.status,
  badge: h.active,
  ariaLabel:
    h.status === "nodata"
      ? `${h.client.name}: no data. Open issues.`
      : `${h.client.name}: ${STATUS_LABEL[h.status]}, ${plural(h.active, "active issue")}. Open issues.`,
  tooltip: (
    <Flex flexDirection="column" gap={2} style={{ minWidth: 260 }}>
      <Flex alignItems="center" gap={8}>
        <span
          aria-hidden
          style={{ width: 10, height: 10, borderRadius: 5, background: STATUS_FILL[h.status], flexShrink: 0 }}
        />
        <Text style={{ fontWeight: 600 }}>{h.client.name}</Text>
        <Text style={{ opacity: 0.8 }}>{STATUS_LABEL[h.status]}</Text>
      </Flex>
      {h.status === "nodata" ? (
        <Text>
          No {OTEL.memoryMetric} or {OTEL.httpMetric} found with {OTEL.clientDim} = &quot;{h.client.name}&quot;
        </Text>
      ) : (
        <>
          <Text>
            {plural(h.active, "active issue")}
            {h.active > 0 ? ` (${h.critical} critical · ${h.warning} warning)` : ""}
          </Text>
          <Text style={{ opacity: 0.85 }}>
            {plural(h.hosts, "host")} · {plural(h.checks, "HTTP check")}
          </Text>
          {h.worst && (
            <Text style={{ opacity: 0.85 }}>
              {h.worst.detail} · {h.worst.target.replace(/^https?:\/\//, "")}
            </Text>
          )}
        </>
      )}
      <Text style={{ opacity: 0.7 }}>Click to view issues</Text>
    </Flex>
  ),
});

export const CustomerHealth = () => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const isLive = params.get("mode") === "live";
  const hoursParam = params.get("hours");
  const hours = TIMEFRAMES.some((t) => String(t.hours) === hoursParam) ? Number(hoursParam) : 24;

  const q = usePortfolio(hours, isLive);
  const items = useMemo(() => (q.data ?? []).map(toItem), [q.data]);
  const counts = useMemo(() => {
    const c: Record<HealthStatus, number> = { red: 0, amber: 0, green: 0, nodata: 0 };
    for (const h of q.data ?? []) c[h.status]++;
    return c;
  }, [q.data]);

  const strato = useMemo(
    () => ({
      data: (q.data ?? []).map((h) => ({ name: h.client.name, id: h.client.id, value: STATUS_LABEL[h.status] })),
      colors: Object.fromEntries(
        (Object.keys(STATUS_LABEL) as HealthStatus[]).map((s) => [STATUS_LABEL[s], resolveColor(STATUS_FILL[s])]),
      ),
    }),
    [q.data],
  );

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) next.set(k, v);
    setParams(next, { replace: true });
  };

  const open = (id: string) => {
    const next = new URLSearchParams({ hours: String(hours), ...(isLive ? { mode: "live" } : {}) });
    navigate(`/problems/${id}?${next.toString()}`);
  };

  return (
    <Flex flexDirection="column" gap={16} padding={16}>
      <Surface padding={16}>
        <Flex justifyContent="space-between" alignItems="flex-end" gap={16} flexWrap="wrap">
          <Flex flexDirection="column" gap={4} style={{ maxWidth: 640 }}>
            <Flex alignItems="center" gap={8}>
              <Heading level={2}>Customer health</Heading>
              <Chip size="condensed" color={isLive ? "success" : "primary"}>
                {isLive ? "Live data" : "Demo data"}
              </Chip>
            </Flex>
            <Paragraph style={{ color: Colors.Text.Neutral.Subdued }}>
              Each hexagon is one client, from the OpenTelemetry <code>{OTEL.clientDim}</code> dimension. Hover to see
              what is affecting them, and click to open that client&apos;s issues.
            </Paragraph>
          </Flex>
          <Flex gap={16} alignItems="flex-end" flexWrap="wrap">
            <FilterSelect
              label="Timeframe"
              value={String(hours)}
              width={150}
              options={TIMEFRAMES.map((t) => ({ value: String(t.hours), label: t.label }))}
              onChange={(v) => update({ hours: v })}
            />
            <Switch value={isLive} onChange={(v) => update({ mode: v ? "live" : "demo" })}>
              Live data
            </Switch>
          </Flex>
        </Flex>
      </Surface>

      <Surface padding={16}>
        <Flex flexDirection="column" gap={16}>
          <Flex gap={16} alignItems="center" flexWrap="wrap" aria-label="Health summary">
            {(["red", "amber", "green", "nodata"] as HealthStatus[]).map((s) => (
              <Flex key={s} alignItems="center" gap={6}>
                <span
                  aria-hidden
                  style={{ width: 14, height: 14, borderRadius: 7, background: STATUS_FILL[s], display: "inline-block" }}
                />
                <Text style={{ fontWeight: 600 }}>{counts[s]}</Text>
                <Text style={{ color: Colors.Text.Neutral.Subdued }}>{STATUS_LABEL[s]}</Text>
              </Flex>
            ))}
            <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued, marginLeft: "auto" }}>
              Red: HTTP check ≥ {OTEL.httpCriticalFrom} or memory ≥ {OTEL.memCritPct}% · Amber: HTTP check ≥{" "}
              {OTEL.httpFailFrom} or memory ≥ {OTEL.memWarnPct}% · Green: nothing active
            </Text>
          </Flex>

          {q.error ? (
            <Flex flexDirection="column" gap={4}>
              <Text style={{ color: Colors.Text.Critical.Default, fontWeight: 600 }}>The query failed</Text>
              <Text style={{ color: Colors.Text.Critical.Default }}>{q.error}</Text>
            </Flex>
          ) : q.isLoading ? (
            <Flex justifyContent="center" padding={48}>
              <ProgressCircle aria-label="Loading customer health" />
            </Flex>
          ) : items.length === 0 ? (
            <Text style={{ color: Colors.Text.Neutral.Subdued }}>
              No clients found. Check that {OTEL.memoryMetric} or {OTEL.httpMetric} carries a {OTEL.clientDim} dimension.
            </Text>
          ) : (
            <HexGrid items={items} onSelect={(item) => open(item.id)} />
          )}
        </Flex>
      </Surface>

      <Surface padding={16}>
        <Flex flexDirection="column" gap={12}>
          <Flex flexDirection="column" gap={4}>
            <Heading level={4}>Strato HoneycombChart (for comparison)</Heading>
            <Paragraph style={{ color: Colors.Text.Neutral.Subdued, maxWidth: 760 }}>
              The same data in Dynatrace&apos;s built-in honeycomb. It has no logos, and a click opens an action menu
              (&quot;View issues&quot;) instead of going straight to the issues screen. Hover for the built-in tooltip.
            </Paragraph>
          </Flex>
          {!q.isLoading && !q.error && strato.data.length > 0 && (
            <HoneycombChart
              data={strato.data}
              colorScheme={strato.colors}
              shape="hexagon"
              labelsDisplay="name"
              height={280}
              seriesActions={(tile) => {
                const id = typeof tile.id === "string" ? tile.id : "";
                return (
                  <ChartSeriesAction>
                    <ChartSeriesAction.Item disabled={!id} onSelect={() => open(id)}>
                      View issues
                    </ChartSeriesAction.Item>
                  </ChartSeriesAction>
                );
              }}
            />
          )}
        </Flex>
      </Surface>
    </Flex>
  );
};
