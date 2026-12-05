import { useEffect, useState } from "react";
import { Box, Button, Chip, CircularProgress, Link, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from "@mui/material";
import { apiRequest } from "../api/api-request.js";
import { AdminCard } from "../components/AdminCard.js";
import { AdminAlert, useAdminNotification } from "../components/AdminNotifications.js";

interface CustomerFormVersion {
  version: string;
  active: boolean;
  available: boolean;
  url: string;
}

export function CustomerFormsTab() {
  const [versions, setVersions] = useState<CustomerFormVersion[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const notify = useAdminNotification();

  async function load(signal?: AbortSignal) {
    try {
      const result = await apiRequest<CustomerFormVersion[]>("/api/admin/maintenance/customer-forms", "GET", undefined, signal ? { signal } : undefined);
      if (!signal?.aborted) { setVersions(result); setError(""); }
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : "Formularversionen konnten nicht geladen werden.");
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  async function activate(version: string) {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/admin/maintenance/customer-forms/${version}/activate`, "POST", {});
      notify("success", `${version} wurde aktiviert.`);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Formularversion konnte nicht aktiviert werden.");
    } finally {
      setBusy(false);
    }
  }

  return <AdminCard>
    <Stack spacing={2}>
      {error && <AdminAlert severity="error">{error}</AdminAlert>}
      {!versions && !error && <Box role="status" aria-label="Formularversionen werden geladen"><CircularProgress size={24} /></Box>}
      {error && <Button onClick={() => void load()} sx={{ alignSelf: "flex-start" }}>Erneut laden</Button>}
      {versions && <TableContainer role="region" aria-label="Formularversionen" tabIndex={0}>
        <Table size="small" aria-label="Formularversionen">
          <TableHead><TableRow><TableCell>Version</TableCell><TableCell>Status</TableCell><TableCell>Link</TableCell><TableCell>Aktion</TableCell></TableRow></TableHead>
          <TableBody>{versions.map((item) => <TableRow key={item.version} sx={{ "&:last-child td": { borderBottom: "1px solid", borderColor: "divider" } }}>
            <TableCell component="th" scope="row">{item.version}</TableCell>
            <TableCell><Chip size="small" label={!item.available ? item.active ? "Aktiv – nicht verfügbar" : "Nicht verfügbar" : item.active ? "Aktiv" : "Inaktiv"} color={!item.available ? "error" : item.active ? "success" : "default"} /></TableCell>
            <TableCell>{item.available ? <Link href={item.url} target="_blank" rel="noopener noreferrer">{item.url}</Link> : "Nicht verfügbar"}</TableCell>
            <TableCell>{!item.active && item.available && <Button disabled={busy} onClick={() => void activate(item.version)}>Aktivieren</Button>}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </TableContainer>}
    </Stack>
  </AdminCard>;
}
