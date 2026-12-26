import { AutoAwesomeOutlined } from "@mui/icons-material";
import { Button, CircularProgress } from "@mui/material";

interface AnalyzeButtonProps {
  analyzing: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export function AnalyzeButton({
  analyzing,
  disabled = false,
  onClick,
}: AnalyzeButtonProps) {
  return (
    <Button
      variant="contained"
      size="small"
      startIcon={
        analyzing ? (
          <CircularProgress size={16} color="inherit" />
        ) : (
          <AutoAwesomeOutlined />
        )
      }
      disabled={analyzing || disabled}
      onClick={onClick}
      sx={{ flexShrink: 0 }}
    >
      {analyzing ? "Wird analysiert …" : "Analysieren"}
    </Button>
  );
}
