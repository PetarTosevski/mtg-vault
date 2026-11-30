// Lint rules from docs/best-practices.md (C2, C3, A1, A3).
import js from "@eslint/js";
import tseslint from "typescript-eslint";

const FRAMEWORK_IMPORTS = [
  {
    group: ["react", "react-*", "react/*"],
    message: "Core and protocol are framework-free (rule A1).",
  },
  {
    group: ["expo", "expo-*", "@expo/*"],
    message: "Core and protocol are framework-free (rule A1).",
  },
  { group: ["node:*"], message: "Core and protocol never import Node APIs (rule A1)." },
  { group: ["@supabase/*"], message: "Supabase belongs in an adapter package (rule A1)." },
];

export default tseslint.config(
  { ignores: ["**/dist/**", "**/coverage/**", "**/node_modules/**", ".beads/**", ".omc/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ["vitest.config.ts", "packages/*/vitest.config.ts"],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    files: ["**/*.mjs"],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // protocol imports only zod.
    files: ["packages/protocol/src/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            ...FRAMEWORK_IMPORTS,
            { group: ["@mtg/*"], message: "protocol imports only zod (rule A1)." },
          ],
        },
      ],
    },
  },
  {
    // core imports only protocol and platform-neutral code, and is deterministic.
    files: ["packages/core/src/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: FRAMEWORK_IMPORTS }],
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now", message: "Use the Clock port (rule A3)." },
        { object: "Math", property: "random", message: "Use the IdGenerator port (rule A3)." },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "Use the Clock port (rule A3).",
        },
      ],
    },
  },
);
