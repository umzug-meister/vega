import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, TextField } from "@mui/material";
import type { AdminOrderDetail } from "@vega/domain";
import { apiRequest } from "../api/api-request.js";

interface FilenameRequest {
  orderNumber: number;
  revision: number;
  filename: string;
  previousFilename: string | null;
  error: string;
}

function withoutExtension(filename: string) {
  return filename.replace(/\.pdf$/iu, "");
}

export function useOrderPdfFilename(
  scope?: string | number,
  onFilenameChange?: (orderNumber: number, filename: string) => void,
) {
  const titleId = useId();
  const [requests, setRequests] = useState<FilenameRequest[]>([]);
  const [busy, setBusy] = useState(false);
  const resolve = useRef<((confirmed: boolean) => void) | null>(null);
  const lock = useRef(false);
  const lifetime = useRef(new AbortController());

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    setRequests([]);
    return () => {
      controller.abort();
      resolve.current?.(false);
      resolve.current = null;
    };
  }, [scope]);

  function finish(confirmed: boolean) {
    resolve.current?.(confirmed);
    resolve.current = null;
    setRequests([]);
  }

  const requestPdfFilenames = useCallback(async (orderNumbers: number[], edit: boolean) => {
    if (lock.current) return false;
    lock.current = true;
    const { signal } = lifetime.current;
    try {
      const orders = await Promise.all(orderNumbers.map((orderNumber) =>
        apiRequest<AdminOrderDetail>(`/api/admin/orders/${orderNumber}`, "GET", undefined, { signal })));
      if (signal.aborted) return false;
      orders.forEach((order, index) => {
        if (order.pdfFilename) onFilenameChange?.(orderNumbers[index]!, order.pdfFilename);
      });
      if (!edit && orders.every((order) => order.pdfFilename)) return true;
      setRequests(orders.map((order, index) => ({
        orderNumber: orderNumbers[index]!,
        revision: order.revision,
        filename: withoutExtension(order.pdfFilename ?? order.defaultPdfFilename),
        previousFilename: order.pdfFilename ?? null,
        error: "",
      })));
      const { promise, resolve: settle } = Promise.withResolvers<boolean>();
      resolve.current = settle;
      return await promise;
    } catch (reason) {
      if (signal.aborted) return false;
      throw reason;
    } finally {
      lock.current = false;
    }
  }, [onFilenameChange]);

  function ensurePdfFilename(...orderNumbers: number[]) {
    return requestPdfFilenames(orderNumbers, false);
  }

  function editPdfFilename(orderNumber: number) {
    return requestPdfFilenames([orderNumber], true);
  }

  function updateRequest(orderNumber: number, changes: Partial<FilenameRequest>) {
    setRequests((current) => current.map((request) =>
      request.orderNumber === orderNumber ? { ...request, ...changes } : request));
  }

  const complete = requests.length > 0 && requests.every((request) => request.filename.trim());

  async function confirm() {
    if (!complete || busy) return;
    setBusy(true);
    const { signal } = lifetime.current;
    let failed = false;
    try {
      for (const request of requests) {
        const { orderNumber, filename, previousFilename, revision } = request;
        if (previousFilename && withoutExtension(previousFilename) === filename) continue;
        try {
          const saved = await apiRequest<{ pdfFilename: string }>(`/api/admin/orders/${orderNumber}/pdf-filename`, "PUT", {
            filename,
            revision,
            ...(previousFilename ? { previousFilename } : {}),
          }, { signal });
          if (signal.aborted) return;
          onFilenameChange?.(orderNumber, saved.pdfFilename);
          // Keep saved names so that a retry only repeats the failed ones.
          updateRequest(orderNumber, {
            filename: withoutExtension(saved.pdfFilename),
            previousFilename: saved.pdfFilename,
            error: "",
          });
        } catch (reason) {
          if (signal.aborted) return;
          failed = true;
          updateRequest(orderNumber, {
            error: reason instanceof Error && !(reason instanceof TypeError)
              ? reason.message
              : "Der Dateiname konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.",
          });
        }
      }
      if (!failed) finish(true);
    } finally {
      setBusy(false);
    }
  }

  const multiple = requests.length > 1;
  const filenameDialog = (
    <Dialog
      open={requests.length > 0}
      onClose={() => { if (!busy) finish(false); }}
      maxWidth="xs"
      fullWidth
      aria-labelledby={titleId}
    >
      <DialogTitle id={titleId}>{multiple ? "Angebotsdateien benennen" : "Angebotsdatei benennen"}</DialogTitle>
      <DialogContent>
        {requests.map((request, index) => (
          <TextField
            key={request.orderNumber}
            autoFocus={index === 0}
            fullWidth
            label={multiple ? `Dateiname Angebot ${request.orderNumber}` : "Dateiname"}
            value={request.filename}
            disabled={busy}
            error={Boolean(request.error)}
            helperText={request.error || (index === requests.length - 1
              ? `${multiple ? "Die Namen werden an den Aufträgen" : "Dieser Name wird am Auftrag"} gespeichert. Die Endung .pdf wird automatisch ergänzt.`
              : undefined)}
            onChange={(event) => updateRequest(request.orderNumber, { filename: event.target.value, error: "" })}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void confirm();
              }
            }}
            slotProps={{
              htmlInput: { maxLength: 255 },
              input: {
                endAdornment: <InputAdornment position="end">.pdf</InputAdornment>,
              },
            }}
          />
        ))}
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => finish(false)}>Abbrechen</Button>
        <Button variant="contained" disabled={busy || !complete} onClick={() => void confirm()}>OK</Button>
      </DialogActions>
    </Dialog>
  );
  return { ensurePdfFilename, editPdfFilename, filenameDialog };
}
