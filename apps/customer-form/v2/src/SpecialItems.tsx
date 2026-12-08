import { Fragment } from "react";
import { Box, Button, Divider, InputAdornment } from "@mui/material";
import AddOutlined from "@mui/icons-material/AddOutlined";
import DeleteOutline from "@mui/icons-material/DeleteOutlineOutlined";
import { Column, Field } from "./components.js";
import { newSpecialItem, type SpecialItem } from "./form-model.js";

export function SpecialItems({
  value,
  onChange,
  dimensions,
  weight,
}: {
  value: SpecialItem[];
  onChange: (items: SpecialItem[]) => void;
  dimensions?: boolean;
  weight?: boolean;
}) {
  const fields: Array<[keyof SpecialItem, string, string?]> = [
    ["name", "Bezeichnung"],
    ...(dimensions
      ? ([
          ["width", "Breite", "cm"],
          ["depth", "Tiefe", "cm"],
          ["height", "Höhe", "cm"],
        ] as Array<[keyof SpecialItem, string, string]>)
      : []),
    ...(weight
      ? ([["weight", "Gewicht", "kg"]] as Array<
          [keyof SpecialItem, string, string]
        >)
      : []),
    ["quantity", "Anzahl"],
  ];
  return (
    <Column>
      {value.map((item) => (
        <Fragment key={item.id}>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: dimensions || weight
                ? "repeat(auto-fit, minmax(min(100%, 140px), 1fr))"
                : "minmax(0, 1fr) minmax(84px, 120px)",
              gap: 1,
              alignItems: "center",
            }}
          >
            {fields.map(([key, label, unit]) => (
              <Box
                key={key}
                sx={key === "name" && (dimensions || weight) ? { gridColumn: "1 / -1" } : undefined}
              >
                <Field
                  label={label}
                  value={item[key]}
                  type={key === "name" ? "text" : "number"}
                  slotProps={{
                    htmlInput: { min: 0 },
                    input: {
                      endAdornment: unit ? (
                        <InputAdornment position="end">{unit}</InputAdornment>
                      ) : undefined,
                    },
                  }}
                  onChange={(event) =>
                    onChange(
                      value.map((entry) =>
                        entry.id === item.id
                          ? { ...entry, [key]: event.target.value }
                          : entry,
                      ),
                    )
                  }
                />
              </Box>
            ))}
            <Box sx={{ gridColumn: "1 / -1", display: "flex", justifyContent: "end" }}>
              <Button
                color="error"
                size="small"
                startIcon={<DeleteOutline />}
                onClick={() =>
                  onChange(value.filter((entry) => entry.id !== item.id))
                }
              >
                Gegenstand entfernen
              </Button>
            </Box>
          </Box>
          <Divider />
        </Fragment>
      ))}
      <Box sx={{ display: "flex", justifyContent: "end" }}>
        <Button
          color="info"
          variant="contained"
          size="small"
          startIcon={<AddOutlined />}
          onClick={() => onChange([...value, newSpecialItem()])}
        >
          Zeile
        </Button>
      </Box>
    </Column>
  );
}
