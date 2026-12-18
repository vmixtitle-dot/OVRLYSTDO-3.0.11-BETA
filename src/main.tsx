import { Component, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App.tsx";
import "./index.css";

if (typeof window !== "undefined" && "serviceWorker" in navigator) {
  if (import.meta.env.PROD) {
    registerSW({
      immediate: true,
      onOfflineReady() {
        // Offline cache ready
      },
    });
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
    if ("caches" in window) {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.includes("workbox") || k.includes("vite-pwa"))
              .map((k) => caches.delete(k))
          )
        )
        .catch(() => {});
    }
  }
}

class RootErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || "Unexpected application render error.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("OVERLAY STUDIO Render Error:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center bg-[#09090b] p-6 text-zinc-100">
          <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#141418] p-6 shadow-2xl">
            <h1 className="text-base font-bold text-white">OVERLAY STUDIO v3.0.6 beta</h1>
            <p className="mt-2 text-xs text-zinc-300">
              Terjadi kesalahan tampilan ({this.state.message}).
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700"
              >
                Muat Ulang
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.removeItem("keyscoreocr_overlay_templates_v3");
                    localStorage.removeItem("keyscoreocr_overlay_controller_v3");
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                className="rounded border border-rose-500/40 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
              >
                Reset Cache &amp; Muat Ulang
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
