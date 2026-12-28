# Aro Evolution Proposal Detail View Specification

## Overview
The "Learn more" detail view is a **side panel or modal dialog** (not a full page) displaying comprehensive information about an Aro Evolution proposal in desktop context. The layout is vertically stacked with collapsible sections for scanability.

---

## UI Container
- **Display**: Side panel (preferred, slides from right) or centered modal dialog
- **Width**: 480–600px for panel; 640–800px for modal
- **Height**: Full viewport height (panel) or max 90vh (modal)
- **Scroll**: Internal scrolling for content; header/footer sticky
- **Close**: X button (top-right), Escape key, background click

---

## Header Section (Always Visible)
```
┌─────────────────────────────────┐
│ [←] Proposal Title              │ [×]
│ ID: EVP-2024-001                │
└─────────────────────────────────┘
```

- **Title**: Proposal name/heading
- **ID badge**: Unique proposal identifier
- **Back/close button**: Navigate back to proposal list
- **Close button**: Dismiss the panel

---

## Proposal Type Indicator
```
┌─────────────────────────────────┐
│ Type: ⬢ NEW PROPOSAL            │
│ or   ◐ UPDATE PROPOSAL          │
│ Status: 📋 Draft | ✓ Approved   │
└─────────────────────────────────┘
```

- **Visual badge**: "NEW" (green/blue) or "UPDATE" (orange/amber)
- **Status**: Proposal lifecycle state (Draft, Under Review, Approved, Implemented, etc.)

---

## 1. Overview & Purpose Section

**Label**: "Overview"

```
Purpose:
  Concise 1–2 sentence description of what this proposal aims to achieve.

Category:
  Agent Capability | Workflow Enhancement | Integration | Performance | 
  UX/Experience | Infrastructure | Other

Impact Level:
  Low | Medium | High | Critical
```

**Purpose**: Provide immediate context for why this proposal exists.

---

## 2. Existing vs. Proposed (UPDATE PROPOSALS ONLY)

**Label**: "Current vs. Proposed"

```
╔═ Current Behavior ═╗
├─ Description: [What exists today]
├─ Agent/Component: [What is affected]
├─ Limitation: [Why is it insufficient]
└─ Usage: [Current usage pattern]

╔═ Proposed Behavior ═╗
├─ Description: [What will change]
├─ Capability: [New or enhanced capability]
├─ Benefit: [What problem this solves]
└─ Adoption Path: [How users migrate if applicable]
```

---

## 3. Missing Capability & Coverage (NEW PROPOSALS ONLY)

**Label**: "New Capability"

```
Gap Identified:
  Description of the capability that currently doesn't exist in Aro.

User Impact:
  Who needs this? What workflows are blocked or inefficient?

Proposed Scope of Coverage:
  ✓ Agent types: [List or "All"]
  ✓ Platforms: [Desktop | Web | CLI | All]
  ✓ Use cases: [Specific scenarios covered]
  ✗ Out of scope: [Intentionally excluded]
```

---

## 4. Proposed Changes & Diff

**Label**: "Changes" or "What's Changing"

```
Core Changes:
  • [Component/Module]: Description of modification
  • [Component/Module]: Description of modification
  • [Component/Module]: Description of modification

Diff Summary:
  Files modified: N
  New files: N
  Deprecations: N (if any)

Technical Detail (expandable):
  [Toggleable section showing detailed diff/pseudo-code]
  - API signature changes
  - New classes/interfaces
  - Workflow changes
  - Configuration additions
```

---

## 5. Rationale & Evidence

**Label**: "Rationale"

```
Why This Matters:
  [Paragraph explaining the reasoning]

Evidence & Data:
  • User feedback: [Quote or reference]
  • Metrics: [Usage stats, pain points]
  • Community requests: [# of requests, related issues]
  • Strategic alignment: [How it fits Aro roadmap]

Alternatives Considered:
  ⊗ [Alternative 1]: Why not pursued (brief)
  ⊗ [Alternative 2]: Why not pursued (brief)
  ✓ [Chosen approach]: Why this wins
```

---

## 6. Scope

**Label**: "Scope"

```
Included:
  ✓ [Feature/capability 1]
  ✓ [Feature/capability 2]
  ✓ [Feature/capability 3]

Explicitly Excluded:
  ✗ [What is NOT included and why]
  ✗ [Future consideration]

Phase/Rollout:
  Phase 1 (MVP): [Core features]
  Phase 2: [Follow-up features]
```

---

## 7. Dependencies & Tools

**Label**: "Dependencies"

```
External Dependencies:
  • Framework: [Version constraint]
  • Library: [Version constraint]
  • Service: [Service name or integration]

Internal Dependencies:
  → EVP-2024-XXX: [Related proposal, blockers]
  → Component: [Internal dependency]

Tools Required:
  • CLI tool: [Name and version]
  • Build system: [Tool and config]
  • Testing framework: [Framework used]
```

---

## 8. Expected Outcome & Deliverables

**Label**: "Expected Outcome"

```
Success Criteria:
  ✓ [Measurable outcome 1]
  ✓ [Measurable outcome 2]
  ✓ [Measurable outcome 3]

Deliverables:
  • Code/implementation
  • Documentation update
  • Tests (unit, integration, E2E)
  • Migration guide (if applicable)
  • Release notes

Performance/Metrics:
  Latency: [Expected impact]
  Throughput: [Expected impact]
  User adoption: [Target %]
```

---

## 9. Compatibility & Impact

