import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  CONTROL_COMMANDS,
  normalizeDefaultRoutingScope,
  renderRoutingMatrixControl,
  renderRoutingStateSummary,
  renderControlCenterCards,
  renderControlCenterDashboard,
  getControlCenterScript,
} = require("../src/routingControlView.js");

test("Routing Matrix control renders enabled, disabled, and inherit states", () => {
  const globalOn = renderRoutingMatrixControl({
    isWorkspace: false,
    enabled: true,
    hasWorkspaceFile: true,
    refreshDisabled: false,
  });
  assert.match(globalOn, /<select id="routing-enabled"/);
  assert.match(globalOn, /<option value="on" selected>On<\/option>/);
  assert.doesNotMatch(globalOn, /<option value="inherit"/);

  const workspaceInherit = renderRoutingMatrixControl({
    isWorkspace: true,
    enabled: undefined,
    hasWorkspaceFile: true,
  });
  assert.match(workspaceInherit, /<option value="inherit" selected>Inherit Global<\/option>/);
  assert.match(workspaceInherit, /Routing Matrix Workspace setting/);

  const disabledWorkspace = renderRoutingMatrixControl({
    isWorkspace: true,
    enabled: false,
    hasWorkspaceFile: false,
    workspaceError: "Workspace settings unavailable",
  });
  assert.match(disabledWorkspace, /id="routing-enabled" disabled/);
  assert.match(disabledWorkspace, /<option value="off" selected>Off<\/option>/);
});

test("Rendered Control Center exposes every linked control and current routing state", () => {
  const html = renderControlCenterCards({
    enabled: true,
    scope: "workspace",
  });
  assert.match(html, /role="status" aria-live="polite"/);
  assert.match(html, /Routing Matrix: Enabled/);
  assert.match(html, /Workspace scope/);
  assert.equal((html.match(/data-control-command=/g) ?? []).length, 6);
  for (const control of ["matrix", "insights", "health", "evolution", "judge", "diagnostics"]) {
    assert.match(html, new RegExp(`data-control-command="${control}"`));
  }
  assert.deepEqual(CONTROL_COMMANDS, {
    matrix: "aro-mgmt.openModelSettings",
    insights: "aro-mgmt.openRoutingInsights",
    health: "aro-mgmt.openRoutingHealth",
    evolution: "aro-mgmt.openEvolution",
    judge: "aro-mgmt.openJudgeMetrics",
    diagnostics: "aro-mgmt.openDiagnostics",
  });
});

test("Rendered Control Center includes operational metrics, activity, actions, and inline controls", () => {
  const html = renderControlCenterDashboard({
    enabled: true,
    scope: "global",
    inventoryStatus: "Live",
    modelCount: 18,
    providerCount: 3,
    routeCount: 24,
    approvedCount: 19,
    judgeCount: 7,
    proposalCount: 2,
    agentCount: 12,
    activities: [
      { tone: "ready", title: "Aro · Generalist", detail: "Experience · approved" },
    ],
    nextActions: ["Review 2 Evolution proposals."],
  });
  assert.match(html, /Aro operational dashboard/);
  assert.match(html, /18/);
  assert.match(html, /24/);
  assert.match(html, /Recent activity/);
  assert.match(html, /Aro · Generalist/);
  assert.match(html, /Next actions/);
  assert.match(html, /Review 2 Evolution proposals/);
  assert.match(html, /data-dashboard-action="toggle-routing"/);
  assert.match(html, /data-dashboard-action="refresh-inventory"/);
  assert.equal((html.match(/data-control-command=/g) ?? []).length, 6);
});

test("Control Center DOM script posts existing command controls", () => {
  const handlers = new Map();
  const posted = [];
  const buttons = ["matrix", "insights", "health", "evolution", "judge", "diagnostics"].map(
    (control) => ({
      dataset: { controlCommand: control },
      addEventListener(type, handler) {
        handlers.set(control, handler);
      },
    }),
  );
  const dashboardActions = ["toggle-routing", "refresh-inventory"].map((action) => ({
    dataset: { dashboardAction: action },
    addEventListener(type, handler) {
      handlers.set(action, handler);
    },
  }));
  const document = {
    querySelectorAll(selector) {
      if (selector === "[data-control-command]") return buttons;
      if (selector === "[data-dashboard-action]") return dashboardActions;
      throw new Error(`Unexpected selector: ${selector}`);
    },
  };
  const script = getControlCenterScript().match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  vm.runInNewContext(script, {
    acquireVsCodeApi: () => ({
      postMessage: (message) => posted.push(JSON.parse(JSON.stringify(message))),
    }),
    document,
  });
  handlers.get("matrix")();
  handlers.get("diagnostics")();
  handlers.get("toggle-routing")();
  handlers.get("refresh-inventory")();
  assert.deepEqual(posted, [
    { type: "openControl", control: "matrix" },
    { type: "openControl", control: "diagnostics" },
    { type: "dashboardAction", action: "toggle-routing" },
    { type: "dashboardAction", action: "refresh-inventory" },
  ]);
});

test("Routing scope setting accepts only global or workspace", () => {
  assert.equal(normalizeDefaultRoutingScope("workspace"), "workspace");
  assert.equal(normalizeDefaultRoutingScope("global"), "global");
  assert.equal(normalizeDefaultRoutingScope("unknown"), "global");
});

test("Routing state summary renders disabled and global states", () => {
  assert.match(renderRoutingStateSummary({ enabled: false, scope: "global" }), /Routing Matrix: Disabled/);
  assert.match(renderRoutingStateSummary({ enabled: false, scope: "global" }), /Global scope/);
});
