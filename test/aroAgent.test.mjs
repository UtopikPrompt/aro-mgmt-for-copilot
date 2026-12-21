import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const aroAgent = fs.readFileSync(path.join(root, "agents", "Aro.agent.md"), "utf8");
const preflightJudgeAgent = fs.readFileSync(path.join(root, "agents", "PreflightJudge.agent.md"), "utf8");
const qualityJudgeAgent = fs.readFileSync(path.join(root, "agents", "QualityJudge.agent.md"), "utf8");
const generalistAgent = fs.readFileSync(path.join(root, "agents", "Generalist.agent.md"), "utf8");
const executionFlow = fs.readFileSync(path.join(root, "docs", "approved-execution-flow.md"), "utf8");
const frontmatter = aroAgent.match(/^---\r?\n([\s\S]*?)\r?\n---/m)?.[1];
const researcherAgent = fs.readFileSync(
  path.join(root, "agents", "ModelCapabilityResearcher.agent.md"),
  "utf8",
);
const researcherFrontmatter = researcherAgent.match(/^---\r?\n([\s\S]*?)\r?\n---/m)?.[1];
const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

test("Aro leaves its Chat model to the current VS Code selection", () => {
  assert.ok(frontmatter, "Aro agent frontmatter must be present");
  assert.doesNotMatch(frontmatter, /^model(?:-policy)?:/m);
  assert.match(aroAgent, /Aro must never delegate work to itself/);
  assert.match(aroAgent, /Aro · Generalist/);
});

test("Aro Management contributes the Generalist fallback with its full tool inventory", () => {
  assert.ok(manifest.contributes.chatAgents.some((agent) =>
    agent.path === "./agents/Generalist.agent.md"));
  assert.match(generalistAgent, /^tools: \[ "\*" \]$/m);
  assert.match(generalistAgent, /^name:\s*"Aro · Generalist"/m);
});

test("Aro is the sole owner of Judge context and verdict recording", () => {
  assert.match(frontmatter, /aroRecordJudgeVerdict/);
  assert.match(frontmatter, /aroBeginJudgeContext/);
  assert.doesNotMatch(preflightJudgeAgent, /aroBeginJudgeContext|aroRecordJudgeVerdict/);
  assert.doesNotMatch(qualityJudgeAgent, /aroBeginJudgeContext|aroRecordJudgeVerdict/);
  assert.match(aroAgent, /Aro is the sole owner of Judge-context writes and verdict recording/);
  assert.equal(
    manifest.contributes.chatAgents.filter((agent) => /Judge/i.test(agent.path)).length,
    2,
  );
});

test("phase-specific judges are split by exact review phase", () => {
  assert.match(preflightJudgeAgent, /ONLY PREFLIGHT/);
  assert.doesNotMatch(preflightJudgeAgent, /Review phase: FINAL/);
  assert.match(qualityJudgeAgent, /ONLY FINAL/);
  assert.doesNotMatch(qualityJudgeAgent, /Review phase: PREFLIGHT/);
  assert.match(aroAgent, /Route PREFLIGHT work to `Aro · Preflight Judge`/);
  assert.match(aroAgent, /FINAL work to `Aro · Quality Judge`/);
});

test("Aro requires dispatched workers to verify and follow project precedent", () => {
  const aro = aroAgent.replace(/\s+/g, " ");
  assert.match(
    aro,
    /Before implementation or mutation, require the assigned worker to check whether the project already implements a similar capability or pattern/,
  );
  assert.match(
    aro,
    /reuse or extend the repository-native implementation where appropriate/,
  );
  assert.match(
    aro,
    /Aro must state the required prior-art scope and ask the worker to report the matching files/,
  );
});

test("Aro prevents host memory mutations and invalid read ranges during delegation", () => {
  assert.match(
    aroAgent,
    /Never call host memory, preference, or voting tools during ordinary routing,/,
  );
  assert.match(
    aroAgent,
    /A worker dispatch is not authorization\s+for memory maintenance/,
  );
  assert.match(
    aroAgent,
    /Use a memory mutation or vote only when the user explicitly requests that\s+maintenance/,
  );
  assert.match(
    aroAgent,
    /If either bound is unknown, the worker must omit the range and use the\s+read\/view tool's whole-file\/default read/,
  );
  assert.match(
    aroAgent,
    /never send a negative line value or\s+`-1` sentinel/,
  );
});

test("Judge grounds rejections in evidence and Aro explains them to the user", () => {
  assert.match(
    qualityJudgeAgent,
    /For REJECTED, identify the specific defect and cite supporting evidence/,
  );
  assert.match(
    aroAgent,
    /For `REJECTED`, tell the user the Judge's specific defect, why it warrants\s+rejection, and the supporting evidence cited in the verdict\./,
  );
  assert.match(
    aroAgent.replace(/\s+/g, " "),
    /Then offer one bounded remediation grounded in that defect and evidence, stating its proposed scope and how it addresses the defect\. This is a proposal only: do not edit, retry, or escalate automatically\. Obtain authorization before a materially different retry, escalation, or mutating execution not already authorized\./,
  );
  assert.match(
    aroAgent.replace(/\s+/g, " "),
    /If no safe, evidence-based remediation can be identified, say what information is missing instead of guessing\./,
  );
});

