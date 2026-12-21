export const p7NoGoFixture = Object.freeze({
  payload: Object.freeze({
    fixtureId: "p7-no-go-independent-fixture",
    contractVersion: "1.0.0",
    kind: "controlled-independent-no-go-rehearsal",
    liveArtifact: false,
    runtimeRegistration: false,
  }),
  signerId: "independent-fixture-signer",
  signature: Object.freeze({
    algorithm: "sha256-fixture-v1",
    value: "c5d439696d4bf84b5e0bb2fb853c51ad5608dbc88f691666fe25f1f9fdf480fc",
  }),
});

export const p7IndependentApproval = Object.freeze({
  payload: Object.freeze({
    approvalId: "p7-independent-no-go-approval",
    fixtureDigest: "a164715a9d4771e96645053903960be8b9e103060cb443806ffab59c6a121ef8",
    scope: "static no-go rehearsal only",
    decision: "approve-no-go-rehearsal",
    independent: true,
    activationApproved: false,
  }),
  signerId: "independent-human-approver",
  signature: Object.freeze({
    algorithm: "sha256-fixture-v1",
    value: "2a7c6b29c30b8dff2d80dc8b82b062836bb6930c5794870f1a5cfa3c3845ca59",
  }),
});
