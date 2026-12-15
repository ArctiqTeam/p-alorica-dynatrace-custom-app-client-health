import React, { type ReactNode } from "react";
import { Flex, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { ProgressCircle } from "@dynatrace/strato-components/content";
import Colors from "@dynatrace/strato-design-tokens/colors";

export type Tone = "neutral" | "primary" | "success" | "warning" | "critical";

const BG: Record<Tone, string> = {
  neutral: Colors.Background.Surface.Default,
  primary: Colors.Background.Container.Primary.Default,
  success: Colors.Background.Container.Success.Default,
  warning: Colors.Background.Container.Warning.Default,
  critical: Colors.Background.Container.Critical.Default,
};

const ACCENT: Record<Tone, string> = {
  neutral: Colors.Border.Neutral.Default,
  primary: Colors.Border.Primary.Default,
  success: Colors.Border.Success.Default,
  warning: Colors.Border.Warning.Default,
  critical: Colors.Border.Critical.Default,
};

export const Tile = ({
  title,
  icon,
  tone = "neutral",
  aside,
  children,
  isLoading,
  error,
  minHeight = 180,
}: {
  title: string;
  icon?: ReactNode;
  tone?: Tone;
  aside?: ReactNode;
  children: ReactNode;
  isLoading?: boolean;
  error?: string;
  minHeight?: number;
}) => (
  <Surface
    style={{
      background: BG[tone],
      borderTop: `3px solid ${ACCENT[tone]}`,
      minHeight,
      height: "100%",
      boxSizing: "border-box",
    }}
    padding={16}
  >
    <Flex flexDirection="column" gap={12} height="100%">
      <Flex justifyContent="space-between" alignItems="center" gap={8}>
        <Flex alignItems="center" gap={6}>
          {icon}
          <Heading level={6} as="h3" style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}>
            {title}
          </Heading>
        </Flex>
        {aside}
      </Flex>
      {error ? (
        <Text style={{ color: Colors.Text.Critical.Default }}>{error}</Text>
      ) : isLoading ? (
        <Flex justifyContent="center" alignItems="center" flexGrow={1}>
          <ProgressCircle size="small" aria-label={`Loading ${title}`} />
        </Flex>
      ) : (
        children
      )}
    </Flex>
  </Surface>
);

/** Big number with a caption underneath. */
export const BigStat = ({
  value,
  unit,
  caption,
  color,
}: {
  value: ReactNode;
  unit?: string;
  caption?: ReactNode;
  color?: string;
}) => (
  <Flex flexDirection="column" gap={2}>
    <Flex alignItems="baseline" gap={4}>
      <Text
        style={{
          fontSize: 40,
          lineHeight: "44px",
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
          color,
        }}
      >
        {value}
      </Text>
      {unit && <Text style={{ fontSize: 18, fontWeight: 500, color }}>{unit}</Text>}
    </Flex>
    {caption && (
      <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
        {caption}
      </Text>
    )}
  </Flex>
);

export const fmt = {
  int: (n: number) => Math.round(n).toLocaleString(),
  pct: (n: number | null | undefined, digits = 1) =>
    n == null || Number.isNaN(n) ? "–" : `${n.toFixed(digits)}%`,
  hours: (h: number | null | undefined) =>
    h == null ? "–" : h < 1 ? `${Math.round(h * 60)}m` : `${h.toFixed(1)}h`,
  ago: (d: Date) => {
    const m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 60) return `${m}m ago`;
    const h = Math.round(m / 60);
    return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
  },
};
