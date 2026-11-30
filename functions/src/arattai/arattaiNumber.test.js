// The CommonJS normalizePhone (provider.js) and the shared arattaiNumber (shared/phone.mjs,
// used by the web app) must give byte-identical output: stored chat ids and teacher sign-in
// lookup hashes are built from it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizePhone } = require("./provider");

const CASES = {
  "9876543210": "919876543210",
  "98765 43210": "919876543210",
  "09876543210": "919876543210",
  "+91 98765 43210": "919876543210",
  "919876543210": "919876543210",
  "0091 98765 43210": "00919876543210",
  "+1 (415) 555-0100": "14155550100",
  "12345": "12345",
  "": "",
  "u12345": "12345",
};

test("provider normalizePhone keeps its pinned output", () => {
  for (const [input, want] of Object.entries(CASES)) assert.equal(normalizePhone(input), want, input);
  assert.equal(normalizePhone(null), "");
  assert.equal(normalizePhone(undefined), "");
});

test("shared arattaiNumber matches provider normalizePhone", async () => {
  const { arattaiNumber } = await import("../shared/phone.mjs");
  for (const input of [...Object.keys(CASES), null, undefined, 9876543210]) {
    assert.equal(arattaiNumber(input), normalizePhone(input), String(input));
  }
});
