import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
      "react-hooks/purity": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "@next/next/no-img-element": "off",
    },
  },
  {
    files: ["**/*.cjs", "mobile/plugins/**", "mobile/scripts/**", "server/**"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  globalIgnores([
    ".next/**",
    ".next-export/**",
    "mobile/web/**",
    "server/genesis-proxy/dist/**",
    "mobile/ios/**",
    "mobile/android/**",
    "out/**",
    ".netlify/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
