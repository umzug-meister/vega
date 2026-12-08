import { Box, Tab, Tabs } from "@mui/material";
import { STICKY_BELOW_HEADER } from "./layout.js";

export interface SectionTab {
  label: string;
  value: string | number;
  id?: string;
  ariaControls?: string;
}

interface SectionTabsProps {
  label: string;
  value: string | number;
  tabs: SectionTab[];
  onChange: (value: string | number) => void;
  sticky?: boolean;
}

export function SectionTabs({
  label,
  value,
  tabs,
  onChange,
  sticky = false,
}: SectionTabsProps) {
  return (
    <Box
      sx={
        sticky
          ? {
              ...STICKY_BELOW_HEADER,
              pb: 3,
            }
          : { pb: 2 }
      }
    >
      <Tabs
        value={value}
        onChange={(_, next: string | number) => onChange(next)}
        variant="scrollable"
        allowScrollButtonsMobile
        aria-label={label}
      >
        {tabs.map((tab) => (
          <Tab
            key={tab.value}
            label={tab.label}
            value={tab.value}
            {...(tab.id ? { id: tab.id } : {})}
            {...(tab.ariaControls ? { "aria-controls": tab.ariaControls } : {})}
          />
        ))}
      </Tabs>
    </Box>
  );
}
