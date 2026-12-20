import assert from "node:assert/strict";
import test from "node:test";
import {
  STATIC_ROUTING_MATRIX_FIXTURE,
  EMPTY_ROUTING_MATRIX_FIXTURE,
  PARTIAL_ROUTING_MATRIX_FIXTURE,
  INVALID_ROUTING_MATRIX_FIXTURE,
} from "./fixtures/routingMatrix.js";
import {
  normalizeDomainAssignments,
  normalizeModelPolicy,
  MODEL_POLICY_DOMAINS,
  DIFFICULTIES,
  resolveModelCandidatePool,
  APPROVED_PHASE2_CODE_EASY_FALLBACK,
  effectiveDisabledModels,
  isModelQuarantined,
} from "../src/agentManager.js";

test("approved Phase 2 Code/easy fallback is the MAI Flash identity", () => {
  assert.deepEqual(APPROVED_PHASE2_CODE_EASY_FALLBACK, {
    vendor: "copilot",
    id: "mai-code-2-flash",
  });
});

// Test suite for static Routing Matrix fixtures
test.describe("Routing Matrix Fixtures", () => {
  test("STATIC_ROUTING_MATRIX_FIXTURE has expected structure", () => {
    assert.strictEqual(STATIC_ROUTING_MATRIX_FIXTURE.version, 1);
    assert.strictEqual(STATIC_ROUTING_MATRIX_FIXTURE.enabled, true);
    assert.strictEqual(STATIC_ROUTING_MATRIX_FIXTURE.mode, "auto");
    assert.ok(STATIC_ROUTING_MATRIX_FIXTURE.domains);
    assert.ok(typeof STATIC_ROUTING_MATRIX_FIXTURE.domains === "object");
  });

  test("STATIC_ROUTING_MATRIX_FIXTURE domains are normalized", () => {
    const domains = STATIC_ROUTING_MATRIX_FIXTURE.domains;
    assert.ok(domains.Code);
    assert.ok(domains.Code.easy);
    assert.ok(domains.Code.standard);
    assert.ok(domains.Code.complex);
    assert.ok(domains.Infrastructure);
    assert.ok(domains.Infrastructure.easy);
    assert.ok(domains.Infrastructure.standard);
    assert.ok(domains.Infrastructure.complex);
  });

  test("EMPTY_ROUTING_MATRIX_FIXTURE has expected structure", () => {
    assert.strictEqual(EMPTY_ROUTING_MATRIX_FIXTURE.version, 1);
    assert.strictEqual(EMPTY_ROUTING_MATRIX_FIXTURE.enabled, false);
    assert.strictEqual(EMPTY_ROUTING_MATRIX_FIXTURE.mode, "manual");
    assert.ok(EMPTY_ROUTING_MATRIX_FIXTURE.domains);
    assert.strictEqual(Object.keys(EMPTY_ROUTING_MATRIX_FIXTURE.domains).length, 0);
  });

  test("PARTIAL_ROUTING_MATRIX_FIXTURE has expected structure", () => {
    assert.strictEqual(PARTIAL_ROUTING_MATRIX_FIXTURE.version, 1);
    assert.strictEqual(PARTIAL_ROUTING_MATRIX_FIXTURE.enabled, true);
    assert.strictEqual(PARTIAL_ROUTING_MATRIX_FIXTURE.mode, "auto");
    assert.ok(PARTIAL_ROUTING_MATRIX_FIXTURE.domains.Code);
    assert.ok(PARTIAL_ROUTING_MATRIX_FIXTURE.domains.Code.standard);
    assert.strictEqual(PARTIAL_ROUTING_MATRIX_FIXTURE.domains.Code.standard.length, 1);
  });

  test("INVALID_ROUTING_MATRIX_FIXTURE normalizes invalid entries", () => {
    const domains = INVALID_ROUTING_MATRIX_FIXTURE.domains;
    assert.ok(domains.Code);
    // Invalid entries should be filtered out by normalizeDomainAssignments
    assert.ok(domains.Code.easy);
    assert.strictEqual(domains.Code.easy.length, 1);
    assert.strictEqual(domains.Code.easy[0].vendor, "Microsoft");
    assert.strictEqual(domains.Code.easy[0].id, "gpt-4o-mini");
    // Empty vendor/id entries should be filtered out
    assert.ok(!domains.Code.standard || domains.Code.standard.length === 0);
  });
});

