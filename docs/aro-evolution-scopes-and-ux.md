# Aro Evolution: Scopes, Actions, and UX Architecture

## 1. Recommended Scopes

### Scope Hierarchy & Semantics

| Scope | Level | Persistence | Visibility | Use Case |
|-------|-------|-------------|------------|----------|
| **Workspace** | Local project | `./.copilot/agents/` or `./.copilot/skills/` | Team-shared in repo | Prototype new agent/skill; collaborate within team repo |
| **User/Global** | Machine-local | `~/.copilot/agents/` or `~/.copilot/skills/` | Personal only | Personal agent/skill; reuse across projects |
| **Upstream** | Community | `UtopikPrompt/aro-agents-for-copilot` or `UtopikPrompt/aro-skills-for-copilot` | Public (after PR merged) | Promote local item to official catalog; share with community |

### Scope Rules

- **Workspace > User > Upstream**: Search/resolution priority (workspace shadows user; user shadows upstream).
- **Upstream is immutable**: Changes to upstream proposals go through PR review; local items are always mutable.
- **Scope is set at creation**: User chooses scope when first proposing. Upgrading (workspace → user → upstream) requires explicit action; downgrading is not permitted.

---

## 2. Action Matrix: Agents vs. Skills

### Agent Actions

| Action | Applies? | Details |
|--------|----------|---------|
| **Create Local (Workspace)** | ✓ Yes | Author new agent definition in workspace scope. |
| **Create Local (User)** | ✓ Yes | Author new agent definition in user scope. |
| **Update Local** | ✓ Yes | Modify agent definition, test, iterate within chosen scope. |
| **Publish to Upstream** | ✓ Yes | Create PR to `aro-agents-for-copilot` with agent spec + tests. |
| **Propose Update Upstream** | ✓ Yes | Create PR to modify existing upstream agent. |

### Skill Actions

| Action | Applies? | Details |
|--------|----------|---------|
| **Create Local (Workspace)** | ✓ Yes | Author new skill definition in workspace scope. |
| **Create Local (User)** | ✓ Yes | Author new skill definition in user scope. |
| **Update Local** | ✓ Yes | Modify skill definition, test, iterate within chosen scope. |
| **Publish to Upstream** | ✓ Yes | Create PR to `aro-skills-for-copilot` with skill spec + documentation. |
| **Propose Update Upstream** | ✓ Yes | Create PR to modify existing upstream skill. |

### Cross-Cutting Actions

| Action | Applies To | Details |
|--------|-----------|---------|
| **Preview Issue Draft** | Both | Show formatted issue body before creation. User must approve before issue is created. |
| **Create GitHub Issue** | Both | **Explicit user consent required.** No auto-creation. Issue goes to appropriate repo based on type. |
| **Discard Local Draft** | Both | Delete unsaved work; ask for confirmation. |

---

## 3. Confirmation Boundaries

### No Confirmation Needed
- **Local edits**: Saving changes to workspace/user scope agent or skill.
- **Navigation**: Switching between scopes or views.
- **Discard empty draft**: If user hasn't started editing, discard immediately.

### Confirmation Required

#### Publish to Upstream
- **Trigger**: User clicks "Publish to Upstream" or "Propose Change Upstream".
- **Dialog Flow**:
  1. Show summary: scope → upstream, agent/skill name, type.
  2. Display "Issue Preview" (read-only formatted markdown).
  3. Show destination repo: `aro-agents-for-copilot` or `aro-skills-for-copilot`.
  4. Buttons: **[Create Issue & Open PR]** | **[Edit Preview]** | **[Cancel]**.

#### Discard Local Work
- **Trigger**: User clicks "Discard" on unsaved or in-progress local item.
- **Dialog**: "Discard [Name]? This cannot be undone." → **[Discard]** | **[Cancel]**.

#### Update Local vs. Propose Upstream
- **Scenario**: User is editing an item synced from upstream (or was previously published).
- **Confirmation**: "Update [Name] locally only, or propose changes to upstream?"
  - **[Update Locally]** → Modifies local copy; keeps upstream unchanged.
  - **[Propose to Upstream]** → Opens issue preview and PR workflow.
  - **[Cancel]**.

