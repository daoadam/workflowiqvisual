# V0 External-AI DSL Canvas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship V0 of a model-agnostic diagram canvas: users paste AI-generated DSL to create diagrams, arrange them freely, and paste AI-generated PATCH code to modify them — with manual layout guaranteed to survive every import.

**Architecture:** A fully local Next.js single-page app. A pure-function core (`src/lib`) owns everything interesting: a line-based parser for the creation DSL, a block-based parser for the PATCH DSL, pure state-in/state-out apply functions, and a layout engine (dagre for initial import, relative-placement math for patches). A thin Zustand store wraps the core and persists to localStorage. React Flow renders the state; UI components (toolbar, code panel, onboarding) are thin shells over store actions. Canvas state is the single source of truth; DSL text is only ever an input.

**Tech Stack:** Next.js 16 (already scaffolded), React 19, TypeScript (strict), `@xyflow/react` (React Flow v12) for the canvas, `zustand` (+persist) for state, `@dagrejs/dagre` for initial auto-layout, `vitest` + `@testing-library/react` + `jsdom` for tests. No backend, no network calls, no LLM SDK.

**Spec:** `docs/superpowers/specs/2026-08-20-v0-external-ai-canvas-spec.md`

**Repo:** `C:\Users\ADAM DAO\workflowiqvisual` (its own git repo; `workflowiqvisual1/` is a stale duplicate — do not touch it).

## Global Constraints

- NO LLM API integration, no API keys, no network calls, no backend. V0 works completely locally.
- Canvas state is the single source of truth. The DSL is one way to create or modify state — never stored as truth.
- Every object has a stable kebab-case ID (`/^[a-z0-9][a-z0-9-]*$/`), distinct from its visible label. All IDs (regions, nodes, gates, outputs, notes, blockers) share ONE namespace; duplicates are errors.
- MANUAL LAYOUT SURVIVES EVERYTHING: existing objects are never repositioned by any import or patch. Auto-layout applies only to newly created objects. Patches move an object only via an explicit `MOVE` op naming it.
- Patch/import application is ATOMIC: validate everything, then commit — or commit nothing and show every error with a line number.
- Keywords are case-insensitive on input; IDs are lowercase-only. Import tolerates surrounding markdown code fences (LLMs add them).
- The V0 command set in the spec is the whole language. Do not add commands, options, or syntax not in the spec ("boringly simple and deterministic").
- App display name is the `APP_NAME` constant (`'WorkflowIQ'`, one-line change) — never hardcode the name in UI or prompt text.
- Commit style: conventional commits (`feat:`, `test:`, `chore:`), no attribution trailers.
- All new UI components are client components (`'use client'`). TypeScript strict mode stays on.

## File Structure

```
src/
  lib/
    constants.ts            APP_NAME
    types.ts                CanvasObject, CanvasEdge, CanvasState, Placement, kinds
    result.ts               Result<T> + AppError (line-numbered errors, no exceptions)
    ids.ts                  ID validation, deterministic annotation/manual IDs
    persistence.ts          JSON export/import (versioned save file, validated)
    dsl/
      tokenize.ts           line splitter + tokenizer (words / "strings" / key=value)
      parse-creation.ts     creation DSL → CreationDoc
      parse-patch.ts        PATCH text → PatchOp[]
    layout/
      layout.ts             sizes/gaps, placement math, collision nudge, dagre import layout, region grow
    apply/
      apply-creation.ts     (state, CreationDoc) → Result<CanvasState>
      apply-patch.ts        (state, PatchOp[]) → Result<CanvasState>
      apply-text.ts         fence stripping, patch-vs-creation dispatch, summary message
    ai/
      instructions.ts       the full "Copy AI Instructions" prompt
      context.ts            state → "CANVAS CONTEXT" text
    store.ts                Zustand store wrapping the pure core; localStorage persist
  components/
    flow-adapter.ts         CanvasState ↔ React Flow nodes/edges (absolute ↔ relative coords)
    Canvas.tsx              React Flow surface, drag-commit wiring
    nodes/ProcessNode.tsx   also GateNode, OutputNode, NoteNode, BlockerNode, RegionNode
    CodePanel.tsx           paste + Apply + error display
    Toolbar.tsx             manual add, copy buttons, JSON export/import, clear
    Onboarding.tsx          first-run overlay
  app/
    page.tsx                layout shell (rewritten)
    globals.css             minor additions
```

Tests are colocated: `src/lib/dsl/parse-creation.test.ts` next to `parse-creation.ts`, etc. Pure-logic tests run in the default `node` environment; store/component tests declare `// @vitest-environment jsdom` at the top of the file.

---

### Task 1: Tooling & skeleton

**Files:**
- Modify: `package.json` (deps + test scripts)
- Create: `vitest.config.ts`
- Create: `src/lib/constants.ts`
- Create: `src/lib/constants.test.ts`

**Interfaces:**
- Consumes: nothing (first task)
- Produces: `APP_NAME: string` from `@/lib/constants`; a working `npm test`; the `@` → `src` alias working inside vitest.

- [ ] **Step 1: Install dependencies**

```bash
npm i @xyflow/react zustand @dagrejs/dagre
npm i -D vitest @vitejs/plugin-react jsdom @testing-library/react
```

Note: `@dagrejs/dagre` ships its own TypeScript types. If `tsc` still complains, create `src/types/dagre.d.ts` containing exactly `declare module '@dagrejs/dagre';` — do not install `@types/dagre` (it targets the old `dagre` package).

- [ ] **Step 2: Add test scripts to package.json**

In `package.json` `"scripts"`, add:

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 3: Create vitest.config.ts**

```ts
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
});
```

- [ ] **Step 4: Create the constants module and a smoke test proving the alias works**

`src/lib/constants.ts`:

```ts
export const APP_NAME = 'WorkflowIQ';
```

`src/lib/constants.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { APP_NAME } from '@/lib/constants';

describe('tooling smoke test', () => {
  it('resolves the @ alias and runs tests', () => {
    expect(APP_NAME.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 5: Run the test suite**

Run: `npm test`
Expected: 1 test file, 1 passing test.

- [ ] **Step 6: Verify the Next build still works**

Run: `npm run build`
Expected: build succeeds (scaffold untouched so far).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json vitest.config.ts src/lib/constants.ts src/lib/constants.test.ts
git commit -m "chore: add canvas/state/layout deps and vitest tooling"
```

---

### Task 2: Core types, Result type, and ID helpers

**Files:**
- Create: `src/lib/types.ts`
- Create: `src/lib/result.ts`
- Create: `src/lib/ids.ts`
- Test: `src/lib/ids.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces (used by every later task):
  - `types.ts`: `ObjectKind = 'node'|'gate'|'output'|'note'|'blocker'|'region'`, `Side = 'above'|'below'|'left'|'right'`, `Relation = 'after'|'before'|'above'|'below'|'right_of'|'left_of'`, `Placement { relation: Relation; anchorId: string }`, `CanvasObject`, `CanvasEdge`, `CanvasState`, `emptyState(): CanvasState`, `edgeId(source, target): string`
  - `result.ts`: `AppError { line?: number; message: string }`, `Result<T>`, `ok(v)`, `err(errors)`, `formatErrors(errors): string`
  - `ids.ts`: `isValidId(s): boolean`, `annotationId(anchorId, kind, taken): string`, `freshId(prefix, taken): string`

- [ ] **Step 1: Write the failing tests**

`src/lib/ids.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { annotationId, freshId, isValidId } from '@/lib/ids';

describe('isValidId', () => {
  it.each(['supplier-search', 'v1', 'a', 'node-2b'])('accepts %s', (id) => {
    expect(isValidId(id)).toBe(true);
  });
  it.each(['Supplier', 'has space', '-lead', '', 'UPPER', 'a_b', 'a.b'])('rejects %s', (id) => {
    expect(isValidId(id)).toBe(false);
  });
});

describe('annotationId', () => {
  it('generates anchor-kind-1 when free', () => {
    expect(annotationId('research', 'note', new Set())).toBe('research-note-1');
  });
  it('increments past taken ids', () => {
    const taken = new Set(['research-note-1', 'research-note-2']);
    expect(annotationId('research', 'note', taken)).toBe('research-note-3');
  });
});

