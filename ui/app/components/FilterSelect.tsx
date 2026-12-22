import React from "react";
import { Flex } from "@dynatrace/strato-components/layouts";
import { Text } from "@dynatrace/strato-components/typography";
import { Select } from "@dynatrace/strato-components/forms";
import Colors from "@dynatrace/strato-design-tokens/colors";

/** Labelled single-value select with a search box. */
export const FilterSelect = ({
  label,
  value,
  options,
  onChange,
  width = 180,
  disabled = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  width?: number;
  disabled?: boolean;
}) => {
  return (
    <Flex flexDirection="column" gap={2} style={{ width }}>
      <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
        {label}
      </Text>
      <Select
        value={value}
        disabled={disabled}
        onChange={(v) => {
          if (v != null) onChange(String(v));
        }}
        aria-label={label}
      >
        <Select.Filter />
        {/* The list would be as narrow as the selected value, cutting off longer options. */}
        <Select.Content width={`${width}px`}>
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
