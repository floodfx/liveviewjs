/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  collectCoverage: true,
  coverageDirectory: "coverage",
  testPathIgnorePatterns: ["/node_modules/", "/dist/"],
  coveragePathIgnorePatterns: ["/node_modules/", "/dist/"],
  roots: ["<rootDir>/src"],
  moduleFileExtensions: ["ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "node"],
  transform: {
    "^.+\\.[jt]sx?$": "<rootDir>/jest.transform.cjs",
  },
  transformIgnorePatterns: ["/node_modules/(?!(jose)/)"],
  moduleNameMapper: {
    "^liveviewjs$": "<rootDir>/src/index.ts",
    "^liveviewjs/jsx-runtime$": "<rootDir>/src/jsx/jsx-runtime.ts",
    "^liveviewjs/jsx-dev-runtime$": "<rootDir>/src/jsx/jsx-dev-runtime.ts",
    "^liveviewjs/web$": "<rootDir>/src/web/index.ts",
    "^liveviewjs/node$": "<rootDir>/src/node/index.ts",
    "^liveviewjs/bun$": "<rootDir>/src/bun/index.ts",
    "^liveviewjs/workerd$": "<rootDir>/src/workerd/index.ts",
    "^liveviewjs/wasm$": "<rootDir>/src/wasm/index.ts",
    "^liveviewjs/vite$": "<rootDir>/src/vite/index.ts",
  },
  snapshotFormat: {
    escapeString: true,
    printBasicPrototype: true,
  },
  verbose: false,
  coverageThreshold: {
    global: {
      branches: 75,
      functions: 75,
      lines: 80,
      statements: 80,
    },
  },
};
