# V0 Spec — External-AI Diagram Canvas (DSL + Patch Language)

**Date:** 2026-08-20
**Status:** Accepted (supersedes any earlier MVP plan that assumed native LLM integration)

## Decision

V0 does **NOT** integrate with any LLM API. External AI tools (ChatGPT, Claude, Gemini, …)
are the diagram-generation layer. The app is model-agnostic: we build the canvas, the
language, and the state/patch engine. V0 must work completely locally — no API keys, no
inference costs, no backend, no auth.

## V0 workflow

1. User opens the app.
2. Clicks **Copy AI Instructions** — copies a prompt that teaches an external LLM our DSL.
3. User pastes the prompt into ChatGPT/Claude, describes the diagram in plain English.
4. LLM outputs valid diagram code (our DSL).
5. User pastes the code into the app → parser interprets it → canvas renders editable objects.
6. User manually moves/resizes/organises objects. **Positions persist.**
7. For modifications: user clicks **Copy Canvas Context** (compact text representation of the
   board), pastes it into the LLM, asks for a change.
8. LLM returns **PATCH** instructions. User pastes the patch into the app.
9. **Only the requested objects change.** Everything else stays exactly where the user put it.

## Core principle

AI GENERATION is separated from CANVAS RENDERING + STATE.

The app is responsible for: parsing instructions, creating canvas objects, storing stable IDs,
positioning new objects, preserving existing positions, applying modifications safely,
rendering the visual workspace.

The central product rule:

> GENERATE FAST. ARRANGE FREELY. MODIFY INTELLIGENTLY. NEVER DESTROY THE USER'S LAYOUT.

## Custom DSL — creation language

Design constraints: extremely easy for LLMs to generate, human-readable, deterministic, easy
to parse, hard to generate incorrectly, built around stable IDs, extensible, small enough to
document inside one AI instruction prompt. Do NOT build a sophisticated language — the
innovation is persistent human layout + AI structure + precise patching, not syntax.

Commands (V0 command set):

```
region <id> "<label>" [color=<color>]
node <id> "<label>" [region=<region-id>]
gate <id> "<label>" [region=<region-id>]
output <id> "<label>" [region=<region-id>]
note <anchor-id> <above|below|left|right> "<text>"
blocker <anchor-id> <above|below|left|right> "<text>"
<id> -> <id> [-> <id> ...]        # edge chains, preferred shorthand
```

Example:

```
region strategy "A — Strategy" color=blue

node market "Market" region=strategy
node customers "Customer Segments" region=strategy
node problems "Customer Problems" region=strategy
node research "Research" region=strategy
node thesis "Strategic Thesis" region=strategy

market -> customers -> problems -> research -> thesis

note research below "Use reviews, competitors and customer interviews."
gate viable "Worth testing?" region=strategy
```

## Stable IDs

Every important canvas object has a stable ID (`supplier-search`) distinct from its visible
label ("Supplier Search"). Users may rename labels without breaking references. AI
modifications reference IDs, not visible text.

**Ambiguity resolved:** the original brainstorm showed `gate thesis "Worth testing?"` where
`thesis` was already a node ID. V0 rule: **all IDs share one namespace; duplicates are a
parse error.** Gates/outputs are standalone objects with their own unique IDs, connected via
edges. Notes/blockers get deterministic auto-IDs (`<anchor>-note-1`, `<anchor>-blocker-1`) so
patches can address them; those IDs appear in Canvas Context.

## Auto-layout

- Initial import: auto-arrange new objects LEFT TO RIGHT (`A -> B -> C` renders `[A]→[B]→[C]`).
- Regions expand to contain their initial nodes.
- **Auto-layout applies ONLY to new objects.** Once the user moves an object, its position is
  persistent and must survive all future imports and patches.

## Patch language

Second mode for modifying an existing canvas without destroying layout:

```
PATCH

ADD NODE customer-test "Customer Testing"
REGION product
AFTER testing

REMOVE EDGE testing -> v1

ADD EDGE testing -> customer-test
ADD EDGE customer-test -> v1

END PATCH
```