// Test suite for Routing Matrix normalization functions
test.describe("Routing Matrix Normalization", () => {
  test("normalizeDomainAssignments filters invalid entries", () => {
    const input = {
      Code: {
        easy: [null, { vendor: "Microsoft", id: "gpt-4o-mini" }, {}],
        standard: [{ vendor: "", id: "" }],
      },
    };
    const result = normalizeDomainAssignments(input);
    assert.ok(result.Code);
    assert.strictEqual(result.Code.easy.length, 1);
    assert.strictEqual(result.Code.easy[0].vendor, "Microsoft");
    assert.strictEqual(result.Code.easy[0].id, "gpt-4o-mini");
    assert.ok(!result.Code.standard || result.Code.standard.length === 0);
  });

  test("normalizeDomainAssignments preserves valid entries", () => {
    const input = {
      Code: {
        easy: [{ vendor: "Microsoft", id: "gpt-4o-mini" }],
        standard: [{ vendor: "Microsoft", id: "gpt-4o" }],
      },
    };
    const result = normalizeDomainAssignments(input);
    assert.strictEqual(result.Code.easy.length, 1);
    assert.strictEqual(result.Code.easy[0].vendor, "Microsoft");
    assert.strictEqual(result.Code.easy[0].id, "gpt-4o-mini");
    assert.strictEqual(result.Code.standard.length, 1);
    assert.strictEqual(result.Code.standard[0].vendor, "Microsoft");
    assert.strictEqual(result.Code.standard[0].id, "gpt-4o");
  });

  test("normalizeModelPolicy with domains", () => {
    const input = {
      enabled: true,
      mode: "auto",
      domains: {
        Code: {
          easy: [{ vendor: "Microsoft", id: "gpt-4o-mini" }],
        },
      },
    };
    const result = normalizeModelPolicy(input);
    assert.strictEqual(result.enabled, true);
    assert.strictEqual(result.mode, "auto");
    assert.ok(result.domains.Code);
    assert.strictEqual(result.domains.Code.easy.length, 1);
  });
});

// Test suite for Routing Matrix constants
test.describe("Routing Matrix Constants", () => {
  test("MODEL_POLICY_DOMAINS includes expected domains", () => {
    assert.ok(Array.isArray(MODEL_POLICY_DOMAINS));
    assert.ok(MODEL_POLICY_DOMAINS.includes("Code"));
    assert.ok(MODEL_POLICY_DOMAINS.includes("Infrastructure"));
  });

  test("DIFFICULTIES includes expected levels", () => {
    assert.ok(Array.isArray(DIFFICULTIES));
    assert.ok(DIFFICULTIES.includes("easy"));
    assert.ok(DIFFICULTIES.includes("standard"));
    assert.ok(DIFFICULTIES.includes("complex"));
  });
});

