import type { NextConfig } from "next";

/**
 * `MODE_STATIC_EXPORT=1` builds the static site that the iOS app bundles
 * (see scripts/export-native.sh). It has no server: `/api/*` route handlers
 * (route.ts) are left out via pageExtensions and answered on-device by
 * src/lib/api-local.ts instead.
 */
const staticExport = process.env.MODE_STATIC_EXPORT === "1";

const nextConfig: NextConfig = staticExport
  ? {
      output: "export",
      distDir: ".next-export",
      trailingSlash: true,
      pageExtensions: ["tsx"],
      images: { unoptimized: true },
      env: { NEXT_PUBLIC_MODE_STATIC: "1" },
    }
  : {
      allowedDevOrigins: [
        "127.0.0.1",
        "localhost",
        "*.loca.lt",
        "loca.lt",
        "*.trycloudflare.com",
        "trycloudflare.com",
      ],
      images: {
        remotePatterns: [
          { protocol: "https", hostname: "images.unsplash.com" },
        ],
      },
    };

export default nextConfig;