---

## 4. Proposed UI Labels & Microcopy

### Primary Actions (Buttons)

| Label | Context | Action |
|-------|---------|--------|
| **+ New Agent** | Workspace/User panel, header | Opens creation wizard; user selects scope. |
| **+ New Skill** | Workspace/User panel, header | Opens creation wizard; user selects scope. |
| **Save** | Detail panel, unsaved state | Persist changes to chosen scope. |
| **Update Locally** | Confirm dialog (downstream vs. upstream) | Save changes to local scope only; don't propose upstream. |
| **Publish to Upstream** | Detail panel, ready state | Opens preview dialog; prepares issue/PR. |
| **Propose Change to Upstream** | Confirm dialog (editing upstream item) | Opens preview dialog; prepares PR for update. |
| **Create Issue & Open PR** | Preview dialog, confirmed | Creates GitHub issue (or PR if appropriate) in upstream repo. |
| **Edit Preview** | Preview dialog | Return to editor; refine issue body before submission. |
| **Discard** | Detail panel unsaved/abandoned state | Delete without saving. |
| **Cancel** | Any modal/dialog | Abort current action; return to previous state. |

### Labels & Status Indicators

| Label | Context | Meaning |
|-------|---------|---------|
| **Workspace** | Badge/tag on item | Local to this repository; not shared. |
| **Personal** | Badge/tag on item | Local to this user/machine; not shared. |
| **Community (Draft)** | Badge/tag on item | Proposed upstream; PR pending review/merge. |
| **Community (Published)** | Badge/tag on item | Merged upstream; available in official catalog. |
| **Unsaved Changes** | Subtitle/indicator in detail panel | User has modified item but not persisted. |
| **Synced from Community** | Subtitle in detail panel | This item originated upstream; local copy is tracked. |

### Dialogs & Microcopy

#### Issue Preview Dialog Title
> **Preview: Propose [Agent/Skill] to Aro Community**

#### Issue Preview Content (Example for New Agent)
```
Destination: UtopikPrompt/aro-agents-for-copilot

---

[Formatted markdown issue body preview]
```

#### Scope Selection (Creation Wizard)
```
Where do you want to create this agent?

○ Workspace (shared in this repository)
○ Personal (local to your user account)
○ [info: "Workspace agents are version-controlled; 
        Personal agents are private to your machine."]
```

#### Confirm Update (Local vs. Upstream)
```
You're editing "[Name]" which exists in the community catalog.

How should this change be handled?

[Update Locally]     Modify your local copy only
[Propose to Upstream] Create a PR to suggest changes to the community
```

---

## 5. Desktop Detail Panel / Action Menu Mockup

