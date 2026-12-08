import { useEffect, useState } from "react";
import {
  AddOutlined,
  CalculateOutlined,
  DeleteOutlined,
} from "@mui/icons-material";
import {
  Autocomplete,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  Stack,
  Switch,
  Tabs,
  Tab,
  TextField,
  Typography,
} from "@mui/material";
import { AdminAlert as Alert } from "../components/AdminNotifications.js";
import { AdminCard } from "../components/AdminCard.js";
import { NonNegativeNumberField } from "../components/NonNegativeNumberField.js";
import type {
  CatalogFurnitureDto,
  CustomerFormConfig,
  OrderFurnitureInput,
} from "@vega/domain";
import { ORDER_DISPOSAL_DETAILS_MAX_LENGTH } from "@vega/domain";
import { apiRequest } from "../api/api-request.js";
import type { OrderFormValue } from "./order-form-types.js";
import { OrderImages } from "./OrderImages.js";

interface FurnitureTabProps {
  value: OrderFormValue;
  update: (patch: Partial<OrderFormValue>) => void;
  onFurnitureChange: (
    furniture: OrderFormValue["details"]["furniture"],
  ) => void;
  orderNumber?: number;
}

export function calculateFurnitureVolume(
  furniture: OrderFormValue["details"]["furniture"],
  config: Pick<CustomerFormConfig, "boxVolume" | "wardrobeBoxVolume">,
) {
  return {
    volume:
      furniture.items.reduce(
        (total, item) => total + item.quantity * (item.volume ?? 0),
        0,
      ) +
      furniture.boxes * (config.boxVolume ?? 0) +
      furniture.wardrobeBoxes * (config.wardrobeBoxVolume ?? 0),
    volumeComplete:
      !(furniture.boxes > 0 && config.boxVolume === null) &&
      !(furniture.wardrobeBoxes > 0 && config.wardrobeBoxVolume === null),
  };
}

