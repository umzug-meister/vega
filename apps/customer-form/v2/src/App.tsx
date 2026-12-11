import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { berlinCalendarDate } from "@vega/domain";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  ScopedCssBaseline,
  Snackbar,
  Step,
  StepLabel,
  Stepper,
  ThemeProvider,
  Typography,
  useMediaQuery,
} from "@mui/material";
import BoltOutlined from "@mui/icons-material/BoltOutlined";
import HomeWorkOutlined from "@mui/icons-material/HomeWorkOutlined";
import ArrowForward from "@mui/icons-material/ArrowForward";
import { lighten } from "@mui/material/styles";
import { quickTheme, theme } from "./theme.js";
import { Column, visuallyHiddenSx } from "./components.js";
import {
  createPayload,
  initialDraft,
  syncCommonDraftChanges,
  paths,
  steps,
  validateStep,
  validationFieldLabel,
  type FormResources,
  type FormDraft,
  type ImageDraft,
} from "./form-model.js";
import { loadResources, request } from "./api.js";
import { Contact } from "./ContactStep.js";
import { QuickForm } from "./QuickForm.js";
import { ValidationFieldProvider } from "./components.js";

declare const __VEGA_SKIP_STEP_VALIDATION__: boolean;

const Packaging = lazy(() =>
  import("./FinalSteps.js").then((module) => ({ default: module.Packaging })),
);
const MovingStep = lazy(() =>
  import("./MovingSteps.js").then((module) => ({ default: module.MovingStep })),
);
const RequestStep = lazy(() =>
  import("./FinalSteps.js").then((module) => ({ default: module.RequestStep })),
);
const Success = lazy(() =>
  import("./FinalSteps.js").then((module) => ({ default: module.Success })),
);
const ImageUploader = lazy(() =>
  import("./ImageUploader.js").then((module) => ({
    default: module.ImageUploader,
  })),
);

