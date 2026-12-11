import React from "react";
import ReactDOM from "react-dom/client";
import { CacheProvider } from "@emotion/react";
import { App } from "./App.js";
import { setApiBase } from "./api.js";
import { createFormEmotionCache } from "./emotionCache.js";
import "@fontsource/inter/latin-ext-400.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-ext-500.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-ext-700.css";
import "@fontsource/inter/latin-700.css";
import "./styles.css";

const root = document.getElementById("vega-customer-form") ?? document.getElementById("root");
if (!root) throw new Error("Vega customer form mount point is missing.");
setApiBase(root.dataset.apiBase ?? "");
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <CacheProvider value={createFormEmotionCache()}>
      <App />
    </CacheProvider>
  </React.StrictMode>,
);
