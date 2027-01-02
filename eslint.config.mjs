// Lint rules from docs/best-practices.md (C2, C3, A1, A3).
import js from "@eslint/js";
import playwright from "eslint-plugin-playwright";
import reactHooks from "eslint-plugin-react-hooks";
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
  {
    group: ["convex", "convex/*", "@convex-dev/*"],
    message: "Convex belongs in the backend and its adapter package (rule A1).",
  },
];

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "web-build/**",
      "**/coverage/**",
      "**/node_modules/**",
      ".beads/**",
      ".omc/**",
      "**/.expo/**",
      "apps/mobile/expo-env.d.ts",
      "**/_generated/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            "vitest.config.ts",
            "packages/*/vitest.config.ts",
            "apps/mobile/jest.config.js",
            "packages/backend/vitest.config.ts",
          ],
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
    // Rule U5: hook rules in the app.
    files: ["apps/**/*.{ts,tsx}"],
    ...reactHooks.configs.flat["recommended-latest"],
  },
  {
    // Rule Q7: role/label locators, web-first assertions, no waitForTimeout.
    files: ["apps/mobile/e2e/**/*.ts"],
    ...playwright.configs["flat/recommended"],
    rules: {
      ...playwright.configs["flat/recommended"].rules,
      "playwright/no-wait-for-timeout": "error",
      "playwright/no-wait-for-selector": "error",
      "playwright/no-raw-locators": "error",
      "playwright/prefer-web-first-assertions": "error",
      "playwright/no-force-option": "error",
      "playwright/expect-expect": ["error", { assertFunctionNames: ["expectUnfiled"] }],
    },
  },
  {
    files: ["**/*.mjs", "**/*.js"],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ["**/*.config.js", "apps/mobile/plugins/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        module: "writable",
        require: "readonly",
        __dirname: "readonly",
        process: "readonly",
      },
    },
    // Tool configs (Metro, Jest) and Expo config plugins are CommonJS by the tools' own convention.
    rules: { "@typescript-eslint/no-require-imports": "off" },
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
    // Storage adapters run on phones and in the browser: no driver, framework
    // or Node import outside their tests (connections and channels are passed in).
    files: ["packages/store-*/src/**/*.ts"],
    ignores: ["packages/store-*/src/**/*.test.ts", "packages/store-*/src/testing/**"],
    rules: { "no-restricted-imports": ["error", { patterns: FRAMEWORK_IMPORTS }] },
  },
  {
    // Export formats are platform-free: the host saves the file (rule A1).
    files: ["packages/export-*/src/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: FRAMEWORK_IMPORTS }] },
  },
  {
    // Backend: every client-callable function goes through the signed-in
    // builders in convex/lib/functions.ts (which opt out with a comment).
    files: ["packages/backend/convex/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "./_generated/server",
              importNames: ["query", "mutation", "action"],
              message:
                "Use userQuery / userMutation from ./lib/functions (signed-in by construction).",
            },
            {
              name: "../_generated/server",
              importNames: ["query", "mutation", "action"],
              message:
                "Use userQuery / userMutation from ./lib/functions (signed-in by construction).",
            },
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
