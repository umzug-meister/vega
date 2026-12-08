import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useId,
  type PropsWithChildren,
} from "react";
import {
  Alert,
  Box,
  Divider,
  FormControl,
  FormControlLabel,
  FormLabel,
  IconButton,
  InputAdornment,
  Radio,
  RadioGroup,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
  type TextFieldProps,
} from "@mui/material";
import AddOutlined from "@mui/icons-material/AddOutlined";
import RemoveOutlined from "@mui/icons-material/RemoveOutlined";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import type { ReactNode } from "react";
import type { AddressDraft } from "./form-model.js";

const LazyDateField = lazy(() =>
  import("./DateField.js").then((module) => ({ default: module.DateField })),
);

export const quickFollowUpSx = { width: "100%", boxSizing: "border-box" } as const;
export const visuallyHiddenSx = {
  position: "absolute",
  width: "1px",
  height: "1px",
  p: 0,
  m: "-1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
} as const;

const ValidationFieldContext = createContext<{
  label: string | null;
  clear: () => void;
}>({ label: null, clear: () => undefined });

export function ValidationFieldProvider({
  label,
  clear,
  children,
}: PropsWithChildren<{ label: string | null; clear: () => void }>) {
  return (
    <ValidationFieldContext.Provider value={{ label, clear }}>
      {children}
    </ValidationFieldContext.Provider>
  );
}

function isValidationError(label: ReactNode, validationLabel: string | null) {
  return (
    typeof label === "string" &&
    validationLabel !== null &&
    label.trim().toLocaleLowerCase("de-DE") ===
      validationLabel.trim().toLocaleLowerCase("de-DE")
  );
}

