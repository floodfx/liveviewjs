const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

const viteEntryPath = path.resolve(__dirname, "src/vite/index.ts");
let cachedCompileTsx = null;
let cachedCompilerVersion = null;

function getCompilerVersion() {
  if (!cachedCompilerVersion) {
    const stat = fs.statSync(viteEntryPath);
    cachedCompilerVersion = `${stat.mtimeMs}:${stat.size}`;
  }
  return cachedCompilerVersion;
}

function getCompileTsxToLiveView() {
  if (!cachedCompileTsx) {
    const built = esbuild.buildSync({
      entryPoints: [viteEntryPath],
      bundle: true,
      write: false,
      format: "cjs",
      platform: "node",
      target: "node22",
      external: ["@babel/parser", "node:*"],
    });
    const code = built.outputFiles[0].text;
    const mod = { exports: {} };
    const fn = new Function("require", "module", "exports", "__filename", "__dirname", code);
    fn(require, mod, mod.exports, viteEntryPath, path.dirname(viteEntryPath));
    cachedCompileTsx = mod.exports.compileTsxToLiveView;
  }
  return cachedCompileTsx;
}

module.exports = {
  getCacheKey(sourceText, sourcePath, options) {
    return crypto
      .createHash("sha256")
      .update(sourceText)
      .update("\0")
      .update(sourcePath)
      .update("\0")
      .update(getCompilerVersion())
      .update("\0")
      .update(String(options?.configString ?? ""))
      .digest("hex");
  },

  process(sourceText, sourcePath) {
    const isTsx = /\.tsx$/i.test(sourcePath);
    const isJsx = /\.jsx$/i.test(sourcePath);
    let code = sourceText;
    let loader = "ts";

    if (isTsx || isJsx) {
      const compileTsxToLiveView = getCompileTsxToLiveView();
      code = compileTsxToLiveView(sourceText, sourcePath).code;
      loader = isTsx ? "ts" : "js";
    } else if (/\.m?js$|\.cjs$/i.test(sourcePath)) {
      loader = "js";
    }

    const result = esbuild.transformSync(code, {
      loader,
      format: "cjs",
      target: "node22",
      sourcemap: "inline",
      sourcefile: sourcePath,
    });

    return {
      code: result.code,
      map: result.map || null,
    };
  },
};
