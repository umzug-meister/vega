import { createTheme } from "@mui/material/styles";

export const theme = createTheme({
  palette: {
    primary: { main: "#1c5383" },
    text: { primary: "#111111", secondary: "#333333" },
  },
  shape: { borderRadius: 5 },
  typography: {
    fontFamily: '"Inter", sans-serif',
    fontSize: 14,
    fontWeightRegular: 400,
    h4: { fontWeight: 500 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiFormLabel: {
      styleOverrides: { root: { color: "#000000", fontWeight: 400 } },
    },
    MuiTextField: {
      defaultProps: { size: "small", fullWidth: true, variant: "outlined" },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { minHeight: 43 },
        // #8a8a8a reaches 3.4:1 on white, enough for non-text UI contrast.
        notchedOutline: { borderColor: "#8a8a8a" },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: ({ theme }) => ({
          "&.Mui-focusVisible": {
            outline: `2px solid ${theme.palette.primary.main}`,
            outlineOffset: 2,
          },
        }),
      },
    },
    MuiGrid: { styleOverrides: { root: { alignItems: "center" } } },
    MuiIconButton: {
      styleOverrides: {
        root: {
          width: 40,
          height: 40,
          minWidth: 40,
          minHeight: 40,
          padding: 8,
          boxSizing: "border-box",
          verticalAlign: "middle",
          flexShrink: 0,
          alignItems: "center",
          justifyContent: "center",
        },
      },
    },
  },
});

export const quickTheme = createTheme(theme, {
  palette: {
    primary: theme.palette.augmentColor({ color: { main: "#008148" } }),
  },
});
