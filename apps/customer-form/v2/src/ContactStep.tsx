import { Grid } from "@mui/material";
import { Column, DateField, Field, Section, SwitchField } from "./components.js";
import { SelectField } from "./SelectField.js";
import { EMAIL_PATTERN, type FormDraft } from "./form-model.js";
import type { StepProps } from "./MovingSteps.js";

export function ContactFields({ draft, setDraft, errors }: Pick<StepProps, "draft" | "setDraft"> & { errors?: { name?: boolean; email?: boolean; phone?: boolean } }) {
  const customer = (patch: Partial<FormDraft["customer"]>) =>
    setDraft((current) => ({ ...current, customer: { ...current.customer, ...patch } }));
  return (
      <Column>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <SelectField required={false} label="Anrede" value={draft.customer.salutation || "-"} options={["-", "Frau", "Herr"]}
              onChange={(value) => customer({ salutation: value === "Frau" || value === "Herr" ? value : "" })} />
          </Grid>
        </Grid>
        <Grid container spacing={2}>
          {(["firstName", "lastName", "email", "phone"] as const).map((key, index) => (
              <Grid key={key} size={{ xs: 12, sm: 6 }}>
                <Field
                  required
                  error={key === "email" ? errors?.email : key === "phone" ? errors?.phone : errors?.name}
                  label={["Vorname", "Nachname", "E-Mail", "Telefon"][index]}
                  value={draft.customer[key]}
                  type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
                  autoComplete={{ firstName: "given-name", lastName: "family-name", email: "email", phone: "tel" }[key]}
                  {...(key === "email" ? { slotProps: { htmlInput: {
                    maxLength: 254, pattern: EMAIL_PATTERN, title: "Bitte geben Sie eine gültige E-Mail-Adresse ein.",
                  } } } : {})}
                  onChange={(event) => customer({ [key]: event.target.value })}
                />
              </Grid>
          ))}
        </Grid>
      </Column>
  );
}

export function Contact({ draft, setDraft }: StepProps) {
  const update = (patch: Partial<FormDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  return (
    <Section title="Kontakt" hideTitle>
      <ContactFields draft={draft} setDraft={setDraft} />
      <SwitchField label="Kostenübernahme durch Arbeitsamt, ARGE etc?" value={draft.costsAssumption} onChange={(costsAssumption) => update({ costsAssumption })} />
      <MovingDateFields draft={draft} setDraft={setDraft} />
    </Section>
  );
}

export function MovingDateFields({ draft, setDraft, alignFixedDate = "center", compact = false, today, error = false }: Pick<StepProps, "draft" | "setDraft"> & { alignFixedDate?: "center" | "start"; compact?: boolean; today?: string; error?: boolean }) {
  const update = (patch: Partial<FormDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  return (
    <>
      <SwitchField compact={compact} label="Steht der Umzugstermin fest?" value={draft.dateFixed} onChange={(dateFixed) => update({ dateFixed })} />
      <Grid container spacing={2} sx={{ justifyContent: draft.dateFixed ? alignFixedDate : "start" }}>
        {draft.dateFixed ? (
          <Grid size={{ xs: 12, sm: 6 }}>
            <DateField error={error} label="Umzugstermin" value={draft.movingDate} {...(today ? { today } : {})} onChange={(movingDate) => update({ movingDate })} />
          </Grid>
        ) : (
          <>
            <Grid size={{ xs: 12, sm: 6 }}>
              <DateField error={error} label="frühester Umzugstermin" value={draft.dateFrom} {...(today ? { today } : {})} onChange={(dateFrom) => update({ dateFrom })} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <DateField error={error} label="spätester Umzugstermin" value={draft.dateTo} min={draft.dateFrom} {...(today ? { today } : {})} onChange={(dateTo) => update({ dateTo })} />
            </Grid>
          </>
        )}
      </Grid>
    </>
  );
}
