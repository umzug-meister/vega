import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { AutoAwesomeOutlined } from "@mui/icons-material";
import type { NoteAnalysisResult } from "@vega/domain";
import { apiRequest } from "../api/api-request.js";
import { AdminCard } from "../components/AdminCard.js";
import { CustomerFields } from "./CustomerFields.js";
import { NoteAnalysisDialog } from "./NoteAnalysisDialog.js";
import {
  applyNoteAnalysis,
  type NoteAnalysisSelection,
} from "./note-analysis-apply.js";
import type { OrderFormValue } from "./order-form-types.js";

interface CustomerTabProps {
  value: OrderFormValue;
  update: (patch: Partial<OrderFormValue>) => void;
}

export function CustomerTab({ value, update }: CustomerTabProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [result, setResult] = useState<NoteAnalysisResult | null>(null);
  const note = value.note ?? "";

  async function analyze() {
    if (analyzing || !note.trim()) return;
    setAnalyzing(true);
    setAnalysisError("");
    try {
      const context = {
        from: value.from,
        to: value.to,
        secondaryFrom: value.details.secondaryFrom,
        secondaryTo: value.details.secondaryTo,
        furniture: value.details.furniture.items.map((item) => ({
          name: item.name,
          quantity: item.quantity,
        })),
        boxes: value.details.furniture.boxes,
        wardrobeBoxes: value.details.furniture.wardrobeBoxes,
        demontage: value.from.demontage,
        montage: value.to?.montage,
        packservice: value.from.packservice,
        wardrobeWidth: value.from.wardrobeWidth,
        bedNumber: value.from.bedNumber,
        kitchenWidth: value.from.kitchenWidth,
        services: value.details.extras.services.map((service) => ({
          kind: service.kind,
          name: service.name,
          quantity: service.quantity,
        })),
      };
      const analysis = await apiRequest<NoteAnalysisResult>(
        "/api/admin/note-analysis/analyze",
        "POST",
        { note, context },
      );
      setResult(analysis);
    } catch (reason) {
      setAnalysisError(
        reason instanceof Error
          ? reason.message
          : "Die Analyse ist fehlgeschlagen.",
      );
    } finally {
      setAnalyzing(false);
    }
  }

  function apply(selection: NoteAnalysisSelection) {
    if (!result) return;
    update(applyNoteAnalysis(value, result, selection));
    setResult(null);
  }

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "minmax(0, 1fr)",
          md: "repeat(2, minmax(0, 1fr))",
        },
        columnGap: 2,
        rowGap: 4,
      }}
    >
      <AdminCard variant="outlined" sx={{ minWidth: 0 }}>
        <CustomerFields
          value={value.customer}
          onChange={(customer) =>
            update({ customer: { ...value.customer, ...customer } })
          }
        />
      </AdminCard>
      <AdminCard variant="outlined" sx={{ minWidth: 0 }}>
        <Stack spacing={3}>
          <Stack spacing={1.5}>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
              }}
            >
              <Typography component="h2" variant="h6">
                Notiz
              </Typography>
              <Button
                size="small"
                startIcon={
                  analyzing ? (
                    <CircularProgress size={16} color="inherit" />
                  ) : (
                    <AutoAwesomeOutlined />
                  )
                }
                disabled={analyzing || !note.trim()}
                onClick={() => void analyze()}
              >
                Analysieren
              </Button>
            </Box>
            {analysisError && <Alert severity="error">{analysisError}</Alert>}
            <TextField
              multiline
              minRows={7}
              value={note}
              onChange={(event) => update({ note: event.target.value })}
              slotProps={{ htmlInput: { maxLength: 5000 } }}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={value.costsAssumption ?? false}
                  onChange={(event) =>
                    update({ costsAssumption: event.target.checked })
                  }
                />
              }
              label="Kostenübernahme durch Arbeitsamt"
            />
            {value.costsAssumption && (
              <Alert severity="info">
                Für die Kostenübernahme wird meist ein Festpreisangebot
                benötigt.
              </Alert>
            )}
            {value.visitWanted && (
              <Alert severity="info">
                Der Kunde möchte wegen eines kostenlosen Besichtigungstermins
                kontaktiert werden.
              </Alert>
            )}
          </Stack>
          <Stack spacing={1.5}>
            <Typography component="h2" variant="h6">
              Auftrag
            </Typography>
            <TextField
              select
              label="Quelle"
              value={value.orderSource ?? "individuelle"}
              onChange={(event) =>
                update({
                  orderSource: event.target.value as NonNullable<
                    OrderFormValue["orderSource"]
                  >,
                })
              }
            >
              <MenuItem value="individuelle">individuelle</MenuItem>
              <MenuItem value="gemini">gemini</MenuItem>
              <MenuItem value="check24">CHECK24</MenuItem>
              <MenuItem value="umzugruckzuck.de">umzugruckzuck.de</MenuItem>
              <MenuItem value="schnell">schnell</MenuItem>
            </TextField>
          </Stack>
        </Stack>
      </AdminCard>
      {result && (
        <NoteAnalysisDialog
          open
          result={result}
          onClose={() => setResult(null)}
          onApply={apply}
        />
      )}
    </Box>
  );
}
