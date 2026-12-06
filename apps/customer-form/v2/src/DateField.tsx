import { Field } from "./components.js";
import { localDate } from "./form-model.js";

export function DateField({ label, value, onChange, min, today = localDate(), error = false }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  today?: string;
  error?: boolean;
}) {
  const minDate = min && min > today ? min : today;
  return (
    <Field
      label={label}
      type="date"
      error={error}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      required
      fullWidth
      size="small"
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: { min: minDate },
      }}
      sx={{ "& .MuiInputBase-root": { minHeight: 43 } }}
    />
  );
}
