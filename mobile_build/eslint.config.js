import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**", ".expo/**"],
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  {
    // Expo's Metro and webpack configuration loaders on Windows require CommonJS here.
    // Scope this compatibility exception only to those two build configuration files.
    files: ["metro.config.js", "webpack.config.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
);
