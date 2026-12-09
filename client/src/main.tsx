import { spaceQueryClient } from "@hatch/space-sdk/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary } from "./ErrorBoundary";
import "./theme.css";
import faviconUrl from "./assets/favicon.jpg";

// Browser tab icon: the RX emblem the owner supplied (navy R, red X,
// semi truck on a road, circular swoosh, no text) — the exact image file,
// copied into owned assets so the published page serves it itself.
const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
if (iconLink) {
  iconLink.type = "image/jpeg";
  iconLink.href = faviconUrl;
}

const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing generated space root element");
}

// If you edit this file: keep `<QueryClientProvider client={spaceQueryClient}>`
// wrapping the app (every space shares the SDK's QueryClient), and keep
// BOTH the `hatch-space-root` class AND the `data-hatch-space-root`
// attribute on the outer div. The SDK styles select on
// `.hatch-space-root[data-hatch-space-root]` to apply mobile safe-area
// insets (notches, gesture bars, etc.), correct viewport sizing, and the
// hosting header/chrome offsets — dropping either breaks layout silently.
// Last-resort fallback for the root boundary below. Inline styles only,
// on purpose: this has to paint even if the stylesheet or the app code
// is exactly what failed. Before this existed, any uncaught render or
// effect error anywhere in the app left the owner staring at a pure
// white panel with no explanation and no way out.
function SiteLoadFallback() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0a1f3d",
        color: "#ffffff",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        padding: 24,
        textAlign: "center",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <p style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>RoadxSolutions</p>
      <p style={{ maxWidth: 430, margin: 0, lineHeight: 1.5, opacity: 0.85 }}>
        The site hit a problem while loading on this device. Please reload — if it keeps
        happening, reach us on WhatsApp +92 339 4126983 or at zackalbert.dispatch@gmail.com.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{
          background: "#c8102e",
          color: "#ffffff",
          border: "none",
          borderRadius: 8,
          padding: "12px 28px",
          fontSize: 16,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        Reload the site
      </button>
    </div>
  );
}

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={spaceQueryClient}>
      <div className="hatch-space-root" data-hatch-space-root>
        <ErrorBoundary fallback={<SiteLoadFallback />}>
          <App />
        </ErrorBoundary>
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
