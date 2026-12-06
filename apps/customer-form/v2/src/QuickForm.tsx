import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  berlinCalendarDate,
  filledPlaceAddressParts,
  isValidEmailAddress,
  QUICK_BOX_RANGES,
  QUICK_FURNITURE_AMOUNTS,
  type CreateOrderInput,
  type CustomerFormConfig,
  type QuickInquiryDetails,
} from "@vega/domain";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Divider,
  FormControl,
  FormControlLabel,
  FormLabel,
  Grid,
  Radio,
  RadioGroup,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import EmailOutlined from "@mui/icons-material/EmailOutlined";
import RadioButtonChecked from "@mui/icons-material/RadioButtonChecked";
import RadioButtonUnchecked from "@mui/icons-material/RadioButtonUnchecked";
import WhatsApp from "@mui/icons-material/WhatsApp";
import { ContactFields, MovingDateFields } from "./ContactStep.js";
import { Column, DismantlingFields, Field, quickFollowUpSx, SwitchField, visuallyHiddenSx } from "./components.js";
import { floors, liftTypes, newSpecialItem, specialItemsError, specialText, type FormDraft } from "./form-model.js";
import { SelectField } from "./SelectField.js";
import { SpecialItems } from "./SpecialItems.js";
import { StreetAutocomplete } from "./StreetAutocomplete.js";
import { request } from "./api.js";
import type { StepProps } from "./MovingSteps.js";

const volumeOptions = [
  { label: "Nur einzelne Möbelstücke", description: "Einzelne Gegenstände" },
  { label: "Ein Teil der Einrichtung", description: "Etwa die Hälfte oder weniger" },
  { label: "Der größte Teil der Einrichtung", description: "Die meiste Einrichtung" },
  { label: "Die komplette Einrichtung", description: "Alle Möbel und Sachen" },
];
const choiceGroupSx = {
  width: "100%", display: "grid",
  gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
  "& .MuiToggleButtonGroup-grouped": { m: 0.5, border: 0, borderRadius: "5px !important" },
} as const;
const choiceButtonSx = { textTransform: "none", textAlign: "left", justifyContent: "flex-start", gap: 2 } as const;
const heavyPresetNames = ["Klavier", "Tresor"] as const;
const heavyPresetHints: Record<(typeof heavyPresetNames)[number], string> = { Klavier: "kein E-Klavier", Tresor: "ab 80 kg" };
type HeavyPresets = Record<(typeof heavyPresetNames)[number], boolean>;
type AssemblySelections = { beds: boolean; wardrobes: boolean };
type QuickDraft = {
  contactMethod: "email" | "whatsapp";
  volume: string;
  boxes: string;
  assemblyDetails: string;
  assemblySelections: AssemblySelections;
  heavyPresets: HeavyPresets;
};

function assemblyOptions(draft: FormDraft) {
  if (!draft.from.demontage) return [];
  return [
    { key: "beds" as const, value: draft.from.bedNumber, label: (value: string) => `${value} ${Number(value) === 1 ? "Bett" : "Betten"}` },
    { key: "wardrobes" as const, value: draft.from.wardrobeWidth, label: (value: string) => `Schränke (${value} m Gesamtbreite)` },
  ].filter((option) => option.value && Number.isFinite(Number(option.value)) && Number(option.value) > 0)
    .map((option) => ({ key: option.key, label: option.label(option.value!) }));
}

function assemblyText(draft: FormDraft, quick: QuickDraft) {
  if (!draft.to.montage) return "";
  return [
    ...assemblyOptions(draft).filter((option) => quick.assemblySelections[option.key]).map((option) => option.label),
    quick.assemblyDetails,
  ].filter(Boolean).join("\n");
}

const hasHouseNumber = (street: string) => /.{1,50}\d.{0,5}/u.test(street.trim());
const roomsInRange = (rooms: string | undefined) => {
  const count = Number(rooms);
  return Boolean(rooms) && Number.isFinite(count) && count >= 1 && count <= 100;
};
const quickDateValid = (draft: FormDraft) => {
  const date = draft.dateFixed ? draft.movingDate : draft.dateFrom;
  return Boolean(date) && date >= berlinCalendarDate() &&
    (draft.dateFixed || (Boolean(draft.dateTo) && draft.dateTo >= date));
};

