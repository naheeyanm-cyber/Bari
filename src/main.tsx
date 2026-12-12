import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { App as NativeApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { App } from "./App";
import "./index.css";

// Android: hardware back button walks history, exits on the first screen.
if (Capacitor.isNativePlatform()) {
  NativeApp.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else NativeApp.exitApp();
  });
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
  StatusBar.setBackgroundColor({ color: dark ? "#141413" : "#FBFBFA" }).catch(() => {});
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