Supported operations: ADD NODE / ADD NOTE / ADD BLOCKER / ADD GATE / ADD OUTPUT / ADD REGION /
ADD EDGE, UPDATE NODE / UPDATE NOTE / UPDATE REGION, REMOVE NODE / REMOVE NOTE / REMOVE EDGE /
REMOVE REGION (and REMOVE GATE / REMOVE BLOCKER / REMOVE OUTPUT), MOVE NODE, RESIZE REGION.

Relative positioning modifiers (AI never calculates raw X/Y):
`AFTER <id>`, `BEFORE <id>`, `ABOVE <id>`, `BELOW <id>`, `RIGHT_OF <id>`, `LEFT_OF <id>`,
plus `REGION <id>` to assign region membership. The app computes sensible positions.

Patch semantics: create/remove/update exactly what is named; **never move unrelated objects**.

## Source of truth

The CANVAS STATE is the source of truth — not the original DSL, not the AI response.
Internal structured state: objects (stable ID, type, label, x, y, width, height, region ID,
metadata) + edges + regions. The DSL is just one way to create or modify that state.

## Copy AI Instructions

Prominent button that copies a prepared prompt teaching an external AI: what the app is, the
DSL, object types, how stable IDs work, how initial diagrams are generated, how PATCH mode
works, that existing layout must be preserved, and that the AI must output ONLY valid syntax.

Prompt rules (verbatim intent):

> You must output only valid [APP NAME] diagram syntax. Do not output explanations outside
> the diagram code. For a new diagram: generate a complete diagram definition. For an
> existing diagram: use PATCH mode unless the user explicitly asks to rebuild the entire
> canvas. Never rename existing IDs. Never reposition existing objects unless explicitly
> requested. Never delete unrelated objects. Make the smallest possible change required.
> Preserve all unrelated canvas structure. Use relative positioning for new objects.

## Copy Canvas Context

Button that copies a compact text representation of the current board so the external AI
knows what exists:

```
CANVAS CONTEXT

REGION strategy "A — Strategy"
NODE market "Market" region=strategy
...
EDGE market -> customers

END CONTEXT
```

## UI

- **Top toolbar:** [Add Node] [Add Note] [Add Region] [Copy AI Instructions]
  [Copy Canvas Context] [Import AI Code] [Export JSON]
- **Left panel:** "AI CODE — paste diagram or patch here" text editor + [Apply]
- **Main area:** infinite canvas
- **First-run onboarding:** "Build diagrams with any AI." + the 6 steps
  (copy instructions → paste into AI → describe → paste code back → arrange → patch).

## Implementation priorities

1. Canvas + persistent spatial state
2. Stable object IDs
3. Simple creation DSL
4. Patch parser and patch application
5. Copy AI Instructions
6. Copy Canvas Context
7. Import/apply AI code UX
8. JSON save/export/import

DO NOT add native LLM integration yet. Keep the architecture compatible with it later
(V1: built-in prompt box → API; V2: AI receives canvas state automatically; V3: AI-readable
workspace), but V0 stays LOCAL + CHEAP + FAST + MODEL-AGNOSTIC.

## Acceptance test (V0 succeeds iff this exact scenario works)

1. Open app.
2. Click Copy AI Instructions.
3. Paste instructions into Claude/ChatGPT.
4. Ask AI for: "Create Product Viability: Requirements → Economics → Suppliers → Samples →
   Testing → V1".
5. AI produces valid DSL.
6. Paste DSL into app → diagram appears.
7. Manually move **Testing** to a different position.
8. Click Copy Canvas Context, paste into AI.
9. Ask: "Add Shift-Worker Testing after Testing."
10. AI produces a PATCH; paste it into the app.
11. Shift-Worker Testing appears, connections update appropriately.
12. **Testing REMAINS where the user manually placed it.** Everything unrelated is untouched.