export function FurnitureTab({
  value,
  update,
  onFurnitureChange,
  orderNumber,
}: FurnitureTabProps) {
  const [listTab, setListTab] = useState(value.details.quick ? 1 : 0);
  const [quickListConfirmed, setQuickListConfirmed] = useState(false);
  const [catalogFurniture, setCatalogFurniture] = useState<
    CatalogFurnitureDto[]
  >([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [volumeConfig, setVolumeConfig] = useState<CustomerFormConfig | null>(
    null,
  );
  const [volumeConfigError, setVolumeConfigError] = useState<string | null>(
    null,
  );
  const furniture = value.details.furniture;

  useEffect(() => {
    let active = true;
    apiRequest<CatalogFurnitureDto[]>("/api/catalog/furniture")
      .then((entries) => {
        if (active) setCatalogFurniture(entries);
      })
      .catch((cause: unknown) => {
        if (active)
          setCatalogError(
            cause instanceof Error
              ? cause.message
              : "Möbelkatalog konnte nicht geladen werden.",
          );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<CustomerFormConfig>("/api/customer-form/config")
      .then((config) => {
        if (active) setVolumeConfig(config);
      })
      .catch((cause: unknown) => {
        if (active)
          setVolumeConfigError(
            cause instanceof Error
              ? cause.message
              : "Volumenkonfiguration konnte nicht geladen werden.",
          );
      });
    return () => {
      active = false;
    };
  }, []);

  function updateFurniture(patch: Partial<typeof furniture>) {
    const listChanged = "items" in patch || "boxes" in patch || "wardrobeBoxes" in patch;
    if (listChanged) setQuickListConfirmed(false);
    onFurnitureChange({
      ...furniture,
      ...patch,
      ...(value.details.quick && listChanged ? { volumeComplete: false } : {}),
    });
  }

  function recalculateVolume() {
    if (!volumeConfig) return;
    const calculated = calculateFurnitureVolume(furniture, volumeConfig);
    const quickListComplete =
      !value.details.quick ||
      (quickListConfirmed &&
        (furniture.items.length > 0 || furniture.boxes > 0 || furniture.wardrobeBoxes > 0) &&
        furniture.items.every((item) => item.name.trim() && item.quantity > 0 && (item.volume ?? 0) > 0));
    onFurnitureChange({ ...furniture, ...calculated, volumeComplete: calculated.volumeComplete && quickListComplete });
  }

  function addItem() {
    updateFurniture({
      items: [...furniture.items, { name: "", quantity: 1, volume: 0 }],
    });
  }

  function updateItem(
    index: number,
    patch: Partial<OrderFurnitureInput>,
    clearCatalogSelection = false,
  ) {
    updateFurniture({
      items: furniture.items.map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        const updated = { ...item, ...patch };
        if (clearCatalogSelection) delete updated.catalogId;
        return updated;
      }),
    });
  }

  return (
    <Stack spacing={2}>
      {orderNumber !== undefined && <OrderImages orderNumber={orderNumber} />}
      {value.details.quick && (
        <AdminCard variant="outlined">
          <Stack spacing={1}>
            <Typography component="h2" variant="h6">Angaben aus der schnellen Anfrage</Typography>
            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
              <Typography component="li">Umzugsmenge: {value.details.quick.furnitureAmount}</Typography>
              <Typography component="li">Geschätzte Kartonanzahl: {value.details.quick.boxRange}</Typography>
              {furniture.ownItems && <Typography component="li" sx={{ whiteSpace: "pre-wrap" }}>Möbelliste: {furniture.ownItems}</Typography>}
            </Box>
          </Stack>
        </AdminCard>
      )}
      <Grid container spacing={2} sx={{ alignItems: "stretch" }}>
        <Grid
          size={{ xs: 12, sm: 6, lg: 4 }}
          sx={{ display: "flex", alignItems: "stretch" }}
        >
          <AdminCard variant="outlined" sx={{ flex: 1 }}>
            <Stack spacing={1.5}>
              <Typography component="h2" variant="h6">
                Auszug
              </Typography>
              <FormControlLabel
                control={
                  <Switch
                    checked={value.from.packservice ?? false}
                    onChange={(event) =>
                      update({
                        from: {
                          ...value.from,
                          packservice: event.target.checked,
                        },
                      })
                    }
                  />
                }
                label="Einpacken erwünscht?"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={value.from.disposalRequested ?? false}
                    onChange={(event) =>
                      update({
                        from: {
                          ...value.from,
                          disposalRequested: event.target.checked,
                          ...(event.target.checked ? {} : { disposalDetails: "" }),
                        },
                      })
                    }
                  />
                }
                label="Entsorgung erwünscht?"
              />
              {value.from.disposalRequested && (
                <TextField
                  label="Was soll entsorgt werden?"
                  multiline
                  minRows={3}
                  fullWidth
                  value={value.from.disposalDetails ?? ""}
                  slotProps={{ htmlInput: { maxLength: ORDER_DISPOSAL_DETAILS_MAX_LENGTH } }}
                  onChange={(event) =>
                    update({
                      from: { ...value.from, disposalDetails: event.target.value },
                    })
                  }
                />
              )}
              <FormControlLabel
                control={
                  <Switch
                    checked={value.from.demontage ?? false}
                    onChange={(event) =>
                      update({
                        from: {
                          ...value.from,
                          demontage: event.target.checked,
                        },
                      })
                    }
                  />
                }
                label="Abbau erwünscht?"
              />
              <NonNegativeNumberField
                label="Betten"
                value={value.from.bedNumber ?? 0}
                step={1}
                onChange={(bedNumber) =>
                  update({ from: { ...value.from, bedNumber } })
                }
              />
              <NonNegativeNumberField
                label="Schränke-Gesamtbreite"
                value={value.from.wardrobeWidth ?? 0}
                step="any"
                endAdornment={<InputAdornment position="end">m</InputAdornment>}
                onChange={(wardrobeWidth) =>
                  update({ from: { ...value.from, wardrobeWidth } })
                }
              />
              <NonNegativeNumberField
                label="Küche-Gesamtbreite"
                value={value.from.kitchenWidth ?? 0}
                step="any"
                endAdornment={<InputAdornment position="end">m</InputAdornment>}
                onChange={(kitchenWidth) =>
                  update({ from: { ...value.from, kitchenWidth } })
                }
              />
            </Stack>
          </AdminCard>
        </Grid>
        {value.to && (
        <Grid
          size={{ xs: 12, sm: 6, lg: 4 }}
          sx={{ display: "flex", alignItems: "stretch" }}
        >
          <AdminCard variant="outlined" sx={{ flex: 1 }}>
            <Stack spacing={1.5}>
              <Typography component="h2" variant="h6">
                Einzug
              </Typography>
              <FormControlLabel
                control={
                  <Switch
                    checked={value.to.packservice ?? false}
                    onChange={(event) =>
                      update({
                        to: { ...value.to!, packservice: event.target.checked },
                      })
                    }
                  />
                }
                label="Auspacken erwünscht?"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={value.to.montage ?? false}
                    onChange={(event) =>
                      update({
                        to: { ...value.to!, montage: event.target.checked },
                      })
                    }
                  />
                }
                label="Aufbau erwünscht?"
              />
              {value.details.quick?.assemblyDetails && (
                <Box>
                  <Typography>Montage:</Typography>
                  <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                    {value.details.quick.assemblyDetails
                      .split("\n")
                      .filter((line) => line.trim())
                      .map((line, index) => (
                        <Typography component="li" key={`${index}-${line}`}>
                          {line}
                        </Typography>
                      ))}
                  </Box>
                </Box>
              )}
            </Stack>
          </AdminCard>
        </Grid>
        )}
        <Grid
          size={{ xs: 12, sm: 12, lg: 4 }}
          sx={{ display: "flex", alignItems: "stretch" }}
        >
          <AdminCard variant="outlined" sx={{ flex: 1 }}>
            <Stack spacing={1.5}>
              <Typography component="h2" variant="h6">
                Kartons
              </Typography>
              <NonNegativeNumberField
                label="Kartons"
                value={furniture.boxes}
                step={1}
                onChange={(boxes) => updateFurniture({ boxes })}
              />
              <NonNegativeNumberField
                label="Kleiderboxen"
                value={furniture.wardrobeBoxes}
                step={1}
                onChange={(wardrobeBoxes) => updateFurniture({ wardrobeBoxes })}
              />
            </Stack>
          </AdminCard>
        </Grid>
      </Grid>

      <Grid container spacing={2} sx={{ alignItems: "start" }}>
        <Grid size={{ xs: 12, lg: 4 }}>
          <AdminCard variant="outlined" sx={{ minWidth: 0 }}>
            <Stack spacing={1.5}>
              <Typography component="h2" variant="h6">
                Besondere Gegenstände
              </Typography>
              <Alert severity="info">
                Das berechnete Umzugsvolumen beinhaltet keine besonderen
                Gegenstände.
              </Alert>
              <FormControlLabel
                control={
                  <Switch
                    checked={furniture.expensive}
                    onChange={(event) =>
                      updateFurniture({ expensive: event.target.checked })
                    }
                  />
                }
                label="Antik/Wertvoll angegeben?"
              />
              {furniture.expensive && (
                <TextField
                  multiline
                  minRows={2}
                  label="Besonders wertvolle Gegenstände"
                  value={furniture.expensiveText}
                  onChange={(event) =>
                    updateFurniture({ expensiveText: event.target.value })
                  }
                />
              )}
              <FormControlLabel
                control={
                  <Switch
                    checked={furniture.heavy}
                    onChange={(event) =>
                      updateFurniture({ heavy: event.target.checked })
                    }
                  />
                }
                label="Besonders schwer angegeben?"
              />
              {furniture.heavy && (
                <TextField
                  multiline
                  minRows={2}
                  label="Besonders schwere Gegenstände"
                  value={furniture.heavyText}
                  onChange={(event) =>
                    updateFurniture({ heavyText: event.target.value })
                  }
                />
              )}
              <FormControlLabel
                control={
                  <Switch
                    checked={furniture.bulky}
                    onChange={(event) =>
                      updateFurniture({ bulky: event.target.checked })
                    }
                  />
                }
                label="Sperrige Gegenstände angegeben?"
              />
              {furniture.bulky && (
                <TextField
                  multiline
                  minRows={2}
                  label="Sperrige Gegenstände"
                  value={furniture.bulkyText}
                  onChange={(event) =>
                    updateFurniture({ bulkyText: event.target.value })
                  }
                />
              )}
            </Stack>
          </AdminCard>
        </Grid>

        <Grid size={{ xs: 12, lg: 8 }}>
          <AdminCard variant="outlined" sx={{ minWidth: 0 }}>
            <Stack spacing={1.5}>
              <Typography component="h2" variant="h6">
                Möbelliste
              </Typography>
              {furniture.volumeComplete === false && (
                <Alert severity="warning">
                  Das Volumen ist unvollständig: Einzelne Positionen (z. B.
                  Kartons ohne konfiguriertes Volumen oder nicht erkannte
                  Möbel) sind nicht enthalten. Bitte Volumen prüfen und
                  ergänzen.
                </Alert>
              )}
              {volumeConfigError && (
                <Alert severity="error">{volumeConfigError}</Alert>
              )}
              {value.details.quick && (
                <FormControlLabel
                  control={<Checkbox checked={quickListConfirmed} onChange={(event) => {
                    setQuickListConfirmed(event.target.checked);
                    if (!event.target.checked) onFurnitureChange({ ...furniture, volumeComplete: false });
                  }} />}
                  label="Möbel- und Kartonliste ist vollständig"
                />
              )}
              <Grid container spacing={1} sx={{ alignItems: "center" }}>
                <Grid size={{ xs: 12, sm: 7, md: 7 }}>
                  <NonNegativeNumberField
                    label="Berechnetes Umzugsvolumen (m³)"
                    value={furniture.volume}
                    step="any"
                    onChange={(volume) =>
                      updateFurniture({ volume, volumeComplete: true })
                    }
                  />
                </Grid>
                <Grid
                  size={{ xs: 12, sm: 5, md: 5 }}
                  sx={{ display: "flex", justifyContent: "flex-end" }}
                >
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<CalculateOutlined />}
                    disabled={!volumeConfig}
                    onClick={recalculateVolume}
                    sx={{ whiteSpace: "nowrap" }}
                  >
                    Volumen neu berechnen
                  </Button>
                </Grid>
              </Grid>
              <Tabs
                value={listTab}
                onChange={(_, next: number) => setListTab(next)}
                variant="scrollable"
                allowScrollButtonsMobile
              >
                <Tab label="Übertragene Liste" />
                <Tab label="Manuelle Liste" />
              </Tabs>
              {listTab === 0 ? (
                <Stack spacing={1.5}>
                  {catalogError && (
                    <Alert severity="error">{catalogError}</Alert>
                  )}
                  {furniture.items.map((item, index) => (
                    <Grid
                      container
                      spacing={1}
                      key={`item-${index}`}
                      sx={{ alignItems: "center" }}
                    >
                      <Grid size={{ xs: 12, sm: 7 }}>
                        <Autocomplete
                          freeSolo
                          options={catalogFurniture}
                          value={
                            catalogFurniture.find(
                              (entry) => entry.id === item.catalogId,
                            ) ?? null
                          }
                          inputValue={item.name}
                          getOptionLabel={(option) =>
                            typeof option === "string" ? option : option.name
                          }
                          isOptionEqualToValue={(option, selected) =>
                            typeof selected !== "string" &&
                            option.id === selected.id
                          }
                          onInputChange={(_, inputValue, reason) => {
                            if (reason === "input" || reason === "clear")
                              updateItem(index, { name: inputValue }, true);
                          }}
                          onChange={(_, selected) => {
                            if (typeof selected === "string")
                              updateItem(index, { name: selected }, true);
                            else if (selected)
                              updateItem(index, {
                                catalogId: selected.id,
                                name: selected.name,
                                volume: selected.volume,
                                ...(selected.categoryRefs[0]
                                  ? { category: selected.categoryRefs[0].name }
                                  : {}),
                              });
                            else updateItem(index, {}, true);
                          }}
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              label="Möbel / Beschreibung"
                            />
                          )}
                        />
                      </Grid>
                      <Grid size={{ xs: 5, sm: 2 }}>
                        <TextField
                          type="number"
                          label="Anzahl"
                          value={item.quantity}
                          onChange={(event) =>
                            updateItem(index, {
                              quantity: Number(event.target.value),
                            })
                          }
                        />
                      </Grid>
                      <Grid size={{ xs: 5, sm: 2 }}>
                        <NonNegativeNumberField
                          label="m³"
                          value={item.volume ?? 0}
                          step="any"
                          onChange={(volume) =>
                            updateItem(index, { volume })
                          }
                        />
                      </Grid>
                      <Grid size={{ xs: 2, sm: 1 }}>
                        <IconButton
                          size="small"
                          aria-label="Möbelposition löschen"
                          onClick={() =>
                            updateFurniture({
                              items: furniture.items.filter(
                                (_, itemIndex) => itemIndex !== index,
                              ),
                            })
                          }
                        >
                          <DeleteOutlined />
                        </IconButton>
                      </Grid>
                    </Grid>
                  ))}
                  <Button
                    startIcon={<AddOutlined />}
                    onClick={addItem}
                    sx={{ alignSelf: "flex-end" }}
                  >
                    Möbel hinzufügen
                  </Button>
                </Stack>
              ) : (
                <TextField
                  multiline
                  minRows={8}
                  label="Manuelle Möbelliste"
                  value={furniture.ownItems}
                  onChange={(event) =>
                    updateFurniture({ ownItems: event.target.value })
                  }
                />
              )}
            </Stack>
          </AdminCard>
        </Grid>
      </Grid>
    </Stack>
  );
}