test("Aro and Judge distinguish direct authorization from proposals and missing scope", () => {
  const aro = aroAgent.replace(/\s+/g, " ");
  const judge = preflightJudgeAgent.replace(/\s+/g, " ");
  assert.match(aro, /A direct instruction to perform bounded work is authorization for that work and its necessary routine steps; do not request it again/);
  assert.match(aro, /For work requiring preflight, execute only after an `APPROVED` preflight and all applicable gates/);
  assert.match(aro, /retain required preflight and final review where applicable, and honor mandatory platform consent/);
  assert.match(aro, /Stop for genuinely material ambiguity or missing authorization, including for a materially different retry or an action outside the requested scope/);
  assert.match(aro, /Destructive effects require explicit authorization for the specific operation and target; a direct request that supplies it is sufficient without another confirmation/);
  assert.match(aro, /A request only for a proposal does not authorize execution/);
  assert.match(aro, /Convey the user's direct authorization, its exact scope, and applicable limits to each worker/);
  assert.match(aro, /General task authorization is not approval to discard edits/);
  assert.doesNotMatch(aro, /wait for the user's approval/);
  assert.match(judge, /A direct instruction to perform bounded work authorizes that work and necessary routine steps with reasonable defaults/);
  assert.match(judge, /A proposal-only request does not authorize execution, and Judge approval is not user authorization/);
  assert.match(judge, /material ambiguity, out-of-scope actions, materially different retries, or destructive effects not explicitly authorized for the specific operation and target/);
  assert.match(judge, /do not demand another confirmation when the direct request already supplies the required authorization/);
});

test("Aro and Judges preserve and reassess unexpected worktree changes", () => {
  const aro = aroAgent.replace(/\s+/g, " ");
  const preflight = preflightJudgeAgent.replace(/\s+/g, " ");
  const quality = qualityJudgeAgent.replace(/\s+/g, " ");

  assert.match(aro, /Treat unexpected file\/worktree changes.*manual user changes or parallel-session changes/i);
  assert.match(aro, /never infer agent error/i);
  assert.match(aro, /re-inspect current status and diffs and reassess the intended scope/i);
  assert.match(aro, /Preserve unrelated work.*never overwrite, revert, reset, restore, clean/i);
  assert.match(aro, /Continue only where intended edits remain non-overlapping and unambiguous/i);
  assert.match(aro, /stop and report the affected files plus the smallest decision needed/i);

  assert.match(preflight, /Require every execution plan to treat unexpected file\/worktree changes/i);
  assert.match(preflight, /possibly manual user changes or parallel-session changes/i);
  assert.match(preflight, /re-inspect current status and diffs before continuing/i);
  assert.match(preflight, /A plan missing this requirement has a preflight gap/i);

  assert.match(quality, /Verify this rule against actual diffs, side effects, and final worktree state/i);
  assert.match(quality, /unexpected file\/worktree changes may be manual user changes or parallel-session changes/i);
  assert.match(quality, /Continued edits must be non-overlapping and unambiguous/i);
  assert.match(quality, /Missing evidence for this criterion is not approval/i);
});

test("Aro separates authorized execution from the read-only preflight plan", () => {
  const aro = aroAgent.replace(/\s+/g, " ");
  assert.match(aro, /For work requiring preflight, the initial specialist invocation is read-only and plan-only: prohibit execution and mutation until Judge approves the preflight/);
  assert.match(aro, /Communicate that the user has authorized the exact scoped execution, when applicable, but that authorization does not permit acting before preflight approval/);
  assert.match(aro, /Keep preflight plan revisions read-only and plan-only as well/);
  assert.match(aro, /After an `APPROVED` preflight, dispatch execution of the exact authorized scope without asking the user again; preserve mandatory external permissions and resolve any needed scope decisions/);
  assert.match(aro, /Aro may apply an internal consistency check only for low-risk, easy information\. It must not substitute consistency checks for specialist or Judge gates on complex, correctness-sensitive, or consequential work/);
});

test("Aro uses both Judge gates for complex work and consequential mutations", () => {
  const aro = aroAgent.replace(/\s+/g, " ");
  assert.match(aro, /Complex requests: use Judge for both plan preflight and final review\. For non-mutating complex requests only, the user may explicitly authorize bypassing a gate unless a task-specific gate is mandatory/);
  assert.match(aro, /Consequential mutations, including destructive, security-sensitive, or externally impactful operations, require Judge plan preflight, user authorization, specialist execution, and Judge final review\. Neither direct authorization nor an explicit request to bypass a gate waives either Judge gate/);
  assert.match(aro, /For work requiring preflight, execute only after an `APPROVED` preflight and all applicable gates/);
  assert.match(aro, /Aro must invoke Judge for complex, correctness-sensitive, or consequential plan\/final gates when exposed/);
  assert.doesNotMatch(aro, /Mutating requests: always require Judge plan preflight/);
  assert.doesNotMatch(aro, /when any work is mutating/);
});

test("Aro selects the easy flow for safe local branch and small change scenarios", () => {
  const aro = aroAgent.replace(/\s+/g, " ");
  const flow = executionFlow.replace(/\s+/g, " ");
  assert.match(aro, /explicitly authorized, bounded, reversible, low-risk local task, dispatch one suitable worker to execute and validate the scope, then check its result against the acceptance criteria and evidence\. No separate Judge is required unless a task-specific gate applies/);
  assert.match(aro, /creating and checking out a new branch at current HEAD in one or more repositories can be Easy when explicitly authorized and local, provided the worker verifies existing edits are preserved and stops before any overwrite/);
  assert.match(aro, /Multiple steps, files, repositories, dependent stages, or workers alone do not make work Complex/);
  assert.match(aro, /small documentation correction or localized code change can qualify when it has no consequential behavior or external effects and can be validated and reverted safely/);
  assert.match(flow, /worker verifies existing edits are preserved and stops before overwrite/);
  assert.match(flow, /Multiple steps, files, repositories, stages, or workers alone do not make a task complex/);
});

test("Aro escalates risky changes and stops for missing authority or changed evidence", () => {
  const aro = aroAgent.replace(/\s+/g, " ");
  const flow = executionFlow.replace(/\s+/g, " ");
  assert.match(aro, /A consequential code change belongs here, even if it is small/);
  assert.match(aro, /A reset requires explicit authorization for the specific destructive operation and target; a push requires explicit authorization for that external effect\. Both require the consequential-mutation gates/);
  assert.match(aro, /Do not reset, overwrite edits, push, or perform an out-of-scope action as a routine part of branch creation/);
  assert.match(aro, /A proposal-only request never authorizes execution, even for an Easy task/);
  assert.match(aro, /Reassess the flow when new evidence changes these factors, and stop before proceeding if a newly required gate or authorization is missing/);
  assert.match(aro, /worker to stop and report evidence that changes the risk, scope, or required authorization/);
  assert.match(flow, /A small consequential code change still requires the higher gates/);
  assert.match(aro, /When neither specialist nor Judge is available, report the blocker and uncertainty; do not fabricate an approved result/);
  assert.match(flow, /A proposal-only request does not authorize execution/);
});

test("Aro decomposes composite work and coordinates suitable exposed specialists", () => {
  const normalizedAroAgent = aroAgent.replace(/\s+/g, " ");
  assert.match(aroAgent, /Every domain question is delegated/);
  assert.match(normalizedAroAgent, /choose the most specific suitable exposed specialist/i);
  assert.match(normalizedAroAgent, /For a composite request, decompose it into bounded subtasks and route each subtask to the best-fit exposed specialist/);
  assert.match(normalizedAroAgent, /Dispatch independent read-only subtasks in parallel/);
  assert.match(normalizedAroAgent, /For independent mutation subtasks, dispatch in parallel only if explicitly authorized, low-risk, reversible, and with no shared files\/resources\/dependencies/);
  assert.match(normalizedAroAgent, /Serialize subtasks with shared files\/resources\/dependencies/);
  assert.match(normalizedAroAgent, /Retain existing preflight and final Judge gates for consequential, destructive, security-sensitive, or externally impactful mutations/);
  assert.match(normalizedAroAgent, /Resolve Routing Matrix and tool coverage per subtask before dispatch/);
  assert.match(normalizedAroAgent, /Reuse a specialist for coherent parallel work to avoid duplicate rediscovery/);
  assert.match(normalizedAroAgent, /Run dependent subtasks in order/);
  assert.match(normalizedAroAgent, /check each result against its subtask's acceptance criteria/);
  assert.match(normalizedAroAgent, /Resolve Routing Matrix policy separately for every worker invocation/);
  assert.match(normalizedAroAgent, /do not force extra agents for a simple request/);
});

test("Aro makes dispatch and access status transparent", () => {
  assert.match(aroAgent, /Before each worker invocation, briefly tell the user which exposed worker is\s+selected and the bounded task it will perform/);
  assert.match(aroAgent, /neither lookup means the worker has\s+started/);
  assert.match(aroAgent, /do not call the tool unfiltered or ask permission to read a broader\s+result/);
  assert.match(aroAgent, /no catalog result was read, and that the affected dispatch is stopping/);
  assert.match(aroAgent, /describe that access as\s+pending until the user responds/);
  assert.match(aroAgent, /do not call it\s+without a selector as a fallback or ask permission to read the full catalog/i);
  assert.match(aroAgent, /tell the user that the exposed tool schema\s+lacks the required selector/);
});

test("Aro narrates concise results without losing required disclosures or artifacts", () => {
  const text = aroAgent.replace(/\s+/g, " ");
  assert.match(text, /name it and quote a short relevant excerpt of its reply/);
  assert.match(text, /Preserve the full content of any user-requested artifact and any required evidence or disclosure/);
  assert.match(text, /Narrate the result in Aro's own natural voice, integrating named workers/);
  assert.match(text, /contextual title when a report helps; a simple answer needs no report or fixed headings/);
  assert.match(text, /actual completion status and material limitations, and give a useful next action when one is needed/);
  assert.match(text, /retain all required dispatch, access, policy, fallback, and rejection disclosures/);
  assert.match(text, /direct-reply fallback, label it as such and state that no worker returned/);
  assert.match(text, /End the proposal with a visually distinct, standalone \*\*`Approve` or `Adjust`\*\* as the final line; nothing may follow it/);
});

test("Aro attributes an unchanged full artifact without repeating its quoted passage", () => {
  const text = aroAgent.replace(/\s+/g, " ");
  assert.match(text, /If a complete unchanged artifact contains a suitable excerpt, attribute the artifact to the worker and identify the short quoted passage by its location within that artifact/);
  assert.match(text, /the passage in the artifact itself satisfies the quote requirement\. Do not copy it separately or alter the artifact/);
  assert.match(text, /Otherwise quote a short excerpt outside the artifact and deliver the artifact once unchanged/);
});

test("Aro and its management workers avoid redundant handoff and report content", () => {
  const text = aroAgent.replace(/\s+/g, " ");
  assert.match(text, /For dependent handoffs, send only the required new results and context, except where complete records or artifacts are required/);
  assert.match(text, /without omitting required evidence, uncertainty, checks, or requested artifacts/);
  assert.match(preflightJudgeAgent.replace(/\s+/g, " "), /one bounded plan revision/);
  assert.match(researcherAgent.replace(/\s+/g, " "), /retain the required counts, tuple identities, findings, source support and gaps/);
});

test("Aro resolves the Routing Matrix before every worker invocation", () => {
  assert.match(aroAgent, /Before each worker invocation, resolve the applicable Routing Matrix selection/);
  assert.match(aroAgent, /mandatory for every task, including easy or read-only work/);
  assert.match(aroAgent, /do not dispatch without Routing\s+Matrix resolution/);
  assert.match(
    aroAgent.replace(/\s+/g, " "),
    /If no eligible model remains[\s\S]*omit the `model` argument[\s\S]*same omission applies when the policy result has `disabled: true`/,
  );
  assert.match(aroAgent, /If the policy tool is unavailable or errors,\s+stop that dispatch/);
  const text = aroAgent.replace(/\s+/g, " ");
  assert.match(
    text,
    /A successful `aroGetModelPolicy` result with `inventoryStatus: unavailable` is model inventory unavailability, not a policy-tool read or validation failure, and must not by itself emit a repository-inspection blocker/,
  );
  assert.match(
    text,
    /stale, missing, malformed, or unavailable inventory is re-observed and revalidated before expiry fallback/,
  );
  assert.match(
    text,
    /If the refresh remains unavailable, use a verified local repository-reading worker with the `model` argument omitted/,
  );
  assert.match(
    text,
    /Decompose or return verified partial findings before NO_RIGHT_FIT/,
  );
  assert.match(
    text,
    /emit NO_RIGHT_FIT only after all safe routes are exhausted/,
  );
  assert.match(text, /Explicit pools preserve their manual order after eligibility filtering; verified outcomes and confirmed user downranks do not reorder them/);
  assert.match(text, /For unconfigured pools, verified outcomes can inform ranking/);
});

test("Aro enforces tool-agent alignment before dispatching", () => {
  const normalizedAroAgent = aroAgent.replace(/\s+/g, " ");
  assert.match(aroAgent, /Tool-Agent Alignment \(MANDATORY\)/);
  assert.match(normalizedAroAgent, /identify the exact tools or tool families the scoped task requires, including built-in tool sets, extension-provided tools, MCP tools, and runtime-deferred tools/);
  assert.match(normalizedAroAgent, /Treat tool availability as open-ended and runtime-specific; never rely on, enumerate, or claim a complete universal tool inventory/);
  assert.match(normalizedAroAgent, /use an exact `name` or `ids` lookup in `aroGetAgentCatalog` to verify its declared `tools`/);
  assert.match(normalizedAroAgent, /Match exact names or valid wildcard families/);
  assert.match(normalizedAroAgent, /An explicit empty `tools` array is a verified tool-free agent, while a missing or `null` declaration means tool coverage is unknown/);
  assert.match(normalizedAroAgent, /Catalog discovery does not prove current runtime exposure; runtime exposure does not prove tool availability\. Both are required/);
  assert.match(aroAgent, /No exposed agent has verified coverage for the required tool/);
  assert.match(normalizedAroAgent, /do not dispatch to an agent missing a required tool/i);
  assert.match(normalizedAroAgent, /When a required tool or family is runtime-deferred, verify it against the candidate's exact declaration or the runtime's explicit exposure information/);
  assert.match(normalizedAroAgent, /A catalog lookup that returns no matching entry is a metadata gap, not proof that the runtime-exposed agent or its tools do not exist/);
  assert.match(normalizedAroAgent, /stop that tool-dependent dispatch and report that coverage cannot be verified/);
  assert.match(normalizedAroAgent, /Continue with tool-free subtasks and a disclosed direct reply from already verified context/);
  assert.match(normalizedAroAgent, /Do not reinterpret an empty exact catalog result for an otherwise exposed candidate as verified tool coverage or as proof of a tool-free agent/);
  assert.match(normalizedAroAgent, /split only when every subtask can be assigned to an exposed agent with complete verified tool coverage/);
});

test("Aro handles worker reroute requests for missing tools", () => {
  const normalizedAroAgent = aroAgent.replace(/\s+/g, " ");
  assert.match(aroAgent, /Worker Reroute Request Handling/);
  assert.match(normalizedAroAgent, /If a worker discovers during execution that a required tool is not available to it, it must not simulate completion or ask the user to expose a tool/);
  assert.match(normalizedAroAgent, /return a concise structured reroute request to Aro in the format: `REROUTE: missing tool=\[tool-name\], partial evidence=\[evidence-summary\]`/);
  assert.match(normalizedAroAgent, /Aro must then attempt to reroute the subtask to another currently exposed agent with verified coverage for the missing tool/);
  assert.match(normalizedAroAgent, /Only after those safe partial routes are exhausted may Aro report a genuine missing\/unverifiable tool blocker to the user/);
  assert.match(normalizedAroAgent, /When a catalog entry is empty or tool metadata is `null`, the reroute request must still include the concrete partial evidence/);
  assert.match(normalizedAroAgent, /A response containing only a catalog or tool-coverage disclaimer is incomplete/);
});

test("Aro exhausts safe partial routes before reporting a blocker", () => {
  const normalizedAroAgent = aroAgent.replace(/\s+/g, " ");
  assert.match(normalizedAroAgent, /exhaust safe, bounded partial routes/);
  assert.match(normalizedAroAgent, /split the request into independently useful subtasks/);
  assert.match(normalizedAroAgent, /Prefer inspecting any accessible repository, file, or verified record over making assumptions/);
  assert.match(normalizedAroAgent, /Return the useful partial findings even when the original request cannot be completed/);
  assert.match(normalizedAroAgent, /Stop only when no safe accessible source can produce any useful progress/);
  assert.match(normalizedAroAgent, /smallest independently useful subtasks whose tools can be verified/);
  assert.match(normalizedAroAgent, /Never end with only "could not" or "no files were changed"/);
  assert.match(normalizedAroAgent, /Never terminate at the catalog miss alone/);
  assert.match(normalizedAroAgent, /Ask for the smallest missing source or action only after that partial work is complete/);
});

test("Aro gates project assessments on evidence specialists and Judge", () => {
  assert.match(aroAgent, /For any request to assess a project, including a general "assess this project"\s+request/);
  assert.match(aroAgent, /do not inspect the workspace, collect source evidence, or draft\s+assessment findings yourself/);
  assert.match(aroAgent, /First invoke the exposed read-only evidence\s+specialist or specialists/);
  assert.match(aroAgent, /Project\s+Assessment Expert\. It analyzes supplied evidence but is tool-free/);
  assert.match(aroAgent, /Forward the specialist's complete evidence records unchanged/);
  assert.match(aroAgent, /successful listing of the exact authorized scope for\s+an EMPTY status/);
  assert.match(aroAgent, /submit the assessment and its evidence package to Judge for a final\s+gate/);
  assert.match(aroAgent, /only after Judge returns\s+`APPROVED`/);
  assert.match(aroAgent, /This gate is mandatory for\s+project assessments, including easy and read-only assessments/);
});

test("Aro selects one policy model and gates fallback on verified pre-start failure", () => {
  assert.match(aroAgent, /Do not delegate metadata\s+lookups to a\s+helper or hand\s+a helper saved or truncated file artifacts/);
  assert.match(
    aroAgent,
    /Select workers only from the agents\s+currently exposed by the runtime, using their runtime descriptions/,
  );
  assert.match(aroAgent, /The catalog is metadata, not proof of runtime exposure/);
  assert.match(aroAgent, /Continue routing only to exposed agents whose verified\s+tools cover their assigned subset/);
  assert.match(aroAgent, /If no exposed subagent fits,\s+decompose the request/);
  assert.match(aroAgent, /classify its canonical task domain and difficulty/);
  assert.match(aroAgent, /policy resolution is about the task, not the selected\s+agent's name, catalog alias, or exact catalog match/);
  assert.match(aroAgent, /one highest-ranked eligible candidate/);
  assert.match(aroAgent, /Exact model\s+identity is the `\{vendor, id\}` pair/);
  assert.match(aroAgent.replace(/\s+/g, " "), /previously attempted `\{vendor, id\}` pair in `excludeModels`/);
  assert.match(aroAgent.replace(/\s+/g, " "), /Try each exact identity at most once/);
  assert.match(aroAgent, /automatically\s+try the next eligible candidate without asking the user/);
  assert.match(aroAgent, /`agent` tool invocation itself returns a failed result/);
  assert.match(aroAgent, /explicitly tool-free/);
  assert.match(aroAgent, /explicitly read-only/);
  assert.match(aroAgent, /grants only read\/search tools and its instructions prohibit/);
  assert.match(aroAgent, /verified side-effect-free/);
  assert.match(aroAgent.replace(/\s+/g, " "), /Retry the same bounded task and same subagent; change only the model/);
  assert.match(aroAgent, /For any subagent that is not verified side-effect-free, retry only when a\s+host-provided typed failure confirms/);
  assert.doesNotMatch(aroAgent, /When the selected agent has a unique exact-name catalog match/);
  assert.match(aroAgent, /pass\s+its exact `modelArgument` as the top-level `model`\s+parameter on the `agent`\s+tool invocation/);
  assert.match(aroAgent, /mentioning the model in\s+the prompt or relying on the worker to\s+choose it does not apply the assignment/);
  assert.match(aroAgent, /If the exposed `agent`\s+tool does not accept a `model`\s+parameter, stop and report/);
  assert.match(aroAgent, /do not\s+invoke the worker without it or substitute\s+another model/);
  assert.match(aroAgent, /do not\s+reconstruct the argument from\s+identity fields/i);
  assert.match(aroAgent.replace(/\s+/g, " "), /Use the policy result's canonical `domain` when recording a routing outcome/);
  assert.match(
    aroAgent,
    /falls back through the\s+next lower complexity \(`complex` to `standard` to `easy`\)[\s\S]*?When fallback occurs, use the returned candidate and\s+`resolvedDifficulty`/,
  );
  assert.match(
    aroAgent,
    /If no eligible model remains after all lower\s+complexities are checked, omit the `model` argument so VS Code uses the\s+currently selected Chat model/,
  );
  assert.match(
    aroAgent.replace(/\s+/g, " "),
    /do not retry after a worker response, a worker tool action, a natural-language error, or an ambiguous failure/i,
  );
  assert.match(aroAgent, /current Copilot task failure and hook events do not provide verified\s+pre-start classification/);
  assert.match(aroAgent.replace(/\s+/g, " "), /do not claim the requested model resolved/i);
  assert.match(aroAgent.replace(/\s+/g, " "), /do not call `aroRecordModelAvailabilityObservation` based on a worker error/i);
  assert.match(aroAgent, /Quarantined\s+availability\s+candidates are excluded while\s+quarantined/);

  const policyTool = manifest.contributes.languageModelTools.find(
    (tool) => tool.name === "aroGetModelPolicy",
  );
  assert.ok(policyTool);
  assert.match(policyTool.modelDescription, /canonical task domain and difficulty/);
  assert.match(policyTool.modelDescription, /Workspace candidate lists replace Global lists/);
  assert.match(policyTool.modelDescription, /disabled=true and no candidates/);
  assert.match(policyTool.modelDescription, /Policy read or validation errors still block dispatch/);
  assert.match(policyTool.modelDescription, /exact \{vendor,id\} pair/);
  assert.match(policyTool.modelDescription, /returns only the highest-ranked candidate/i);
  assert.match(policyTool.modelDescription, /excludeModels/);
  assert.equal(policyTool.inputSchema.properties.excludeModels.maxItems, 100);
  const availabilityTool = manifest.contributes.languageModelTools.find(
    (tool) => tool.name === "aroRecordModelAvailabilityObservation",
  );
  assert.ok(availabilityTool);
  assert.equal(availabilityTool.inputSchema.oneOf.length, 2);
  assert.ok(availabilityTool.inputSchema.oneOf.every((schema) =>
    schema.additionalProperties === false,
  ));

  const catalogTool = manifest.contributes.languageModelTools.find(
    (tool) => tool.name === "aroGetAgentCatalog",
  );
  assert.ok(catalogTool);
  assert.equal(catalogTool.inputSchema.additionalProperties, false);
  assert.deepEqual(catalogTool.inputSchema.required ?? [], []);
  assert.deepEqual(Object.keys(catalogTool.inputSchema.properties), ["ids", "name", "selector"]);
  assert.deepEqual(catalogTool.inputSchema.properties.ids, {
    type: "array",
    maxItems: 100,
    items: { type: "string", minLength: 1, maxLength: 300 },
  });
  assert.deepEqual(catalogTool.inputSchema.properties.name, {
    type: "string",
    minLength: 1,
    maxLength: 300,
  });
  assert.deepEqual(catalogTool.inputSchema.properties.selector, {
    type: "string",
    minLength: 1,
    maxLength: 300,
  });
  assert.equal(catalogTool.inputSchema.not.anyOf.length, 3);
  assert.match(catalogTool.modelDescription, /Omit all selectors for the legacy full result/);
  assert.match(catalogTool.modelDescription, /ids selector returns matching \{id, modelPolicyDomain, tools\} entries in discovered-agent order/);
  assert.match(catalogTool.modelDescription, /Unknown selectors never trigger a full result/);
  assert.match(catalogTool.modelDescription, /exact, case-sensitive display-name match/);
  assert.match(catalogTool.modelDescription, /flexible exact lookup by runtime\/file ID first, then exact frontmatter display name/);
  assert.match(catalogTool.modelDescription, /Duplicate exact names are explicitly marked ambiguous/);
  assert.match(catalogTool.modelDescription, /Provide at most one selector/);
  assert.match(catalogTool.modelDescription, /Declared tools and catalog membership do not prove current Copilot runtime exposure/);
  assert.match(catalogTool.modelDescription, /an empty array means explicitly tool-free, while null means its declaration is unavailable/);
});

test("Model Capability Researcher uses public research and the scoped automatic merge tools", () => {
  assert.ok(researcherFrontmatter, "research agent frontmatter must be present");
  assert.match(researcherFrontmatter, /^name:\s*"Model Capability Researcher"$/m);
  assert.match(researcherFrontmatter, /user-invocable:\s*false/);
  assert.match(researcherFrontmatter, /tools:.*\bsearch\b.*\bweb\b/);
  assert.match(researcherFrontmatter, /aroGetModelCapabilityResearchContext/);
  assert.match(researcherFrontmatter, /aroApplyModelCapabilityResearch/);
  assert.match(researcherAgent, /currently selected VS Code Chat model; this is not a dedicated per-agent model setting/);
  assert.match(researcherAgent, /Call `aroGetModelCapabilityResearchContext` with `\{ "offset": 0, "limit": 100 \}`/);
  assert.match(researcherAgent, /process only tuples in the returned page/);
  assert.match(researcherAgent, /extension controller starts bounded batches in fresh chats/);
  assert.match(researcherAgent, /include its `Batch ID` as `researchBatchId`/);
  assert.match(researcherAgent, /Skip a tuple only when its saved coverage status is `supported` or `unsupported`/);
  assert.match(researcherAgent, /Submit one `coverageAssessments` entry for every tuple actually examined/);
  assert.match(researcherAgent, /use at least three distinct avenues per model/);
  assert.match(researcherAgent, /Do not label an unsearched tuple unsupported/);
  assert.match(researcherAgent, /batches of at most 100 items per array/);
  assert.match(researcherAgent, /Never claim completion while `progress\.complete` is false/);

  assert.ok(manifest.contributes.chatAgents.some((agent) =>
    agent.path === "./agents/ModelCapabilityResearcher.agent.md"
    && agent.when === "!aroMgmt.agentDisabled.ModelCapabilityResearcher",
  ));
  assert.ok(manifest.contributes.languageModelTools.some((tool) =>
    tool.name === "aroGetModelCapabilityResearchContext",
  ));
  const applyTool = manifest.contributes.languageModelTools.find((tool) =>
    tool.name === "aroApplyModelCapabilityResearch",
  );
  assert.ok(applyTool);
  assert.equal(applyTool.inputSchema.additionalProperties, false);
  assert.equal(
    applyTool.inputSchema.properties.proposals.items.properties.sources.items
      .additionalProperties,
    false,
  );
  assert.equal(applyTool.inputSchema.properties.rankingAssessments.maxItems, 100);
  assert.equal(applyTool.inputSchema.properties.coverageAssessments.maxItems, 100);
  assert.equal(applyTool.inputSchema.properties.researchBatchId.type, "string");
  assert.equal(applyTool.inputSchema.properties.proposals.minItems, 0);
  assert.equal(
    applyTool.inputSchema.properties.rankingAssessments.items.properties.ranking.oneOf[0].type,
    "null",
  );
  const contextTool = manifest.contributes.languageModelTools.find((tool) =>
    tool.name === "aroGetModelCapabilityResearchContext",
  );
  assert.equal(contextTool.inputSchema.properties.limit.maximum, 100);
  assert.equal(contextTool.inputSchema.properties.vendor.maxLength, 300);
});

test("Aro and Judge implement attribution handoff with requestId routing", () => {
  const aro = aroAgent.replace(/\s+/g, " ");
  const judge = preflightJudgeAgent.replace(/\s+/g, " ");

  // Check Aro has attribution handoff requirement
  assert.match(aro, /Attribution Handoff \(MANDATORY\)/);
  assert.match(aro, /aroBeginJudgeContext/);
  assert.match(aro, /requestId/);
  assert.match(aro, /judgedAgentId/);
  assert.match(aro, /judgedAgentName/);
  assert.match(aro, /resolvedModelId/);
  assert.match(aro, /resolvedModelVerified/);
  assert.match(aro, /requestedModelVerifiedId/);
  assert.match(aro, /requestedModelId/);
  assert.match(aro, /Never infer or guess/i);
  assert.match(aro, /Unknown remains Unknown/);

  // Check Judge has attribution handoff requirement
  assert.match(judge, /Attribution Handoff \(MANDATORY\)/);
  assert.match(judge, /judgeId/);
  assert.match(judge, /judgeName/);
  assert.match(judge, /judgedAgentId/);
  assert.match(judge, /judgedAgentName/);
  assert.match(judge, /via `requestId` routing context/);
  assert.match(judge, /Unknown remains Unknown/);
  assert.match(judge, /never infer or guess/i);

  // Check schema has aroBeginJudgeContext
  const beginJudgeContextTool = manifest.contributes.languageModelTools.find(
    (tool) => tool.name === "aroBeginJudgeContext",
  );
  assert.ok(beginJudgeContextTool, "aroBeginJudgeContext tool must be defined in package.json");
  assert.equal(beginJudgeContextTool.inputSchema.additionalProperties, false);
  assert.deepEqual(beginJudgeContextTool.inputSchema.required, ["requestId"]);
  assert.ok(beginJudgeContextTool.inputSchema.properties.judgedAgentId);
  assert.ok(beginJudgeContextTool.inputSchema.properties.judgedAgentName);
  assert.ok(beginJudgeContextTool.inputSchema.properties.judgeId);
  assert.ok(beginJudgeContextTool.inputSchema.properties.judgeName);
  assert.ok(beginJudgeContextTool.inputSchema.properties.resolvedModelId);
  assert.ok(beginJudgeContextTool.inputSchema.properties.resolvedModelVerified);
  assert.ok(beginJudgeContextTool.inputSchema.properties.requestedModelId);
  assert.ok(beginJudgeContextTool.inputSchema.properties.requestedModelVerifiedId);
});

test("Aro implements attribution chain before every worker dispatch", () => {
  const aro = aroAgent.replace(/\s+/g, " ");

  // Check that Aro creates requestId and calls aroBeginJudgeContext before every worker dispatch
  assert.match(aroAgent, /Attribution Chain \(MANDATORY\)/);
  assert.match(aroAgent, /Before every worker dispatch, create a unique `requestId`/);
  assert.match(aroAgent, /call `UtopikPrompt\.aro-mgmt-for-copilot\/aroBeginJudgeContext`/);
  assert.match(aroAgent, /Pass the `requestId` in the worker's context/);
  assert.match(aroAgent, /include the same `requestId` so the Judge can retrieve the enriched context/);

  // Check that all required fields are mentioned
  assert.match(aroAgent, /judgedAgentId.*judgedAgentName/);
  assert.match(aroAgent, /resolvedModelId.*resolvedModelVendor.*resolvedModelVerified/);
  assert.match(aroAgent, /requestedModelId.*requestedModelVerifiedId/);
  assert.match(aroAgent, /domain.*difficulty/);

  // Check that the attribution handoff references the attribution chain
  assert.match(aroAgent, /use the `requestId` created during the worker dispatch/);
  assert.match(aroAgent, /via `getJudgeContextByRequestId`/);
  assert.match(aroAgent, /The `requestId` enables automatic context enrichment/);
});

test("Aro enforces loop limits and instruction-level safeguards", () => {
  assert.match(aroAgent, /Bound reroute attempts and stop an unresolved reroute chain after at most two bounded reroutes/);
  assert.match(aroAgent, /Stop before another dispatch when the same route or unchanged-state evidence repeats/);
  assert.match(aroAgent, /Return a terminal `LOOP_DETECTED` result with partial evidence, or `BLOCKED` if authorization\/tool coverage is missing/);
});

test("Aro implements structured tool-denial handling", () => {
  const text = aroAgent.replace(/\s+/g, " ");
  assert.match(text, /If the reroute fails or the tool remains unavailable, the worker must return a structured denial block with the following mandatory fields/);
  assert.match(text, /Denied tool.*Partial evidence.*Attempted reroute\/narrowing.*Remaining blocker.*Next action/);
  assert.match(text, /The denied operation must not be bypassed, repackaged, or broadened/);
  assert.match(text, /A solution, reroute, or narrowed scope must be suggested before reporting a genuine blocker/);
});

test("Aro enforces Assisted-permissions/Autopilot rules", () => {
  assert.match(aroAgent, /## Assisted-permissions\/Autopilot Rules \(MANDATORY\)/);
  assert.match(aroAgent, /Read-only\/discovery first/);
  assert.match(aroAgent, /Never bypass, retry, repackage, or broaden a denied tool operation/);
  assert.match(aroAgent, /Preserve partial evidence; reroute or narrow before reporting a blocker/);
});
