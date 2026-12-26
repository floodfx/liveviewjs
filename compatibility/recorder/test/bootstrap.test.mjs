import assert from "node:assert/strict";
import test from "node:test";
import {
  checkVersionMatch,
  extractSemverParts,
  parseToolVersions,
} from "../../../scripts/compatibility-bootstrap.mjs";

test("parseToolVersions parses .tool-versions entries and ignores comments and blank lines", () => {
  const parsed = parseToolVersions(`
    # pinned toolchains
    erlang 28.1.1
    elixir 1.19.5-otp-28 # inline comment

    nodejs 24.12.0
  `);

  assert.deepEqual(parsed, {
    erlang: "28.1.1",
    elixir: "1.19.5-otp-28",
    nodejs: "24.12.0",
  });
});

test("extractSemverParts handles v-prefixes, OTP suffixes, and major-only strings", () => {
  assert.deepEqual(extractSemverParts("v24.12.0"), { major: 24, minor: 12, patch: 0 });
  assert.deepEqual(extractSemverParts("1.19.5-otp-28"), { major: 1, minor: 19, patch: 5 });
  assert.deepEqual(extractSemverParts("28"), { major: 28, minor: null, patch: null });
  assert.equal(extractSemverParts("invalid"), null);
});

test("checkVersionMatch compares versions at major, major.minor, and exact precision", () => {
  assert.equal(checkVersionMatch("v24.12.0", "24.12.0", "major"), true);
  assert.equal(checkVersionMatch("v24.0.1", "24.12.0", "major"), true);
  assert.equal(checkVersionMatch("v22.14.0", "24.12.0", "major"), false);

  assert.equal(checkVersionMatch("28", "28.1.1", "major"), true);
  assert.equal(checkVersionMatch("27", "28.1.1", "major"), false);

  assert.equal(checkVersionMatch("1.19.5", "1.19.5-otp-28", "major.minor"), true);
  assert.equal(checkVersionMatch("1.19.0", "1.19.5-otp-28", "major.minor"), true);
  assert.equal(checkVersionMatch("1.18.4", "1.19.5-otp-28", "major.minor"), false);

  assert.equal(checkVersionMatch("1.19.5", "1.19.5-otp-28", "exact"), true);
  assert.equal(checkVersionMatch("1.19.4", "1.19.5-otp-28", "exact"), false);

  assert.equal(checkVersionMatch("", "24.12.0", "major"), false);
  assert.equal(checkVersionMatch(null, "24.12.0", "major"), false);
});
