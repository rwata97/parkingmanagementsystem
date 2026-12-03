// src/main.tsx or src/index.tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import "./index.css";
import { detectApiMode, getApiMode, setApiMode } from "./lib/apiMode";

const queryClient = new QueryClient();

async function configureApi() {
  if (import.meta.env.MODE === "development") {
    setApiMode(await detectApiMode(import.meta.env.MODE));
    const { startMsw } = await import("../msw/msw");
    await startMsw(getApiMode());
  } else {
    setApiMode("backend");
  }
}

const root = createRoot(document.getElementById("root")!);

configureApi().finally(() => {
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>
  );
});
