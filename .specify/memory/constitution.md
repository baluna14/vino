<!--
Sync Impact Report
==================
Version change: [unversioned template] → 1.0.0
Bump rationale: Initial ratification. All placeholder tokens replaced with
concrete content; no prior version to compare against, so MAJOR baseline
is established at 1.0.0.

Modified principles: N/A (initial adoption)
Added sections:
  - Core Principles (I–V)
  - Additional Constraints
  - Development Workflow
  - Governance
Removed sections: None

Templates reviewed:
  - .specify/templates/plan-template.md        ✅ compatible (Constitution Check gate present; generic)
  - .specify/templates/spec-template.md        ✅ compatible (user stories, requirements, success criteria)
  - .specify/templates/tasks-template.md       ✅ compatible (phased, story-scoped, parallel-aware)
  - .specify/skills/ command prompts           ✅ compatible (no agent-specific leakage detected)

Follow-up TODOs: None
-->

# Vino Constitution

## Core Principles

### I. Specification-First

Every feature MUST begin with a written specification produced via the
Spec Kit workflow (`/speckit-specify` → `/speckit-clarify` → `/speckit-plan` →
`/speckit-tasks`) before implementation starts. Specs MUST describe user
value and behavior, not implementation details. No code is written against
an undocumented or unclarified requirement.

**Rationale**: Spec-first work keeps intent, acceptance criteria, and scope
visible and reviewable before cost is committed to code.

### II. Independently Testable User Stories

Each user story MUST be independently implementable, testable, and
demonstrable as a standalone slice of value. Stories MUST carry explicit
priorities (P1, P2, …) and the P1 story alone MUST constitute a viable MVP.
Cross-story dependencies that break independence are prohibited.

**Rationale**: Independence enables incremental delivery, parallel work,
and safe rollback at the story boundary.

### III. Clarify Before You Commit

Ambiguities surfaced during specification MUST be resolved via
`/speckit-clarify` and recorded in the spec before planning. Unresolved
items MUST be marked `[NEEDS CLARIFICATION: …]` and MUST NOT pass the
Constitution Check gate in the plan phase.

**Rationale**: Silent assumptions in specs become silent defects in code.
Surfacing them early is cheaper than discovering them in review or prod.

### IV. Plan Gates Are Non-Negotiable

Every plan MUST pass the Constitution Check gate before Phase 0 research
and again after Phase 1 design. Violations of these principles MUST be
recorded in the plan's Complexity Tracking table with explicit justification
and a rejected simpler alternative; unjustified violations block the plan.

**Rationale**: A written exception is auditable; an unwritten one is a
precedent that erodes the constitution.

### V. Traceable, Atomic Changes

Work MUST be traceable from spec → plan → tasks → commits. Commits MUST be
small, scoped to a single task or logical group, and MUST reference the
feature branch. Auto-commit hooks configured in `.specify/extensions.yml`
are the default path; bypassing them requires explicit reason.

**Rationale**: Traceability makes review, bisect, and audit tractable. It
is the mechanism that makes the other principles enforceable in hindsight.

## Additional Constraints

- Feature branches MUST follow the Spec Kit naming convention
  (`###-feature-name`), enforced by `/speckit-git-validate`.
- The `.specify/` directory is the source of truth for templates, memory,
  and extension configuration. Changes to templates MUST be reflected in
  the Sync Impact Report of the next constitution amendment.
- Extensions declared in `.specify/extensions.yml` whose `enabled: true`
  and `optional: false` are mandatory pre/post hooks; skills MUST surface
  them to the user rather than silently skipping.

## Development Workflow

1. **Specify** — run `/speckit-specify` to draft the feature spec from a
   natural-language description. Commit the spec.
2. **Clarify** — run `/speckit-clarify` to resolve up to 5 high-impact
   ambiguities. Re-commit.
3. **Plan** — run `/speckit-plan` to produce `plan.md`, `research.md`,
   `data-model.md`, `contracts/`, and `quickstart.md`. The Constitution
   Check gate MUST pass.
4. **Tasks** — run `/speckit-tasks` to generate a dependency-ordered,
   story-scoped `tasks.md`.
5. **Analyze** (optional) — run `/speckit-analyze` for cross-artifact
   consistency before implementation.
6. **Implement** — run `/speckit-implement` or implement tasks manually,
   committing after each task or logical group.
7. **Review** — every PR MUST verify constitutional compliance; violations
   without a Complexity Tracking entry block merge.

## Governance

This constitution supersedes ad-hoc practice. When this document and
another guideline conflict, this document wins until formally amended.

**Amendment procedure**: Propose changes via `/speckit-constitution`.
Amendments MUST include an updated Sync Impact Report, a version bump, and
propagation to dependent templates in the same change.

**Versioning policy** (semantic):
- **MAJOR** — backward-incompatible removal or redefinition of a principle
  or governance rule.
- **MINOR** — new principle or section added, or materially expanded
  guidance within an existing one.
- **PATCH** — clarifications, wording, typo fixes, or non-semantic
  refinements.

**Compliance review**: Plan-phase Constitution Check is the primary gate.
PR reviewers MUST confirm that (a) a spec exists, (b) the plan passed its
gates, and (c) any violations have a Complexity Tracking justification.
Runtime development guidance lives in `CLAUDE.md` at the repository root.

**Version**: 1.0.0 | **Ratified**: 2026-04-20 | **Last Amended**: 2026-04-20
