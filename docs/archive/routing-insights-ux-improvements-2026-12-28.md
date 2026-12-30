# Routing Insights UX Improvements Implementation Plan

> **Archived plan — 2026-12-28.** The scoped UX improvements were implemented.
> **Superseded by:** [Aro user controls](../controls.md) and the
> [Aro UX and provenance contract](../architecture/aro-ux-contract.md).

**Plan ID:** `routing-insights-ux-improvements-2026-12-28`  
**Date:** 2026-12-28  
**Status:** Read-only specification — no implementation  
**Scope:** Enhance Routing Insights panel with improved UX per aro-proposal-detail-view.md patterns

---

## Plan Overview

Improve the Routing Insights panel UX by implementing:
1. Summary metrics with status indicators
2. Hierarchical table with better labels and grouping
3. Quality confirmation UX for model evidence
4. Technical notices for inventory state
5. Empty/loading states with helpful messages
6. Timestamps and status labels throughout
7. Filters/sorting capabilities (feasible)
8. Responsive card-based behavior
9. Full keyboard/ARIA accessibility

---

## Affected Components

### Primary Files (Read-only inspection only)
- **`src/extension.js`** (10,192 lines)
  - Lines 5385–5650: `openRoutingInsights()` function (panel creation, inventory state)
  - Lines 6450–6530: Routing Insights UI rendering and message handling
  - Lines 9789, 9976: Command registration for `aro-mgmt.openRoutingInsights`
  - Pattern: Creates webview panel, renders HTML, manages inventory polling

- **`src/quality-evidenceView.js`** (157 lines)
  - Full module: Quality evidence rendering, model confirmation UX
  - Pattern: Table-based evidence display with confirmation controls
  - Reusable patterns: rating select, model dropdown, action buttons

- **`src/webviewTheme.js`** (164 lines)
  - `ARO_OPERATIONS_CSS` constant: Common styling (cards, tables, status indicators)
  - Classes: `.notice`, `.card`, `.metric`, `.detail-card`, `.table-wrap`
  - Color variables: `--aro-ready`, `--aro-attention`, `--aro-error`, `--aro-info`

- **`src/model-inventorySnapshot.js`** (278 lines)
  - Inventory state machine: `ACTIVE`, `PENDING_LATE_ALLOWED`, `SUCCEEDED`, `REJECTED`
  - Exports: `readCurrentModelInventorySnapshot()`, `readFreshModelInventorySnapshot()`
  - TTL: 60s snapshot refresh cycle

---

## Existing UX Patterns to Preserve

### 1. Routing Insights Panel Current State
- **Location:** Lines 5385–5650 in extension.js
- **Current sections:**
  - Header with title "Routing Insights" and "Requests" button
  - Inventory status notice (pending/error states with collapsible technical details)
  - Eligibility error notice (if present)
  - **Model ranking table** (4 columns: Model, Task domain, Evidence, Domain quality rank)
  - **Recent routing results table** (8 columns: Model used, Task domain, Total, Approved, Needs revision, Needs input, Rejected, Input cost)
  - Feedback and missing-agent request tables (collapsed sections below)

### 2. Quality Evidence UX (Lines 1–157 in quality-evidenceView.js)
- Table-based evidence display with per-row controls
- Model confirmation dropdown + button
- Rating select (1–5 stars)
- Revoke and delete actions
- Learning toggle and reset button (sticky header)

### 3. Card/Notice/Status Styling (webviewTheme.js)
- `.card`, `.metric`, `.notice` with `.ready`, `.attention`, `.error`, `.info` variants
- `.status-dot` indicator + text labels (not color alone)
- Responsive breakpoints: 760px (tablet), 440px (mobile)
- ARIA roles: `role="status"`, `role="alert"`, `aria-live="polite"`, `aria-pressed"`

---

## Improvement Scope (Bounded)

### 1. Summary Metrics (Lines 6460–6530)
**Current:** None explicitly present in routing insights  
**Proposed:**
- **Metrics section** above model ranking table
- Display: Approved %, Avg approval rate, Total verified results, Inventory state indicator
- **Cards:** Each metric as small card (160px width) with icon + number + label
- **States:**
  - Pending: "Checking models…" (with spinner animation)
  - Loaded: Green indicator + count
  - Error: Red indicator + "Unavailable"
  - Empty: Gray "No data yet"
