import {
  Alert,
  Box,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { AdminCard } from "../components/AdminCard.js";
import { CustomerFields } from "./CustomerFields.js";
import type { OrderFormValue } from "./order-form-types.js";
import { whatsAppNumber } from "./whatsapp-phone.js";

interface CustomerTabProps {
  value: OrderFormValue;
  update: (patch: Partial<OrderFormValue>) => void;
}

export function CustomerTab({ value, update }: CustomerTabProps) {
  const quick = value.details.quick;
  const phone = value.customer.phone.trim();
  const whatsapp = quick?.contactMethod === "whatsapp" ? whatsAppNumber(phone) : null;
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "minmax(0, 1fr)",
          md: "repeat(2, minmax(0, 1fr))",
        },
        columnGap: 2,
        rowGap: 4,
      }}
    >
      <AdminCard variant="outlined" sx={{ minWidth: 0 }}>
        <CustomerFields
          value={value.customer}
          onChange={(customer) =>
            update({ customer: { ...value.customer, ...customer } })
          }
        />
        {quick?.contactMethod && (
          <Alert severity="info" sx={{ mt: 2 }}>
            Kontakt bevorzugt: {quick.contactMethod === "email" ? "E-Mail" : "WhatsApp"}
            {quick.contactMethod === "whatsapp" && phone && (
              <> · {whatsapp?.display ?? phone}</>
            )}
          </Alert>
        )}
      </AdminCard>
      <AdminCard variant="outlined" sx={{ minWidth: 0 }}>
        <Stack spacing={3}>
          <Stack spacing={1.5}>
            <Typography component="h2" variant="h6">
              Notiz
            </Typography>
            <TextField
              multiline
              minRows={7}
              value={value.note ?? ""}
              onChange={(event) => update({ note: event.target.value })}
              slotProps={{ htmlInput: { maxLength: 5000 } }}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={value.costsAssumption ?? false}
                  onChange={(event) =>
                    update({ costsAssumption: event.target.checked })
                  }
                />
              }
              label="Kostenübernahme durch Arbeitsamt"
            />
            {value.costsAssumption && (
              <Alert severity="info">
                Für die Kostenübernahme wird meist ein Festpreisangebot
                benötigt.
              </Alert>
            )}
            {value.visitWanted && (
              <Alert severity="info">
                Der Kunde möchte wegen eines kostenlosen Besichtigungstermins
                kontaktiert werden.
              </Alert>
            )}
          </Stack>
          <Stack spacing={1.5}>
            <Typography component="h2" variant="h6">
              Auftrag
            </Typography>
            <TextField
              select
              label="Quelle"
              value={value.orderSource ?? "individuelle"}
              onChange={(event) =>
                update({
                  orderSource: event.target.value as NonNullable<
                    OrderFormValue["orderSource"]
                  >,
                })
              }
            >
              <MenuItem value="individuelle">individuelle</MenuItem>
              <MenuItem value="check24">CHECK24</MenuItem>
              <MenuItem value="umzugruckzuck.de">umzugruckzuck.de</MenuItem>
              <MenuItem value="schnell">schnell</MenuItem>
              {value.orderSource === "umzugruckzuck24.de" && (
                <MenuItem value="umzugruckzuck24.de">umzugruckzuck24.de</MenuItem>
              )}
            </TextField>
          </Stack>
        </Stack>
      </AdminCard>
    </Box>
  );
}
