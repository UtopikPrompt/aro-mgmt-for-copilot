import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

import {
  p7IndependentApproval,
  p7NoGoFixture,
} from "./fixtures/p7NoGoRehearsal.mjs";

const require = createRequire(import.meta.url);
const phase7 = require("../src/phase7Readiness.js");

test("P7 rehearsal follows the controlled independent NO-GO sequence", () => {
  const record = phase7.createP7NoGoRehearsal({
    fixture: p7NoGoFixture,
    approval: p7IndependentApproval,
  });

  assert.deepEqual(record.sequence, [
    "structural-boundary-identity-false",
    "signed-fixture-independent-approval",
    "executor-disabled",
    "p4-all-blocked",
    "p5-p6-unavailable",
    "blocked-zero-mutation-no-go",
  ]);
  assert.equal(record.structuralBoundary.identityEqual, false);
  assert.equal(record.structuralBoundary.independentlyVerified, false);
  assert.notEqual(record.signedFixture.signerId, record.independentApproval.signerId);
  assert.equal(record.executor.enabled, false);
  assert.equal(record.executor.p3AdapterCallCount, 0);
  assert.equal(record.executor.mutationCount, 0);
  assert.ok(record.phase4.capabilities.every((item) => item.state === "blocked"));
  assert.equal(record.phase5.state, "unavailable");
  assert.equal(record.phase6.state, "unavailable");
  assert.equal(record.result.state, "blocked");
  assert.equal(record.result.decision, "NO-GO");
  assert.equal(record.result.mutationCount, 0);
  assert.equal(record.result.promotion, false);
  assert.equal(record.result.activation, false);
  assert.deepEqual(phase7.validateP7NoGoRehearsal(record), {
    valid: true,
    reason: null,
  });
});

test("P7 validator rejects identity fixture approval or execution changes", () => {
  const record = phase7.createP7NoGoRehearsal({
    fixture: p7NoGoFixture,
    approval: p7IndependentApproval,
  });
  const invalidRecords = [
    {
      ...record,
      structuralBoundary: {
        ...record.structuralBoundary,
        identityEqual: true,
      },
    },
    {
      ...record,
      signedFixture: {
        ...record.signedFixture,
        signerId: "tampered",
      },
    },
    {
      ...record,
      executor: {
        ...record.executor,
        p3AdapterCallCount: 1,
      },
    },
    {
      ...record,
      phase4: {
        ...record.phase4,
        capabilities: record.phase4.capabilities.map((item, index) =>
          index === 0 ? { ...item, state: "available" } : item),
      },
    },
    {
      ...record,
      result: {
        ...record.result,
        mutationCount: 1,
      },
    },
  ];

  assert.ok(invalidRecords.every((value) =>
    phase7.validateP7NoGoRehearsal(value).valid === false));
});

test("P5 or P6 availability and any promotion or activation fail closed", () => {
  const record = phase7.createP7NoGoRehearsal({
    fixture: p7NoGoFixture,
    approval: p7IndependentApproval,
  });
  for (const changed of [
    { ...record, phase5: { ...record.phase5, available: true } },
    { ...record, phase6: { ...record.phase6, promotion: true } },
    { ...record, result: { ...record.result, activation: true } },
  ]) {
    assert.equal(phase7.validateP7NoGoRehearsal(changed).valid, false);
  }
});

test("P7 readiness evidence records the static NO-GO rehearsal", async () => {
  const [evidence, readiness, plan, readme, implementationPlan] = await Promise.all([
    readFile("docs/phase-7-evidence.md", "utf8"),
    readFile("docs/phase-7-readiness-package.md", "utf8"),
    readFile("docs/self-improvement-phase-plan.md", "utf8"),
    readFile("README.md", "utf8"),
    readFile("docs/self-improvement-implementation-plan.md", "utf8"),
  ]);

  assert.match(evidence, /NO-GO/);
  assert.match(evidence, /zero mutation/i);
  assert.match(evidence, /zero P3 adapter calls/i);
  assert.match(evidence, /test\/phase7DistributionCompatibility\.test\.mjs/);
  assert.match(readiness, /standalone and paired/i);
  assert.match(readiness, /executor.*disabled/i);
  assert.match(plan, /controlled independent NO-GO rehearsal/i);
  assert.match(readme, /Phase 7 controlled NO-GO readiness/);
  assert.doesNotMatch(readme, /Phase 7 candidate readiness package/);
  assert.match(implementationPlan, /CONTROLLED INDEPENDENT STATIC REHEARSAL \/ \*\*NO-GO\*\*/);
  assert.doesNotMatch(implementationPlan, /Phase 7 candidate readiness is GO/);
});