- **Target file:** `src/extension.js` lines ~6460 (insert before ranking table)

### 2. Table Hierarchy & Labels
**Current:** Flat tables without grouping or severity indicators  
**Proposed:**
- **Model ranking table:** Add "Rank reason" column (replace "Domain quality rank")
  - Values: "Learning quality X/100", "Benchmark evidence", "Fallback routable", "Policy disabled", "Inventory unavailable"
  - Sort by domain, then by rank reason priority
  - Align with `model-routingPresentationState()` logic (lines ~5570)

- **Recent results table:** Group rows by task domain with collapsible headers
  - Collapse/expand per domain to reduce visual clutter
  - Show summary row: "Domain XYZ: N results (M approved)"
  - Display model quality indicators in table (use provenance icons for user-confirmed models)

### 3. Quality Confirmation UX
**Current:** Exists in separate Judge Metrics panel  
**Proposed:**
- Integrate quality confirmation inline in routing results
- Add "Confirm model" action link on each recent-result row (if unconfirmed)
- Reuse `quality-evidenceView.js` modal/inline pattern
- Include small quality indicator badge (Judge 0–100, Specialist 0–100)
- Merge with existing quality evidence for unified confirmation flow

### 4. Technical Notices
**Current:** Lines 6523–6627 show pending/error states with collapsible details  
**Proposed:**
- Enhance notice structure per proposal: status + reason + "Technical details" toggle
- **Inventory states:**
  - `ACTIVE` → "Live inventory refresh in progress. Routing uses saved choice."
  - `PENDING_LATE_ALLOWED` → "Checking models…" (with note about fallback)
  - `SUCCEEDED` → "Models available" (silent, no notice)
  - `REJECTED` → "Available models unavailable. Using fallback." + [Retry] button
- **Consistency:** Use `.notice.info`, `.notice.attention`, `.notice.error` classes with icons
- **Link:** `aro-mgmt.openModelSettings` command for explicit refresh

### 5. Empty & Loading States
**Current:** Inline `<span role="status">` for empty tables  
**Proposed:**
- **Loading state:** Animated skeleton cards, spinner icons, "Checking…" message
- **Empty state:** Icon + heading + call-to-action
  - "No routing results yet. Run an Aro task in Copilot Chat."
  - "No quality evidence. Complete a task to build routing insights."
- **Error state:** Distinct styling with retry button + error details toggle
- Use consistent empty-state pattern across all tables

### 6. Timestamps & Status Labels
**Current:** Timestamps in feedback table only  
**Proposed:**
- Add "Last checked" timestamp to metrics section
- Add "Result recorded" timestamps to recent results table
- Format: "2h ago", "2026-12-28 13:44", with ISO format in title attribute
- **Status labels:** Use badge-style labels for inventory state
  - "Live", "Fallback", "Pending", "Unavailable", "Stale", "Verified"
  - Color + icon + text (never color alone, per accessibility)

### 7. Filters & Sorting (Feasible)
**Current:** Hardcoded sort order in model ranking table  
**Proposed:**
- **Filter controls** in section header (above each table):
  - Task domain multi-select dropdown
  - Inventory state selector (Live, Fallback, Unavailable)
  - Approval status (Approved, Needs revision, Rejected)
- **Sort controls:**
  - Click table header to sort (Model, Domain, Evidence count, Rank reason)
  - Persist sort preference in `vscode.ViewColumn.Active` state (not persisted across sessions)
- **Implementation:** Add `data-sortable="true"` to `<th>` elements, listen to click events

### 8. Responsive Card Behavior
**Current:** Fixed tables, no card layout  
**Proposed:**
- **Desktop (1200px+):** Tables as-is
- **Tablet (768–1199px):** Convert ranking table to cards
  - Each model → card: Model name (header) + Domain + Evidence + Rank reason
  - Stacked layout, shadow border
  - Full width with max-width constraint
- **Mobile (<768px):** Recommended to link to web view (not implemented here)
- **CSS:** Use `@media (max-width: 1024px)` to transform `<table>` to `display: grid`

### 9. Keyboard & Accessibility
**Current:** Minimal keyboard support, some ARIA labels present  
**Proposed:**
- **Keyboard navigation:**
  - Tab through filter controls, sort headers, action buttons
  - Enter to expand/collapse sections
  - Shift+Enter to open detail modals