function quickError(draft: FormDraft, quick: QuickDraft, config: CustomerFormConfig): string | null {
  if (!quickDateValid(draft))
    return "Bitte geben Sie einen gültigen heutigen oder zukünftigen Termin oder Zeitraum an.";
  for (const [label, address] of [["Auszug", draft.from], ["Einzug", draft.to]] as const) {
    if (!hasHouseNumber(address.street) || !address.postalCode.trim() || !address.city.trim())
      return `Bitte geben Sie Straße, Hausnummer, PLZ und Ort für den ${label} an.`;
    if (!address.floor) return `Bitte wählen Sie das Stockwerk für den ${label}.`;
    if (!liftTypes.some((type) => type === address.liftType))
      return `Bitte wählen Sie den Aufzug für den ${label}.`;
  }
  if (!roomsInRange(draft.from.roomsNumber))
    return "Bitte geben Sie eine Zimmeranzahl zwischen 1 und 100 ein.";
  if (draft.from.demontage) {
    for (const [value, max] of [[draft.from.kitchenWidth, 1000], [draft.from.bedNumber, 500], [draft.from.wardrobeWidth, 1000]] as const) {
      if (value && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > max))
        return "Bitte geben Sie gültige Angaben zum Möbelabbau ein.";
    }
  }
  if (!QUICK_FURNITURE_AMOUNTS.some((entry) => entry === quick.volume))
    return "Bitte wählen Sie, wie viel Sie mitnehmen.";
  if (!QUICK_BOX_RANGES.some((entry) => entry === quick.boxes))
    return "Bitte wählen Sie die ungefähre Kartonanzahl.";
  if (assemblyText(draft, quick).trim().length > 1000)
    return "Bitte kürzen Sie die Angaben zur Montage auf insgesamt 1000 Zeichen.";
  const heavyItemsError = draft.heavy ? specialItemsError(draft.heavyItems) : null;
  if (heavyItemsError) return heavyItemsError;
  if (!draft.customer.firstName.trim() || !draft.customer.lastName.trim())
    return "Bitte geben Sie Vor- und Nachnamen an.";
  if (quick.contactMethod === "email" && !draft.customer.email.trim())
    return "Bitte geben Sie Ihre E-Mail-Adresse an.";
  if (quick.contactMethod === "whatsapp" && !draft.customer.phone.trim())
    return "Bitte geben Sie Ihre WhatsApp-Nummer an.";
  if (quick.contactMethod === "whatsapp" && !/[0-9]{3}/u.test(draft.customer.phone))
    return "Bitte geben Sie eine gültige Telefonnummer ein.";
  if (quick.contactMethod === "email" && !isValidEmailAddress(draft.customer.email.trim()))
    return "Bitte geben Sie eine gültige E-Mail-Adresse ein.";
  if (!config.privacyUrl || !draft.privacyAccepted)
    return "Bitte bestätigen Sie die Datenschutzerklärung.";
  return null;
}