export function App() {
  const [selection, setSelection] = useState<"quick" | "detailed" | null>(null);
  const [drafts, setDrafts] = useState(() => {
    const today = berlinCalendarDate();
    return {
      detailed: initialDraft(),
      quick: { ...initialDraft(), movingDate: today, dateFrom: today, dateTo: today, heavyItems: [] },
    };
  });
  const updateDraft = useCallback((form: "quick" | "detailed", update: SetStateAction<FormDraft>) => {
    setDrafts((current) => {
      const previous = current[form];
      const next = typeof update === "function" ? update(previous) : update;
      const other = form === "quick" ? "detailed" : "quick";
      return { ...current, [form]: next, [other]: syncCommonDraftChanges(previous, next, current[other]) };
    });
  }, []);
  const setQuickDraft = useCallback<Dispatch<SetStateAction<FormDraft>>>((update) => updateDraft("quick", update), [updateDraft]);
  const setDetailedDraft = useCallback<Dispatch<SetStateAction<FormDraft>>>((update) => updateDraft("detailed", update), [updateDraft]);
  const [detailedVisited, setDetailedVisited] = useState(false);
  const [quickVisited, setQuickVisited] = useState(false);
  const selectionHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if ((detailedVisited || quickVisited) && selection === null) {
      selectionHeading.current?.focus({ preventScroll: true });
      selectionHeading.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [detailedVisited, quickVisited, selection]);

  return (
    <>
    {selection === null && (
    <ThemeProvider theme={theme}>
      <ScopedCssBaseline
        className="vega-customer-form"
        sx={{ fontFamily: theme.typography.fontFamily, fontSizeAdjust: "from-font" }}
      >
        <Box sx={{ maxWidth: 900, mx: "auto", py: { xs: 4, sm: 7 } }}>
          <Box sx={{ textAlign: "center", mb: 5 }}>
            <Typography component="h1" variant="h4" ref={selectionHeading} tabIndex={-1} sx={{ mb: 1.5, color: "#034732" }}>
              Wie möchten Sie Ihren Umzug planen?
            </Typography>
            <Typography color="text.secondary">
              Wählen Sie die passende Option für Ihren Umzug.
            </Typography>
          </Box>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
            {[
              {
                id: "quick" as const,
                title: "Schnelle Kostenschätzung",
                description: "Für 1-2 Personen, 1-3 Zimmer und eine kleine bis durchschnittliche Umzugsmenge.",
                duration: "ca. 3-7 Minuten",
                icon: <BoltOutlined fontSize="large" />,
              },
              {
                id: "detailed" as const,
                title: "Detailliertes Angebot",
                description: "Empfohlen ab 4 Zimmern, für größere Haushalte und komplette Einfamilienhäuser.",
                duration: "ca. 10-20 Minuten",
                icon: <HomeWorkOutlined fontSize="large" />,
              },
            ].map((option) => {
              const color = option.id === "quick" ? quickTheme.palette.primary : theme.palette.primary;
              return (
              <Box
                component="button"
                key={option.id}
                type="button"
                onClick={() => {
                  if (option.id === "detailed") setDetailedVisited(true);
                  else setQuickVisited(true);
                  setSelection(option.id);
                }}
                sx={{
                  appearance: "none",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  textAlign: "left",
                  whiteSpace: "normal",
                  overflowWrap: "anywhere",
                  boxSizing: "border-box",
                  width: "100%",
                  minWidth: 0,
                  m: 0,
                  gap: 2,
                  p: { xs: 2, sm: 3 },
                  minHeight: 230,
                  border: "1px solid",
                  borderColor: color.main,
                  borderRadius: 2,
                  backgroundColor: lighten(color.main, 0.95),
                  color: color.main,
                  cursor: "pointer",
                  "&:hover": { borderColor: color.dark, backgroundColor: lighten(color.main, 0.9), color: color.dark },
                  "&:focus-visible": { outline: "3px solid", outlineColor: color.main, outlineOffset: 3 },
                }}
              >
                <Box sx={{ display: "flex" }}>{option.icon}</Box>
                <Typography component="span" variant="h6" sx={{ fontWeight: 700 }}>
                  {option.title}
                </Typography>
                <Typography component="span" color="inherit">
                  {option.description}
                </Typography>
                <Typography component="span" variant="body2" color="inherit">
                  Dauer: {option.duration}
                </Typography>
                <Chip
                  component="span"
                  label={<>Auswählen <ArrowForward sx={{ fontSize: 18, verticalAlign: "middle", ml: 0.5 }} /></>}
                  sx={{ alignSelf: "flex-end", mt: "auto", backgroundColor: color.main, color: color.contrastText, fontWeight: 700 }}
                />
              </Box>
              );
            })}
          </Box>
        </Box>
      </ScopedCssBaseline>
    </ThemeProvider>
    )}
    {quickVisited && (
      <div hidden={selection !== "quick"}>
        <ThemeProvider theme={quickTheme}>
          <ScopedCssBaseline className="vega-customer-form" sx={{ fontFamily: quickTheme.typography.fontFamily, fontSizeAdjust: "from-font" }}>
            <QuickForm draft={drafts.quick} setDraft={setQuickDraft} onBack={() => setSelection(null)} />
          </ScopedCssBaseline>
        </ThemeProvider>
      </div>
    )}
    {detailedVisited && (
      <div hidden={selection !== "detailed"}>
        <DetailedForm draft={drafts.detailed} setDraft={setDetailedDraft} onBack={() => setSelection(null)} />
      </div>
    )}
    </>
  );
}

