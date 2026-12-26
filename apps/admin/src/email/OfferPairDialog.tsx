import { useEffect, useState } from "react";
import {
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Typography,
} from "@mui/material";
import type { AdminOrderFamilyMember } from "@vega/domain";
import { apiRequest } from "../api/api-request.js";
import { AdminAlert as Alert } from "../components/AdminNotifications.js";

const currency = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});

interface OfferPairDialogProps {
  /** Order the action was started from; preselected. */
  orderNumber: number;
  busy: boolean;
  onClose: () => void;
  onSelect: (first: number, second: number) => void;
}

/** Selects the two offers of one order family that go into a single mail. */
export function OfferPairDialog({
  orderNumber,
  busy,
  onClose,
  onSelect,
}: OfferPairDialogProps) {
  const [offers, setOffers] = useState<AdminOrderFamilyMember[]>();
  const [selected, setSelected] = useState<number[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ items: AdminOrderFamilyMember[] }>(
      `/api/admin/orders/${orderNumber}/family`,
      "GET",
      undefined,
      { signal: controller.signal },
    )
      .then(({ items }) => {
        const available = items.filter((item) => !item.archived);
        setOffers(available);
        setSelected(
          available
            .filter(
              (item) =>
                available.length === 2 || item.orderNumber === orderNumber,
            )
            .map((item) => item.orderNumber),
        );
        if (available.length < 2)
          setError(
            "In dieser Auftragsfamilie gibt es keinen weiteren, nicht archivierten Auftrag.",
          );
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error && !(reason instanceof TypeError)
              ? reason.message
              : "Der Server ist derzeit nicht erreichbar. Bitte versuchen Sie es erneut.",
          );
      });
    return () => controller.abort();
  }, [orderNumber]);

  function toggle(number: number, checked: boolean) {
    setSelected((current) =>
      checked
        ? [...current, number].sort((left, right) => left - right)
        : current.filter((item) => item !== number),
    );
  }

  const [first, second] = selected;
  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      maxWidth="sm"
      fullWidth
      aria-labelledby="offer-pair-dialog-title"
    >
      <DialogTitle id="offer-pair-dialog-title">
        Welche Angebote versenden?
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1}>
          {error && (
            <Alert severity="error" role="alert">
              {error}
            </Alert>
          )}
          {!offers && !error && (
            <Stack sx={{ py: 4, alignItems: "center" }}>
              <CircularProgress aria-label="Angebote werden geladen" />
            </Stack>
          )}
          {offers && offers.length > 0 && (
            <>
              <Typography
                id="offer-pair-hint"
                variant="body2"
                color="text.secondary"
              >
                Bitte genau zwei Angebote auswählen ({selected.length} von 2).
                Die kleinere Nummer steht in der E-Mail als 1. Option.
              </Typography>
              <Stack
                role="group"
                aria-labelledby="offer-pair-dialog-title"
                aria-describedby="offer-pair-hint"
              >
                {offers.map((offer) => {
                  const checked = selected.includes(offer.orderNumber);
                  return (
                    <FormControlLabel
                      key={offer.orderNumber}
                      disabled={busy || (!checked && selected.length >= 2)}
                      control={
                        <Checkbox
                          checked={checked}
                          onChange={(event) =>
                            toggle(offer.orderNumber, event.target.checked)
                          }
                        />
                      }
                      label={<OfferSummary offer={offer} />}
                      slotProps={{ typography: { sx: { flex: 1, minWidth: 0 } } }}
                      sx={{
                        mx: 0,
                        py: 1,
                        borderBottom: 1,
                        borderColor: "divider",
                        "&:last-child": { borderBottom: 0 },
                      }}
                    />
                  );
                })}
              </Stack>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Abbrechen
        </Button>
        <Button
          variant="contained"
          disabled={busy || first === undefined || second === undefined}
          onClick={() => {
            if (first !== undefined && second !== undefined)
              onSelect(first, second);
          }}
        >
          Weiter
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function OfferSummary({ offer }: { offer: AdminOrderFamilyMember }) {
  return (
    <Box
      component="span"
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 2,
        rowGap: 0.5,
      }}
    >
      <Box component="span" sx={{ flex: "1 1 220px" }}>
        <Box component="span" sx={{ display: "block", fontWeight: 600 }}>
          {offer.orderNumber} ({offer.isOrigin ? "Ursprung" : "Kopie"})
        </Box>
        <Typography component="span" variant="body2">
          {offer.trucks ?? "-"} LKW · {offer.workers ?? "-"} Helfer ·{" "}
          {currency.format(offer.grossTotal)}
        </Typography>
      </Box>
      {offer.offerSentAt ? (
        <Chip
          component="span"
          size="small"
          color="success"
          variant="outlined"
          label={`Versendet am ${new Date(offer.offerSentAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}`}
        />
      ) : (
        <Typography component="span" variant="body2" color="text.secondary">
          Noch nicht versendet
        </Typography>
      )}
    </Box>
  );
}