export function createQuickPayload(draft: FormDraft, quick: QuickDraft): CreateOrderInput {
  const furnitureAmount = QUICK_FURNITURE_AMOUNTS.find((entry) => entry === quick.volume);
  const boxRange = QUICK_BOX_RANGES.find((entry) => entry === quick.boxes);
  const fromLift = liftTypes.find((type) => type === draft.from.liftType);
  const toLift = liftTypes.find((type) => type === draft.to.liftType);
  if (!furnitureAmount || !boxRange || !fromLift || !toLift)
    throw new Error("Bitte vervollständigen Sie die Angaben zur schnellen Anfrage.");
  const quickDetails: QuickInquiryDetails = {
    contactMethod: quick.contactMethod,
    furnitureAmount,
    boxRange,
    fromLift: fromLift !== "kein Aufzug",
    toLift: toLift !== "kein Aufzug",
    assemblyDetails: assemblyText(draft, quick),
  };
  const heavyText = [
    ...heavyPresetNames.filter((name) => quick.heavyPresets[name])
      .map((name) => `1 × ${name}`),
    specialText(draft.heavyItems, true, true),
  ].filter(Boolean).join("\n");
  return {
    customer: {
      ...draft.customer,
      email: quick.contactMethod === "email" ? draft.customer.email : "",
      phone: quick.contactMethod === "whatsapp" ? draft.customer.phone : "",
    },
    from: {
      street: draft.from.street, postalCode: draft.from.postalCode, city: draft.from.city,
      floor: draft.from.floor ?? "", liftType: fromLift, roomsNumber: draft.from.roomsNumber ?? "",
      demontage: Boolean(draft.from.demontage), packservice: Boolean(draft.from.packservice),
      disposalRequested: Boolean(draft.from.disposalRequested),
      disposalDetails: draft.from.disposalRequested ? (draft.from.disposalDetails ?? "") : "",
      ...(draft.from.demontage && draft.from.kitchenWidth ? { kitchenWidth: Number(draft.from.kitchenWidth) } : {}),
      ...(draft.from.demontage && draft.from.bedNumber ? { bedNumber: Number(draft.from.bedNumber) } : {}),
      ...(draft.from.demontage && draft.from.wardrobeWidth ? { wardrobeWidth: Number(draft.from.wardrobeWidth) } : {}),
    },
    to: {
      street: draft.to.street, postalCode: draft.to.postalCode, city: draft.to.city,
      floor: draft.to.floor ?? "", liftType: toLift, montage: Boolean(draft.to.montage),
    },
    movingDate: draft.dateFixed ? draft.movingDate : draft.dateFrom,
    dateFixed: draft.dateFixed,
    ...(!draft.dateFixed ? { dateFrom: draft.dateFrom, dateTo: draft.dateTo } : {}),
    privacyAccepted: draft.privacyAccepted,
    orderSource: "schnell",
    note: draft.note,
    imageClaims: [],
    details: {
      quick: quickDetails,
      showSecondaryFrom: false, showSecondaryTo: false, distanceKm: 0,
      furniture: {
        volume: 0, volumeComplete: false, boxes: 0, wardrobeBoxes: 0,
        ownItems: "", items: [],
        expensive: false, expensiveText: "", bulky: false, bulkyText: "",
        heavy: draft.heavy, heavyText: draft.heavy ? heavyText : "",
      },
      extras: { packingRequested: false, services: [] },
      basis: { workers: 0, trucks: 0, hours: 0, basePrice: 0, extraHourPrice: 0, discountPercent: 0 },
      conditions: [],
    },
  };
}

