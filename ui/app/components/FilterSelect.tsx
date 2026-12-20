import React from "react";
import { Flex } from "@dynatrace/strato-components/layouts";
import { Text } from "@dynatrace/strato-components/typography";
import { Select } from "@dynatrace/strato-components/forms";
import Colors from "@dynatrace/strato-design-tokens/colors";

/** Labelled single-value select. */
export const FilterSelect = ({
  label,
  value,
  options,
  onChange,
  width = 180,
  searchable = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  width?: number;
  /** Adds a search box to the dropdown. */
  searchable?: boolean;
}) => (
  <Flex flexDirection="column" gap={2} style={{ width }}>
    <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
      {label}
    </Text>
    <Select
      value={value}
      onChange={(v) => {
        if (v != null) onChange(String(v));
      }}
      aria-label={label}
    >
      {searchable && <Select.Filter />}
      <Select.Content>
        {options.map((o) => (
          <Select.Option key={o.value} value={o.value}>
            {o.label}
          </Select.Option>
        ))}
      </Select.Content>
    </Select>
  </Flex>
);
