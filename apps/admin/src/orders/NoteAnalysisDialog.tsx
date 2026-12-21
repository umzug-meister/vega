import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  List,
  ListItem,
  ListItemText,
  Stack,
  Typography,
} from "@mui/material";
import type { NoteAnalysisResult } from "@vega/domain";
import type { NoteAnalysisSelection } from "./note-analysis-apply.js";

interface NoteAnalysisDialogProps {
  open: boolean;
  result: NoteAnalysisResult;
  onClose: () => void;
  onApply: (selection: NoteAnalysisSelection) => void;
}

function cubicMeters(value: number): string {
  return `${value.toFixed(2).replace(".", ",")} m³`;
}

function addressText(address: NonNullable<NoteAnalysisResult["secondaryFrom"]>): string {
  return [address.street, [address.postalCode, address.city].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
}

export function NoteAnalysisDialog({ open, result, onClose, onApply }: NoteAnalysisDialogProps) {
  const [selection, setSelection] = useState<NoteAnalysisSelection>({
    addresses: true,
    furniture: true,
    services: true,
    note: true,
  });

  const toggle = (key: keyof NoteAnalysisSelection) => {
    setSelection((current) => ({ ...current, [key]: !current[key] }));
  };

  const hasAddresses = Boolean(result.secondaryFrom || result.secondaryTo);
  const hasFurniture = result.furniture.items.length > 0 || (result.furniture.boxes ?? 0) > 0 || (result.furniture.wardrobeBoxes ?? 0) > 0;
  const serviceFlags: string[] = [];
  if (result.services.demontage) serviceFlags.push("Abbau (Demontage)");
  if (result.services.montage) serviceFlags.push("Aufbau (Montage)");
  if (result.services.packservice) serviceFlags.push("Einpackservice");
  if (result.services.wardrobeWidth) serviceFlags.push(`Schränke ${result.services.wardrobeWidth} m`);
  if (result.services.bedNumber) serviceFlags.push(`Betten ${result.services.bedNumber}`);
  if (result.services.kitchenWidth) serviceFlags.push(`Küche ${result.services.kitchenWidth} m`);
  const extras = result.services.extras?.services ?? [];
  const hasServices = serviceFlags.length > 0 || extras.length > 0;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Notiz-Analyse übernehmen</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {result.summaryNote && (
            <Alert severity="info">{result.summaryNote}</Alert>
          )}
          {hasAddresses && (
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={selection.addresses}
                    onChange={() => toggle("addresses")}
                  />
                }
                label="Weitere Be-/Entladestellen"
              />
              <List dense disablePadding sx={{ pl: 4 }}>
                {result.secondaryFrom && (
                  <ListItem disableGutters>
                    <ListItemText
                      primary={`Beladestelle: ${addressText(result.secondaryFrom)}`}
                    />
                  </ListItem>
                )}
                {result.secondaryTo && (
                  <ListItem disableGutters>
                    <ListItemText
                      primary={`Entladestelle: ${addressText(result.secondaryTo)}`}
                    />
                  </ListItem>
                )}
              </List>
            </Box>
          )}
          {hasFurniture && (
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={selection.furniture}
                    onChange={() => toggle("furniture")}
                  />
                }
                label={`Möbel (${cubicMeters(result.furniture.volume)})`}
              />
              <List dense disablePadding sx={{ pl: 4 }}>
                {result.furniture.items.map((item) => (
                  <ListItem key={`${item.catalogId ?? item.name}-${item.quantity}`} disableGutters>
                    <ListItemText primary={`${item.name} ×${item.quantity}`} />
                  </ListItem>
                ))}
                {(result.furniture.boxes ?? 0) > 0 && (
                  <ListItem disableGutters>
                    <ListItemText primary={`Kartons: ${result.furniture.boxes}`} />
                  </ListItem>
                )}
                {(result.furniture.wardrobeBoxes ?? 0) > 0 && (
                  <ListItem disableGutters>
                    <ListItemText primary={`Kleiderboxen: ${result.furniture.wardrobeBoxes}`} />
                  </ListItem>
                )}
                {result.furniture.unmatched.map((item) => (
                  <ListItem key={item.name} disableGutters>
                    <ListItemText
                      secondary={`${item.name} ×${item.quantity} (nicht im Katalog, bleibt in der Notiz)`}
                    />
                  </ListItem>
                ))}
              </List>
            </Box>
          )}
          {hasServices && (
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={selection.services}
                    onChange={() => toggle("services")}
                  />
                }
                label="Leistungen"
              />
              <List dense disablePadding sx={{ pl: 4 }}>
                {serviceFlags.map((flag) => (
                  <ListItem key={flag} disableGutters>
                    <ListItemText primary={flag} />
                  </ListItem>
                ))}
                {extras.map((service) => (
                  <ListItem key={`${service.kind}-${service.catalogId ?? service.name}`} disableGutters>
                    <ListItemText primary={`${service.name} ×${service.quantity}`} />
                  </ListItem>
                ))}
              </List>
            </Box>
          )}
          <Box>
            <FormControlLabel
              control={
                <Checkbox
                  checked={selection.note}
                  onChange={() => toggle("note")}
                />
              }
              label="Notiz kürzen (Erkanntes entfernen)"
            />
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ pl: 4, whiteSpace: "pre-wrap" }}
            >
              {result.shortenedNote.trim() || "(Notiz wird geleert)"}
            </Typography>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Abbrechen</Button>
        <Button
          variant="contained"
          onClick={() => onApply(selection)}
          disabled={!(selection.addresses || selection.furniture || selection.services || selection.note)}
        >
          Übernehmen
        </Button>
      </DialogActions>
    </Dialog>
  );
}