export function QuickConfirmation({ orderNumber, config }: {
  orderNumber: number;
  config: Pick<CustomerFormConfig, "companyEmail" | "whatsappNumber">;
}) {
  const followUpMessage = `Guten Tag,\n\nzu meiner Anfrage ${orderNumber} möchte ich Ihnen weitere Details senden.\n\n`;
  const emailAddress = config.companyEmail;
  const emailAt = emailAddress?.lastIndexOf("@") ?? -1;
  const emailRecipient = emailAddress && emailAt > 0
    ? `${encodeURIComponent(emailAddress.slice(0, emailAt))}@${encodeURIComponent(emailAddress.slice(emailAt + 1))}`
    : null;
  return (
    <Box sx={{ textAlign: "center" }}>
      <Box role="status">
        <Typography component="h1" variant="h4" sx={{ color: "#034732" }}>Vielen Dank für Ihre Anfrage</Typography>
        <Typography variant="h6" component="p" sx={{ mt: 2 }}>
          Ihre Anfrage bei <strong>Umzug Ruck Zuck</strong> wurde übermittelt.
        </Typography>
        <Typography sx={{ mt: 2 }}>Ihre Anfragenummer:</Typography>
        <Typography component="p" variant="h3" color="primary" sx={{ mt: 1, fontWeight: 700 }}>{orderNumber}</Typography>
      </Box>
      {(emailRecipient || config.whatsappNumber) && (
        <Box component="section" sx={{ mt: 4 }}>
          <Typography>
            Sie können uns gerne weitere Details, zum Beispiel Bilder oder eine Möbelliste, {emailRecipient && config.whatsappNumber ? "per E-Mail oder WhatsApp" : emailRecipient ? "per E-Mail" : "per WhatsApp"} senden.
          </Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mt: 2, justifyContent: "center", alignItems: "center" }}>
            {emailRecipient && (
              <Button component="a" variant="outlined" startIcon={<EmailOutlined />}
                sx={{ "&&": { color: "#034732", borderColor: "#034732" }, "&:hover": { backgroundColor: "rgba(3, 71, 50, 0.04)" } }}
                href={`mailto:${emailRecipient}?subject=${encodeURIComponent(`Anfrage ${orderNumber}`)}&body=${encodeURIComponent(followUpMessage)}`}>
                Per E-Mail senden
              </Button>
            )}
            {config.whatsappNumber && (
              <Button component="a" variant="outlined" startIcon={<WhatsApp />} target="_blank" rel="noopener noreferrer"
                sx={{ "&&": { color: "primary.main", borderColor: "primary.main" } }}
                href={`https://wa.me/${config.whatsappNumber.slice(1)}?text=${encodeURIComponent(followUpMessage)}`}>
                WhatsApp öffnen
              </Button>
            )}
          </Stack>
        </Box>
      )}
    </Box>
  );
}

