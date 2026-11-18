import assert from "node:assert/strict";
import { test } from "node:test";
import { cryptoShuffle, upcomingQuarter } from "./models/raffle.model.js";

test("upcoming cycle uses America/Mexico_City quarter boundaries", () => {
  const beforeLocalNewYear = upcomingQuarter(new Date("2026-12-31T23:59:59.000Z"));
  assert.equal(beforeLocalNewYear.targetQuarter, "2027-Q1");
  assert.equal(beforeLocalNewYear.registrationClosesAt.toISOString(), "2027-01-01T06:00:00.000Z");

  const atLocalNewYear = upcomingQuarter(new Date("2027-01-01T06:00:00.000Z"));
  assert.equal(atLocalNewYear.targetQuarter, "2027-Q2");
  assert.equal(atLocalNewYear.registrationClosesAt.toISOString(), "2027-04-01T06:00:00.000Z");
});

test("cryptographic shuffle preserves every input exactly once", () => {
  const values = ["A1", "A2", "B1", "B2"];
  const shuffled = cryptoShuffle(values);
  assert.deepEqual([...shuffled].sort(), values);
  assert.deepEqual(values, ["A1", "A2", "B1", "B2"]);
});
