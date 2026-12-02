// 让 node 直接 import 仓库里的 .ts(依赖 Node 26 的 --experimental-strip-types,
// 默认开启)。补两件事,使 Next 风格的 import 能在纯 Node 下跑通:
// 1. `@/...` 别名 -> `./src/...`
// 2. 无扩展名的相对 import 解析到 .ts/.tsx
import { registerHooks } from "node:module";
import { extname, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

registerHooks({
  resolve(specifier, context, nextResolve) {
    // @/ 别名
    if (specifier.startsWith("@/")) {
      const mapped = specifier.slice(2);
      const base = resolve(ROOT, "src");
      for (const ext of [".ts", ".tsx", ".mjs", ".js", "/index.ts", "/index.tsx"]) {
        try {
          return nextResolve(pathToFileURL(base + "/" + mapped + ext).href, context);
        } catch {
          /* try next */
        }
      }
    }
    // 无扩展名相对 import
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && extname(specifier) === "") {
      const parent = dirname(fileURLToPath(context.parentURL));
      for (const ext of [".ts", ".tsx", ".mjs", ".js"]) {
        try {
          return nextResolve(pathToFileURL(resolve(parent, specifier + ext)).href, context);
        } catch {
          /* try next ext */
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
