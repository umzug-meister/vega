import { Grid } from "@mui/material";
import { filledPlaceAddressParts } from "@vega/domain";
import type { AddressDraft } from "./form-model.js";
import { Field } from "./components.js";
import { StreetAutocomplete } from "./StreetAutocomplete.js";

export function AddressFields({
  address,
  update,
  autocomplete,
}: {
  address: AddressDraft;
  update: (patch: Partial<AddressDraft>) => void;
  autocomplete: boolean;
}) {
  return (
    <Grid container spacing={2}>
      <StreetAutocomplete
        street={address.street}
        autocomplete={autocomplete}
        onInput={(street) => update({ street })}
        onSelect={(result) => update(filledPlaceAddressParts(result))}
      />
      <Grid size={{ xs: 12, sm: 4 }}>
        <Field
          required
          label="PLZ"
          autoComplete="postal-code"
          value={address.postalCode}
          onChange={(event) => update({ postalCode: event.target.value })}
        />
      </Grid>
      <Grid size={{ xs: 12, sm: 8 }}>
        <Field
          required
          label="Ort"
          autoComplete="address-level2"
          value={address.city}
          onChange={(event) => update({ city: event.target.value })}
        />
      </Grid>
    </Grid>
  );
}
