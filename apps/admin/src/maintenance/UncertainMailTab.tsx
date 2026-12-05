import { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import { CheckOutlined, RefreshOutlined } from "@mui/icons-material";
import type {
  MailReconciliationResultDto,
  UncertainMailListDto,
} from "@vega/domain";
import { apiRequest } from "../api/api-request.js";
import { AdminCard } from "../components/AdminCard.js";
import { AdminAlert, useAdminNotification } from "../components/AdminNotifications.js";

function formatTimestamp(value: string | null) {
  return value ? new Date(value).toLocaleString("de-DE") : "–";
}

export function UncertainMailTab() {
  const [list, setList] = useState<UncertainMailListDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const notify = useAdminNotification();

  async function load() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<UncertainMailListDto>(
        "/api/admin/maintenance/mail/uncertain",
        "GET",
        undefined,
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) setList(data);
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(
          reason instanceof Error
            ? reason.message
            : "Der E-Mail-Versandstatus konnte nicht geladen werden.",
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, []);

  async function markSent(id: string) {
    if (submittingId) return;
    setSubmittingId(id);
    setError("");
    try {
      await apiRequest<MailReconciliationResultDto>(
        `/api/admin/maintenance/mail/uncertain/${encodeURIComponent(id)}/confirm-sent`,
        "POST",
        {},
      );
      notify("success", "E-Mail als versendet markiert und protokolliert.");
      await load();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Die E-Mail konnte nicht als versendet markiert werden.",
      );
    } finally {
      setSubmittingId(null);
    }
  }

  const pending = list?.items.filter((item) => item.status !== "REJECTED") ?? [];
  const rejected = list?.items.filter((item) => item.status === "REJECTED") ?? [];

  return (
    <AdminCard>
      <Stack spacing={2}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          sx={{ justifyContent: "space-between", alignItems: { sm: "flex-start" } }}
        >
          <Box>
            <Typography variant="h3" component="h2" sx={{ mb: 0.5 }}>
              E-Mail-Versandstatus
            </Typography>
            <Typography color="text.secondary" sx={{ maxWidth: "75ch" }}>
              Überblick über unklare, laufende und dauerhaft abgelehnte E-Mails.
              Unklare E-Mails werden nie automatisch erneut gesendet. Mit einem
              Klick auf <strong>Versendet</strong> bestätigen Sie selbst, dass
              die E-Mail tatsächlich beim Kunden angekommen ist.
            </Typography>
          </Box>
          <Button
            variant="outlined"
            startIcon={<RefreshOutlined />}
            onClick={() => void load()}
            disabled={loading}
          >
            Neu laden
          </Button>
        </Stack>

        {list && (
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
            <Chip
              size="small"
              color={list.unknownCount > 0 ? "warning" : "success"}
              label={`UNKNOWN: ${list.unknownCount}`}
            />
            <Chip
              size="small"
              variant="outlined"
              label={`SENDING: ${list.sendingCount}`}
            />
            <Chip
              size="small"
              color={list.rejectedCount > 0 ? "error" : "default"}
              variant={list.rejectedCount > 0 ? "filled" : "outlined"}
              label={`REJECTED: ${list.rejectedCount}`}
            />
          </Stack>
        )}

        {error && <AdminAlert severity="error">{error}</AdminAlert>}

        {loading && (
          <Box role="status" aria-label="E-Mail-Versandstatus wird geladen">
            <CircularProgress size={24} />
          </Box>
        )}

        {!loading && list && pending.length === 0 && (
          <Typography color="text.secondary">
            Keine unklaren oder laufenden E-Mails vorhanden.
          </Typography>
        )}

        {!loading && pending.length > 0 && (
          <TableContainer>
            <Table size="small" aria-label="Unklare und laufende E-Mails">
              <TableHead>
                <TableRow>
                  <TableCell>Zeitpunkt</TableCell>
                  <TableCell>Art</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Versuche</TableCell>
                  <TableCell>Fehlercode</TableCell>
                  <TableCell>Auftrag</TableCell>
                  <TableCell>Aktion</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {pending.map((mail) => (
                  <TableRow key={mail.id}>
                    <TableCell>{formatTimestamp(mail.createdAt)}</TableCell>
                    <TableCell>{mail.kind}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        variant="outlined"
                        color={mail.status === "UNKNOWN" ? "warning" : "info"}
                        label={
                          mail.status === "UNKNOWN" ? "Unklar" : "In Zustellung"
                        }
                      />
                    </TableCell>
                    <TableCell>{mail.attempts}</TableCell>
                    <TableCell
                      sx={{ overflowWrap: "anywhere", maxWidth: 220 }}
                    >
                      {mail.lastErrorCode ?? "–"}
                    </TableCell>
                    <TableCell>{mail.orderNumber ?? "–"}</TableCell>
                    <TableCell>
                      <Tooltip
                        title={
                          mail.status === "UNKNOWN"
                            ? "Nur klicken, wenn die E-Mail tatsächlich versendet wurde."
                            : "Laufende Zustellung; nach 90 Sekunden wird daraus UNKNOWN"
                        }
                      >
                        <span>
                          <Button
                            size="small"
                            variant="contained"
                            color="success"
                            startIcon={<CheckOutlined />}
                            onClick={() => void markSent(mail.id)}
                            disabled={
                              mail.status !== "UNKNOWN" ||
                              submittingId !== null
                            }
                          >
                            {submittingId === mail.id
                              ? "Wird gespeichert …"
                              : "Versendet"}
                          </Button>
                        </span>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        <Typography variant="h4" component="h3" sx={{ pt: 1 }}>
          Dauerhaft abgelehnte E-Mails (REJECTED)
        </Typography>
        <Typography color="text.secondary" sx={{ maxWidth: "75ch" }}>
          Diese E-Mails wurden vom Anbieter endgültig abgelehnt und werden nicht
          automatisch erneut gesendet. Für einen erneuten Versand ist ein neuer
          Entwurf nötig.
        </Typography>

        {!loading && list && rejected.length === 0 && (
          <Typography color="text.secondary">
            Keine dauerhaft abgelehnten E-Mails vorhanden.
          </Typography>
        )}

        {!loading && rejected.length > 0 && (
          <TableContainer>
            <Table size="small" aria-label="Dauerhaft abgelehnte E-Mails">
              <TableHead>
                <TableRow>
                  <TableCell>Zeitpunkt</TableCell>
                  <TableCell>Art</TableCell>
                  <TableCell>Betreff</TableCell>
                  <TableCell>Empfänger</TableCell>
                  <TableCell>Akteur</TableCell>
                  <TableCell>Versuche</TableCell>
                  <TableCell>Fehlercode</TableCell>
                  <TableCell>Auftrag</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rejected.map((mail) => (
                  <TableRow key={mail.id}>
                    <TableCell>{formatTimestamp(mail.createdAt)}</TableCell>
                    <TableCell>{mail.kind}</TableCell>
                    <TableCell sx={{ overflowWrap: "anywhere", maxWidth: 240 }}>
                      {mail.subject ?? "–"}
                    </TableCell>
                    <TableCell sx={{ overflowWrap: "anywhere", minWidth: 220 }}>
                      {mail.recipients &&
                      (mail.recipients.to.length > 0 ||
                        mail.recipients.cc.length > 0) ? (
                        <>
                          {mail.recipients.to.length > 0 && (
                            <Typography variant="body2">
                              An: {mail.recipients.to.join(", ")}
                            </Typography>
                          )}
                          {mail.recipients.cc.length > 0 && (
                            <Typography variant="body2">
                              CC: {mail.recipients.cc.join(", ")}
                            </Typography>
                          )}
                        </>
                      ) : (
                        "–"
                      )}
                    </TableCell>
                    <TableCell sx={{ overflowWrap: "anywhere", maxWidth: 180 }}>
                      {mail.actorName ?? "–"}
                    </TableCell>
                    <TableCell>{mail.attempts}</TableCell>
                    <TableCell
                      sx={{ overflowWrap: "anywhere", maxWidth: 220 }}
                    >
                      {mail.lastErrorCode ?? "–"}
                    </TableCell>
                    <TableCell>{mail.orderNumber ?? "–"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Stack>
    </AdminCard>
  );
}
