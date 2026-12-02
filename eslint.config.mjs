import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // vendored 上游源码(CLAUDE.md §3.4 / §8.6):Looseleaf 组件与 ink 引擎原样引入,
    // 不按本仓库的 lint 规则改写。Next 16 新增的 react-hooks 规则会报上游代码,
    // 修它等于改 vendored 源码,违反 §8.6,故整体排除。
    "src/components/ui/**",
    "src/lib/ink/**",
    "src/hooks/**",
  ]),
]);

export default eslintConfig;