export function QuickForm({ draft, setDraft, onBack }: Pick<StepProps, "draft" | "setDraft"> & { onBack: () => void }) {
  const [heavyPresets, setHeavyPresets] = useState<HeavyPresets>({ Klavier: false, Tresor: false });
  const [volume, setVolume] = useState("");
  const [boxes, setBoxes] = useState("");
  const [assemblyDetails, setAssemblyDetails] = useState("");
  const [assemblySelections, setAssemblySelections] = useState<AssemblySelections>({ beds: false, wardrobes: false });
  const [contactMethod, setContactMethod] = useState<"email" | "whatsapp">("email");
  const [config, setConfig] = useState<CustomerFormConfig | null>(null);
  const [configError, setConfigError] = useState("");
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [orderNumber, setOrderNumber] = useState<number | null>(null);
  const submitLock = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setConfigError("");
    void request<CustomerFormConfig>("/api/customer-form/config", undefined, controller.signal)
      .then(setConfig)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setConfigError(reason instanceof Error ? reason.message : "Das Formular konnte nicht geladen werden.");
      });
    return () => controller.abort();
  }, [retry]);
  const address = (path: "from" | "to", patch: Partial<typeof draft.from>) =>
    setDraft((current) => ({ ...current, [path]: { ...current[path], ...patch } }));
  const update = (patch: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...patch }));
  const showError = (message: string) => {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  };
  // Nach einem gescheiterten Absenden bleibt ein ungültiges Feld markiert, bis sein Wert gültig ist.
  const invalid = (failed: boolean) => attempted && failed;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!config || submitLock.current) return;
    const quick = { contactMethod, volume, boxes, assemblyDetails, assemblySelections, heavyPresets };
    const message = quickError(draft, quick, config);
    if (message) {
      setAttempted(true);
      return showError(message);
    }
    submitLock.current = true;
    setSubmitting(true);
    setError("");
    try {
      const payload = createQuickPayload(draft, quick);
      const result = await request<{ orderNumber: number }>("/api/public/orders", payload);
      setOrderNumber(result.orderNumber);
      rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (reason) {
      showError(reason instanceof Error ? reason.message : "Die Anfrage konnte nicht gesendet werden. Ihre Eingaben bleiben erhalten.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };
  return (
    <Box ref={rootRef} sx={{ p: 2, m: "auto", maxWidth: 900 }}>
      {orderNumber !== null && config ? (
        <QuickConfirmation orderNumber={orderNumber} config={config} />
      ) : (
      <Box component="form" method="post" aria-label="Schnelle Kostenschätzung" noValidate onSubmit={(event: FormEvent<HTMLFormElement>) => void submit(event)}>
      <Box component="fieldset" disabled={submitting} sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
      <Box component="legend" sx={visuallyHiddenSx}>Schnelle Kostenschätzung</Box>
      <Column gap={6}>
        {configError && <Alert severity="error">{configError} <Button type="button" onClick={() => setRetry((current) => current + 1)}>Erneut versuchen</Button></Alert>}
        {!config && !configError && <CircularProgress aria-label="Formular wird geladen" />}
        <Box component="section" aria-labelledby="quick-when">
          <Column gap={4}>
            <Box>
              <Typography id="quick-when" component="h2" variant="h4" color="primary">Wann?</Typography>
              <Divider sx={{ mt: 1.5 }} />
            </Box>
            <MovingDateFields draft={draft} setDraft={setDraft} alignFixedDate="start" compact today={berlinCalendarDate()}
              error={invalid(!quickDateValid(draft))} />
          </Column>
        </Box>
        {(["from", "to"] as const).map((path) => (
          <Box component="section" key={path} aria-labelledby={`quick-${path}`}>
            <Column gap={4}>
              <Box>
                <Typography id={`quick-${path}`} component="h2" variant="h4" color="primary">{path === "from" ? "Auszug" : "Einzug"}</Typography>
                <Divider sx={{ mt: 1.5 }} />
              </Box>
              <Grid container spacing={2}>
                <StreetAutocomplete street={draft[path].street} autocomplete={config?.placesAvailable === true}
                  autoComplete={`section-${path} street-address`} maxLength={160}
                  error={invalid(!hasHouseNumber(draft[path].street))}
                  onInput={(street) => address(path, { street })}
                  onSelect={(result) => address(path, filledPlaceAddressParts(result))} />
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field required label="PLZ" value={draft[path].postalCode}
                    error={invalid(!draft[path].postalCode.trim())}
                    autoComplete={`section-${path} postal-code`}
                    slotProps={{ htmlInput: { inputMode: "numeric", maxLength: 16 } }}
                    onChange={(event) => address(path, { postalCode: event.target.value })} />
                </Grid>
                <Grid size={{ xs: 12, sm: 8 }}>
                  <Field required label="Ort" value={draft[path].city}
                    error={invalid(!draft[path].city.trim())}
                    autoComplete={`section-${path} address-level2`}
                    slotProps={{ htmlInput: { maxLength: 100 } }}
                    onChange={(event) => address(path, { city: event.target.value })} />
                </Grid>
              </Grid>
              <SelectField label="Stockwerk" value={draft[path].floor} options={floors}
                error={invalid(!draft[path].floor)}
                onChange={(floor) => address(path, { floor })} />
              <SelectField label="Aufzug" value={draft[path].liftType} options={liftTypes}
                error={invalid(!liftTypes.some((type) => type === draft[path].liftType))}
                onChange={(liftType) => address(path, { liftType })} />
              {path === "from" && (
                <>
                  <Typography component="h3" variant="h5" color="primary">Was wird transportiert?</Typography>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Field required label="Anzahl der Zimmer" type="number" value={draft.from.roomsNumber ?? ""}
                        error={invalid(!roomsInRange(draft.from.roomsNumber))}
                        slotProps={{ htmlInput: { min: 1, max: 100 } }}
                        onChange={(event) => address("from", { roomsNumber: event.target.value })} />
                    </Grid>
                  </Grid>
                  <FormControl component="fieldset" required>
                    <FormLabel component="legend">Wie viel nehmen Sie mit?</FormLabel>
                    <ToggleButtonGroup exclusive color="primary" value={volume}
                      aria-label="Wie viel nehmen Sie mit?"
                      onChange={(_, value: string | null) => { if (value !== null) setVolume(value); }}
                      sx={{ ...choiceGroupSx, mt: 1 }}>
                      {volumeOptions.map((option) => (
                        <ToggleButton key={option.label} value={option.label} sx={choiceButtonSx}>
                          {volume === option.label
                            ? <RadioButtonChecked aria-hidden="true" sx={{ flexShrink: 0 }} />
                            : <RadioButtonUnchecked aria-hidden="true" sx={{ flexShrink: 0 }} />}
                          <Box><Typography sx={{ color: "text.primary" }}>{option.label}</Typography><Typography variant="body2" color="text.secondary">{option.description}</Typography></Box>
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </FormControl>
                  <FormControl component="fieldset" required>
                    <FormLabel component="legend">Wie viele Kartons ungefähr?</FormLabel>
                    <RadioGroup value={boxes} aria-required="true" onChange={(event) => setBoxes(event.target.value)}
                      sx={{ "& .MuiFormControlLabel-root": { minHeight: 48 } }}>
                      {QUICK_BOX_RANGES.map((option) => <FormControlLabel key={option} value={option} control={<Radio />} label={option} />)}
                    </RadioGroup>
                  </FormControl>
                  <Typography component="h3" variant="h5" color="primary">Welche Arbeiten werden benötigt?</Typography>
                  <SwitchField compact label="Demontage" value={Boolean(draft.from.demontage)} onChange={(demontage) => address("from", { demontage })} />
                  {draft.from.demontage && <Box sx={quickFollowUpSx}><DismantlingFields address={draft.from} update={(patch) => address("from", patch)} showKitchenNotice={false} /></Box>}
                  <SwitchField compact label="Einpackservice (Umzugsgut in Kartons einpacken)" value={Boolean(draft.from.packservice)} onChange={(packservice) => address("from", { packservice })} />
                  <SwitchField compact label="Entsorgung" value={Boolean(draft.from.disposalRequested)} onChange={(disposalRequested) => address("from", { disposalRequested })} />
                  {draft.from.disposalRequested && <Box sx={quickFollowUpSx}><Field multiline minRows={2} label="Was soll entsorgt werden?" value={draft.from.disposalDetails ?? ""} slotProps={{ htmlInput: { maxLength: 5000 } }} onChange={(event) => address("from", { disposalDetails: event.target.value })} /></Box>}
                  <SwitchField compact label="Klavier, Tresor oder andere schwere Gegenstände" value={draft.heavy} onChange={(heavy) => update({ heavy })} />
                  {draft.heavy && (
                    <Box sx={{ ...quickFollowUpSx, display: "flex", flexDirection: "column", gap: 2 }}>
                      <Box sx={{ display: "flex", flexDirection: "column" }}>
                        {heavyPresetNames.map((name) => (
                          <FormControlLabel key={name} sx={{ minHeight: 48 }}
                            control={<Checkbox checked={heavyPresets[name]} onChange={(_, selected) => setHeavyPresets((current) => ({ ...current, [name]: selected }))} />}
                            label={`${name} (${heavyPresetHints[name]})`}
                          />
                        ))}
                      </Box>
                      {draft.heavyItems.length === 0
                        ? <Box><Button type="button" variant="outlined" onClick={() => update({ heavyItems: [newSpecialItem()] })}>Etwas anderes</Button></Box>
                        : <SpecialItems value={draft.heavyItems} dimensions weight onChange={(heavyItems) => update({ heavyItems })} />}
                    </Box>
                  )}
                </>
              )}
              {path === "to" && (
                <>
                  <SwitchField compact label="Montage" value={Boolean(draft.to.montage)} onChange={(montage) => address("to", { montage })} />
                  {draft.to.montage && (
                    <Box sx={quickFollowUpSx}>
                      <Column>
                        {assemblyOptions(draft).map((option) => (
                          <FormControlLabel key={option.key} sx={{ minHeight: 48 }}
                            control={<Checkbox checked={assemblySelections[option.key]} onChange={(_, selected) => setAssemblySelections((current) => ({ ...current, [option.key]: selected }))} />}
                            label={option.label} />
                        ))}
                        <Field multiline minRows={2} label="Was soll montiert werden?" placeholder="z. B. 2 Kleiderschränke und 1 Bett" value={assemblyDetails} slotProps={{ htmlInput: { maxLength: 1000 } }} onChange={(event) => setAssemblyDetails(event.target.value)} />
                      </Column>
                    </Box>
                  )}
                </>
              )}
            </Column>
          </Box>
        ))}
        <Box component="section" aria-labelledby="quick-contact">
          <Column gap={4}>
            <Box>
              <Typography id="quick-contact" component="h2" variant="h4" color="primary">Kontakt</Typography>
              <Divider sx={{ mt: 1.5 }} />
            </Box>
            <ContactFields draft={draft} setDraft={setDraft} contactRequired={false}
              errors={{
                name: invalid(!draft.customer.firstName.trim() || !draft.customer.lastName.trim()),
                email: contactMethod === "email" &&
                  invalid(!draft.customer.email.trim() || !isValidEmailAddress(draft.customer.email.trim())),
                phone: contactMethod === "whatsapp" &&
                  invalid(!draft.customer.phone.trim() || !/[0-9]{3}/u.test(draft.customer.phone)),
              }}
              preferredContact={contactMethod === "email" ? "email" : "phone"} phoneLabel="Telefon / WhatsApp"
              afterName={
                <FormControl component="fieldset" fullWidth>
                  <FormLabel component="legend">Kontakt über</FormLabel>
                  <ToggleButtonGroup exclusive color="primary" value={contactMethod} aria-label="Kontakt über"
                    onChange={(_, value: "email" | "whatsapp" | null) => { if (value !== null) setContactMethod(value); }}
                    sx={{ ...choiceGroupSx, mt: 1 }}>
                    {([
                      { value: "email", label: "E-Mail", Icon: EmailOutlined },
                      { value: "whatsapp", label: "WhatsApp", Icon: WhatsApp },
                    ] as const).map(({ value, label, Icon }) => (
                      <ToggleButton key={value} value={value} sx={{ ...choiceButtonSx, minHeight: 66 }}>
                        {contactMethod === value
                          ? <RadioButtonChecked aria-hidden="true" sx={{ flexShrink: 0 }} />
                          : <RadioButtonUnchecked aria-hidden="true" sx={{ flexShrink: 0 }} />}
                        <Icon aria-hidden="true" />
                        <Typography color="text.primary">{label}</Typography>
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                </FormControl>
              } />
            <Typography component="h3" variant="h5" color="primary">Haben wir etwas vergessen?</Typography>
            <Field label="Weitere Details" multiline minRows={3} value={draft.note} slotProps={{ htmlInput: { maxLength: 5000 } }} onChange={(event) => update({ note: event.target.value })} />
            {!config?.privacyUrl && config && <Alert severity="error">Die Datenschutzerklärung ist noch nicht konfiguriert. Das Formular kann derzeit nicht abgesendet werden.</Alert>}
            <FormControlLabel
              control={<Checkbox checked={draft.privacyAccepted} disabled={!config?.privacyUrl} onChange={(_, privacyAccepted) => update({ privacyAccepted })} />}
              label={<Typography>Ich bin mit der <a href={config?.privacyUrl ?? undefined} target="_blank" rel="noopener noreferrer">Datenschutzerklärung</a> einverstanden.</Typography>}
            />
          </Column>
        </Box>
        {error && <Alert severity="error" ref={errorRef} tabIndex={-1}>{error}</Alert>}
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 4, justifyContent: "center" }}>
          <Button type="button" size="large" variant="outlined" onClick={onBack}>Zurück</Button>
          <Button type="submit" size="large" variant="contained" disabled={!config || submitting}>{submitting ? "Wird gesendet..." : "Kostenschätzung anfragen"}</Button>
        </Box>
      </Column>
      </Box>
      </Box>
      )}
    </Box>
  );
}