function DetailedForm({ draft, setDraft, onBack }: {
  draft: FormDraft;
  setDraft: Dispatch<SetStateAction<FormDraft>>;
  onBack: () => void;
}) {
  const skipStepValidation =
    typeof __VEGA_SKIP_STEP_VALIDATION__ !== "undefined" &&
    __VEGA_SKIP_STEP_VALIDATION__;
  const [resources, setResources] = useState<FormResources | null>(null);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [activeStep, setActiveStep] = useState(0);
  const [requestVisited, setRequestVisited] = useState(false);
  const [error, setError] = useState("");
  const [validationField, setValidationField] = useState<string | null>(null);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [imagesBusy, setImagesBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const focusStepHeading = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const narrow = useMediaQuery(theme.breakpoints.down("sm"));
  useEffect(() => {
    if (activeStep === 4) setRequestVisited(true);
  }, [activeStep]);
  useEffect(() => {
    const controller = new AbortController();
    setLoadError("");
    void loadResources(controller.signal)
      .then(setResources)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setLoadError(
            reason instanceof Error
              ? reason.message
              : "Das Formular konnte nicht geladen werden.",
          );
      });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    const hash = () => {
      const path = window.location.hash.replace(/^#\/?/, "");
      const index = paths.indexOf(path);
      if (index >= 0) {
        for (let step = 0; !skipStepValidation && step < index; step++) {
          const message = validateStep(draftRef.current, step);
          if (message) {
            setError(message);
            setValidationAttempt((attempt) => attempt + 1);
            setValidationField(
              validationFieldLabel(draftRef.current, step, message),
            );
            setActiveStep(step);
            history.replaceState(null, "", `#/${paths[step]}`);
            return;
          }
        }
        setActiveStep(index);
      } else if (path !== "erfolg") {
        setActiveStep(0);
      }
    };
    hash();
    window.addEventListener("hashchange", hash);
    return () => window.removeEventListener("hashchange", hash);
  }, [skipStepValidation]);
  useEffect(() => {
    if (!validationField || !root.current) return;
    const container = root.current;
    const normalize = (value: string) =>
      value.replace(/[＊*]/gu, "").trim().toLocaleLowerCase("de-DE");
    const reveal = () => {
      const control = Array.from(
        container.querySelectorAll<HTMLElement>(".MuiFormControl-root"),
      ).find(
        (candidate) =>
          !candidate.closest('[style*="display: none"]') &&
          normalize(candidate.querySelector("label")?.textContent ?? "") ===
            normalize(validationField),
      );
      if (!control) return false;
      const input = control.querySelector<HTMLElement>(
        'input:not([type="hidden"]), textarea, [role="combobox"], [role="spinbutton"], [contenteditable="true"]',
      );
      if (!input || input.hasAttribute("disabled")) return false;
      input.focus({ preventScroll: true });
      control.scrollIntoView({ behavior: "smooth", block: "center" });
      return true;
    };
    if (reveal()) return;
    // A lazy step/date picker may mount after the validation state commits.
    const observer = new MutationObserver(() => {
      if (reveal()) observer.disconnect();
    });
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [validationField, activeStep, validationAttempt, resources]);
  useEffect(() => {
    if (!focusStepHeading.current || !root.current) return;
    const container = root.current;
    const focus = () => {
      const heading = Array.from(
        container.querySelectorAll<HTMLElement>("[data-step-heading]"),
      ).find((candidate) => !candidate.closest('[style*="display: none"]'));
      if (!heading) return false;
      focusStepHeading.current = false;
      heading.focus({ preventScroll: true });
      return true;
    };
    if (focus()) return;
    // Lazy steps mount after Suspense resolves.
    const observer = new MutationObserver(() => {
      if (focus()) observer.disconnect();
    });
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [activeStep]);
  const showValidation = (step: number, message: string) => {
    setError(message);
    setValidationAttempt((attempt) => attempt + 1);
    setValidationField(validationFieldLabel(draft, step, message));
    setActiveStep(step);
    history.replaceState(null, "", `#/${paths[step]}`);
  };
  const navigate = (index: number) => {
    if (submitting) return;
    if (index > activeStep && !skipStepValidation) {
      const message = validateStep(draft, activeStep);
      if (message) {
        showValidation(activeStep, message);
        return;
      }
    }
    if (skipStepValidation) setError("");
    setValidationField(null);
    focusStepHeading.current = true;
    setActiveStep(index);
    window.location.hash = `/${paths[index]}`;
    root.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const onImages = useCallback(
    (images: ImageDraft[]) => setDraft((current) => ({ ...current, images })),
    [],
  );
  const onBusy = useCallback((busy: boolean) => setImagesBusy(busy), []);
  const submitLock = useRef(false);
  const submit = async () => {
    if (!resources || submitLock.current || imagesBusy) return;
    for (let step = 0; step < 3; step++) {
      const message = validateStep(draft, step);
      if (message) {
        showValidation(step, message);
        return;
      }
    }
    if (!draft.privacyAccepted || !resources.config.privacyUrl) {
      setError("Bitte bestätigen Sie die Datenschutzerklärung.");
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    setError("");
    try {
      await request<{ orderNumber: number }>(
        "/api/public/orders",
        createPayload(draft, resources),
      );
      setSuccess(true);
      if (resources.config.successUrl)
        window.location.assign(resources.config.successUrl);
      else window.location.hash = "/erfolg";
      root.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Die Anfrage konnte nicht gesendet werden. Ihre Eingaben bleiben erhalten.",
      );
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };
  const props = resources ? { draft, setDraft, resources } : null;
  return (
    <ThemeProvider theme={theme}>
      <ScopedCssBaseline
        className="vega-customer-form"
        sx={{ fontFamily: theme.typography.fontFamily, fontSizeAdjust: "from-font" }}
      >
        <Box ref={root} sx={{ py: 2, m: "auto", maxWidth: 900 }}>
          {!resources ? (
            <Box sx={{ textAlign: "center", py: 6 }}>
              {loadError ? (
                <>
                  <Alert severity="error">{loadError}</Alert>
                  <Button onClick={() => setRetry((current) => current + 1)}>
                    Erneut versuchen
                  </Button>
                </>
              ) : (
                <CircularProgress aria-label="Formular wird geladen" />
              )}
            </Box>
          ) : (
            <Column gap={4}>
              {!success && (
                <Box>
                  <Stepper
                    activeStep={activeStep}
                    aria-label="Fortschritt"
                    sx={{ alignSelf: "center", width: "100%" }}
                  >
                    {steps.map((label, index) => (
                      <Step
                        key={label}
                        aria-current={index === activeStep ? "step" : undefined}
                      >
                        <StepLabel>
                          {narrow ? (
                            <Box component="span" sx={visuallyHiddenSx}>
                              {label}
                            </Box>
                          ) : (
                            label
                          )}
                        </StepLabel>
                      </Step>
                    ))}
                  </Stepper>
                  {narrow && (
                    <Typography
                      aria-hidden="true"
                      align="center"
                      color="text.secondary"
                      sx={{ mt: 1.5 }}
                    >
                      Schritt {activeStep + 1} von {steps.length}:{" "}
                      {steps[activeStep]}
                    </Typography>
                  )}
                </Box>
              )}
              <Suspense
                fallback={
                  <CircularProgress aria-label="Formularschritt wird geladen" />
                }
              >
                {success ? (
                  <Success />
                ) : (
                  <Box
                    component="fieldset"
                    disabled={submitting}
                    onBlur={(event) => {
                      const target = event.target;
                      if (!(target instanceof Element)) return;
                      const control = target.closest(".MuiFormControl-root");
                      if (
                        !control ||
                        control.contains(event.relatedTarget as Node | null)
                      )
                        return;
                      const value = control.querySelector<
                        HTMLInputElement | HTMLTextAreaElement
                      >('input:not([type="hidden"]), textarea')?.value;
                      if (!value?.trim()) return;
                      const message = validateStep(draft, activeStep);
                      if (!message) return;
                      const label = validationFieldLabel(
                        draft,
                        activeStep,
                        message,
                      );
                      const normalize = (value: string) =>
                        value
                          .replace(/[＊*]/gu, "")
                          .trim()
                          .toLocaleLowerCase("de-DE");
                      if (
                        label &&
                        normalize(
                          control.querySelector("label")?.textContent ?? "",
                        ) === normalize(label)
                      ) {
                        showValidation(activeStep, message);
                      }
                    }}
                    sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}
                  >
                    <ValidationFieldProvider
                      label={validationField}
                      clear={() => setValidationField(null)}
                    >
                      {activeStep === 0 && <Contact {...props!} />}
                      {activeStep === 1 && <MovingStep {...props!} departure />}
                      {activeStep === 2 && (
                        <MovingStep {...props!} departure={false} />
                      )}
                      {activeStep === 3 && <Packaging {...props!} />}
                      {(activeStep === 4 || requestVisited) && (
                        <Box
                          style={{ display: activeStep === 4 ? "block" : "none" }}
                        >
                          <RequestStep
                            {...props!}
                            submitting={submitting}
                            imagesBusy={imagesBusy}
                            onSubmit={() => void submit()}
                            uploader={
                              <ImageUploader
                                available={resources.config.uploadsAvailable}
                                onImages={onImages}
                                onBusy={onBusy}
                              />
                            }
                          />
                        </Box>
                      )}
                    </ValidationFieldProvider>
                  </Box>
                )}
              </Suspense>
              {!success && (
                <Box sx={{ display: "flex", gap: 4, justifyContent: "center" }}>
                  <Button
                    size="large"
                    variant="outlined"
                    disabled={submitting}
                    onClick={() =>
                      activeStep === 0 ? onBack() : navigate(activeStep - 1)
                    }
                  >
                    zurück
                  </Button>
                  {activeStep < 4 && (
                    <Button
                      size="large"
                      variant="contained"
                      disabled={submitting}
                      onClick={() => navigate(activeStep + 1)}
                    >
                      weiter
                    </Button>
                  )}
                </Box>
              )}
            </Column>
          )}
          <Snackbar
            key={validationAttempt}
            open={Boolean(error)}
            autoHideDuration={8000}
            onClose={() => setError("")}
            anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
          >
            <Alert
              severity="error"
              onClose={() => setError("")}
              sx={{
                alignItems: "safe center",
                "& .MuiAlert-message": { flexGrow: 1, textAlign: "center" },
                "& .MuiAlert-action": {
                  alignItems: "safe center",
                  paddingTop: 0,
                },
              }}
            >
              {error}
            </Alert>
          </Snackbar>
        </Box>
      </ScopedCssBaseline>
    </ThemeProvider>
  );
}
