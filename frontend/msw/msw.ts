import { setupWorker, SetupWorker } from "msw/browser";
import handlers, { backendContractHandlers } from "./handlers";
import type { ApiMode } from "../src/lib/apiMode";

export let mockServiceWorker: SetupWorker | null = null;

export const startMsw = (mode: ApiMode) => {
  if (!mockServiceWorker) {
    const activeHandlers = mode === "mock"
      ? handlers
      : handlers.filter((handler) => !backendContractHandlers.includes(handler));
    mockServiceWorker = setupWorker(...activeHandlers);
    if (mockServiceWorker) {
      mockServiceWorker.start({
        onUnhandledRequest(request, print) {
          const pathname = new URL(request.url).pathname;
          const isApiRequest = pathname.startsWith("/api/");
          const isVersionedApi = pathname.startsWith("/api/v1/");
          if (mode === "backend" && isVersionedApi) return;
          // Let Vite serve JS modules, source maps, and other dev assets. Only
          // fail loudly for API calls that should have an MSW handler.
          if (isApiRequest) print.error();
        },
        serviceWorker: {
          url: "/mockServiceWorker.js",
        },
      });
    }
  }
};