- **ARIA enhancements:**
  - `aria-expanded` on collapsible headers
  - `aria-pressed` on toggle buttons (sort indicators)
  - `aria-label` for all icon-only buttons
  - `role="tablist"` for filter group, `role="tab"` for domain filters
  - `aria-live="polite"` for metrics update notifications
  - `aria-label="Routing outcome counts"` for metrics section
- **Focus management:**
  - Initial focus on first filter control
  - Focus restoration after modal close
- **Color contrast:** Verify all status indicator combinations meet WCAG AA

---

## Test Cases & Acceptance Criteria

### AC1: Summary Metrics Display
- [ ] Metrics section renders with 4 cards (Approval %, Results, Inventory state, Last checked)
- [ ] Each card displays icon + value + label
- [ ] Metrics update when inventory state changes from ACTIVE → SUCCEEDED
- [ ] Loading state shows spinner; pending state shows "Checking…"
- [ ] Error state shows "Unavailable" in red with retry button

### AC2: Model Ranking Table Hierarchy
- [ ] "Rank reason" column replaces "Domain quality rank"
- [ ] Rows sort by domain (alpha), then by rank reason priority
- [ ] User can click column headers to resort (sort indicator with caret)
- [ ] "Fallback routable · live inventory pending" shows for eligible fallback models
- [ ] "Policy disabled" badge appears for excluded models
- [ ] Empty state message: "No model results yet…"

### AC3: Quality Confirmation UX
- [ ] Recent results table shows unconfirmed results with "Confirm model" link
- [ ] Click "Confirm model" opens inline/modal quality confirmation (using quality-evidenceView patterns)
- [ ] Model dropdown and rating select functional in confirmation UI
- [ ] Confirmed model marked with ✓ icon (user-confirmed provenance)
- [ ] Quality signals displayed as "Judge 75 · Specialist 82" badge

### AC4: Technical Notices
- [ ] Pending inventory: ".notice.info" with "Checking models…" + "Technical details" summary
- [ ] Error inventory: ".notice.error" with "Models unavailable" + [Retry] button
- [ ] Notice hidden when inventory SUCCEEDED
- [ ] Details toggle works (expand/collapse)
- [ ] Notice styling consistent with webviewTheme.js color scheme

### AC5: Empty & Loading States
- [ ] Loading skeleton visible during initial inventory check
- [ ] Empty tables show icon + heading + call-to-action text
- [ ] Error state distinct from empty (red border, error icon)
- [ ] All text visible at 100% zoom on 1024px viewport

### AC6: Timestamps & Status Labels
- [ ] "Last checked" timestamp appears in metrics section (e.g., "2h ago")
- [ ] Result rows show "Recorded 2h ago" in muted text
- [ ] Hover shows full ISO timestamp (title attribute)
- [ ] Status labels appear as badges (Approved, Pending, etc.) with colors
- [ ] Status-dot + text visible (not color alone)

### AC7: Filters & Sorting
- [ ] Domain filter dropdown shows all domains from routing history
- [ ] Select domain filters model ranking table to show only that domain
- [ ] "All" option clears filter
- [ ] Approval status filter: Approved / Needs revision / Rejected / All
- [ ] Sort indicator (↑↓) appears on clicked header; click again reverses sort
- [ ] Filter state does not persist across panel close/reopen

### AC8: Responsive Behavior
- [ ] Desktop (1200px): Tables layout unchanged
- [ ] Tablet (1024px): Ranking table converts to cards (verify via devtools)
- [ ] Cards display: Model (bold) + Domain + Evidence + Rank on separate lines
- [ ] Card width: ~100% with max-width 480px, centered
- [ ] All text readable without horizontal scroll

### AC9: Keyboard & Accessibility
- [ ] Tab order: Filters → Sort headers → Table rows → Action buttons
- [ ] Enter expands/collapses collapsible sections
- [ ] All buttons have visible focus outline
- [ ] ARIA labels present on icon-only buttons ("Retry inventory", "Open requests")
- [ ] `aria-live="polite"` on metrics section; updates announced to screen readers
- [ ] Screen reader announces: "Routing outcome counts, 4 cards" for metrics
- [ ] Color contrast ratio ≥4.5:1 for all text + background combinations (WCAG AA)

---

## Technical Risks & Mitigations

