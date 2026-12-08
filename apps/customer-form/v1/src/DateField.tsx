import { Field } from "./components.js";
import { localDate } from "./form-model.js";

export function DateField({ label, value, onChange, min }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
}) {
  const minDate = min && min > localDate() ? min : localDate();
  return (
    <Field
      label={label}
      type="date"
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