**Label**: "Compatibility"

```
Breaking Changes:
  ⚠ [What breaks and migration path]
  ⚠ [Deprecation schedule if applicable]

Backward Compatibility:
  ✓ Fully compatible | ⚠ Partial | ✗ Breaking

Affected Platforms:
  • Desktop: [Impact description]
  • Web: [Impact description]
  • CLI: [Impact description]

Performance Impact:
  CPU: [Expected impact or "None"]
  Memory: [Expected impact or "None"]
  Network: [Expected impact or "None"]
```

---

## 10. Source & Activity

**Label**: "Activity & References"

```
Proposal Origin:
  Source: User Feedback | Community Request | Strategic Initiative | Bug Fix
  Link: [GitHub issue/discussion #123]
  Submitter: [@username]

Related Issues/PRs:
  Blocks: #456
  Blocked by: #789
  Related: #101, #102

Timeline:
  Proposed: [Date]
  Under Review: [Date if applicable]
  Approved: [Date if applicable]
  Target Implementation: [Date]

Discussion Thread:
  [Link to GitHub Discussions or PR thread for comments]
```

---

## 11. Actions Section (Sticky Footer)

```
┌─────────────────────────────────┐
│ [👍 Approve] [💬 Comment]       │
│ [🔖 Edit]    [🗑 Dismiss]       │
│ [📋 Details] [↗ Open in Browser]│
└─────────────────────────────────┘
```

**Action Buttons** (context-aware):
- **Approve**: For reviewers; records approval
- **Comment**: Opens comment thread or expands discussion section
- **Edit**: Opens proposal editor (maintainers only)
- **Dismiss**: Hides from current list view (user-local)
- **Details**: Shows full proposal document/JSON
- **Open in Browser**: Link to web proposal view

---

## Content Density & Interaction Patterns

### Collapsible Sections
Sections 2–11 collapse/expand to show/hide details:
- **Expanded by default**: Sections 2 (for Updates), 3 (for New), 4, 5
- **Collapsed by default**: Sections 6–11

### Expandable Details
Within sections, additional detail is behind toggles:
- "Technical Detail" in Changes
- "Alternatives Considered" in Rationale
- "Full discussion" in Activity

### Sample Indicators
- ✓ / ✗ / → / ⚠ / • / ◐ / ⬢ for quick visual scanning
- Color coding: Green (approved/done), Blue (info), Orange (warning), Red (breaking)

---

## Example: NEW Proposal Layout

```
┌──────────────────────────────────────────┐
│ ← Real-Time Agent Collaboration [×]      │
│ ID: EVP-2025-002                         │
│ Type: ⬢ NEW PROPOSAL | Status: 📋 Draft │
├──────────────────────────────────────────┤
│ ▼ Overview                               │
│   Enable multiple users to edit and     │
│   execute agents in real time.          │
│                                         │
│ ▼ New Capability                        │
│   Gap: Aro agents are single-user...    │
│   Coverage: ✓ All agent types           │
│                                         │
│ ▼ Changes                               │
│   • WebSocket API for live updates      │
│   • Conflict resolution layer           │
│   • [+ Technical Detail]                │
│                                         │
│ ▼ Rationale                             │
│   Enterprise customers request this...  │
│   Evidence: 15+ upvotes, 3 issues       │
│                                         │
│ ▶ Scope                                 │
│ ▶ Dependencies                          │
│ ▶ Expected Outcome                      │
│ ▶ Compatibility                         │
│ ▶ Activity & References                 │
├──────────────────────────────────────────┤
│ [👍 Approve] [💬 Comment] [↗ Browser]   │
└──────────────────────────────────────────┘
```

---

## Example: UPDATE Proposal Layout

```
┌──────────────────────────────────────────┐
│ ← Faster Agent Routing [×]               │
│ ID: EVP-2025-001                         │
│ Type: ◐ UPDATE PROPOSAL | Status: ✓ Approved
├──────────────────────────────────────────┤
│ ▼ Overview                               │
│   Improve routing latency from 500ms     │
│   to <100ms using caching strategy.      │
│                                         │
│ ▼ Current vs. Proposed                  │
│   Current: Sequential lookup             │
│   Proposed: Cached decision tree         │
│   Benefit: 5× faster routing             │
│                                         │
│ ▼ Changes                               │
│   • Cache module (new)                  │
│   • Routing engine refactor             │
│   • [+ Technical Detail]                │
│                                         │
│ ▼ Rationale                             │
│   Users report 500ms+ delays...         │
│   This impacts 40% of workflows.        │
│                                         │
│ ▶ Scope                                 │
│ ▶ Dependencies                          │
│ ▶ Expected Outcome                      │
│ ▶ Compatibility                         │
│   ⚠ Requires cache invalidation        │
│   strategy for custom agents.          │
│                                         │
│ ▶ Activity & References                 │
├──────────────────────────────────────────┤
│ [🔖 Edit] [💬 Comment] [↗ Browser]      │
└──────────────────────────────────────────┘
```

---

## Responsive Considerations

- **Desktop (1200px+)**: Side panel 480–600px
- **Tablet (768–1199px)**: Modal dialog 90% width
- **Mobile**: Not recommended; link to web view or show summary card

---

## Accessibility
- Semantic headings (h2–h4 hierarchy)
- ARIA labels for indicators and icons
- Keyboard navigation: Tab through sections, Enter to expand/collapse
- Focus outlines on all interactive elements
- Color + text for all status indicators (not color alone)
