import { Box, Card, CardContent, CardHeader, CardMedia, Typography } from "@mui/material";
import { lighten } from "@mui/material/styles";
import type { ReactNode } from "react";

export const packingGridSx = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 360px), 1fr))",
  gap: 4,
  "& > .MuiCard-root": { alignSelf: "stretch" },
} as const;

export function PackingCard({
  name,
  price,
  description,
  media,
  quantity,
  action,
}: {
  name: string;
  price: number;
  description: string;
  media: string | null;
  quantity: ReactNode;
  action?: ReactNode;
}) {
  const formattedPrice = new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
  }).format(price);
  const hasTable = /<table(?:\s|>)/i.test(description);

  return (
    <Card
      elevation={0}
      sx={(theme) => ({
        bgcolor: lighten(theme.palette.primary.main, 0.95),
        containerType: "inline-size",
        width: "100%",
        maxWidth: 900,
        mx: "auto",
        alignSelf: "center",
        display: "flex",
        flexDirection: "column",
      })}
    >
      <CardHeader
        sx={{ "& .MuiCardHeader-content": { minWidth: 0 } }}
        title={
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
            <Typography variant="h5" color="text.primary" sx={{ minWidth: 0, overflowWrap: "anywhere", fontWeight: 700 }}>{name}</Typography>
            {action}
          </Box>
        }
      />
      <CardContent sx={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2, width: "100%", flex: 1 }}>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              gap: 2,
              ...(media && {
                "@container (min-width: 600px)": {
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                },
              }),
            }}
          >
            {media && (
              <CardMedia
                component="img"
                image={media}
                alt={name}
                loading="lazy"
                referrerPolicy="no-referrer"
                sx={{ width: "100%", height: "auto", maxHeight: 360, objectFit: "contain" }}
              />
            )}
            <Typography
              component="div"
              variant="body2"
              role={hasTable ? "region" : undefined}
              aria-label={hasTable ? `Beschreibung: ${name}` : undefined}
              tabIndex={hasTable ? 0 : undefined}
              sx={{ minWidth: 0, overflowWrap: "anywhere", overflowX: "auto" }}
              dangerouslySetInnerHTML={{ __html: description }}
            />
          </Box>
          <Box sx={{ display: "flex", flexDirection: "column", alignItems: "end", gap: 1, mt: "auto" }}>
            <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
              <Typography component="span" variant="caption" color="text.secondary">inkl. MwSt</Typography>
              <Typography variant="h5" color="primary" sx={{ whiteSpace: "nowrap", fontSize: "1.75rem", fontWeight: 700 }}>{formattedPrice}</Typography>
            </Box>
            {quantity}
          </Box>
        </Box>
      </CardContent>
    </Card>
  );
}
