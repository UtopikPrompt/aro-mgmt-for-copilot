# Aro Evolution proposal review view

The Evolution detail view is review-first. Its purpose is to explain what an
Agent or Skill would do so a reviewer can make a quick, informed decision without
reading a technical wall.

## Always visible

Show, in this order:

1. proposal name;
2. type, category, and review status;
3. a one-sentence purpose;
4. capability or workflow summary;
5. intended trigger or use;
6. expected outcome;
7. for an Update, a concise change summary.

The dashboard card uses the same summary. Missing user-facing fields must be
identified as unavailable; they must not be inferred or fabricated.
Agent proposals also show their canonical task domain; a missing reliable domain
prevents installation rather than being left for manual assignment. Skills do
not have a task domain.

## Advanced sections

Privacy-safe evidence, source and destination fields, diagnostics, usage data,
identifiers, and timestamps begin collapsed under **Details**.

Agent or Skill definitions begin collapsed under **Raw definition**:

- show current and proposed definitions side by side when both are available;
- for New proposals, show the proposed definition and state that no current
  definition is expected;
- when either definition was not supplied, show an explicit unavailable state;
- never synthesize a definition or diff from unrelated data.

## Actions and safety

Use concise **Review**, **Approve**, **Dismiss**, and **Restore** actions as
applicable. Approving a real New or Update Agent or Skill asks for **Workspace**
or **User** scope on every attempt, with Workspace selected by default. After a
successful write, the installed definition is created or replaced and its
review status becomes approved. A failed write does not persist approval.

Publication approval records review state only. It never installs a definition
or publishes anything; publication requires a manual preview and a separate
upstream submission. Development samples use the same real Agent/Skill
installation path, but their review status is ephemeral for the current
session. Their side effects should therefore be stated before scope selection.
No Evolution action activates a runtime capability automatically.

The dialog and summary card must remain usable at narrow widths, with wrapping
content, full-width actions where needed, semantic headings, and accessible
collapsed sections.
