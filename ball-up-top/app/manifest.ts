import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ball Up Top",
    short_name: "Ball Up Top",
    description:
      "Rate and review the games you watch — NBA, NFL, UFC, boxing, and soccer.",
    start_url: "/",
    display: "standalone",
    // Matches --bg in app/globals.css (and the icons' own canvas color in
    // app/icon.tsx/apple-icon.tsx/maskable-icon/route.tsx) -- a mismatch
    // here shows up as a brief color flash/seam on the PWA splash screen,
    // which paints from this value before the app's own CSS does.
    background_color: "#0b0c0f",
    theme_color: "#0b0c0f",
    icons: [
      { src: "/icon-192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
      {
        src: "/maskable-icon",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
