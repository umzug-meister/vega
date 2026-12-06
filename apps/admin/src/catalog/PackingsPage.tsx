import type { CatalogPackingDto } from "@vega/domain";
import { Box, Paper, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useState } from "react";
import { packingGridSx } from "../../../customer-form/v2/src/PackingCard.js";
import { CatalogCrudPage, type CatalogField } from "./CatalogCrudPage.js";
import { PackingPreview, type PackingPreviewVersion } from "./PackingPreview.js";

const fields: CatalogField[] = [
  { name: "name", label: "Name", type: "text" },
  { name: "price", label: "Preis (€)", type: "money", min: 0 },
  { name: "description", label: "Beschreibung", type: "richtext" },
  { name: "media", label: "Medien-Link (HTTP(S))", type: "text" },
  { name: "sort", label: "Sortierung", type: "number", min: 0, step: 1 },
  { name: "show", label: "Im Formular anzeigen", type: "boolean" },
];

export function PackingsPage() {
  const [version, setVersion] = useState<PackingPreviewVersion>("v1");
  const versionSelector = (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={version}
      aria-label="Formularversion für Vorschau"
      onChange={(_event, next: PackingPreviewVersion | null) => {
        if (next !== null) setVersion(next);
      }}
    >
      <ToggleButton value="v1">V1</ToggleButton>
      <ToggleButton value="v2">V2</ToggleButton>
    </ToggleButtonGroup>
  );
  return (
    <CatalogCrudPage<CatalogPackingDto>
      resource="packings"
      title="Verpackung"
      fields={fields}
      columns={[]}
      toolbarContent={versionSelector}
      renderItems={(items, renderAction) => {
        const sorted = items.toSorted((a, b) => a.sort - b.sort || a.id - b.id);
        const visible = sorted.filter((item) => item.show);
        const hidden = sorted.filter((item) => !item.show);
        const cards = (entries: CatalogPackingDto[]) => entries.map((item) => (
          <PackingPreview key={item.id} {...item} version={version} action={renderAction(item)} />
        ));
        const cardList = (entries: CatalogPackingDto[]) => version === "v2" ? (
          <Box sx={{ ...packingGridSx, width: "100%", maxWidth: 900, mx: "auto" }}>
            {cards(entries)}
          </Box>
        ) : cards(entries);
        return (
          <Paper variant="outlined" sx={{ bgcolor: "#fff", color: "#111", p: { xs: 2, sm: 3 } }}>
            <Stack spacing={4}>
              <Stack spacing={4} role="region" aria-label="Im Kundenformular sichtbar">
                {visible.length ? cardList(visible) : <Typography color="inherit">Im Kundenformular ist kein Verpackungsmaterial sichtbar.</Typography>}
              </Stack>
              {hidden.length > 0 && (
                <Stack spacing={4} role="region" aria-label="Im Kundenformular ausgeblendet">
                  <Typography variant="h6" color="inherit">Im Kundenformular ausgeblendet</Typography>
                  {cardList(hidden)}
                </Stack>
              )}
            </Stack>
          </Paper>
        );
      }}
      previewPanel={(form) => (
        <>
          {versionSelector}
          <Paper variant="outlined" sx={{ bgcolor: "#fff", p: { xs: 2, sm: 3 } }}>
            <PackingPreview
              version={version}
              name={typeof form.name === "string" ? form.name : ""}
              price={typeof form.price === "number" ? form.price : 0}
              description={
                typeof form.description === "string" ? form.description : ""
              }
              media={typeof form.media === "string" ? form.media : ""}
            />
          </Paper>
        </>
      )}
      defaults={{ name: "", price: 0, description: "", media: "", sort: 0, show: true }}
    />
  );
}
