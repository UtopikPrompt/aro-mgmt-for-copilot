// Static deterministic Routing Matrix fixtures for testing
// These are minimal, reversible, and do not alter existing behavior

const { normalizeDomainAssignments } = require("../../src/agentManager");

// Static fixture: a deterministic Routing Matrix configuration
const STATIC_ROUTING_MATRIX_FIXTURE = {
  version: 1,
  enabled: true,
  mode: "auto",
  domains: normalizeDomainAssignments({
    "Code": {
      easy: [{ vendor: "Microsoft", id: "gpt-4o-mini" }],
      standard: [{ vendor: "Microsoft", id: "gpt-4o" }],
      complex: [{ vendor: "OpenAI", id: "gpt-4" }],
    },
    "Infrastructure": {
      easy: [{ vendor: "Microsoft", id: "gpt-4o-mini" }],
      standard: [{ vendor: "Microsoft", id: "gpt-4o" }],
      complex: [{ vendor: "Anthropic", id: "claude-3-sonnet" }],
    },
  }),
};

// Static fixture: empty Routing Matrix
const EMPTY_ROUTING_MATRIX_FIXTURE = {
  version: 1,
  enabled: false,
  mode: "manual",
  domains: normalizeDomainAssignments({}),
};

// Static fixture: partial Routing Matrix (only one domain)
const PARTIAL_ROUTING_MATRIX_FIXTURE = {
  version: 1,
  enabled: true,
  mode: "auto",
  domains: normalizeDomainAssignments({
    "Code": {
      standard: [{ vendor: "Microsoft", id: "gpt-4o" }],
    },
  }),
};

// Static fixture: Routing Matrix with invalid entries (should be normalized)
const INVALID_ROUTING_MATRIX_FIXTURE = {
  version: 1,
  enabled: true,
  mode: "auto",
  domains: normalizeDomainAssignments({
    "Code": {
      easy: [null, { vendor: "Microsoft", id: "gpt-4o-mini" }, {}],
      standard: [{ vendor: "", id: "" }],
    },
  }),
};

module.exports = {
  STATIC_ROUTING_MATRIX_FIXTURE,
  EMPTY_ROUTING_MATRIX_FIXTURE,
  PARTIAL_ROUTING_MATRIX_FIXTURE,
  INVALID_ROUTING_MATRIX_FIXTURE,
};