// Test suite for capability derivation and policy inheritance
test.describe("Routing Candidate Pool Resolution", () => {
  test("resolveModelCandidatePool does not fall back to the General domain", () => {
    const policy = {
      version: 1,
      enabled: true,
      mode: "auto",
      domains: {},
    };
    
    const target = {
      domain: "Code",
      difficulty: "easy",
    };
    
    // No capabilities provided - should return none
    let result = resolveModelCandidatePool(policy, target, []);
    assert.strictEqual(result.source, "none");
    assert.strictEqual(result.candidates.length, 0);
    
    const capabilities = [
      { vendor: "Microsoft", id: "gpt-4o-mini", domain: "General", difficulty: "easy" },
    ];
    
    result = resolveModelCandidatePool(policy, target, capabilities);
    assert.strictEqual(result.source, "none");
    assert.strictEqual(result.candidates.length, 0);
  });

  test("resolveModelCandidatePool does not fallback when domain is General", () => {
    const policy = {
      version: 1,
      enabled: true,
      mode: "auto",
      domains: {},
    };
    
    const target = {
      domain: "General",
      difficulty: "easy",
    };
    
    const capabilities = [
      { vendor: "Microsoft", id: "gpt-4o-mini", domain: "General", difficulty: "easy" },
    ];
    
    const result = resolveModelCandidatePool(policy, target, capabilities);
    assert.strictEqual(result.source, "capability");
    assert.strictEqual(result.candidates.length, 1);
  });

  test("resolveModelCandidatePool preserves disabled/manual/quarantine behavior", () => {
    const policy = {
      version: 1,
      enabled: false, // disabled
      mode: "manual",
      domains: {},
    };
    
    const target = {
      domain: "Code",
      difficulty: "easy",
    };
    
    const capabilities = [
      { vendor: "Microsoft", id: "gpt-4o-mini", domain: "General", difficulty: "easy" },
    ];
    
    const result = resolveModelCandidatePool(policy, target, capabilities);
    assert.strictEqual(result.source, "none");
    assert.ok(!result.candidates || result.candidates.length === 0);
  });

  test("per-domain mode overrides the system mode for candidate derivation", () => {
    const capabilities = [
      { vendor: "Microsoft", id: "code-model", domain: "Code", difficulty: "easy" },
    ];
    const target = { domain: "Code", difficulty: "easy" };

    const autoPolicy = {
      enabled: true,
      mode: "manual",
      modes: { system: "manual", domains: { Code: "auto" } },
      domains: {},
    };
    const autoResult = resolveModelCandidatePool(autoPolicy, target, capabilities);
    assert.strictEqual(autoResult.source, "capability");
    assert.deepEqual(autoResult.candidates, [
      { vendor: "Microsoft", id: "code-model" },
    ]);

    const manualPolicy = {
      enabled: true,
      mode: "auto",
      modes: { system: "auto", domains: { Code: "manual" } },
      domains: {},
    };
    const manualResult = resolveModelCandidatePool(manualPolicy, target, capabilities);
    assert.strictEqual(manualResult.source, "none");
    assert.deepEqual(manualResult.candidates ?? [], []);
  });

  test("workspace replacement and explicit [] preserve inheritance boundaries", () => {
    const model = { vendor: "Microsoft", id: "workspace-model" };
    const policy = {
      enabled: true,
      mode: "auto",
      domains: { Code: { easy: [{ vendor: "Microsoft", id: "global-model" }] } },
      workspacePolicy: {
        mode: "auto",
        domains: { Code: { easy: [model] } },
      },
    };
    const target = { domain: "Code", difficulty: "easy" };
    const replaced = resolveModelCandidatePool(policy, target, []);
    assert.strictEqual(replaced.candidates[0].vendor, model.vendor);
    assert.strictEqual(replaced.candidates[0].id, model.id);

    policy.workspacePolicy.domains.Code.easy = [];
    assert.strictEqual(
      resolveModelCandidatePool(policy, target, []).source,
      "workspace",
    );
    assert.deepEqual(
      resolveModelCandidatePool(policy, target, []).candidates,
      [],
    );
  });

  test("workspace disable inheritance and quarantine state remain effective", () => {
    const globalModel = { vendor: "Microsoft", id: "global-disabled" };
    const workspaceModel = { vendor: "Microsoft", id: "workspace-disabled" };
    assert.deepEqual(
      effectiveDisabledModels(
        { disabledModels: [globalModel] },
        { disabledModels: [workspaceModel] },
      ),
      [globalModel, workspaceModel],
    );
    assert.deepEqual(
      effectiveDisabledModels(
        { disabledModels: [globalModel] },
        { disabledModels: null },
      ),
      [globalModel],
    );

    const quarantinedModel = { vendor: "Microsoft", id: "quarantined" };
    assert.strictEqual(isModelQuarantined({
      "Microsoft\u0000quarantined": {
        vendor: "Microsoft",
        id: "quarantined",
        quarantinedUntil: 2000,
      },
    }, quarantinedModel, 1000), true);
    assert.strictEqual(isModelQuarantined({
      "Microsoft\u0000quarantined": {
        vendor: "Microsoft",
        id: "quarantined",
        quarantinedUntil: 1000,
      },
    }, quarantinedModel, 1000), false);
  });
});