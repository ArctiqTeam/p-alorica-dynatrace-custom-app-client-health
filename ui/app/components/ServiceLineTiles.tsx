import React from "react";
import { Flex, Grid } from "@dynatrace/strato-components/layouts";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { Button } from "@dynatrace/strato-components/buttons";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { SERVICE_LINES } from "../config/clients";
import type { NetworkProblems } from "../data/serviceLines";
import type { Loadable } from "../data/types";
import { BigStat, Tile } from "./Tile";

/** Active incidents per service line. Only Network has data; the others are placeholders for now. */
export const ServiceLineTiles = ({
  network,
  onOpenNetwork,
}: {
  network: Loadable<NetworkProblems>;
  onOpenNetwork: () => void;
}) => {
  const count = network.data?.problems.length ?? 0;
  const untagged = network.data?.untagged ?? 0;
  return (
    <Flex flexDirection="column" gap={8}>
      <Flex flexDirection="column" gap={2}>
        <Heading level={4}>Active incidents by service line</Heading>
        <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
          For the whole client. The LOB, region, site and PC filters below do not apply here.
        </Text>
      </Flex>
      <Grid gridTemplateColumns="repeat(auto-fit, minmax(200px, 1fr))" gap={16}>
        {SERVICE_LINES.map((line) =>
          line.active ? (
            <Tile
              key={line.id}
              title={line.label}
              tone={count > 0 ? "critical" : "neutral"}
              minHeight={120}
              isLoading={network.isLoading}
              error={network.error}
              aside={
                <Button variant="default" size="condensed" onClick={onOpenNetwork} aria-label={`View ${line.label} problems`}>
                  View
                </Button>
              }
            >
              <BigStat
                value={count}
                caption={untagged > 0 ? `active · ${untagged} more not tagged to any client` : "active"}
              />
            </Tile>
          ) : (
            <div key={line.id} style={{ opacity: 0.6 }}>
              <Tile title={line.label} minHeight={120}>
                <BigStat value={0} color={Colors.Text.Neutral.Subdued} caption="In development" />
              </Tile>
            </div>
          ),
        )}
      </Grid>
    </Flex>
  );
};