```
╔═══════════════════════════════════════════════════════════════════╗
║ Aro Evolution                                           [< Back]   ║
╠═══════════════════════════════════════════════════════════════════╣
║                                                                   ║
║  AGENTS & SKILLS                              [+ New Agent] [+ New Skill]
║  ├─ Workspace (3)
║  │  ├─ 🤖 MyCustomAnalyzer              [⚙ Edit] [•••]
║  │  ├─ 🔧 DataCleanupSkill              [⚙ Edit] [•••]
║  │  └─ 🤖 ReviewCoordinator   [Unsaved]  [⚙ Edit] [•••]
║  │
║  ├─ Personal (1)
║  │  └─ 🤖 PersonalDrafts                [⚙ Edit] [•••]
║  │
║  └─ Community (12)
║     ├─ 🤖 CodeReviewAgent   [Published]  [👁 View] [•••]
║     ├─ 🔧 TextSummarizer    [Published]  [👁 View] [•••]
║     └─ 🤖 BugFinder         [Draft PR]   [👁 View] [•••]
║
╚═══════════════════════════════════════════════════════════════════╝
         [Detail Panel opens on selection → ]

╔═══════════════════════════════════════════════════════════════════╗
║ 🤖 ReviewCoordinator                                   [Close]     ║
╠═══════════════════════════════════════════════════════════════════╣
║                                                                   ║
║ Scope: Workspace      Status: Unsaved Changes                     ║
║ Type:  Agent          Last Modified: 2 minutes ago                ║
║                                                                   ║
║ ─────────────────────────────────────────────────────────────── ║
║                                                                   ║
║ Description:                                                      ║
║ Coordinates multiple reviewers for code review workflows.         ║
║                                                                   ║
║ MCP Servers: github, copilot                                      ║
║ Tools:       fetch_pr, list_reviewers, assign_reviewer            ║
║                                                                   ║
║ ─────────────────────────────────────────────────────────────── ║
║                                                                   ║
║ Configuration:                                                    ║
║ ┌─────────────────────────────────────────────────────────────┐  ║
║ │ [Max Reviewers]: 3                                          │  ║
║ │ [Auto-assign]:   ◉ Enabled  ○ Disabled                     │  ║
║ │ [Timeout]:       30 minutes                                 │  ║
║ └─────────────────────────────────────────────────────────────┘  ║
║                                                                   ║
║ ─────────────────────────────────────────────────────────────── ║
║                                                                   ║
║ Actions:                                                          ║
║ ┌─────────────────────────────────────────────────────────────┐  ║
║ │ [Save]              Save changes to Workspace              │  ║
║ │ [Test]              Run test scenario                       │  ║
║ │ [Publish to Upstream] Create issue to propose to community │  ║
║ │                                                             │  ║
║ │ [•••] More                                                  │  ║
║ │  ├─ Duplicate                                              │  ║
║ │  ├─ Discard Changes                                        │  ║
║ │  └─ Delete Agent                                           │  ║
║ │                                                             │  ║
║ └─────────────────────────────────────────────────────────────┘  ║
║                                                                   ║
╚═══════════════════════════════════════════════════════════════════╝
```

### Modal: Publish to Upstream

```
╔═══════════════════════════════════════════════════════════════════╗
║ Preview: Propose Agent to Aro Community                   [Close] ║
╠═══════════════════════════════════════════════════════════════════╣
║                                                                   ║
║ Destination: UtopikPrompt/aro-agents-for-copilot                 ║
║                                                                   ║
║ ─────────────────────────────────────────────────────────────── ║
║                                                                   ║
║ 🔷 Issue Body (Read-only)                                        ║
║                                                                   ║
║ │ Title: Add ReviewCoordinator Agent                           │  ║
║ │                                                              │  ║
║ │ **Description**                                              │  ║
║ │ Coordinates multiple reviewers for code review workflows.   │  ║
║ │ Integrates with GitHub to fetch PR context and assign       │  ║
║ │ reviewers based on expertise and availability.              │  ║
║ │                                                              │  ║
║ │ **MCP Servers**                                              │  ║
║ │ - github                                                     │  ║
║ │ - copilot                                                    │  ║
║ │                                                              │  ║
║ │ **Tools Used**                                               │  ║
║ │ - fetch_pr                                                   │  ║
║ │ - list_reviewers                                             │  ║
║ │ - assign_reviewer                                            │  ║
║ │                                                              │  ║
║ │ **Configuration**                                            │  ║
║ │ - Max Reviewers: 3                                           │  ║
║ │ - Auto-assign: enabled                                       │  ║
║ │ - Timeout: 30 minutes                                        │  ║
║ │                                                              │  ║
║ │ **Files**                                                    │  ║
║ │ - agents/review_coordinator.yaml                            │  ║
║ │ - tests/test_review_coordinator.ts                          │  ║
║ │                                                              │  ║
║ ─────────────────────────────────────────────────────────────── ║
║                                                                   ║
║ Actions:                                                          ║
║ ┌─────────────────────────────────────────────────────────────┐  ║
║ │ [Create Issue & Open PR]  Create on GitHub                 │  ║
║ │ [Edit Preview]            Refine issue body                │  ║
║ │ [Cancel]                  Discard; return to editor        │  ║
║ │                                                             │  ║
║ │ ℹ️ An issue will be created in the upstream repo. You can   │  ║
║ │   monitor the PR and respond to review comments.           │  ║
║ │                                                             │  ║
║ └─────────────────────────────────────────────────────────────┘  ║
║                                                                   ║
╚═══════════════════════════════════════════════════════════════════╝
```