| Risk | Severity | Mitigation |
|------|----------|-----------|
| Inventory state race during transition (ACTIVE→SUCCEEDED) | Medium | Use `readCurrentModelInventorySnapshot()` with proper status check; re-render on state change |
| Filter performance with large history (1000+ rows) | Low | Limit to 100 recent records; use `Array.filter()` on client side (fast for <100ms) |
| Responsive card layout breaks table headers | Medium | Use CSS Grid with `@supports` fallback; test at 1024px breakpoint |
| ARIA labels cause verbosity for screen readers | Low | Use `aria-label` only on icon-only buttons; use visible label text for sections |
| Timestamp format inconsistent with Chat UI | Low | Match existing format in feedback table (lines ~5500); verify with webviewTheme constants |
| Keyboard focus lost after modal close | Medium | Store focused element in `beforeClose` hook; call `.focus()` after modal unmounts |

---

## Exact Files & Sections

### Source Files to Modify (In order of dependency)
1. **`src/extension.js`**
   - Lines 5385–5650: Enhance `openRoutingInsights()` to add metrics rendering
   - Lines 6450–6530: Add filter controls, responsive logic, keyboard handlers
   - Imports: Reuse `quality-evidenceView` and `webviewTheme`

2. **`src/quality-evidenceView.js`**
   - No changes (export existing patterns for reuse)

3. **`src/webviewTheme.js`**
   - No changes (CSS already supports `.card`, `.metric`, responsive breakpoints)

### Test Files to Add/Modify
1. **`test/routing-insightsUx.test.mjs`** (new)
   - Test metrics calculation (Approved %, total results)
   - Test filter logic (domain select, status filter)
   - Test responsive layout detection
   - Test keyboard event handlers (Tab, Enter, arrow keys)
   - Test ARIA attributes on rendered HTML

2. **`test/model-routing.test.mjs`** (extend)
   - Add test cases for ranking presentation (rank reason labels)
   - Verify inventory state labels ("Pending", "Failed", "Succeeded")

---

## Implementation Checklist

### Phase 1: Metrics & Notices (Day 1)
- [ ] Add summary metrics rendering in `openRoutingInsights()`
- [ ] Calculate approval %, total results, inventory state indicator
- [ ] Render metrics cards with icons (use provenance icons from webviewTheme)
- [ ] Add "Last checked" timestamp to metrics
- [ ] Enhance error/pending notices with technical details toggle

### Phase 2: Table Improvements (Day 2)
- [ ] Add "Rank reason" column to model ranking table
- [ ] Implement sort by clicking headers (ascending/descending toggle)
- [ ] Add domain filter dropdown above ranking table
- [ ] Add approval status filter
- [ ] Group recent results by domain with collapsible headers
- [ ] Add timestamps to recent results rows

### Phase 3: Quality & Confirmation (Day 3)
- [ ] Add "Confirm model" link to unconfirmed results
- [ ] Integrate `quality-evidenceView` confirmation modal
- [ ] Display quality signals as badge (Judge/Specialist scores)
- [ ] Mark confirmed models with ✓ icon

### Phase 4: Responsive & Accessibility (Day 4)
- [ ] Implement responsive card layout for tablet (1024px)
- [ ] Add keyboard navigation handlers (Tab, Enter, arrow keys)
- [ ] Add ARIA labels and roles throughout
- [ ] Verify color contrast ratios (WCAG AA)
- [ ] Test focus management across modals

### Phase 5: Tests & Validation (Day 5)
- [ ] Write test suite for metrics calculation
- [ ] Write tests for filter/sort logic
- [ ] Write tests for responsive layout detection
- [ ] Write tests for keyboard event handlers
- [ ] Run accessibility audit (axe DevTools, screen reader)

---

## Related Documentation

- **Current authority:** [Model routing](../models/model-routing.md) (routing decision logic)
- **Observable state:** [Routing observability and feedback](../operations/routing-observability-and-feedback.md) (evidence dimensions)
- **Proposal pattern:** [Aro Evolution proposal detail view](../aro-proposal-detail-view.md)
- **Related archived plan:** `fix-stale-model-inventory-routing-2026-12-28.md` (inventory state machine)

---

## Deliverables

1. **Implementation:** Routing Insights panel with all 9 UX improvements
2. **Tests:** Test suite covering metrics, filters, sorting, responsive layout, keyboard/ARIA
3. **Documentation:** Inline code comments explaining metrics calculation and filter state management
4. **No breaking changes:** Existing behavior preserved; improvements are additive