describe('freshId', () => {
  it('finds the first free numbered id', () => {
    expect(freshId('node', new Set(['node-1']))).toBe('node-2');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/ids`.

- [ ] **Step 3: Implement types.ts, result.ts, ids.ts**

`src/lib/types.ts`:

```ts
export type ObjectKind = 'node' | 'gate' | 'output' | 'note' | 'blocker' | 'region';
export type Side = 'above' | 'below' | 'left' | 'right';
export type Relation = 'after' | 'before' | 'above' | 'below' | 'right_of' | 'left_of';

export interface Placement {
  relation: Relation;
  anchorId: string;
}

export interface CanvasObject {
  id: string;
  kind: ObjectKind;
  label: string; // visible label for nodes/regions; body text for notes/blockers
  x: number; // absolute canvas coordinates, top-left corner
  y: number;
  width: number;
  height: number;
  regionId?: string; // membership (non-region objects)
  color?: string; // regions only in V0
  anchorId?: string; // notes/blockers: the object they annotate
  manuallyPositioned: boolean;
}

export interface CanvasEdge {
  id: string;
  source: string;
  target: string;
}

export interface CanvasState {
  objects: Record<string, CanvasObject>;
  edges: CanvasEdge[];
}

export const emptyState = (): CanvasState => ({ objects: {}, edges: [] });
export const edgeId = (source: string, target: string): string => `${source}->${target}`;
```

`manuallyPositioned` note: in V0 no code ever re-lays an existing object (the stronger guarantee), so this flag is an invariant marker asserted by tests and kept for the V1+ smarter-layout future. Set it to `true` on any user drag or explicit `MOVE` op; `false` on auto-placed creation.

`src/lib/result.ts`:

```ts
export interface AppError {
  line?: number;
  message: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; errors: AppError[] };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const err = <T>(errors: AppError[]): Result<T> => ({ ok: false, errors });

export const formatErrors = (errors: AppError[]): string =>
  errors.map((e) => (e.line !== undefined ? `line ${e.line}: ${e.message}` : e.message)).join('\n');
```

`src/lib/ids.ts`:

```ts
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

export const isValidId = (s: string): boolean => ID_RE.test(s);

export function annotationId(anchorId: string, kind: 'note' | 'blocker', taken: Set<string>): string {
  return freshId(`${anchorId}-${kind}`, taken);
}

export function freshId(prefix: string, taken: Set<string>): string {
  for (let n = 1; ; n++) {
    const id = `${prefix}-${n}`;
    if (!taken.has(id)) return id;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/types.ts src/lib/result.ts src/lib/ids.ts src/lib/ids.test.ts
git commit -m "feat: core canvas types, Result type, and stable-id helpers"
```

---

### Task 3: Line tokenizer

**Files:**
- Create: `src/lib/dsl/tokenize.ts`
- Test: `src/lib/dsl/tokenize.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces (used by both parsers):
  - `Line { n: number; raw: string }`
  - `Token = { kind: 'word'; value: string } | { kind: 'string'; value: string } | { kind: 'pair'; key: string; value: string }`
  - `toLines(source: string): Line[]` — trims, drops blanks and `#`/`//` comment lines, keeps original 1-based line numbers
  - `tokenize(line: Line): Token[]`
  - `hasUnbalancedQuotes(raw: string): boolean`

- [ ] **Step 1: Write the failing tests**

`src/lib/dsl/tokenize.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { hasUnbalancedQuotes, toLines, tokenize } from '@/lib/dsl/tokenize';

describe('toLines', () => {
  it('keeps original line numbers and skips blanks and comments', () => {
    const lines = toLines('node a "A"\n\n# comment\n// also comment\nnode b "B"');
    expect(lines).toEqual([
      { n: 1, raw: 'node a "A"' },
      { n: 5, raw: 'node b "B"' },
    ]);
  });
});

describe('tokenize', () => {
  it('splits words, quoted strings, and key=value pairs', () => {
    const tokens = tokenize({ n: 1, raw: 'node market "Market Size" region=strategy' });
    expect(tokens).toEqual([
      { kind: 'word', value: 'node' },
      { kind: 'word', value: 'market' },
      { kind: 'string', value: 'Market Size' },
      { kind: 'pair', key: 'region', value: 'strategy' },
    ]);
  });

  it('treats -> as a plain word', () => {
    const tokens = tokenize({ n: 1, raw: 'a -> b' });
    expect(tokens.map((t) => t.kind === 'pair' ? t.key : t.value)).toEqual(['a', '->', 'b']);
  });

  it('keeps empty quoted strings', () => {
    expect(tokenize({ n: 1, raw: 'node a ""' })[2]).toEqual({ kind: 'string', value: '' });
  });
});

describe('hasUnbalancedQuotes', () => {
  it('detects an odd number of quotes', () => {
    expect(hasUnbalancedQuotes('node a "oops')).toBe(true);
    expect(hasUnbalancedQuotes('node a "fine"')).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/dsl/tokenize`.

- [ ] **Step 3: Implement tokenize.ts**

```ts
export interface Line {
  n: number;
  raw: string;
}

export type Token =
  | { kind: 'word'; value: string }
  | { kind: 'string'; value: string }
  | { kind: 'pair'; key: string; value: string };

export function toLines(source: string): Line[] {
  return source
    .split(/\r?\n/)
    .map((raw, i) => ({ n: i + 1, raw: raw.trim() }))
    .filter((l) => l.raw !== '' && !l.raw.startsWith('#') && !l.raw.startsWith('//'));
}

const TOKEN_RE = /"([^"]*)"|(\S+)/g;
const PAIR_RE = /^([a-z][a-z0-9_]*)=([^\s"]+)$/i;

export function tokenize(line: Line): Token[] {
  const tokens: Token[] = [];
  for (const m of line.raw.matchAll(TOKEN_RE)) {
    if (m[1] !== undefined) {
      tokens.push({ kind: 'string', value: m[1] });
    } else {
      const pair = PAIR_RE.exec(m[2]);
      if (pair) tokens.push({ kind: 'pair', key: pair[1].toLowerCase(), value: pair[2] });
      else tokens.push({ kind: 'word', value: m[2] });
    }
  }
  return tokens;
}

export function hasUnbalancedQuotes(raw: string): boolean {
  return ((raw.match(/"/g) ?? []).length % 2) === 1;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/dsl/tokenize.ts src/lib/dsl/tokenize.test.ts
git commit -m "feat: line-based DSL tokenizer"
```

---

### Task 4: Creation DSL parser

**Files:**
- Create: `src/lib/dsl/parse-creation.ts`
- Test: `src/lib/dsl/parse-creation.test.ts`

**Interfaces:**
- Consumes: `toLines`, `tokenize`, `hasUnbalancedQuotes` (Task 3); `isValidId`, `annotationId` (Task 2); `Result`, `AppError`, `ok`, `err` (Task 2); `Side` (Task 2).
- Produces (used by layout and apply tasks):

```ts
export interface CreationDoc {
  regions: { id: string; label: string; color?: string }[];
  nodes: { id: string; kind: 'node' | 'gate' | 'output'; label: string; regionId?: string }[];
  annotations: { id: string; kind: 'note' | 'blocker'; anchorId: string; side: Side; text: string }[];
  edges: { source: string; target: string }[];
}
export function parseCreation(source: string): Result<CreationDoc>;
```

Parsing rules locked in here:
- Commands (case-insensitive): `region`, `node`, `gate`, `output`, `note`, `blocker`, `edge`; any other line containing `->` is an edge chain; anything else is `unknown command "x"`.
- `region|node|gate|output <id> "<label>"` with optional `region=` (nodes/gates/outputs) and `color=` (regions). Unknown `key=` values are errors.
- `note|blocker <anchor-id> <above|below|left|right> "<text>"` — annotation IDs are auto-generated (`<anchor>-note-1`, …) during validation.
- Edge chains: `a -> b -> c` produces edges a→b and b→c. A leading `edge` keyword is accepted (`edge a -> b`) so AI output mimicking the context format still parses.
- Validation (second pass): all region/node IDs unique across ONE namespace; `region=` must reference a defined region; annotation anchors must reference a defined node/gate/output; edge endpoints must reference defined nodes/gates/outputs (forward references within the doc are fine); duplicate edges within the doc are collapsed silently.
- All errors carry the source line number; parsing continues past errors to report as many as possible.

- [ ] **Step 1: Write the failing tests**

`src/lib/dsl/parse-creation.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseCreation } from '@/lib/dsl/parse-creation';

const DOC = `
region strategy "A — Strategy" color=blue

node market "Market" region=strategy
node customers "Customer Segments" region=strategy
gate viable "Worth testing?" region=strategy
output v1 "V1 Product"

market -> customers -> viable
edge viable -> v1

note customers below "Talk to 10 people."
blocker v1 right "MOQ may be too high."
`;

describe('parseCreation — happy path', () => {
  const result = parseCreation(DOC);
  it('parses without errors', () => {
    expect(result.ok).toBe(true);
  });
  if (!result.ok) return;
  const doc = result.value;

  it('parses regions with color', () => {
    expect(doc.regions).toEqual([{ id: 'strategy', label: 'A — Strategy', color: 'blue' }]);
  });
  it('parses nodes, gates and outputs with kinds and region membership', () => {
    expect(doc.nodes).toEqual([
      { id: 'market', kind: 'node', label: 'Market', regionId: 'strategy' },
      { id: 'customers', kind: 'node', label: 'Customer Segments', regionId: 'strategy' },
      { id: 'viable', kind: 'gate', label: 'Worth testing?', regionId: 'strategy' },
      { id: 'v1', kind: 'output', label: 'V1 Product', regionId: undefined },
    ]);
  });
  it('expands edge chains and accepts the edge keyword', () => {
    expect(doc.edges).toEqual([
      { source: 'market', target: 'customers' },
      { source: 'customers', target: 'viable' },
      { source: 'viable', target: 'v1' },
    ]);
  });
  it('auto-generates deterministic annotation ids', () => {
    expect(doc.annotations).toEqual([
      { id: 'customers-note-1', kind: 'note', anchorId: 'customers', side: 'below', text: 'Talk to 10 people.' },
      { id: 'v1-blocker-1', kind: 'blocker', anchorId: 'v1', side: 'right', text: 'MOQ may be too high.' },
    ]);
  });
});

describe('parseCreation — errors', () => {
  it('reports unknown commands with line numbers', () => {
    const r = parseCreation('nod market "Market"');
    expect(r).toEqual({ ok: false, errors: [{ line: 1, message: 'unknown command "nod"' }] });
  });
  it('rejects duplicate ids across kinds', () => {
    const r = parseCreation('node thesis "Thesis"\ngate thesis "Worth testing?"');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toEqual({ line: 2, message: 'duplicate id "thesis"' });
  });
  it('rejects invalid ids', () => {
    const r = parseCreation('node Market "Market"');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toContain('invalid id');
  });
  it('rejects unknown region references', () => {
    const r = parseCreation('node a "A" region=ghost');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toBe('unknown region "ghost"');
  });
  it('rejects edges to undefined ids', () => {
    const r = parseCreation('node a "A"\na -> ghost');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toEqual({ line: 2, message: 'unknown id "ghost"' });
  });
  it('rejects note anchors that do not exist', () => {
    const r = parseCreation('note ghost below "text"');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toBe('unknown anchor "ghost"');
  });
  it('flags unclosed quotes', () => {
    const r = parseCreation('node a "A');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toBe('unclosed quote');
  });
  it('collects multiple errors in one pass', () => {
    const r = parseCreation('nod a "A"\nnode b\nb -> ghost');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBeGreaterThanOrEqual(2);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/dsl/parse-creation`.

- [ ] **Step 3: Implement parse-creation.ts**

```ts
import { annotationId, isValidId } from '@/lib/ids';
import { type AppError, type Result, err, ok } from '@/lib/result';
import type { Side } from '@/lib/types';
import { type Line, type Token, hasUnbalancedQuotes, toLines, tokenize } from './tokenize';

export interface CreationDoc {
  regions: { id: string; label: string; color?: string }[];
  nodes: { id: string; kind: 'node' | 'gate' | 'output'; label: string; regionId?: string }[];
  annotations: { id: string; kind: 'note' | 'blocker'; anchorId: string; side: Side; text: string }[];
  edges: { source: string; target: string }[];
}

const SIDES: Side[] = ['above', 'below', 'left', 'right'];
type RawAnnotation = { kind: 'note' | 'blocker'; anchorId: string; side: Side; text: string; line: number };
type RawDef = { line: number; region?: string };

export function parseCreation(source: string): Result<CreationDoc> {
  const errors: AppError[] = [];
  const regions: CreationDoc['regions'] = [];
  const nodes: CreationDoc['nodes'] = [];
  const rawAnnotations: RawAnnotation[] = [];
  const rawEdges: { source: string; target: string; line: number }[] = [];
  const defLines = new Map<string, RawDef>(); // id → where defined (duplicate detection)

  const fail = (line: number, message: string) => errors.push({ line, message });

  const word = (t: Token | undefined): string | undefined => (t?.kind === 'word' ? t.value : undefined);
  const str = (t: Token | undefined): string | undefined => (t?.kind === 'string' ? t.value : undefined);

  const parseDef = (cmd: 'region' | 'node' | 'gate' | 'output', tokens: Token[], line: Line) => {
    const id = word(tokens[1]);
    const label = str(tokens[2]);
    if (!id || label === undefined) return fail(line.n, `expected: ${cmd} <id> "<label>"`);
    if (!isValidId(id)) return fail(line.n, `invalid id "${id}" (use kebab-case: a-z, 0-9, -)`);
    if (defLines.has(id)) return fail(line.n, `duplicate id "${id}"`);
    let regionRef: string | undefined;
    let color: string | undefined;
    for (const t of tokens.slice(3)) {
      if (t.kind === 'pair' && t.key === 'region' && cmd !== 'region') regionRef = t.value;
      else if (t.kind === 'pair' && t.key === 'color' && cmd === 'region') color = t.value;
      else return fail(line.n, `unexpected "${t.kind === 'pair' ? `${t.key}=${t.value}` : t.value}"`);
    }
    defLines.set(id, { line: line.n, region: regionRef });
    if (cmd === 'region') regions.push({ id, label, color });
    else nodes.push({ id, kind: cmd, label, regionId: regionRef });
  };

  const parseAnnotation = (kind: 'note' | 'blocker', tokens: Token[], line: Line) => {
    const anchorId = word(tokens[1]);
    const side = word(tokens[2]) as Side | undefined;
    const text = str(tokens[3]);
    if (!anchorId || !side || !SIDES.includes(side) || text === undefined || tokens.length > 4)
      return fail(line.n, `expected: ${kind} <anchor-id> <above|below|left|right> "<text>"`);
    rawAnnotations.push({ kind, anchorId, side, text, line: line.n });
  };

  const parseChain = (tokens: Token[], line: Line) => {
    const parts = tokens.map((t) => (t.kind === 'word' ? t.value : null));
    if (parts.some((p) => p === null) || parts.length < 3 || parts.length % 2 === 0)
      return fail(line.n, 'expected: <id> -> <id> [-> <id> ...]');
    for (let i = 0; i < parts.length - 2; i += 2) {
      const [source, arrow, target] = [parts[i]!, parts[i + 1]!, parts[i + 2]!];
      if (arrow !== '->') return fail(line.n, 'expected: <id> -> <id> [-> <id> ...]');
      rawEdges.push({ source, target, line: line.n });
    }
  };

  for (const line of toLines(source)) {
    if (hasUnbalancedQuotes(line.raw)) {
      fail(line.n, 'unclosed quote');
      continue;
    }
    const tokens = tokenize(line);
    const cmd = word(tokens[0])?.toLowerCase();
    if (cmd === 'region' || cmd === 'node' || cmd === 'gate' || cmd === 'output') parseDef(cmd, tokens, line);
    else if (cmd === 'note' || cmd === 'blocker') parseAnnotation(cmd, tokens, line);
    else if (cmd === 'edge') parseChain(tokens.slice(1), line);
    else if (tokens.some((t) => t.kind === 'word' && t.value === '->')) parseChain(tokens, line);
    else fail(line.n, `unknown command "${cmd ?? line.raw}"`);
  }

  // second pass: reference validation
  const regionIds = new Set(regions.map((r) => r.id));
  const nodeIds = new Set(nodes.map((n) => n.id));
  for (const n of nodes) {
    if (n.regionId !== undefined && !regionIds.has(n.regionId))
      fail(defLines.get(n.id)?.line ?? 0, `unknown region "${n.regionId}"`);
  }
  for (const a of rawAnnotations) {
    if (!nodeIds.has(a.anchorId)) fail(a.line, `unknown anchor "${a.anchorId}"`);
  }
  const seenEdges = new Set<string>();
  const edges: CreationDoc['edges'] = [];
  for (const e of rawEdges) {
    for (const endpoint of [e.source, e.target]) {
      if (!nodeIds.has(endpoint)) fail(e.line, `unknown id "${endpoint}"`);
    }
    const key = `${e.source}->${e.target}`;
    if (nodeIds.has(e.source) && nodeIds.has(e.target) && !seenEdges.has(key)) {
      seenEdges.add(key);
      edges.push({ source: e.source, target: e.target });
    }
  }

  if (errors.length > 0) return err(errors);

  const taken = new Set<string>([...defLines.keys()]);
  const annotations = rawAnnotations.map((a) => {
    const id = annotationId(a.anchorId, a.kind, taken);
    taken.add(id);
    return { id, kind: a.kind, anchorId: a.anchorId, side: a.side, text: a.text };
  });

  return ok({ regions, nodes, annotations, edges });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/dsl/parse-creation.ts src/lib/dsl/parse-creation.test.ts
git commit -m "feat: creation DSL parser with line-numbered errors"
```

---

### Task 5: Patch DSL parser

**Files:**
- Create: `src/lib/dsl/parse-patch.ts`
- Test: `src/lib/dsl/parse-patch.test.ts`

**Interfaces:**
- Consumes: tokenizer (Task 3), `isValidId` (Task 2), `Result`/`AppError` (Task 2), `Placement`/`Relation` (Task 2).
- Produces (consumed by `apply-patch.ts`):

```ts
export type PatchOp =
  | { op: 'add-node'; kind: 'node' | 'gate' | 'output'; id: string; label: string; regionId?: string; placement?: Placement; line: number }
  | { op: 'add-annotation'; kind: 'note' | 'blocker'; id: string; text: string; placement?: Placement; line: number }
  | { op: 'add-region'; id: string; label: string; color?: string; line: number }
  | { op: 'add-edge'; source: string; target: string; line: number }
  | { op: 'remove-edge'; source: string; target: string; line: number }
  | { op: 'remove-object'; keyword: string; id: string; line: number }
  | { op: 'update-label'; keyword: string; id: string; label: string; line: number }
  | { op: 'move'; id: string; placement?: Placement; line: number }
  | { op: 'resize-region'; id: string; width: number; height: number; line: number };
export function parsePatch(source: string): Result<PatchOp[]>;
```

Grammar locked in here (all keywords case-insensitive):
- First meaningful line must be `PATCH`, last must be `END PATCH`; anything else is an error.
- Op lines: `ADD NODE|GATE|OUTPUT <id> "<label>"`, `ADD NOTE|BLOCKER <id> "<text>"`, `ADD REGION <id> "<label>" [color=c]`, `ADD EDGE <a> -> <b>`, `REMOVE EDGE <a> -> <b>`, `REMOVE NODE|GATE|OUTPUT|NOTE|BLOCKER|REGION <id>`, `UPDATE NODE|GATE|OUTPUT|NOTE|BLOCKER|REGION <id> "<label>"`, `MOVE NODE <id>`, `RESIZE REGION <id> <width> <height>`.
- Modifier lines attach to the most recent op: `REGION <id>` (only after ADD NODE/GATE/OUTPUT), `AFTER|BEFORE|ABOVE|BELOW|RIGHT_OF|LEFT_OF <id>` (only after ADD NODE/GATE/OUTPUT, ADD NOTE/BLOCKER, MOVE NODE). A modifier with no preceding op, a second placement on one op, or a modifier after an op that doesn't take it → error.
- Post-parse validation: `ADD NOTE`/`ADD BLOCKER` and `MOVE NODE` must have ended up with a placement.

- [ ] **Step 1: Write the failing tests**

`src/lib/dsl/parse-patch.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parsePatch } from '@/lib/dsl/parse-patch';

const PATCH = `
PATCH

ADD NODE customer-test "Customer Testing"
REGION product
AFTER testing

REMOVE EDGE testing -> v1

ADD EDGE testing -> customer-test
ADD EDGE customer-test -> v1

END PATCH
`;

describe('parsePatch — happy path', () => {
  it('parses the canonical spec example', () => {
    const r = parsePatch(PATCH);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toEqual([
      { op: 'add-node', kind: 'node', id: 'customer-test', label: 'Customer Testing', regionId: 'product', placement: { relation: 'after', anchorId: 'testing' }, line: 4 },
      { op: 'remove-edge', source: 'testing', target: 'v1', line: 8 },
      { op: 'add-edge', source: 'testing', target: 'customer-test', line: 10 },
      { op: 'add-edge', source: 'customer-test', target: 'v1', line: 11 },
    ]);
  });

  it('is case-insensitive on keywords', () => {
    const r = parsePatch('patch\nadd node a "A"\nbelow b\nend patch');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value[0]).toMatchObject({ op: 'add-node', placement: { relation: 'below', anchorId: 'b' } });
  });

  it('parses every op family', () => {
    const r = parsePatch(`PATCH
ADD GATE go "Go?"
BELOW t
ADD NOTE t-note-9 "hello"
BELOW t
ADD REGION launch "C — Launch" color=green
UPDATE NODE t "New Label"
UPDATE REGION launch "Launch!"
REMOVE NODE old
REMOVE NOTE old-note-1
MOVE NODE t
RIGHT_OF go
RESIZE REGION launch 640 480
END PATCH`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.map((o) => o.op)).toEqual([
      'add-node', 'add-annotation', 'add-region', 'update-label', 'update-label',
      'remove-object', 'remove-object', 'move', 'resize-region',
    ]);
    expect(r.value[8]).toMatchObject({ op: 'resize-region', id: 'launch', width: 640, height: 480 });
  });
});

describe('parsePatch — errors', () => {
  it('requires the PATCH header', () => {
    const r = parsePatch('ADD NODE a "A"\nEND PATCH');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toBe('patch must start with PATCH');
  });
  it('requires END PATCH', () => {
    const r = parsePatch('PATCH\nADD NODE a "A"\nBELOW b');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toBe('patch must end with END PATCH');
  });
  it('rejects orphan modifiers', () => {
    const r = parsePatch('PATCH\nAFTER x\nEND PATCH');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toEqual({ line: 2, message: 'AFTER must follow an ADD or MOVE operation' });
  });
  it('rejects a second placement on one op', () => {
    const r = parsePatch('PATCH\nADD NODE a "A"\nAFTER x\nBELOW y\nEND PATCH');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toContain('already has a position');
  });
  it('requires a placement for ADD NOTE and MOVE', () => {
    const r = parsePatch('PATCH\nADD NOTE n1 "text"\nMOVE NODE a\nEND PATCH');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(2);
  });
  it('rejects unknown operations with line numbers', () => {
    const r = parsePatch('PATCH\nFROB NODE a\nEND PATCH');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toEqual({ line: 2, message: 'unknown patch operation "FROB NODE"' });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/dsl/parse-patch`.

- [ ] **Step 3: Implement parse-patch.ts**

```ts
import { isValidId } from '@/lib/ids';
import { type AppError, type Result, err, ok } from '@/lib/result';
import type { Placement, Relation } from '@/lib/types';
import { type Token, hasUnbalancedQuotes, toLines, tokenize } from './tokenize';

export type PatchOp =
  | { op: 'add-node'; kind: 'node' | 'gate' | 'output'; id: string; label: string; regionId?: string; placement?: Placement; line: number }
  | { op: 'add-annotation'; kind: 'note' | 'blocker'; id: string; text: string; placement?: Placement; line: number }
  | { op: 'add-region'; id: string; label: string; color?: string; line: number }
  | { op: 'add-edge'; source: string; target: string; line: number }
  | { op: 'remove-edge'; source: string; target: string; line: number }
  | { op: 'remove-object'; keyword: string; id: string; line: number }
  | { op: 'update-label'; keyword: string; id: string; label: string; line: number }
  | { op: 'move'; id: string; placement?: Placement; line: number }
  | { op: 'resize-region'; id: string; width: number; height: number; line: number };

const RELATIONS: Relation[] = ['after', 'before', 'above', 'below', 'right_of', 'left_of'];
const NODE_KEYWORDS = { NODE: 'node', GATE: 'gate', OUTPUT: 'output' } as const;
const NOTE_KEYWORDS = { NOTE: 'note', BLOCKER: 'blocker' } as const;

export function parsePatch(source: string): Result<PatchOp[]> {
  const errors: AppError[] = [];
  const ops: PatchOp[] = [];
  const fail = (line: number, message: string) => errors.push({ line, message });
  let current: PatchOp | null = null; // op that modifier lines attach to

  const lines = toLines(source);
  if (lines.length === 0 || lines[0].raw.toUpperCase() !== 'PATCH')
    return err([{ line: lines[0]?.n ?? 1, message: 'patch must start with PATCH' }]);
  const last = lines[lines.length - 1];
  if (last.raw.toUpperCase() !== 'END PATCH')
    return err([{ line: last.n, message: 'patch must end with END PATCH' }]);

  const word = (t: Token | undefined) => (t?.kind === 'word' ? t.value : undefined);
  const str = (t: Token | undefined) => (t?.kind === 'string' ? t.value : undefined);

  const requireId = (raw: string | undefined, line: number): string | null => {
    if (!raw || !isValidId(raw)) {
      fail(line, `invalid or missing id "${raw ?? ''}"`);
      return null;
    }
    return raw;
  };

  const parseEdgePair = (tokens: Token[], line: number): { source: string; target: string } | null => {
    const [a, arrow, b] = [word(tokens[0]), word(tokens[1]), word(tokens[2])];
    if (!a || arrow !== '->' || !b || tokens.length !== 3) {
      fail(line, 'expected: <id> -> <id>');
      return null;
    }
    return { source: a, target: b };
  };

  for (const line of lines.slice(1, -1)) {
    if (hasUnbalancedQuotes(line.raw)) {
      fail(line.n, 'unclosed quote');
      continue;
    }
    const tokens = tokenize(line);
    const first = word(tokens[0])?.toUpperCase() ?? '';
    const second = word(tokens[1])?.toUpperCase() ?? '';

    if (RELATIONS.includes(first.toLowerCase() as Relation)) {
      const anchorId = requireId(word(tokens[1]), line.n);
      if (!anchorId) continue;
      if (!current || (current.op !== 'add-node' && current.op !== 'add-annotation' && current.op !== 'move')) {
        fail(line.n, `${first} must follow an ADD or MOVE operation`);
      } else if (current.placement) {
        fail(line.n, `this operation already has a position (${current.placement.relation.toUpperCase()} ${current.placement.anchorId})`);
      } else {
        current.placement = { relation: first.toLowerCase() as Relation, anchorId };
      }
      continue;
    }

    if (first === 'REGION') {
      const regionId = requireId(word(tokens[1]), line.n);
      if (!regionId) continue;
      if (!current || current.op !== 'add-node') fail(line.n, 'REGION must follow ADD NODE, ADD GATE or ADD OUTPUT');
      else current.regionId = regionId;
      continue;
    }

    current = null;

    if (first === 'ADD' && second in NODE_KEYWORDS) {
      const id = requireId(word(tokens[2]), line.n);
      const label = str(tokens[3]);
      if (!id || label === undefined) { if (id) fail(line.n, `expected: ADD ${second} <id> "<label>"`); continue; }
      current = { op: 'add-node', kind: NODE_KEYWORDS[second as keyof typeof NODE_KEYWORDS], id, label, line: line.n };
      ops.push(current);
    } else if (first === 'ADD' && second in NOTE_KEYWORDS) {
      const id = requireId(word(tokens[2]), line.n);
      const text = str(tokens[3]);
      if (!id || text === undefined) { if (id) fail(line.n, `expected: ADD ${second} <id> "<text>"`); continue; }
      current = { op: 'add-annotation', kind: NOTE_KEYWORDS[second as keyof typeof NOTE_KEYWORDS], id, text, line: line.n };
      ops.push(current);
    } else if (first === 'ADD' && second === 'REGION') {
      const id = requireId(word(tokens[2]), line.n);
      const label = str(tokens[3]);
      const colorPair = tokens[4];
      if (!id || label === undefined) { if (id) fail(line.n, 'expected: ADD REGION <id> "<label>" [color=c]'); continue; }
      const color = colorPair?.kind === 'pair' && colorPair.key === 'color' ? colorPair.value : undefined;
      ops.push({ op: 'add-region', id, label, color, line: line.n });
    } else if ((first === 'ADD' || first === 'REMOVE') && second === 'EDGE') {
      const pair = parseEdgePair(tokens.slice(2), line.n);
      if (pair) ops.push({ op: first === 'ADD' ? 'add-edge' : 'remove-edge', ...pair, line: line.n });
    } else if (first === 'REMOVE' && (second in NODE_KEYWORDS || second in NOTE_KEYWORDS || second === 'REGION')) {
      const id = requireId(word(tokens[2]), line.n);
      if (id) ops.push({ op: 'remove-object', keyword: second, id, line: line.n });
    } else if (first === 'UPDATE' && (second in NODE_KEYWORDS || second in NOTE_KEYWORDS || second === 'REGION')) {
      const id = requireId(word(tokens[2]), line.n);
      const label = str(tokens[3]);
      if (!id || label === undefined) { if (id) fail(line.n, `expected: UPDATE ${second} <id> "<new label>"`); continue; }
      ops.push({ op: 'update-label', keyword: second, id, label, line: line.n });
    } else if (first === 'MOVE' && second === 'NODE') {
      const id = requireId(word(tokens[2]), line.n);
      if (!id) continue;
      current = { op: 'move', id, line: line.n };
      ops.push(current);
    } else if (first === 'RESIZE' && second === 'REGION') {
      const id = requireId(word(tokens[2]), line.n);
      const width = Number(word(tokens[3]));
      const height = Number(word(tokens[4]));
      if (!id) continue;
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
        fail(line.n, 'expected: RESIZE REGION <id> <width> <height>');
      else ops.push({ op: 'resize-region', id, width, height, line: line.n });
    } else {
      fail(line.n, `unknown patch operation "${[first, second].filter(Boolean).join(' ')}"`);
    }
  }

  for (const op of ops) {
    if (op.op === 'add-annotation' && !op.placement)
      fail(op.line, `ADD ${op.kind.toUpperCase()} needs a position (e.g. BELOW <id>)`);
    if (op.op === 'move' && !op.placement)
      fail(op.line, 'MOVE NODE needs a position (e.g. BELOW <id>)');
  }

  return errors.length > 0 ? err(errors) : ok(ops);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/dsl/parse-patch.ts src/lib/dsl/parse-patch.test.ts
git commit -m "feat: PATCH DSL parser with modifier attachment and validation"
```

---

### Task 6: Layout engine

**Files:**
- Create: `src/lib/layout/layout.ts`
- Test: `src/lib/layout/layout.test.ts`

**Interfaces:**
- Consumes: `CreationDoc` (Task 4), types (Task 2), `@dagrejs/dagre`.
- Produces (consumed by both apply modules and the store):

```ts
export interface Rect { x: number; y: number; width: number; height: number; }
export const SIZES: Record<'node' | 'gate' | 'output' | 'note' | 'blocker', { width: number; height: number }>;
export const GAP_X: number; export const GAP_Y: number;
export const REGION_PADDING: number; export const REGION_HEADER: number; export const REGION_GAP: number;
export function placementToXY(anchor: Rect, relation: Relation, size: { width: number; height: number }): { x: number; y: number };
export function nudgeClear(pos: { x: number; y: number }, size: { width: number; height: number }, others: Rect[]): { x: number; y: number };
export function boundsOf(rects: Rect[]): Rect; // (0,0,0,0) when empty
export function layoutCreationDoc(doc: CreationDoc): Map<string, Rect>; // every id in doc → absolute rect
export function growRegionsToFit(state: CanvasState): CanvasState; // expand (never shrink/move-children) region frames
```

Layout rules locked in here:
- Sizes: node/output 180×64, gate 180×72, note/blocker 200×80. `GAP_X = 80`, `GAP_Y = 48`, `REGION_PADDING = 48`, `REGION_HEADER = 40`, `REGION_GAP = 96`.
- `placementToXY`: `after`/`right_of` → right of anchor by GAP_X, same y. `before`/`left_of` → left by GAP_X. `below` → below by GAP_Y, same x. `above` → above by GAP_Y.
- `nudgeClear`: while the rect overlaps any other rect, shift down by `size.height + GAP_Y` (bounded loop, max 100 iterations) — deterministic, never touches other objects.
- `layoutCreationDoc`: one dagre graph (`rankdir: 'LR'`, `nodesep: GAP_Y`, `ranksep: GAP_X`) per region plus one for unregioned nodes, using only edges whose endpoints are both in that group (cross-region edges just render, they don't drive layout). Region frames are stacked vertically at `x = 0`, sized to content + padding + header; the unregioned group goes below the last region. Annotations are placed after nodes via `placementToXY` (side maps directly to relation: below→below etc.) + `nudgeClear` against everything placed so far.
- `growRegionsToFit`: for each region, union its frame with the padded bounding box of its children. Regions only grow; children never move.

- [ ] **Step 1: Write the failing tests**

`src/lib/layout/layout.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseCreation } from '@/lib/dsl/parse-creation';
import {
  GAP_X, GAP_Y, REGION_PADDING, SIZES,
  boundsOf, growRegionsToFit, layoutCreationDoc, nudgeClear, placementToXY,
} from '@/lib/layout/layout';
import { emptyState } from '@/lib/types';

const anchor = { x: 100, y: 200, width: 180, height: 64 };
const size = SIZES.node;

describe('placementToXY', () => {
  it('places after/right_of to the right', () => {
    expect(placementToXY(anchor, 'after', size)).toEqual({ x: 100 + 180 + GAP_X, y: 200 });
    expect(placementToXY(anchor, 'right_of', size)).toEqual({ x: 100 + 180 + GAP_X, y: 200 });
  });
  it('places before/left_of to the left', () => {
    expect(placementToXY(anchor, 'before', size)).toEqual({ x: 100 - GAP_X - size.width, y: 200 });
  });
  it('places below and above', () => {
    expect(placementToXY(anchor, 'below', size)).toEqual({ x: 100, y: 200 + 64 + GAP_Y });
    expect(placementToXY(anchor, 'above', size)).toEqual({ x: 100, y: 200 - GAP_Y - size.height });
  });
});

describe('nudgeClear', () => {
  it('returns the position unchanged when clear', () => {
    expect(nudgeClear({ x: 0, y: 0 }, size, [])).toEqual({ x: 0, y: 0 });
  });
  it('shifts down until clear of overlaps', () => {
    const blockers = [{ x: 0, y: 0, width: 180, height: 64 }];
    const p = nudgeClear({ x: 0, y: 0 }, size, blockers);
    expect(p.y).toBeGreaterThanOrEqual(64);
    expect(p.x).toBe(0);
  });
});

describe('layoutCreationDoc', () => {
  const doc = (() => {
    const r = parseCreation(`
region product "B — Product" color=purple
node requirements "Requirements" region=product
node suppliers "Suppliers" region=product
node samples "Samples" region=product
requirements -> suppliers -> samples
note suppliers below "Check MOQ."
node loose "Unregioned"
`);
    if (!r.ok) throw new Error('fixture must parse');
    return r.value;
  })();
  const rects = layoutCreationDoc(doc);

  it('lays chains left to right', () => {
    const [a, b, c] = [rects.get('requirements')!, rects.get('suppliers')!, rects.get('samples')!];
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
  });
  it('sizes the region frame to contain its children', () => {
    const region = rects.get('product')!;
    for (const id of ['requirements', 'suppliers', 'samples']) {
      const r = rects.get(id)!;
      expect(r.x).toBeGreaterThanOrEqual(region.x);
      expect(r.y).toBeGreaterThanOrEqual(region.y);
      expect(r.x + r.width).toBeLessThanOrEqual(region.x + region.width);
      expect(r.y + r.height).toBeLessThanOrEqual(region.y + region.height);
    }
  });
  it('places annotations near their anchor without overlapping nodes', () => {
    const note = rects.get('suppliers-note-1')!;
    const anchorRect = rects.get('suppliers')!;
    expect(note.y).toBeGreaterThan(anchorRect.y);
  });
  it('places unregioned nodes outside every region frame', () => {
    const region = rects.get('product')!;
    const loose = rects.get('loose')!;
    expect(loose.y).toBeGreaterThan(region.y + region.height);
  });
  it('assigns a rect to every id in the doc', () => {
    expect(rects.size).toBe(1 + 4 + 1); // region + 4 nodes + 1 note
  });
});

describe('growRegionsToFit', () => {
  it('expands a region to contain a child that sticks out and never moves children', () => {
    const state = emptyState();
    state.objects.r = { id: 'r', kind: 'region', label: 'R', x: 0, y: 0, width: 200, height: 200, manuallyPositioned: false };
    state.objects.a = { id: 'a', kind: 'node', label: 'A', x: 500, y: 50, width: 180, height: 64, regionId: 'r', manuallyPositioned: true };
    const grown = growRegionsToFit(state);
    const r = grown.objects.r;
    expect(r.x + r.width).toBeGreaterThanOrEqual(500 + 180 + REGION_PADDING);
    expect(grown.objects.a).toEqual(state.objects.a);
  });
});

describe('boundsOf', () => {
  it('unions rects', () => {
    expect(boundsOf([{ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 5, width: 10, height: 10 }]))
      .toEqual({ x: 0, y: 0, width: 30, height: 15 });
  });
  it('returns a zero rect for empty input', () => {
    expect(boundsOf([])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/layout/layout`.

- [ ] **Step 3: Implement layout.ts**

```ts
import dagre from '@dagrejs/dagre';
import type { CreationDoc } from '@/lib/dsl/parse-creation';
import type { CanvasState, Relation, Side } from '@/lib/types';

export interface Rect { x: number; y: number; width: number; height: number; }
interface Size { width: number; height: number; }

export const SIZES = {
  node: { width: 180, height: 64 },
  gate: { width: 180, height: 72 },
  output: { width: 180, height: 64 },
  note: { width: 200, height: 80 },
  blocker: { width: 200, height: 80 },
} as const;

export const GAP_X = 80;
export const GAP_Y = 48;
export const REGION_PADDING = 48;
export const REGION_HEADER = 40;
export const REGION_GAP = 96;

export function placementToXY(anchor: Rect, relation: Relation, size: Size): { x: number; y: number } {
  switch (relation) {
    case 'after':
    case 'right_of':
      return { x: anchor.x + anchor.width + GAP_X, y: anchor.y };
    case 'before':
    case 'left_of':
      return { x: anchor.x - GAP_X - size.width, y: anchor.y };
    case 'below':
      return { x: anchor.x, y: anchor.y + anchor.height + GAP_Y };
    case 'above':
      return { x: anchor.x, y: anchor.y - GAP_Y - size.height };
  }
}

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

export function nudgeClear(pos: { x: number; y: number }, size: Size, others: Rect[]): { x: number; y: number } {
  let { x, y } = pos;
  for (let guard = 0; guard < 100; guard++) {
    if (!others.some((o) => overlaps({ x, y, ...size }, o))) break;
    y += size.height + GAP_Y;
  }
  return { x, y };
}

export function boundsOf(rects: Rect[]): Rect {
  if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const minX = Math.min(...rects.map((r) => r.x));
  const minY = Math.min(...rects.map((r) => r.y));
  const maxX = Math.max(...rects.map((r) => r.x + r.width));
  const maxY = Math.max(...rects.map((r) => r.y + r.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

const SIDE_TO_RELATION: Record<Side, Relation> = { above: 'above', below: 'below', left: 'left_of', right: 'right_of' };

function layoutGroup(
  nodes: CreationDoc['nodes'],
  edges: CreationDoc['edges'],
): Map<string, Rect> {
  const inGroup = new Set(nodes.map((n) => n.id));
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: GAP_Y, ranksep: GAP_X, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { ...SIZES[n.kind] });
  for (const e of edges) if (inGroup.has(e.source) && inGroup.has(e.target)) g.setEdge(e.source, e.target);
  dagre.layout(g);
  const rects = new Map<string, Rect>();
  for (const n of nodes) {
    const pos = g.node(n.id); // dagre returns CENTER coordinates
    const size = SIZES[n.kind];
    rects.set(n.id, { x: pos.x - size.width / 2, y: pos.y - size.height / 2, width: size.width, height: size.height });
  }
  return rects;
}

export function layoutCreationDoc(doc: CreationDoc): Map<string, Rect> {
  const rects = new Map<string, Rect>();
  let cursorY = 0;

  const groups: { regionId?: string; nodes: CreationDoc['nodes'] }[] = [
    ...doc.regions.map((r) => ({ regionId: r.id, nodes: doc.nodes.filter((n) => n.regionId === r.id) })),
    { regionId: undefined, nodes: doc.nodes.filter((n) => n.regionId === undefined) },
  ];

  for (const group of groups) {
    if (group.regionId === undefined && group.nodes.length === 0) continue;
    const local = layoutGroup(group.nodes, doc.edges);
    const content = boundsOf([...local.values()]);
    if (group.regionId !== undefined) {
      const originX = REGION_PADDING;
      const originY = cursorY + REGION_HEADER + REGION_PADDING;
      for (const [id, r] of local) rects.set(id, { ...r, x: r.x - content.x + originX, y: r.y - content.y + originY });
      rects.set(group.regionId, {
        x: 0,
        y: cursorY,
        width: Math.max(content.width, 200) + REGION_PADDING * 2,
        height: Math.max(content.height, 80) + REGION_PADDING * 2 + REGION_HEADER,
      });
      cursorY += rects.get(group.regionId)!.height + REGION_GAP;
    } else {
      for (const [id, r] of local) rects.set(id, { ...r, x: r.x - content.x, y: r.y - content.y + cursorY });
      cursorY += content.height + REGION_GAP;
    }
  }

  for (const a of doc.annotations) {
    const anchor = rects.get(a.anchorId)!;
    const size = SIZES[a.kind];
    const pos = placementToXY(anchor, SIDE_TO_RELATION[a.side], size);
    const clear = nudgeClear(pos, size, [...rects.values()]);
    rects.set(a.id, { ...clear, ...size });
  }

  return rects;
}

export function growRegionsToFit(state: CanvasState): CanvasState {
  const objects = { ...state.objects };
  for (const region of Object.values(objects).filter((o) => o.kind === 'region')) {
    const children = Object.values(objects).filter((o) => o.regionId === region.id);
    if (children.length === 0) continue;
    const bbox = boundsOf(children);
    const padded = {
      x: bbox.x - REGION_PADDING,
      y: bbox.y - REGION_PADDING - REGION_HEADER,
      width: bbox.width + REGION_PADDING * 2,
      height: bbox.height + REGION_PADDING * 2 + REGION_HEADER,
    };
    const frame = boundsOf([{ x: region.x, y: region.y, width: region.width, height: region.height }, padded]);
    objects[region.id] = { ...region, ...frame };
  }
  return { ...state, objects };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/layout/layout.ts src/lib/layout/layout.test.ts
git commit -m "feat: layout engine — dagre import layout, relative placement, region grow"
```

---

### Task 7: Apply creation doc to state

**Files:**
- Create: `src/lib/apply/apply-creation.ts`
- Test: `src/lib/apply/apply-creation.test.ts`

**Interfaces:**
- Consumes: `CreationDoc` (Task 4), `layoutCreationDoc`/`boundsOf` (Task 6), types + `edgeId` (Task 2).
- Produces: `applyCreationDoc(state: CanvasState, doc: CreationDoc): Result<CanvasState>` — pure, never mutates its input.

Semantics locked in here:
- Any doc ID already present in state → error per conflict (`id "x" already exists on the canvas — use PATCH mode to modify it`), and NOTHING is applied.
- New objects get positions from `layoutCreationDoc`, `manuallyPositioned: false`.
- If the canvas is non-empty, the whole imported doc is offset to the right of the existing content bounding box by 160px so it never lands on top of (or moves) existing work.
- Edges from the doc are appended; existing edges untouched.

- [ ] **Step 1: Write the failing tests**

`src/lib/apply/apply-creation.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { applyCreationDoc } from '@/lib/apply/apply-creation';
import { parseCreation } from '@/lib/dsl/parse-creation';
import { emptyState } from '@/lib/types';

const parse = (src: string) => {
  const r = parseCreation(src);
  if (!r.ok) throw new Error('fixture must parse');
  return r.value;
};

describe('applyCreationDoc', () => {
  it('creates objects and edges on an empty canvas', () => {
    const doc = parse('region s "S"\nnode a "A" region=s\nnode b "B" region=s\na -> b\nnote a below "hi"');
    const r = applyCreationDoc(emptyState(), doc);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const state = r.value;
    expect(Object.keys(state.objects).sort()).toEqual(['a', 'a-note-1', 'b', 's']);
    expect(state.edges).toEqual([{ id: 'a->b', source: 'a', target: 'b' }]);
    expect(state.objects.a.manuallyPositioned).toBe(false);
    expect(state.objects.a.regionId).toBe('s');
    expect(state.objects['a-note-1'].anchorId).toBe('a');
  });

  it('rejects imports whose ids already exist, applying nothing', () => {
    const first = applyCreationDoc(emptyState(), parse('node a "A"'));
    if (!first.ok) throw new Error('setup failed');
    const r = applyCreationDoc(first.value, parse('node a "A again"\nnode b "B"'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toContain('already exists');
    expect(first.value.objects.b).toBeUndefined(); // input state not mutated
  });

  it('offsets a second import to the right of existing content', () => {
    const first = applyCreationDoc(emptyState(), parse('node a "A"'));
    if (!first.ok) throw new Error('setup failed');
    const r = applyCreationDoc(first.value, parse('node b "B"'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { a, b } = r.value.objects;
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width + 160);
    expect(a.x).toBe(first.value.objects.a.x); // existing object did not move
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/apply/apply-creation`.

- [ ] **Step 3: Implement apply-creation.ts**

```ts
import type { CreationDoc } from '@/lib/dsl/parse-creation';
import { boundsOf, layoutCreationDoc } from '@/lib/layout/layout';
import { type Result, err, ok } from '@/lib/result';
import { type CanvasObject, type CanvasState, edgeId } from '@/lib/types';

const IMPORT_GAP = 160;

export function applyCreationDoc(state: CanvasState, doc: CreationDoc): Result<CanvasState> {
  const incomingIds = [
    ...doc.regions.map((r) => r.id),
    ...doc.nodes.map((n) => n.id),
    ...doc.annotations.map((a) => a.id),
  ];
  const conflicts = incomingIds.filter((id) => id in state.objects);
  if (conflicts.length > 0) {
    return err(conflicts.map((id) => ({ message: `id "${id}" already exists on the canvas — use PATCH mode to modify it` })));
  }

  const rects = layoutCreationDoc(doc);
  const existing = Object.values(state.objects);
  const offsetX = existing.length > 0 ? boundsOf(existing).x + boundsOf(existing).width + IMPORT_GAP : 0;

  const objects: Record<string, CanvasObject> = { ...state.objects };
  const place = (id: string): { x: number; y: number; width: number; height: number } => {
    const r = rects.get(id)!;
    return { x: r.x + offsetX, y: r.y, width: r.width, height: r.height };
  };

  for (const r of doc.regions)
    objects[r.id] = { id: r.id, kind: 'region', label: r.label, color: r.color, ...place(r.id), manuallyPositioned: false };
  for (const n of doc.nodes)
    objects[n.id] = { id: n.id, kind: n.kind, label: n.label, regionId: n.regionId, ...place(n.id), manuallyPositioned: false };
  for (const a of doc.annotations) {
    const anchorRegion = objects[a.anchorId]?.regionId;
    objects[a.id] = { id: a.id, kind: a.kind, label: a.text, anchorId: a.anchorId, regionId: anchorRegion, ...place(a.id), manuallyPositioned: false };
  }

  const edges = [
    ...state.edges,
    ...doc.edges.map((e) => ({ id: edgeId(e.source, e.target), source: e.source, target: e.target })),
  ];

  return ok({ objects, edges });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/apply/apply-creation.ts src/lib/apply/apply-creation.test.ts
git commit -m "feat: atomic creation-doc import that never touches existing objects"
```

---

### Task 8: Apply patch ops to state (the load-bearing task)

**Files:**
- Create: `src/lib/apply/apply-patch.ts`
- Test: `src/lib/apply/apply-patch.test.ts`

**Interfaces:**
- Consumes: `PatchOp` (Task 5), layout helpers (Task 6), types (Task 2).
- Produces: `applyPatchOps(state: CanvasState, ops: PatchOp[]): Result<CanvasState>` — pure, atomic.

Semantics locked in here (each is a test):
- Apply into a cloned draft sequentially (so `ADD NODE x` followed by `ADD EDGE a -> x` works). If ANY error occurs, return all errors and the original state is untouched.
- `add-node`: id must be new; `REGION` ref must exist and be a region; placement anchor must exist. Position: placement → `placementToXY` + `nudgeClear`; no placement but region → below the region's current children (or region content origin if empty); neither → right of the whole canvas bounding box. If placement is given but `REGION` is not, inherit the anchor's region. Then `growRegionsToFit`.
- `add-annotation`: anchor from placement must exist; stored with `anchorId` = placement anchor, `regionId` inherited from anchor.
- `add-region`: id new; placed at `x = 0`, below existing content; default 400×240.
- `add-edge`: both endpoints exist and are node/gate/output; duplicate edge → error `edge a -> b already exists`.
- `remove-edge`: edge must exist → error `no edge a -> b` otherwise.
- `remove-object`: id must exist and its kind must be allowed by the keyword (NODE covers node/gate/output; NOTE covers note/blocker; GATE/OUTPUT/BLOCKER/REGION exact). Cascades: edges touching the object are removed; annotations anchored to it are removed; removing a region clears `regionId` on its children (children keep their positions, they are NOT deleted).
- `update-label`: id must exist, kind allowed by keyword; changes ONLY the label/text. Position, id, edges untouched.
- `move`: id exists; anchor exists; new position via `placementToXY` + `nudgeClear` (excluding self); sets `manuallyPositioned: true`; then `growRegionsToFit`.
- `resize-region`: id exists and is a region; sets width/height exactly (user/AI asked for it).
- THE ACCEPTANCE INVARIANT: no op ever changes `x`/`y` of an object it does not name. Test enforces this directly.

- [ ] **Step 1: Write the failing tests**

`src/lib/apply/apply-patch.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { applyCreationDoc } from '@/lib/apply/apply-creation';
import { applyPatchOps } from '@/lib/apply/apply-patch';
import { parseCreation } from '@/lib/dsl/parse-creation';
import { parsePatch } from '@/lib/dsl/parse-patch';
import { type CanvasState, emptyState } from '@/lib/types';

function fixtureState(): CanvasState {
  const doc = parseCreation(`
region product "B — Product" color=purple
node research "Research" region=product
node shortlist "Shortlist" region=product
node samples "Samples" region=product
node testing "Testing" region=product
output v1 "V1" region=product
research -> shortlist -> samples -> testing -> v1
`);
  if (!doc.ok) throw new Error('fixture must parse');
  const r = applyCreationDoc(emptyState(), doc.value);
  if (!r.ok) throw new Error('fixture must apply');
  return r.value;
}

function patchOps(src: string) {
  const r = parsePatch(src);
  if (!r.ok) throw new Error(`fixture patch must parse: ${JSON.stringify(r.errors)}`);
  return r.value;
}

describe('applyPatchOps — acceptance invariant', () => {
  it('adds a node after a manually-moved node WITHOUT moving it or anything else', () => {
    const state = fixtureState();
    // user drags Testing somewhere personal
    state.objects.testing = { ...state.objects.testing, x: 900, y: 700, manuallyPositioned: true };
    const before = structuredClone(state.objects);

    const r = applyPatchOps(state, patchOps(`PATCH
ADD NODE customer-test "Customer Testing"
REGION product
AFTER testing
REMOVE EDGE testing -> v1
ADD EDGE testing -> customer-test
ADD EDGE customer-test -> v1
END PATCH`));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const next = r.value;

    // Testing stays EXACTLY where the user put it
    expect(next.objects.testing.x).toBe(900);
    expect(next.objects.testing.y).toBe(700);
    // every pre-existing non-region object keeps its exact position
    for (const id of Object.keys(before)) {
      if (before[id].kind === 'region') continue; // regions may grow to fit
      expect(next.objects[id].x).toBe(before[id].x);
      expect(next.objects[id].y).toBe(before[id].y);
    }
    // new node placed relative to testing's manual position
    expect(next.objects['customer-test'].x).toBeGreaterThan(900);
    expect(next.objects['customer-test'].regionId).toBe('product');
    // edges rewired
    const edgeIds = next.edges.map((e) => e.id);
    expect(edgeIds).not.toContain('testing->v1');
    expect(edgeIds).toContain('testing->customer-test');
    expect(edgeIds).toContain('customer-test->v1');
  });
});

describe('applyPatchOps — op semantics', () => {
  it('inherits the anchor region when REGION is omitted', () => {
    const r = applyPatchOps(fixtureState(), patchOps('PATCH\nADD NODE x "X"\nAFTER testing\nEND PATCH'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.objects.x.regionId).toBe('product');
  });

  it('adds annotations anchored to the placement target', () => {
    const r = applyPatchOps(fixtureState(), patchOps('PATCH\nADD NOTE testing-note-1 "check this"\nBELOW testing\nEND PATCH'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.objects['testing-note-1']).toMatchObject({ kind: 'note', anchorId: 'testing', label: 'check this' });
  });

  it('REMOVE NODE cascades edges and anchored annotations', () => {
    const state = fixtureState();
    const withNote = applyPatchOps(state, patchOps('PATCH\nADD NOTE samples-note-1 "n"\nBELOW samples\nEND PATCH'));
    if (!withNote.ok) throw new Error('setup failed');
    const r = applyPatchOps(withNote.value, patchOps('PATCH\nREMOVE NODE samples\nEND PATCH'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.objects.samples).toBeUndefined();
    expect(r.value.objects['samples-note-1']).toBeUndefined();
    expect(r.value.edges.every((e) => e.source !== 'samples' && e.target !== 'samples')).toBe(true);
  });

  it('REMOVE REGION releases children without deleting or moving them', () => {
    const state = fixtureState();
    const before = state.objects.testing;
    const r = applyPatchOps(state, patchOps('PATCH\nREMOVE REGION product\nEND PATCH'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.objects.product).toBeUndefined();
    expect(r.value.objects.testing).toMatchObject({ x: before.x, y: before.y, regionId: undefined });
  });

  it('UPDATE NODE changes only the label', () => {
    const state = fixtureState();
    const before = state.objects.testing;
    const r = applyPatchOps(state, patchOps('PATCH\nUPDATE NODE testing "Physical Testing"\nEND PATCH'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.objects.testing).toEqual({ ...before, label: 'Physical Testing' });
  });

  it('MOVE NODE repositions and marks manuallyPositioned', () => {
    const r = applyPatchOps(fixtureState(), patchOps('PATCH\nMOVE NODE v1\nBELOW research\nEND PATCH'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.objects.v1.manuallyPositioned).toBe(true);
  });

  it('RESIZE REGION sets exact dimensions', () => {
    const r = applyPatchOps(fixtureState(), patchOps('PATCH\nRESIZE REGION product 1200 800\nEND PATCH'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.objects.product).toMatchObject({ width: 1200, height: 800 });
  });
});

describe('applyPatchOps — atomicity and errors', () => {
  it('reports unknown ids and applies nothing', () => {
    const state = fixtureState();
    const snapshot = structuredClone(state);
    const r = applyPatchOps(state, patchOps('PATCH\nADD NODE ok-node "OK"\nAFTER testing\nREMOVE NODE ghost\nEND PATCH'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toBe('unknown id "ghost"');
    expect(state).toEqual(snapshot); // input untouched
  });

  it('rejects duplicate ids, duplicate edges, and missing edges', () => {
    const cases: [string, string][] = [
      ['PATCH\nADD NODE testing "T"\nAFTER v1\nEND PATCH', 'already exists'],
      ['PATCH\nADD EDGE research -> shortlist\nEND PATCH', 'already exists'],
      ['PATCH\nREMOVE EDGE v1 -> research\nEND PATCH', 'no edge'],
    ];
    for (const [src, msg] of cases) {
      const r = applyPatchOps(fixtureState(), patchOps(src));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors[0].message).toContain(msg);
    }
  });

  it('rejects kind mismatches (UPDATE NOTE on a node)', () => {
    const r = applyPatchOps(fixtureState(), patchOps('PATCH\nUPDATE NOTE testing "x"\nEND PATCH'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].message).toContain('is a node, not a');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/apply/apply-patch`.

- [ ] **Step 3: Implement apply-patch.ts**

```ts
import type { PatchOp } from '@/lib/dsl/parse-patch';
import { SIZES, boundsOf, growRegionsToFit, nudgeClear, placementToXY } from '@/lib/layout/layout';
import { type AppError, type Result, err, ok } from '@/lib/result';
import { type CanvasObject, type CanvasState, type ObjectKind, type Placement, edgeId } from '@/lib/types';

const KEYWORD_KINDS: Record<string, ObjectKind[]> = {
  NODE: ['node', 'gate', 'output'],
  GATE: ['gate'],
  OUTPUT: ['output'],
  NOTE: ['note', 'blocker'],
  BLOCKER: ['blocker'],
  REGION: ['region'],
};

export function applyPatchOps(state: CanvasState, ops: PatchOp[]): Result<CanvasState> {
  const errors: AppError[] = [];
  let draft: CanvasState = structuredClone(state);
  const fail = (line: number, message: string) => errors.push({ line, message });

  const requireObject = (id: string, line: number): CanvasObject | null => {
    const obj = draft.objects[id];
    if (!obj) fail(line, `unknown id "${id}"`);
    return obj ?? null;
  };

  const requireKind = (id: string, keyword: string, line: number): CanvasObject | null => {
    const obj = requireObject(id, line);
    if (!obj) return null;
    const allowed = KEYWORD_KINDS[keyword] ?? [];
    if (!allowed.includes(obj.kind)) {
      fail(line, `"${id}" is a ${obj.kind}, not a ${keyword.toLowerCase()}`);
      return null;
    }
    return obj;
  };

  const requireNewId = (id: string, line: number): boolean => {
    if (id in draft.objects) {
      fail(line, `id "${id}" already exists`);
      return false;
    }
    return true;
  };

  const resolvePlacement = (placement: Placement, size: { width: number; height: number }, line: number, excludeId?: string) => {
    const anchor = requireObject(placement.anchorId, line);
    if (!anchor) return null;
    const pos = placementToXY(anchor, placement.relation, size);
    const others = Object.values(draft.objects).filter((o) => o.kind !== 'region' && o.id !== excludeId);
    return { anchor, ...nudgeClear(pos, size, others) };
  };

  for (const op of ops) {
    switch (op.op) {
      case 'add-node': {
        if (!requireNewId(op.id, op.line)) break;
        const size = SIZES[op.kind];
        let regionId = op.regionId;
        if (regionId !== undefined && !requireKind(regionId, 'REGION', op.line)) break;
        let x: number;
        let y: number;
        if (op.placement) {
          const placed = resolvePlacement(op.placement, size, op.line);
          if (!placed) break;
          ({ x, y } = placed);
          regionId = regionId ?? placed.anchor.regionId;
        } else if (regionId !== undefined) {
          const region = draft.objects[regionId];
          const children = Object.values(draft.objects).filter((o) => o.regionId === regionId);
          const base = children.length > 0 ? boundsOf(children) : { x: region.x + 48, y: region.y + 88, width: 0, height: 0 };
          ({ x, y } = nudgeClear({ x: base.x, y: base.y + base.height + 48 }, size,
            Object.values(draft.objects).filter((o) => o.kind !== 'region')));
        } else {
          const all = Object.values(draft.objects);
          const bounds = boundsOf(all);
          x = all.length > 0 ? bounds.x + bounds.width + 160 : 0;
          y = all.length > 0 ? bounds.y : 0;
        }
        draft.objects[op.id] = { id: op.id, kind: op.kind, label: op.label, regionId, x, y, ...size, manuallyPositioned: false };
        draft = growRegionsToFit(draft);
        break;
      }
      case 'add-annotation': {
        if (!requireNewId(op.id, op.line)) break;
        if (!op.placement) break; // parser guarantees; belt and braces
        const size = SIZES[op.kind];
        const placed = resolvePlacement(op.placement, size, op.line);
        if (!placed) break;
        draft.objects[op.id] = {
          id: op.id, kind: op.kind, label: op.text, anchorId: op.placement.anchorId,
          regionId: placed.anchor.regionId, x: placed.x, y: placed.y, ...size, manuallyPositioned: false,
        };
        draft = growRegionsToFit(draft);
        break;
      }
      case 'add-region': {
        if (!requireNewId(op.id, op.line)) break;
        const all = Object.values(draft.objects);
        const bounds = boundsOf(all);
        draft.objects[op.id] = {
          id: op.id, kind: 'region', label: op.label, color: op.color,
          x: 0, y: all.length > 0 ? bounds.y + bounds.height + 96 : 0,
          width: 400, height: 240, manuallyPositioned: false,
        };
        break;
      }
      case 'add-edge': {
        const source = requireKind(op.source, 'NODE', op.line);
        const target = requireKind(op.target, 'NODE', op.line);
        if (!source || !target) break;
        const id = edgeId(op.source, op.target);
        if (draft.edges.some((e) => e.id === id)) fail(op.line, `edge ${op.source} -> ${op.target} already exists`);
        else draft.edges.push({ id, source: op.source, target: op.target });
        break;
      }
      case 'remove-edge': {
        const id = edgeId(op.source, op.target);
        const before = draft.edges.length;
        draft.edges = draft.edges.filter((e) => e.id !== id);
        if (draft.edges.length === before) fail(op.line, `no edge ${op.source} -> ${op.target}`);
        break;
      }
      case 'remove-object': {
        const obj = requireKind(op.id, op.keyword, op.line);
        if (!obj) break;
        delete draft.objects[op.id];
        draft.edges = draft.edges.filter((e) => e.source !== op.id && e.target !== op.id);
        for (const other of Object.values(draft.objects)) {
          if (other.anchorId === op.id) {
            delete draft.objects[other.id];
            draft.edges = draft.edges.filter((e) => e.source !== other.id && e.target !== other.id);
          }
          if (obj.kind === 'region' && other.regionId === op.id) {
            draft.objects[other.id] = { ...other, regionId: undefined };
          }
        }
        break;
      }
      case 'update-label': {
        const obj = requireKind(op.id, op.keyword, op.line);
        if (obj) draft.objects[op.id] = { ...obj, label: op.label };
        break;
      }
      case 'move': {
        const obj = requireObject(op.id, op.line);
        if (!obj || !op.placement) break;
        const placed = resolvePlacement(op.placement, obj, op.line, op.id);
        if (!placed) break;
        draft.objects[op.id] = { ...obj, x: placed.x, y: placed.y, manuallyPositioned: true };
        draft = growRegionsToFit(draft);
        break;
      }
      case 'resize-region': {
        const obj = requireKind(op.id, 'REGION', op.line);
        if (obj) draft.objects[op.id] = { ...obj, width: op.width, height: op.height };
        break;
      }
    }
  }

  return errors.length > 0 ? err(errors) : ok(draft);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS — especially the acceptance-invariant test.

- [ ] **Step 5: Commit**

```bash
git add src/lib/apply/apply-patch.ts src/lib/apply/apply-patch.test.ts
git commit -m "feat: atomic patch application that never moves unnamed objects"
```

---

### Task 9: Text entry point — fence stripping + dispatch

**Files:**
- Create: `src/lib/apply/apply-text.ts`
- Test: `src/lib/apply/apply-text.test.ts`

**Interfaces:**
- Consumes: both parsers (Tasks 4–5), both apply functions (Tasks 7–8).
- Produces (the single function the UI calls):

```ts
export function stripFences(text: string): string;
export function applyText(state: CanvasState, raw: string): Result<{ state: CanvasState; summary: string }>;
```

Semantics: strip leading/trailing ``` fence lines (with optional language tag); if the cleaned text starts with `PATCH` (case-insensitive) → patch path, else creation path. Summary strings: `Applied patch: N operation(s).` / `Imported N object(s) and M edge(s).`

- [ ] **Step 1: Write the failing tests**

`src/lib/apply/apply-text.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { applyText, stripFences } from '@/lib/apply/apply-text';
import { emptyState } from '@/lib/types';

describe('stripFences', () => {
  it('removes surrounding markdown fences with language tags', () => {
    expect(stripFences('```text\nnode a "A"\n```')).toBe('node a "A"');
    expect(stripFences('node a "A"')).toBe('node a "A"');
  });
});

describe('applyText', () => {
  it('dispatches creation DSL and summarises', () => {
    const r = applyText(emptyState(), 'node a "A"\nnode b "B"\na -> b');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Object.keys(r.value.state.objects)).toHaveLength(2);
      expect(r.value.summary).toBe('Imported 2 object(s) and 1 edge(s).');
    }
  });
  it('dispatches PATCH text (even fenced)', () => {
    const seeded = applyText(emptyState(), 'node a "A"');
    if (!seeded.ok) throw new Error('setup failed');
    const r = applyText(seeded.value.state, '```\nPATCH\nADD NODE b "B"\nAFTER a\nEND PATCH\n```');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.summary).toBe('Applied patch: 1 operation(s).');
  });
  it('propagates parse errors', () => {
    const r = applyText(emptyState(), 'frobnicate');
    expect(r.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/apply/apply-text`.

- [ ] **Step 3: Implement apply-text.ts**

```ts
import { parseCreation } from '@/lib/dsl/parse-creation';
import { parsePatch } from '@/lib/dsl/parse-patch';
import { type Result, err, ok } from '@/lib/result';
import type { CanvasState } from '@/lib/types';
import { applyCreationDoc } from './apply-creation';
import { applyPatchOps } from './apply-patch';

export function stripFences(text: string): string {
  const lines = text.trim().split(/\r?\n/);
  if (lines[0]?.startsWith('```')) lines.shift();
  if (lines[lines.length - 1]?.trim() === '```') lines.pop();
  return lines.join('\n').trim();
}

export function applyText(state: CanvasState, raw: string): Result<{ state: CanvasState; summary: string }> {
  const cleaned = stripFences(raw);
  if (cleaned === '') return err([{ message: 'nothing to apply — paste diagram code or a PATCH' }]);

  if (/^patch\b/i.test(cleaned)) {
    const parsed = parsePatch(cleaned);
    if (!parsed.ok) return parsed;
    const applied = applyPatchOps(state, parsed.value);
    if (!applied.ok) return applied;
    return ok({ state: applied.value, summary: `Applied patch: ${parsed.value.length} operation(s).` });
  }

  const parsed = parseCreation(cleaned);
  if (!parsed.ok) return parsed;
  const applied = applyCreationDoc(state, parsed.value);
  if (!applied.ok) return applied;
  const count = parsed.value.regions.length + parsed.value.nodes.length + parsed.value.annotations.length;
  return ok({ state: applied.value, summary: `Imported ${count} object(s) and ${parsed.value.edges.length} edge(s).` });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/apply/apply-text.ts src/lib/apply/apply-text.test.ts
git commit -m "feat: single text entry point with fence stripping and patch dispatch"
```

---

### Task 10: Canvas Context serializer + AI Instructions prompt

**Files:**
- Create: `src/lib/ai/context.ts`
- Create: `src/lib/ai/instructions.ts`
- Test: `src/lib/ai/context.test.ts`
- Test: `src/lib/ai/instructions.test.ts`

**Interfaces:**
- Consumes: types (Task 2), `APP_NAME` (Task 1).
- Produces: `buildCanvasContext(state: CanvasState): string`, `buildAiInstructions(): string`.

Context format locked in here (order: regions → nodes/gates/outputs → notes/blockers → blank → edges; wrapped in `CANVAS CONTEXT`/`END CONTEXT`):

```
CANVAS CONTEXT

REGION product "B — Product"
NODE testing "Testing" region=product
GATE viable "Viable?" region=product
OUTPUT v1 "V1" region=product
NOTE testing-note-1 "check" anchor=testing

EDGE testing -> v1

END CONTEXT
```

- [ ] **Step 1: Write the failing tests**

`src/lib/ai/context.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildCanvasContext } from '@/lib/ai/context';
import { applyText } from '@/lib/apply/apply-text';
import { emptyState } from '@/lib/types';

describe('buildCanvasContext', () => {
  it('serialises the exact context format', () => {
    const r = applyText(emptyState(), [
      'region product "B — Product" color=purple',
      'node testing "Testing" region=product',
      'gate viable "Viable?" region=product',
      'output v1 "V1" region=product',
      'testing -> viable -> v1',
      'note testing below "check"',
    ].join('\n'));
    if (!r.ok) throw new Error('setup failed');
    expect(buildCanvasContext(r.value.state)).toBe([
      'CANVAS CONTEXT',
      '',
      'REGION product "B — Product"',
      'NODE testing "Testing" region=product',
      'GATE viable "Viable?" region=product',
      'OUTPUT v1 "V1" region=product',
      'NOTE testing-note-1 "check" anchor=testing',
      '',
      'EDGE testing -> viable',
      'EDGE viable -> v1',
      '',
      'END CONTEXT',
    ].join('\n'));
  });
  it('handles an empty canvas', () => {
    expect(buildCanvasContext(emptyState())).toContain('(the canvas is empty)');
  });
});
```

`src/lib/ai/instructions.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildAiInstructions } from '@/lib/ai/instructions';
import { APP_NAME } from '@/lib/constants';

describe('buildAiInstructions', () => {
  const prompt = buildAiInstructions();
  it('teaches both modes and the strict rules', () => {
    for (const marker of [
      APP_NAME, 'region', 'node', 'gate', 'output', 'note', 'blocker', '->',
      'PATCH', 'END PATCH', 'ADD NODE', 'REMOVE EDGE', 'MOVE NODE',
      'AFTER', 'BELOW', 'CANVAS CONTEXT',
      'Never rename existing IDs', 'Never reposition existing objects',
      'smallest possible change', 'Output only',
    ]) {
      expect(prompt).toContain(marker);
    }
  });
  it('stays small enough to paste into a chat message', () => {
    expect(prompt.length).toBeLessThan(8000);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — modules missing.

- [ ] **Step 3: Implement context.ts**

```ts
import type { CanvasState } from '@/lib/types';

export function buildCanvasContext(state: CanvasState): string {
  const objects = Object.values(state.objects);
  if (objects.length === 0) {
    return 'CANVAS CONTEXT\n\n(the canvas is empty)\n\nEND CONTEXT';
  }
  const lines: string[] = ['CANVAS CONTEXT', ''];
  const regionSuffix = (regionId?: string) => (regionId ? ` region=${regionId}` : '');

  for (const o of objects.filter((o) => o.kind === 'region'))
    lines.push(`REGION ${o.id} "${o.label}"`);
  for (const o of objects.filter((o) => o.kind === 'node' || o.kind === 'gate' || o.kind === 'output'))
    lines.push(`${o.kind.toUpperCase()} ${o.id} "${o.label}"${regionSuffix(o.regionId)}`);
  for (const o of objects.filter((o) => o.kind === 'note' || o.kind === 'blocker'))
    lines.push(`${o.kind.toUpperCase()} ${o.id} "${o.label}" anchor=${o.anchorId}`);

  lines.push('');
  for (const e of state.edges) lines.push(`EDGE ${e.source} -> ${e.target}`);
  lines.push('', 'END CONTEXT');
  return lines.join('\n');
}
```

- [ ] **Step 4: Implement instructions.ts (this text is a product deliverable — keep it verbatim)**

```ts
import { APP_NAME } from '@/lib/constants';

export function buildAiInstructions(): string {
  return `You are generating diagrams for ${APP_NAME}, a visual canvas app.
You must output ONLY valid ${APP_NAME} diagram syntax inside a single code block.
Do not output explanations, headings, or any text outside the code block.

${APP_NAME} has two modes:

1. CREATION MODE — for a brand-new diagram, output a complete definition:

region <id> "<label>" [color=blue|purple|green|orange|red]
node <id> "<label>" [region=<region-id>]
gate <id> "<label>" [region=<region-id>]        (a decision point)
output <id> "<label>" [region=<region-id>]      (the result of a phase)
note <anchor-id> <above|below|left|right> "<text>"
blocker <anchor-id> <above|below|left|right> "<text>"
<id> -> <id> -> <id>                            (connect objects, left to right)

Example:

region product "B — Product Viability" color=purple
node requirements "Requirements" region=product
node suppliers "Supplier Search" region=product
node samples "Order Samples" region=product
gate viable "Good enough AND economically viable?" region=product
output v1 "Viable V1 Product" region=product
requirements -> suppliers -> samples -> viable -> v1
note samples below "Order 5-6 different architectures."

2. PATCH MODE — for modifying an existing diagram, output ONLY the changes:

PATCH
ADD NODE <id> "<label>"
REGION <region-id>
AFTER <existing-id>
ADD NOTE <id> "<text>"
BELOW <existing-id>
ADD EDGE <id> -> <id>
REMOVE EDGE <id> -> <id>
REMOVE NODE <id>
UPDATE NODE <id> "<new label>"
MOVE NODE <id>
BELOW <existing-id>
END PATCH

Position modifiers for new or moved objects: AFTER, BEFORE, ABOVE, BELOW,
RIGHT_OF, LEFT_OF followed by an existing id. Never use coordinates.

RULES — follow all of them, every time:
- IDs are lowercase kebab-case (customer-research), unique across the whole
  canvas, and permanent. The visible label is separate and freely editable.
- Output only ${APP_NAME} syntax. No prose before or after the code block.
- If the user shows you a CANVAS CONTEXT block, the diagram already exists:
  use PATCH mode unless they explicitly ask you to rebuild everything.
- Reference existing objects by their id from the CANVAS CONTEXT.
- Never rename existing IDs.
- Never reposition existing objects unless the user explicitly asks; then use
  MOVE NODE with a position modifier.
- Never delete objects the user did not ask you to remove.
- Make the smallest possible change that satisfies the request. When inserting
  a node into a chain (a -> b becomes a -> new -> b): REMOVE EDGE a -> b,
  ADD EDGE a -> new, ADD EDGE new -> b. Touch nothing else.
- Keep labels short (2-4 words). Put detail into note objects instead.

If the user asks for a new diagram, respond with CREATION MODE code.
If the user asks for a change to an existing diagram, respond with PATCH code.`;
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/ai/context.ts src/lib/ai/instructions.ts src/lib/ai/context.test.ts src/lib/ai/instructions.test.ts
git commit -m "feat: canvas context serializer and the Copy AI Instructions prompt"
```

---

### Task 11: JSON persistence (export/import save file)

**Files:**
- Create: `src/lib/persistence.ts`
- Test: `src/lib/persistence.test.ts`

**Interfaces:**
- Consumes: types (Task 2).
- Produces: `serializeState(state: CanvasState): string`, `deserializeState(json: string): Result<CanvasState>`, `SAVE_VERSION = 1`.

- [ ] **Step 1: Write the failing tests**

`src/lib/persistence.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { applyText } from '@/lib/apply/apply-text';
import { deserializeState, serializeState } from '@/lib/persistence';
import { emptyState } from '@/lib/types';

describe('persistence', () => {
  it('round-trips state exactly', () => {
    const r = applyText(emptyState(), 'region s "S"\nnode a "A" region=s\nnode b "B"\na -> b');
    if (!r.ok) throw new Error('setup failed');
    const back = deserializeState(serializeState(r.value.state));
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.value).toEqual(r.value.state);
  });
  it('rejects malformed JSON', () => {
    expect(deserializeState('{not json').ok).toBe(false);
  });
  it('rejects files from a different app or shape', () => {
    expect(deserializeState(JSON.stringify({ hello: 'world' })).ok).toBe(false);
    expect(deserializeState(JSON.stringify({ app: 'other', version: 1, state: emptyState() })).ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/persistence`.

- [ ] **Step 3: Implement persistence.ts**

```ts
import { type Result, err, ok } from '@/lib/result';
import type { CanvasState } from '@/lib/types';

export const SAVE_VERSION = 1;

interface SaveFile {
  app: 'workflowiq';
  version: number;
  state: CanvasState;
}

export function serializeState(state: CanvasState): string {
  const file: SaveFile = { app: 'workflowiq', version: SAVE_VERSION, state };
  return JSON.stringify(file, null, 2);
}

export function deserializeState(json: string): Result<CanvasState> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return err([{ message: 'file is not valid JSON' }]);
  }
  const file = parsed as Partial<SaveFile>;
  if (file?.app !== 'workflowiq' || typeof file.version !== 'number' || typeof file.state !== 'object' || file.state === null)
    return err([{ message: 'not a workflowiq save file' }]);
  const state = file.state as CanvasState;
  if (typeof state.objects !== 'object' || !Array.isArray(state.edges))
    return err([{ message: 'save file is corrupted' }]);
  return ok({ objects: state.objects, edges: state.edges });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/persistence.ts src/lib/persistence.test.ts
git commit -m "feat: versioned JSON save file serialization"
```

---

### Task 12: Zustand store

**Files:**
- Create: `src/lib/store.ts`
- Test: `src/lib/store.test.ts`

**Interfaces:**
- Consumes: `applyText` (Task 9), `growRegionsToFit` (Task 6), `freshId` (Task 2), `SIZES` (Task 6), persistence (Task 11), types.
- Produces (the only surface UI components touch):

```ts
interface FlowStore {
  state: CanvasState;
  rev: number; // bumped on structural change; Canvas rebuilds its React Flow nodes when it changes
  applyDsl(raw: string): { ok: true; message: string } | { ok: false; message: string };
  moveObject(id: string, x: number, y: number): void;   // absolute coords; marks manuallyPositioned
  moveRegion(id: string, x: number, y: number): void;   // moves frame AND children by the same delta
  addManual(kind: 'node' | 'note' | 'region', at: { x: number; y: number }): void;
  replaceState(next: CanvasState): void;                // JSON import
  clear(): void;
}
export const useFlowStore: UseBoundStore<...>;
```

Store rules: `applyDsl`/`addManual`/`replaceState`/`clear` bump `rev` (canvas rebuild). `moveObject`/`moveRegion` do NOT bump `rev` (React Flow already shows the new position; a rebuild mid-drag would fight the user). Persisted to localStorage under key `workflowiq-v0` via zustand `persist`, partialized to `{ state }` only.

- [ ] **Step 1: Write the failing tests**

`src/lib/store.test.ts` (note the jsdom pragma — zustand persist needs localStorage):

```ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { useFlowStore } from '@/lib/store';
import { emptyState } from '@/lib/types';

beforeEach(() => {
  localStorage.clear();
  useFlowStore.setState({ state: emptyState(), rev: 0 });
});

describe('useFlowStore', () => {
  it('applies creation DSL and bumps rev', () => {
    const result = useFlowStore.getState().applyDsl('node a "A"');
    expect(result.ok).toBe(true);
    expect(useFlowStore.getState().state.objects.a).toBeDefined();
    expect(useFlowStore.getState().rev).toBe(1);
  });

  it('returns formatted errors without changing state', () => {
    const result = useFlowStore.getState().applyDsl('frobnicate');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('line 1');
    expect(useFlowStore.getState().rev).toBe(0);
  });

  it('moveObject sets position and manuallyPositioned without bumping rev', () => {
    useFlowStore.getState().applyDsl('node a "A"');
    const revAfterApply = useFlowStore.getState().rev;
    useFlowStore.getState().moveObject('a', 400, 300);
    const a = useFlowStore.getState().state.objects.a;
    expect([a.x, a.y, a.manuallyPositioned]).toEqual([400, 300, true]);
    expect(useFlowStore.getState().rev).toBe(revAfterApply);
  });

  it('moveRegion shifts frame and children together', () => {
    useFlowStore.getState().applyDsl('region s "S"\nnode a "A" region=s');
    const before = structuredClone(useFlowStore.getState().state.objects);
    useFlowStore.getState().moveRegion('s', before.s.x + 100, before.s.y + 50);
    const after = useFlowStore.getState().state.objects;
    expect(after.a.x).toBe(before.a.x + 100);
    expect(after.a.y).toBe(before.a.y + 50);
  });

  it('addManual creates uniquely-named objects at the given point', () => {
    useFlowStore.getState().addManual('node', { x: 10, y: 20 });
    useFlowStore.getState().addManual('node', { x: 30, y: 40 });
    const ids = Object.keys(useFlowStore.getState().state.objects);
    expect(ids).toEqual(['node-1', 'node-2']);
  });

  it('persists state to localStorage', () => {
    useFlowStore.getState().applyDsl('node a "A"');
    expect(localStorage.getItem('workflowiq-v0')).toContain('"a"');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/lib/store`.

- [ ] **Step 3: Implement store.ts**

```ts
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { applyText } from '@/lib/apply/apply-text';
import { freshId } from '@/lib/ids';
import { SIZES, growRegionsToFit } from '@/lib/layout/layout';
import { formatErrors } from '@/lib/result';
import { type CanvasState, emptyState } from '@/lib/types';

export interface FlowStore {
  state: CanvasState;
  rev: number;
  applyDsl(raw: string): { ok: boolean; message: string };
  moveObject(id: string, x: number, y: number): void;
  moveRegion(id: string, x: number, y: number): void;
  addManual(kind: 'node' | 'note' | 'region', at: { x: number; y: number }): void;
  replaceState(next: CanvasState): void;
  clear(): void;
}

export const useFlowStore = create<FlowStore>()(
  persist(
    (set, get) => ({
      state: emptyState(),
      rev: 0,

      applyDsl(raw) {
        const result = applyText(get().state, raw);
        if (!result.ok) return { ok: false, message: formatErrors(result.errors) };
        set((s) => ({ state: result.value.state, rev: s.rev + 1 }));
        return { ok: true, message: result.value.summary };
      },

      moveObject(id, x, y) {
        set((s) => {
          const obj = s.state.objects[id];
          if (!obj) return s;
          const objects = { ...s.state.objects, [id]: { ...obj, x, y, manuallyPositioned: true } };
          return { state: growRegionsToFit({ ...s.state, objects }) };
        });
      },

      moveRegion(id, x, y) {
        set((s) => {
          const region = s.state.objects[id];
          if (!region) return s;
          const dx = x - region.x;
          const dy = y - region.y;
          const objects = { ...s.state.objects };
          objects[id] = { ...region, x, y, manuallyPositioned: true };
          for (const o of Object.values(objects)) {
            if (o.regionId === id) objects[o.id] = { ...o, x: o.x + dx, y: o.y + dy };
          }
          return { state: { ...s.state, objects } };
        });
      },

      addManual(kind, at) {
        set((s) => {
          const taken = new Set(Object.keys(s.state.objects));
          const id = freshId(kind, taken);
          const size = kind === 'region' ? { width: 400, height: 240 } : SIZES[kind];
          const label = kind === 'node' ? 'New Node' : kind === 'note' ? 'New note' : 'New Region';
          const objects = {
            ...s.state.objects,
            [id]: { id, kind, label, x: at.x, y: at.y, ...size, manuallyPositioned: true },
          };
          return { state: { ...s.state, objects }, rev: s.rev + 1 };
        });
      },

      replaceState(next) {
        set((s) => ({ state: next, rev: s.rev + 1 }));
      },

      clear() {
        set((s) => ({ state: emptyState(), rev: s.rev + 1 }));
      },
    }),
    {
      name: 'workflowiq-v0',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ state: s.state }),
      // Rehydration replaces `state` without going through applyDsl, so the
      // canvas (which rebuilds on `rev`) must be told to re-read the store.
      onRehydrateStorage: () => () => {
        useFlowStore.setState((s) => ({ rev: s.rev + 1 }));
      },
    },
  ),
);
```

Note on `onRehydrateStorage`: referencing `useFlowStore` inside its own `persist` config is fine — the callback only fires after the store exists. Without this, a page reload renders an empty canvas until the next structural change (the Canvas component rebuilds React Flow nodes only when `rev` changes).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/store.ts src/lib/store.test.ts
git commit -m "feat: zustand store with localStorage persistence and drag semantics"
```

---

### Task 13: React Flow adapter

**Files:**
- Create: `src/components/flow-adapter.ts`
- Test: `src/components/flow-adapter.test.ts`

**Interfaces:**
- Consumes: types (Task 2), `@xyflow/react` `Node`/`Edge` types.
- Produces (consumed by Canvas.tsx):

```ts
export function toFlowNodes(state: CanvasState): Node[]; // regions first (RF requires parents before children); children positioned RELATIVE to their region
export function toFlowEdges(state: CanvasState): Edge[];
export function toAbsolute(state: CanvasState, id: string, rfPosition: { x: number; y: number }): { x: number; y: number }; // back-convert a dropped node's RF position
```

Adapter rules: state coords are absolute; React Flow children of a `parentId` node use relative coords — the adapter converts on the way out and back. Regions map to type `'region'` with `zIndex: -1` and their own width/height in `style`; notes/blockers are not draggable-connected (no handles) but ARE draggable.

- [ ] **Step 1: Write the failing tests**

`src/components/flow-adapter.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { toAbsolute, toFlowEdges, toFlowNodes } from '@/components/flow-adapter';
import { applyText } from '@/lib/apply/apply-text';
import { emptyState } from '@/lib/types';

const state = (() => {
  const r = applyText(emptyState(), 'region s "S"\nnode a "A" region=s\nnode free "Free"\na -> free');
  if (!r.ok) throw new Error('setup failed');
  return r.value.state;
})();

describe('toFlowNodes', () => {
  const nodes = toFlowNodes(state);
  it('lists parents before children', () => {
    expect(nodes.findIndex((n) => n.id === 's')).toBeLessThan(nodes.findIndex((n) => n.id === 'a'));
  });
  it('gives region children positions relative to the region', () => {
    const region = state.objects.s;
    const child = nodes.find((n) => n.id === 'a')!;
    expect(child.parentId).toBe('s');
    expect(child.position).toEqual({ x: state.objects.a.x - region.x, y: state.objects.a.y - region.y });
  });
  it('keeps unregioned nodes absolute with no parent', () => {
    const free = nodes.find((n) => n.id === 'free')!;
    expect(free.parentId).toBeUndefined();
    expect(free.position).toEqual({ x: state.objects.free.x, y: state.objects.free.y });
  });
});

describe('toFlowEdges', () => {
  it('maps edges one-to-one', () => {
    expect(toFlowEdges(state)).toEqual([expect.objectContaining({ id: 'a->free', source: 'a', target: 'free' })]);
  });
});

describe('toAbsolute', () => {
  it('adds the region origin back for children', () => {
    const region = state.objects.s;
    expect(toAbsolute(state, 'a', { x: 10, y: 20 })).toEqual({ x: region.x + 10, y: region.y + 20 });
  });
  it('passes through for parentless objects', () => {
    expect(toAbsolute(state, 'free', { x: 10, y: 20 })).toEqual({ x: 10, y: 20 });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `@/components/flow-adapter`.

- [ ] **Step 3: Implement flow-adapter.ts**

```ts
import type { Edge, Node } from '@xyflow/react';
import type { CanvasObject, CanvasState } from '@/lib/types';

function toFlowNode(state: CanvasState, o: CanvasObject): Node {
  const region = o.regionId ? state.objects[o.regionId] : undefined;
  const position = region ? { x: o.x - region.x, y: o.y - region.y } : { x: o.x, y: o.y };
  return {
    id: o.id,
    type: o.kind,
    position,
    parentId: region?.id,
    data: { label: o.label, color: o.color },
    width: o.width,
    height: o.height,
    ...(o.kind === 'region' ? { zIndex: -1, style: { width: o.width, height: o.height } } : {}),
  };
}

export function toFlowNodes(state: CanvasState): Node[] {
  const objects = Object.values(state.objects);
  const regions = objects.filter((o) => o.kind === 'region');
  const rest = objects.filter((o) => o.kind !== 'region');
  return [...regions, ...rest].map((o) => toFlowNode(state, o));
}

export function toFlowEdges(state: CanvasState): Edge[] {
  return state.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, type: 'smoothstep' }));
}

export function toAbsolute(state: CanvasState, id: string, rfPosition: { x: number; y: number }): { x: number; y: number } {
  const obj = state.objects[id];
  const region = obj?.regionId ? state.objects[obj.regionId] : undefined;
  return region ? { x: rfPosition.x + region.x, y: rfPosition.y + region.y } : rfPosition;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/flow-adapter.ts src/components/flow-adapter.test.ts
git commit -m "feat: state-to-React-Flow adapter with absolute/relative conversion"
```

---

### Task 14: Canvas UI — node components and the React Flow surface

**Files:**
- Create: `src/components/nodes/ProcessNode.tsx` (exports all six node components + `nodeTypes`)
- Create: `src/components/Canvas.tsx`
- Modify: `src/app/globals.css` (append canvas styles)

**Interfaces:**
- Consumes: `useFlowStore` (Task 12), adapter (Task 13), `@xyflow/react`.
- Produces: `<Canvas />` (client component) and `nodeTypes` map keyed exactly by `ObjectKind` values.

This task is visual; it is verified by running the dev server, not by unit tests (the adapter and store around it are already tested).

- [ ] **Step 1: Implement the node components**

`src/components/nodes/ProcessNode.tsx`:

```tsx
'use client';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { CSSProperties, ReactNode } from 'react';

const REGION_COLORS: Record<string, string> = {
  blue: 'rgba(59, 130, 246, 0.08)',
  purple: 'rgba(147, 51, 234, 0.08)',
  green: 'rgba(34, 197, 94, 0.08)',
  orange: 'rgba(249, 115, 22, 0.08)',
  red: 'rgba(239, 68, 68, 0.08)',
};
const REGION_BORDERS: Record<string, string> = {
  blue: '#3b82f6', purple: '#9333ea', green: '#22c55e', orange: '#f97316', red: '#ef4444',
};

const box = (extra: CSSProperties): CSSProperties => ({
  width: '100%', height: '100%', boxSizing: 'border-box', display: 'flex',
  alignItems: 'center', justifyContent: 'center', textAlign: 'center',
  borderRadius: 8, padding: 8, fontSize: 13, background: '#fff',
  border: '1px solid #cbd5e1', ...extra,
});

function withHandles(children: ReactNode, style: CSSProperties) {
  return (
    <div style={style}>
      <Handle type="target" position={Position.Left} />
      {children}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

type Data = { label: string; color?: string };

export const ProcessNode = ({ data }: NodeProps) =>
  withHandles(<span>{(data as Data).label}</span>, box({}));

export const GateNode = ({ data }: NodeProps) =>
  withHandles(<span>◆ {(data as Data).label}</span>, box({ border: '2px solid #f59e0b', background: '#fffbeb' }));

export const OutputNode = ({ data }: NodeProps) =>
  withHandles(<span>{(data as Data).label}</span>, box({ border: '2px solid #22c55e', background: '#f0fdf4' }));

export const NoteNode = ({ data }: NodeProps) => (
  <div style={box({ background: '#fef9c3', border: '1px solid #eab308', fontSize: 12, fontStyle: 'italic' })}>
    {(data as Data).label}
  </div>
);

export const BlockerNode = ({ data }: NodeProps) => (
  <div style={box({ background: '#fef2f2', border: '2px solid #ef4444', fontSize: 12 })}>
    ⛔ {(data as Data).label}
  </div>
);

export const RegionNode = ({ data }: NodeProps) => {
  const color = (data as Data).color ?? 'blue';
  return (
    <div style={{
      width: '100%', height: '100%', boxSizing: 'border-box', borderRadius: 12,
      background: REGION_COLORS[color] ?? REGION_COLORS.blue,
      border: `2px dashed ${REGION_BORDERS[color] ?? REGION_BORDERS.blue}`,
    }}>
      <div style={{ padding: '8px 14px', fontWeight: 600, fontSize: 14, color: REGION_BORDERS[color] ?? REGION_BORDERS.blue }}>
        {(data as Data).label}
      </div>
    </div>
  );
};

export const nodeTypes = {
  node: ProcessNode,
  gate: GateNode,
  output: OutputNode,
  note: NoteNode,
  blocker: BlockerNode,
  region: RegionNode,
};
```

- [ ] **Step 2: Implement Canvas.tsx**

```tsx
'use client';
import { Background, Controls, MiniMap, ReactFlow, useEdgesState, useNodesState, type Node } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect } from 'react';
import { useFlowStore } from '@/lib/store';
import { toAbsolute, toFlowEdges, toFlowNodes } from './flow-adapter';
import { nodeTypes } from './nodes/ProcessNode';

export function Canvas() {
  const state = useFlowStore((s) => s.state);
  const rev = useFlowStore((s) => s.rev);
  const moveObject = useFlowStore((s) => s.moveObject);
  const moveRegion = useFlowStore((s) => s.moveRegion);

  const [nodes, setNodes, onNodesChange] = useNodesState(toFlowNodes(state));
  const [edges, setEdges, onEdgesChange] = useEdgesState(toFlowEdges(state));

  // Rebuild the flow graph only on structural changes (rev), never mid-drag.
  useEffect(() => {
    const s = useFlowStore.getState().state;
    setNodes(toFlowNodes(s));
    setEdges(toFlowEdges(s));
  }, [rev, setNodes, setEdges]);

  const onNodeDragStop = (_e: unknown, node: Node) => {
    const s = useFlowStore.getState().state;
    const abs = toAbsolute(s, node.id, node.position);
    if (s.objects[node.id]?.kind === 'region') moveRegion(node.id, abs.x, abs.y);
    else moveObject(node.id, abs.x, abs.y);
  };

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeDragStop={onNodeDragStop}
      fitView
      proOptions={{ hideAttribution: false }}
    >
      <Background gap={24} />
      <Controls />
      <MiniMap pannable zoomable />
    </ReactFlow>
  );
}
```

- [ ] **Step 3: Append minimal layout styles to globals.css**

```css
/* --- workflowiq shell --- */
.wiq-shell { display: grid; grid-template-rows: 48px 1fr; height: 100vh; }
.wiq-main { display: grid; grid-template-columns: 320px 1fr; min-height: 0; }
.wiq-panel { border-right: 1px solid #e2e8f0; padding: 12px; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; }
.wiq-toolbar { display: flex; align-items: center; gap: 8px; padding: 0 12px; border-bottom: 1px solid #e2e8f0; }
.wiq-toolbar button, .wiq-panel button { padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; cursor: pointer; font-size: 13px; }
.wiq-toolbar button:hover, .wiq-panel button:hover { background: #f1f5f9; }
.wiq-code { width: 100%; flex: 1; min-height: 240px; font-family: var(--font-geist-mono, monospace); font-size: 12px; padding: 8px; border: 1px solid #cbd5e1; border-radius: 6px; resize: vertical; }
.wiq-msg-ok { color: #15803d; font-size: 12px; white-space: pre-wrap; }
.wiq-msg-err { color: #b91c1c; font-size: 12px; white-space: pre-wrap; }
```

- [ ] **Step 4: Verify the components compile**

Visual verification happens in Task 16 once the shell wires the panel to the canvas (there is no way to feed the store from the UI yet). The required check for THIS task:

Run: `npm run build`
Expected: build succeeds, no type errors from the new components.

- [ ] **Step 5: Commit**

```bash
git add src/components/nodes/ProcessNode.tsx src/components/Canvas.tsx src/app/globals.css
git commit -m "feat: React Flow canvas with custom node/region components"
```

---

### Task 15: Code panel, toolbar, onboarding

**Files:**
- Create: `src/components/CodePanel.tsx`
- Create: `src/components/Toolbar.tsx`
- Create: `src/components/Onboarding.tsx`
- Test: `src/components/CodePanel.test.tsx`
- Test: `src/components/Toolbar.test.tsx`

**Interfaces:**
- Consumes: `useFlowStore` (Task 12), `buildAiInstructions`/`buildCanvasContext` (Task 10), `serializeState`/`deserializeState` (Task 11), `formatErrors` (Task 2), `APP_NAME` (Task 1).
- Produces: `<CodePanel />`, `<Toolbar />`, `<Onboarding />` client components.

- [ ] **Step 1: Write the failing component tests**

`src/components/CodePanel.test.tsx`:

```tsx
// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { CodePanel } from '@/components/CodePanel';
import { useFlowStore } from '@/lib/store';
import { emptyState } from '@/lib/types';

beforeEach(() => {
  localStorage.clear();
  useFlowStore.setState({ state: emptyState(), rev: 0 });
});

describe('CodePanel', () => {
  it('applies pasted DSL and shows the success summary', () => {
    render(<CodePanel />);
    fireEvent.change(screen.getByPlaceholderText(/paste diagram or patch/i), {
      target: { value: 'node a "A"' },
    });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(useFlowStore.getState().state.objects.a).toBeDefined();
    expect(screen.getByText(/Imported 1 object/)).toBeTruthy();
  });

  it('shows line-numbered errors and leaves state untouched', () => {
    render(<CodePanel />);
    fireEvent.change(screen.getByPlaceholderText(/paste diagram or patch/i), {
      target: { value: 'frobnicate' },
    });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(screen.getByText(/line 1: unknown command/)).toBeTruthy();
    expect(Object.keys(useFlowStore.getState().state.objects)).toHaveLength(0);
  });

  it('clears the textarea after a successful apply', () => {
    render(<CodePanel />);
    const box = screen.getByPlaceholderText(/paste diagram or patch/i) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'node a "A"' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));
    expect(box.value).toBe('');
  });
});
```

`src/components/Toolbar.test.tsx`:

```tsx
// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Toolbar } from '@/components/Toolbar';
import { useFlowStore } from '@/lib/store';
import { emptyState } from '@/lib/types';

const writeText = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  localStorage.clear();
  useFlowStore.setState({ state: emptyState(), rev: 0 });
  Object.assign(navigator, { clipboard: { writeText } });
  writeText.mockClear();
});

describe('Toolbar', () => {
  it('copies AI instructions to the clipboard', () => {
    render(<Toolbar />);
    fireEvent.click(screen.getByRole('button', { name: /copy ai instructions/i }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('PATCH'));
  });

  it('copies canvas context including current objects', () => {
    useFlowStore.getState().applyDsl('node a "Alpha"');
    render(<Toolbar />);
    fireEvent.click(screen.getByRole('button', { name: /copy canvas context/i }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('NODE a "Alpha"'));
  });

  it('adds a manual node', () => {
    render(<Toolbar />);
    fireEvent.click(screen.getByRole('button', { name: /add node/i }));
    expect(useFlowStore.getState().state.objects['node-1']).toBeDefined();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — components missing.

- [ ] **Step 3: Implement CodePanel.tsx**

```tsx
'use client';
import { useState } from 'react';
import { useFlowStore } from '@/lib/store';

export function CodePanel() {
  const applyDsl = useFlowStore((s) => s.applyDsl);
  const [text, setText] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const onApply = () => {
    const result = applyDsl(text);
    setMessage({ ok: result.ok, text: result.message });
    if (result.ok) setText('');
  };

  return (
    <div className="wiq-panel">
      <strong>AI CODE</strong>
      <textarea
        className="wiq-code"
        placeholder="Paste diagram or patch here…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button onClick={onApply}>Apply</button>
      {message && <pre className={message.ok ? 'wiq-msg-ok' : 'wiq-msg-err'}>{message.text}</pre>}
    </div>
  );
}
```

- [ ] **Step 4: Implement Toolbar.tsx**

```tsx
'use client';
import { useRef, useState } from 'react';
import { buildAiInstructions } from '@/lib/ai/instructions';
import { buildCanvasContext } from '@/lib/ai/context';
import { APP_NAME } from '@/lib/constants';
import { deserializeState, serializeState } from '@/lib/persistence';
import { formatErrors } from '@/lib/result';
import { useFlowStore } from '@/lib/store';

export function Toolbar() {
  const store = useFlowStore();
  const fileInput = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const copy = (label: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  const exportJson = () => {
    const blob = new Blob([serializeState(store.state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'workflowiq-canvas.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = (file: File) => {
    void file.text().then((text) => {
      const r = deserializeState(text);
      if (r.ok) store.replaceState(r.value);
      else alert(formatErrors(r.errors));
    });
  };

  return (
    <div className="wiq-toolbar">
      <strong style={{ marginRight: 8 }}>{APP_NAME}</strong>
      <button onClick={() => store.addManual('node', { x: 80, y: 80 })}>Add Node</button>
      <button onClick={() => store.addManual('note', { x: 80, y: 200 })}>Add Note</button>
      <button onClick={() => store.addManual('region', { x: 40, y: 320 })}>Add Region</button>
      <span style={{ flex: 1 }} />
      <button onClick={() => copy('instructions', buildAiInstructions())}>
        {copied === 'instructions' ? 'Copied ✓' : 'Copy AI Instructions'}
      </button>
      <button onClick={() => copy('context', buildCanvasContext(store.state))}>
        {copied === 'context' ? 'Copied ✓' : 'Copy Canvas Context'}
      </button>
      <button onClick={exportJson}>Export JSON</button>
      <button onClick={() => fileInput.current?.click()}>Import JSON</button>
      <button onClick={() => { if (confirm('Clear the whole canvas?')) store.clear(); }}>Clear</button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json"
        hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }}
      />
    </div>
  );
}
```

- [ ] **Step 5: Implement Onboarding.tsx**

```tsx
'use client';
import { useEffect, useState } from 'react';
import { buildAiInstructions } from '@/lib/ai/instructions';
import { APP_NAME } from '@/lib/constants';
import { useFlowStore } from '@/lib/store';

const KEY = 'workflowiq-onboarded';

export function Onboarding() {
  const isEmpty = useFlowStore((s) => Object.keys(s.state.objects).length === 0);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => { setDismissed(localStorage.getItem(KEY) === '1'); }, []);
  if (dismissed || !isEmpty) return null;

  const close = () => { localStorage.setItem(KEY, '1'); setDismissed(true); };

  return (
    <div style={{
      position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(15, 23, 42, 0.45)', zIndex: 10,
    }}>
      <div style={{ background: '#fff', borderRadius: 12, padding: 28, maxWidth: 460, lineHeight: 1.6 }}>
        <h2 style={{ marginTop: 0 }}>Build diagrams with any AI.</h2>
        <ol style={{ paddingLeft: 20 }}>
          <li><strong>Copy AI Instructions</strong> below.</li>
          <li>Paste them into ChatGPT, Claude, or any AI.</li>
          <li>Describe the diagram you want.</li>
          <li>Paste the generated code into the left panel and hit Apply.</li>
          <li>Arrange everything however you want — your layout is yours.</li>
          <li>Use <strong>Copy Canvas Context</strong> + patches to keep evolving it.</li>
        </ol>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => { void navigator.clipboard.writeText(buildAiInstructions()); }}>
            Copy AI Instructions
          </button>
          <button onClick={close}>Get started</button>
        </div>
        <p style={{ fontSize: 12, color: '#64748b' }}>{APP_NAME} runs entirely in your browser. No account, no API keys.</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 7: Commit**

```bash
git add src/components/CodePanel.tsx src/components/Toolbar.tsx src/components/Onboarding.tsx src/components/CodePanel.test.tsx src/components/Toolbar.test.tsx
git commit -m "feat: code panel, toolbar with copy/export actions, first-run onboarding"
```

---

### Task 16: Page shell — wire everything together

**Files:**
- Modify: `src/app/page.tsx` (full rewrite)
- Modify: `src/app/layout.tsx` (title/description only)

**Interfaces:**
- Consumes: `<Canvas />`, `<CodePanel />`, `<Toolbar />`, `<Onboarding />`, `APP_NAME`.
- Produces: the working app at `/`.

- [ ] **Step 1: Rewrite page.tsx**

```tsx
import { ReactFlowProvider } from '@xyflow/react';
import { Canvas } from '@/components/Canvas';
import { CodePanel } from '@/components/CodePanel';
import { Onboarding } from '@/components/Onboarding';
import { Toolbar } from '@/components/Toolbar';

export default function Home() {
  return (
    <div className="wiq-shell">
      <Toolbar />
      <div className="wiq-main">
        <CodePanel />
        <div style={{ position: 'relative', minHeight: 0 }}>
          <ReactFlowProvider>
            <Canvas />
          </ReactFlowProvider>
          <Onboarding />
        </div>
      </div>
    </div>
  );
}
```

Note: `Toolbar`, `CodePanel`, `Canvas`, `Onboarding` are all `'use client'` components, so the page itself can stay a server component. If Next complains about `ReactFlowProvider` in a server component, move the provider inside `Canvas.tsx` instead.

- [ ] **Step 2: Update metadata in layout.tsx**

In the existing `metadata` export, change only:

```ts
export const metadata: Metadata = {
  title: 'WorkflowIQ — build diagrams with any AI',
  description: 'AI-generated diagrams you can arrange freely. Paste DSL from any AI; your layout survives every change.',
};
```

- [ ] **Step 3: Manual smoke test**

Run: `npm run dev`, open http://localhost:3000. Verify:
1. Onboarding overlay appears; "Get started" dismisses it and it stays dismissed on reload.
2. Paste into the left panel and Apply:

```
region product "B — Product Viability" color=purple
node requirements "Requirements" region=product
node suppliers "Supplier Search" region=product
node samples "Order Samples" region=product
gate viable "Viable?" region=product
output v1 "V1 Product" region=product
requirements -> suppliers -> samples -> viable -> v1
note samples below "Order 5-6 architectures."
```

Diagram renders left-to-right inside a purple dashed region; note sits under Samples.
3. Drag "Order Samples" somewhere else; reload the page → it stays where you put it.
4. Apply a patch:

```
PATCH
ADD NODE customer-test "Customer Testing"
AFTER samples
REMOVE EDGE samples -> viable
ADD EDGE samples -> customer-test
ADD EDGE customer-test -> viable
END PATCH
```

New node appears next to Samples' current (dragged) position; nothing else moved.
5. Copy AI Instructions / Copy Canvas Context put sensible text on the clipboard.
6. Export JSON downloads; Clear + Import JSON restores the exact layout.

- [ ] **Step 4: Full verification**

Run: `npm test` → all pass. Run: `npm run build` → succeeds. Run: `npm run lint` → no errors (fix any).

- [ ] **Step 5: Commit**

```bash
git add src/app/page.tsx src/app/layout.tsx
git commit -m "feat: app shell wiring toolbar, code panel, canvas and onboarding"
```

---

### Task 17: End-to-end acceptance run (the spec's exact scenario)

**Files:**
- Create: `docs/superpowers/plans/2026-08-20-v0-acceptance-checklist.md` (results log)

No new code — this validates the product hypothesis flow end-to-end with a real external AI, exactly as the spec demands. If any step fails, fix the code (with a regression test) before checking it off.

- [ ] **Step 1: Run the full external loop**

1. `npm run dev`, open the app in a fresh browser profile (clean localStorage).
2. Click **Copy AI Instructions**.
3. Paste into Claude or ChatGPT (a real session).
4. Ask: *"Create Product Viability: Requirements → Economics → Suppliers → Samples → Testing → V1"*.
5. Paste the AI's output into the app. It must apply first try. If the AI emitted something our parser rejects, decide: is the prompt unclear (fix `instructions.ts`) or the parser too strict (fix parser)? Prompt fixes are preferred — the DSL stays boring.
6. Drag **Testing** to a clearly different position.
7. Click **Copy Canvas Context**, paste into the AI, ask: *"Add Shift-Worker Testing after Testing."*
8. Paste the returned PATCH. Verify: Shift-Worker Testing appears next to Testing's dragged position, edges rewire (testing → shift-worker-testing → v1), **Testing has not moved**, nothing else changed.
9. Reload the page → everything persists.

- [ ] **Step 2: Record results**

Write pass/fail per step into `docs/superpowers/plans/2026-08-20-v0-acceptance-checklist.md`, including the raw AI output that was pasted (both creation and patch) as fixtures for future regression tests.

- [ ] **Step 3: Promote the real AI outputs to regression tests**

Add the exact creation DSL and PATCH text the real AI produced as new test cases in `src/lib/apply/apply-text.test.ts` (one `it` each: they must parse and apply cleanly).

Run: `npm test`
Expected: all PASS.

- [ ] **Step 4: Final commit**

```bash
git add docs/superpowers/plans/2026-08-20-v0-acceptance-checklist.md src/lib/apply/apply-text.test.ts
git commit -m "test: acceptance run fixtures from real external AI session"
```

---

## Deliberately out of scope for V0 (do not build)

- Native LLM/API integration, API keys, backend, auth — V1+.
- Dragging a node into/out of a region changing its membership (membership changes only via DSL/patch in V0).
- Edge creation by dragging handles, node resize handles, inline label editing, undo/redo, multi-select — all desirable, none required to test the hypothesis. Note them in the README as known gaps.
- Prettier edge routing, themes, dark mode.
- Multiple boards/tabs; one board per browser for V0.

## Risks

- **React Flow parent/child coordinate drift** (state absolute vs RF relative) is the fiddliest part — it's isolated in `flow-adapter.ts` with its own unit tests for exactly that reason.
- **LLM output variance** is absorbed in three layers: fence stripping, case-insensitive keywords, and line-numbered errors the user can paste back to the AI ("fix this"). Task 17 measures whether that's enough with real models.
- **dagre is used only at import time**, so a layout bug can never destroy user positions — the blast radius is limited to first render of new objects.
