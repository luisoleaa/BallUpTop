"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

// Only fires for crashes in the root layout itself -- route-level errors hit
// app/error.tsx instead. Must render its own <html>/<body>, since it replaces
// the root layout when active.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html>
      <body style={{ background: "#0b0c0f", color: "#f4f5f7" }}>
        <main
          style={{
            maxWidth: 480,
            margin: "0 auto",
            padding: "100px 28px",
            textAlign: "center",
            fontFamily: "sans-serif",
          }}
        >
          <h2 style={{ marginBottom: 10 }}>Something went wrong</h2>
          <p
            style={{
              color: "#9aa0ab",
              fontSize: 15,
              lineHeight: 1.5,
              margin: "0 0 26px",
            }}
          >
            That didn&rsquo;t load right.
          </p>
          <button
            onClick={reset}
            style={{
              padding: "10px 18px",
              borderRadius: 10,
              border: "none",
              background: "#b6f24a",
              color: "#12150a",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