### Modal: Confirm Discard

```
╔═══════════════════════════════════════════════════════════════════╗
║ Discard Changes?                                           [Close] ║
╠═══════════════════════════════════════════════════════════════════╣
║                                                                   ║
║ You have unsaved changes to "ReviewCoordinator".                 ║
║                                                                   ║
║ This cannot be undone.                                           ║
║                                                                   ║
║ ┌─────────────────────────────────────────────────────────────┐  ║
║ │ [Discard]              [Keep Editing]                      │  ║
║ └─────────────────────────────────────────────────────────────┘  ║
║                                                                   ║
╚═══════════════════════════════════════════════════════════════════╝
```

### Modal: Update Local vs. Upstream

```
╔═══════════════════════════════════════════════════════════════════╗
║ Update ReviewCoordinator                                 [Close]   ║
╠═══════════════════════════════════════════════════════════════════╣
║                                                                   ║
║ This agent exists in the Aro Community catalog.                  ║
║                                                                   ║
║ How should your changes be handled?                              ║
║                                                                   ║
║ ┌─────────────────────────────────────────────────────────────┐  ║
║ │                                                             │  ║
║ │ [Update Locally]                                           │  ║
║ │  Modify your local copy only. Upstream agent unchanged.   │  ║
║ │                                                             │  ║
║ │ ─────────────────────────────────────────────────────────  │  ║
║ │                                                             │  ║
║ │ [Propose to Upstream]                                      │  ║
║ │  Create a PR to suggest changes to the community.         │  ║
║ │  Your local version will be pinned to your proposal.      │  ║
║ │                                                             │  ║
║ │ ─────────────────────────────────────────────────────────  │  ║
║ │                                                             │  ║
║ │ [Cancel]                                                   │  ║
║ │  Return to editor without saving.                         │  ║
║ │                                                             │  ║
║ └─────────────────────────────────────────────────────────────┘  ║
║                                                                   ║
╚═══════════════════════════════════════════════════════════════════╝
```

---

## 6. Implementation Notes

### Issue Creation Workflow

1. **User clicks "Publish to Upstream"** → Detail panel.
2. **Issue preview modal opens** → Shows formatted markdown (read-only by default).
3. **User clicks "Create Issue & Open PR"** → Backend creates issue in `aro-agents-for-copilot` or `aro-skills-for-copilot`.
4. **On success** → Open issue in browser; show local item status as "Community (Draft)" with PR link.
5. **No automatic mutations**: Issue is **never** created without explicit user click and confirmation.

### Local vs. Upstream Tracking

- **Local item**: Versioned in workspace/.copilot/ or ~/.copilot/; mutable anytime.
- **Upstream item**: Immutable until PR merged; local edits fork a "working copy."
- **Synced badge**: If item originated upstream (e.g., forked into workspace), show "Synced from Community" badge; offer "Propose Change to Upstream" action.

### Scope Defaults

- **New agent/skill**: User explicitly chooses scope (workspace vs. personal) in creation wizard.
- **Import from upstream**: Create a local reference; ask if user wants to fork into workspace or keep as personal reference.
- **No silent promotion**: Upgrading from workspace → user → upstream always requires explicit action.

---

## 7. Summary Table: What Happens Per Action

| User Action | No Confirmation | Show Preview | Requires Explicit Consent | Result |
|-------------|-----------------|--------------|---------------------------|--------|
| Save locally | ✓ | — | — | Persist to workspace/.copilot or ~/.copilot |
| Publish to Upstream | — | ✓ | ✓ User clicks "Create Issue" | GitHub issue created in upstream repo |
| Discard unsaved | — | — | ✓ Confirm dialog | Local draft deleted |
| Discard with changes | — | — | ✓ Confirm dialog | Local draft deleted; unsaved work discarded |
| Update Local (from upstream item) | ✓ | — | — | Modify local copy; upstream unchanged |
| Propose Change (to upstream item) | — | ✓ | ✓ User clicks "Create Issue" | PR created to upstream repo with proposed changes |

