import React from "react";
import { Flex } from "@dynatrace/strato-components/layouts";
import { Text } from "@dynatrace/strato-components/typography";
import { Select } from "@dynatrace/strato-components/forms";
import Colors from "@dynatrace/strato-design-tokens/colors";

const SEARCH_THRESHOLD = 5;

/** Labelled single-value select. */
export const FilterSelect = ({
  label,
  value,
  options,
  onChange,
  width = 180,
  searchable,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  width?: number;
  /** Search box in the dropdown. Defaults to on when there are more than 5 options. */
  searchable?: boolean;
}) => {
  const showSearch = searchable ?? options.length > SEARCH_THRESHOLD;
  return (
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
        {showSearch && <Select.Filter />}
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
};