export function Column({
  children,
  gap = 2,
}: PropsWithChildren<{ gap?: number }>) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap, width: "100%" }}>
      {children}
    </Box>
  );
}
export function Section({
  title,
  hideTitle = false,
  children,
}: PropsWithChildren<{ title?: string; hideTitle?: boolean }>) {
  return (
    <Column gap={4}>
      {title && (
        <>
          <Typography
            component="h2"
            variant="h4"
            color="primary"
            align="center"
            tabIndex={-1}
            data-step-heading=""
            sx={{
              "&:focus:not(:focus-visible)": { outline: "none" },
              ...(hideTitle ? visuallyHiddenSx : {}),
            }}
          >
            {title}
          </Typography>
          {!hideTitle && <Divider />}
        </>
      )}
      {children}
    </Column>
  );
}
export function SubHeading({
  children,
  level = 3,
  align,
}: PropsWithChildren<{ level?: 3 | 4; align?: "right" }>) {
  return (
    <Typography
      component={`h${level}`}
      variant="h6"
      align={align}
      color="primary"
      sx={{ fontWeight: 500 }}
    >
      {children}
    </Typography>
  );
}
export function Heading({
  children,
  level = 3,
}: PropsWithChildren<{ level?: 3 | 4 }>) {
  return (
    <SubHeading level={level} align="right">
      {children}
    </SubHeading>
  );
}
export function Info({ children }: PropsWithChildren) {
  return (
    <Alert severity="info" icon={<InfoOutlined />}>
      <Typography component="div" variant="subtitle1" sx={{ fontWeight: 700 }}>
        {children}
      </Typography>
    </Alert>
  );
}
export function DismantlingFields({
  address,
  update,
  showKitchenNotice = true,
}: {
  address: AddressDraft;
  update: (patch: Partial<AddressDraft>) => void;
  showKitchenNotice?: boolean;
}) {
  const number = (
    key: "kitchenWidth" | "bedNumber" | "wardrobeWidth",
    label: string,
    unit: string,
    helperText: string,
  ) => (
    <Field
      label={label}
      type="number"
      value={address[key]}
      helperText={helperText}
      slotProps={{
        htmlInput: { min: 0 },
        input: { endAdornment: <InputAdornment position="end">{unit}</InputAdornment> },
      }}
      onChange={(event) => update({ [key]: event.target.value })}
    />
  );
  return (
    <Column>
      <Column>
        {showKitchenNotice && <Info>Ein abschließender Aufbau der Küche ist zurzeit leider nicht möglich.</Info>}
        {number("kitchenWidth", "Küchenbreite", "Meter", "Breite der Küchenzeile zum Abbauen")}
      </Column>
      {number("bedNumber", "Betten", "Stück", "Anzahl der Betten zum Abbauen")}
      {number("wardrobeWidth", "Gesamtbreite der Schränke", "Meter", "Breite aller Schränke zum Abbauen")}
    </Column>
  );
}
export function Field(props: TextFieldProps) {
  const validation = useContext(ValidationFieldContext);
  const validationError = isValidationError(props.label, validation.label);
  return (
    <TextField
      {...props}
      sx={{
        "& input": { border: "none !important", padding: "10px !important" },
        "& input[type=number]": {
          appearance: "textfield",
          MozAppearance: "textfield",
        },
        "& input[type=number]::-webkit-inner-spin-button": { display: "none" },
        ...props.sx,
      }}
      error={props.error || validationError}
      onChange={(event) => {
        props.onChange?.(event);
        if (validationError) validation.clear();
      }}
    />
  );
}
export function SwitchField({
  label,
  value,
  onChange,
  labels,
  required = false,
  compact = false,
}: {
  label: ReactNode;
  value: boolean | null;
  onChange: (value: boolean) => void;
  labels?: { true: string; false: string };
  required?: boolean;
  compact?: boolean;
}) {
  const id = useId();
  const narrow = useMediaQuery(useTheme().breakpoints.down("md"));
  return (
    <FormControl
      sx={{
        width: "100%",
        display: "flex",
        flexDirection: compact ? "column" : "row",
        justifyContent: compact ? "flex-start" : "space-between",
        alignItems: compact ? "flex-start" : "center",
        ...(compact ? { rowGap: 1 } : {}),
      }}
    >
      <FormLabel id={id} required={required}>{label}</FormLabel>
      <RadioGroup
        aria-labelledby={id}
        aria-required={required || undefined}
        row={compact || !narrow}
        sx={{
          pl: compact ? 0 : 3,
          gap: compact ? 3 : 2,
          ...(compact ? { "& .MuiFormControlLabel-root": { minHeight: 48, minWidth: 48 } } : {}),
        }}
        value={String(value)}
        onChange={(event) => onChange(event.target.value === "true")}
      >
        <FormControlLabel
          labelPlacement={compact ? "end" : "start"}
          value="true"
          control={<Radio />}
          label={labels?.true ?? "Ja"}
        />
        <FormControlLabel
          labelPlacement={compact ? "end" : "start"}
          value="false"
          control={<Radio />}
          label={labels?.false ?? "Nein"}
        />
      </RadioGroup>
    </FormControl>
  );
}
export function DateField({
  label,
  value,
  onChange,
  min,
  today,
  error = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  today?: string;
  error?: boolean;
}) {
  return (
    <Suspense
      fallback={
        <Field
          label={label}
          value={value}
          error={error}
          disabled
          fullWidth
          helperText="Datumsauswahl wird geladen …"
        />
      }
    >
      <LazyDateField
        label={label}
        value={value}
        onChange={onChange}
        error={error}
        {...(min ? { min } : {})}
        {...(today ? { today } : {})}
      />
    </Suspense>
  );
}
export function NumberInput({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
}) {
  const id = useId();
  const set = (next: number) =>
    onChange(Number.isFinite(next) ? Math.max(0, next) : 0);
  return (
    <Box>
      <FormLabel htmlFor={id}>{label}</FormLabel>
      <Field
        id={id}
        value={value || ""}
        type="number"
        onChange={(event) => set(Number(event.target.value))}
        slotProps={{
          htmlInput: { min: 0, step, style: { textAlign: "center" } },
          input: {
            sx: { fontWeight: "bold" },
            startAdornment: (
              <IconButton
                aria-label={`${label} verringern`}
                onClick={() => set(value - step)}
              >
                <RemoveOutlined />
              </IconButton>
            ),
            endAdornment: (
              <IconButton
                aria-label={`${label} erhöhen`}
                onClick={() => set(value + step)}
              >
                <AddOutlined />
              </IconButton>
            ),
          },
        }}
      />
    </Box>
  );
}
