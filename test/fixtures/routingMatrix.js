// Static deterministic Routing Matrix fixtures for testing
// These are minimal, reversible, and do not alter existing behavior

// Static fixture: a deterministic Routing Matrix configuration
const STATIC_ROUTING_MATRIX_FIXTURE = {
  version: 2,
  enabled: true,
  mode: "auto",
};

// Static fixture: empty Routing Matrix
const EMPTY_ROUTING_MATRIX_FIXTURE = {
  version: 2,
  enabled: false,
  mode: "auto",
};

// Static fixture: partial Routing Matrix (only one domain)
const PARTIAL_ROUTING_MATRIX_FIXTURE = {
  version: 2,
  enabled: true,
  mode: "auto",
};

// Static fixture: Routing Matrix with invalid entries (should be normalized)
const INVALID_ROUTING_MATRIX_FIXTURE = {
  version: 2,
  enabled: true,
  mode: "auto",
};

module.exports = {
  STATIC_ROUTING_MATRIX_FIXTURE,
  EMPTY_ROUTING_MATRIX_FIXTURE,
  PARTIAL_ROUTING_MATRIX_FIXTURE,
  INVALID_ROUTING_MATRIX_FIXTURE,
};