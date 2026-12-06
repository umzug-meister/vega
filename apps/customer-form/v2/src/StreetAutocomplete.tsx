import { useEffect, useRef, useState } from "react";
import { Alert, Autocomplete, Grid } from "@mui/material";
import type { OrderAddressInput } from "@vega/domain";
import { request } from "./api.js";
import { Field } from "./components.js";

export function StreetAutocomplete({
  street,
  autocomplete,
  autoComplete = "street-address",
  maxLength,
  error = false,
  onInput,
  onSelect,
}: {
  street: string;
  autocomplete: boolean;
  autoComplete?: string;
  maxLength?: number;
  error?: boolean;
  onInput: (street: string) => void;
  onSelect: (address: Pick<OrderAddressInput, "street" | "postalCode" | "city">) => void;
}) {
  const [options, setOptions] = useState<Array<{ id: string; label: string }>>(
    [],
  );
  const [query, setQuery] = useState("");
  const [placesError, setPlacesError] = useState("");
  const session = useRef(crypto.randomUUID());
  const selection = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!autocomplete || query.length < 3) {
      setOptions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void request<Array<{ id: string; label: string }>>(
        "/api/customer-form/places/autocomplete",
        { input: query, sessionToken: session.current, scope: "address" },
        controller.signal,
      )
        .then((result) => {
          setOptions(result);
          setPlacesError("");
        })
        .catch((reason: unknown) => {
          if (!controller.signal.aborted)
            setPlacesError(
              reason instanceof Error
                ? reason.message
                : "Die Adresssuche ist fehlgeschlagen.",
            );
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, autocomplete]);
  useEffect(() => () => selection.current?.abort(), []);
  return (
    <Grid size={12}>
      <Autocomplete
        freeSolo
        disabled={false}
        options={options}
        filterOptions={(items) => items}
        sx={{
          "& .MuiAutocomplete-inputRoot.MuiOutlinedInput-root": {
            paddingTop: 0,
            paddingBottom: 0,
          },
        }}
        getOptionLabel={(item) =>
          typeof item === "string" ? item : item.label
        }
        inputValue={street}
        value={null}
        onInputChange={(_, value, reason) => {
          if (reason === "input" || reason === "clear") {
            selection.current?.abort();
            onInput(value);
            setQuery(value);
          }
        }}
        onChange={(_, value) => {
          if (!value || typeof value === "string") return;
          selection.current?.abort();
          const controller = new AbortController();
          selection.current = controller;
          setQuery("");
          setOptions([]);
          void request<
            Pick<OrderAddressInput, "street" | "postalCode" | "city">
          >(
            "/api/customer-form/places/address",
            { id: value.id, sessionToken: session.current },
            controller.signal,
          )
            .then((result) => {
              if (!controller.signal.aborted) {
                onSelect(result);
                session.current = crypto.randomUUID();
                setPlacesError("");
              }
            })
            .catch((reason: unknown) => {
              if (!controller.signal.aborted)
                setPlacesError(
                  reason instanceof Error
                    ? reason.message
                    : "Die Adresse konnte nicht übernommen werden.",
                );
            });
        }}
        renderInput={(params) => (
          <Field
            {...params}
            required
            error={error}
            label="Straße und Hausnummer"
            size="small"
            slotProps={{
              ...params.slotProps,
              htmlInput: {
                ...params.slotProps.htmlInput,
                autoComplete,
                ...(maxLength === undefined ? {} : { maxLength }),
              },
            }}
          />
        )}
      />
      {placesError && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {placesError} Die manuelle Eingabe ist weiterhin möglich.
        </Alert>
      )}
    </Grid>
  );
}
