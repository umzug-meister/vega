import ShoppingCartCheckoutOutlined from "@mui/icons-material/ShoppingCartCheckoutOutlined";
import { TextField, ThemeProvider } from "@mui/material";
import type { ReactNode } from "react";
import { PackingCard as PackingCardV1 } from "../../../customer-form/v1/src/PackingCard.js";
import { theme as themeV1 } from "../../../customer-form/v1/src/theme.js";
import { PackingCard as PackingCardV2 } from "../../../customer-form/v2/src/PackingCard.js";
import { theme as themeV2 } from "../../../customer-form/v2/src/theme.js";

export type PackingPreviewVersion = "v1" | "v2";

export function PackingPreview({
  name,
  price,
  description,
  media,
  action,
  version,
}: {
  name: string;
  price: number;
  description: string;
  media: string | null;
  action?: ReactNode;
  version: PackingPreviewVersion;
}) {
  const PackingCard = version === "v1" ? PackingCardV1 : PackingCardV2;
  const theme = version === "v1" ? themeV1 : themeV2;
  return (
    <ThemeProvider theme={theme}>
      <PackingCard
        name={name || "Verpackungsmaterial"}
        price={price}
        description={description}
        media={media}
        action={action}
        quantity={
          <TextField
            label="Anzahl"
            fullWidth={false}
            type="number"
            value=""
            slotProps={{
              htmlInput: { min: 0 },
              input: {
                readOnly: true,
                endAdornment: <ShoppingCartCheckoutOutlined color="disabled" />,
              },
            }}
            sx={{
              "& input": { border: "none !important", padding: "10px !important" },
              "& input[type=number]": { appearance: "textfield", MozAppearance: "textfield" },
              "& input[type=number]::-webkit-inner-spin-button": { display: "none" },
            }}
          />
        }
      />
    </ThemeProvider>
  );
}
