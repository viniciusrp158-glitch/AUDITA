import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "aluno/.next/**",
      "aluno/next-env.d.ts",
      "site/.next/**",
      "site/out/**",
      "site/next-env.d.ts",
      "out/**",
      "build/**",
      "next-env.d.ts",
      "supabase/functions/**",
      "supabase/functions-dev/**",
      "robos/node_modules/**",
      "robos/dist/**",
    ],
  },
];

export default eslintConfig;
