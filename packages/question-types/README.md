# @cio/question-types

Shared, framework-agnostic question type contracts for ClassroomIO exercise products.

This package is the source of truth for:

- Question type keys and DB id mappings
- Type metadata and capability flags
- Stable render contracts and list contracts
- Answer payload and serialization helpers
- Renderer registry helpers (without UI implementation)
- Form state primitives for question flows

It is intentionally pure TypeScript and contains no UI components.

## Why this package exists

`@cio/question-types` centralizes exercise domain contracts so every app/package can use the same behavior:

- `apps/dashboard` uses the same question keys/types as API and DB consumers
- `apps/api` can rely on stable question type IDs
- `@cio/ui` can implement renderers against one shared contract
- Future products (for example, forms/assessments) can reuse the same domain model

## Package boundary

What belongs here:

- Domain constants and type-level contracts
- Pure mapping/lookup helpers
- Deterministic utilities (same input => same output)
- Serialization rules for answer payloads

What does not belong here:

- Svelte/React/Vue components
- Package-specific UI behavior
- Network calls
- DB query implementations

## Architecture

```mermaid
flowchart LR
  subgraph Product Apps
    DASH[apps/dashboard]
    API[apps/api]
    FUTURE[future app e.g. forms]
  end

  subgraph Shared Packages
    QT[@cio/question-types\ncontracts + registry + serializer]
    UI[@cio/ui/custom/exercise-question\nrendering implementation]
    DB[(DB question_types ids)]
  end

  DASH -->|question models, keys, lookups| QT
  FUTURE -->|same contracts| QT
  UI -->|imports types + registry helpers| QT
  DASH -->|renders via props/contracts| UI
  API -->|imports QUESTION_TYPE_IDS| QT
  QT -->|stable id <-> key mapping| DB
  DASH -->|answersByKey| QT
  QT -->|toApiPayload| API
```

## Source layout

```text
packages/question-types/src/
  agent-question-type-guide.ts
  answer-codecs.ts
  answer-data.ts
  exercise-presentation.ts
  exercise-section-types.ts
  exercise-types.ts
  form-state.ts
  index.ts
  option-shuffle-safety.ts
  premium-question-types.ts
  presented-order.ts
  question-answer-payload.ts
  question-scoring-rules.ts
  question-scoring.ts
  question-type-capabilities.ts
  question-type-keys.ts
  question-type-lookup.ts
  question-type-registry.ts
  question-type-types.ts
  render-contract.ts
  renderer-registry.ts
  seeded-random.ts
  star-rating-settings.ts
  textarea-validation.ts
  thumbs-question.ts
  true-false-answer-key.ts
  video-recording-settings.ts
```

## Supported question types

Registry source: `src/question-type-registry.ts`

| key | id | label | autoGradable | supportsPartialCredit | manualGradingRequired |
| --- | --: | --- | --: | --: | --: |
| `RADIO` | 1 | Single answer | yes | no | no |
| `CHECKBOX` | 2 | Multiple answers | yes | yes | no |
| `TEXTAREA` | 3 | Paragraph | no | no | yes |
| `TRUE_FALSE` | 4 | True/False | yes | no | no |
| `SHORT_ANSWER` | 5 | Short answer | no | no | yes |
| `NUMERIC` | 6 | Numeric answer | yes | yes | no |
| `FILL_BLANK` | 7 | Fill in the blank | yes | yes | no |
| `FILE_UPLOAD` | 8 | File upload | no | no | yes |
| `ORDERING` | 9 | Ordering | yes | yes | no |
| `LINK` | 10 | Links | no | no | yes |
| `WORD_BANK` | 11 | Word bank | yes | yes | no |
| `STAR` | 12 | Star rating | yes | no | no |
| `VIDEO_RECORDING` | 13 | Video recording | no | no | yes |
| `THUMBS` | 14 | Thumbs up/down | no | no | no |
| `MATCHING` | 15 | Matching | yes | yes | no |
| `HOTSPOT` | 16 | Hotspot | yes | yes | no |

## Public API overview

### 1) Keys and metadata

- `QUESTION_TYPE_KEY`
- `QuestionTypeKey`
- `QUESTION_TYPE_REGISTRY`
- `QUESTION_TYPE_IDS`
- `QUESTION_TYPE_BY_KEY`
- `QUESTION_TYPE_TYPENAME_TO_KEY`
- `QUESTION_TYPE_ID_TO_KEY`

Lookup helpers:

- `getQuestionTypeByKey(key)`
- `getQuestionTypeByTypename(typename)`
- `getQuestionTypeById(id)`
- `getQuestionTypeId(key)`

Capability helpers:

- `isAutoGradableQuestionType(key)`
- `supportsPartialCredit(key)`
- `requiresManualGrading(key)`

### 2) Exercise rendering contracts

Core types (`src/exercise-types.ts`):

- `ExerciseQuestionModel`
- `ExerciseQuestionOption`
- `ExerciseAnswerValue`
- `ExerciseRendererMode` (`edit | take | preview | view`)
- `ExerciseRendererDefinition<TRenderer>`
- `ExerciseQuestionRendererProps`

Render contracts (`src/render-contract.ts`):

- `ExerciseQuestionRenderContract`
- `ExerciseQuestionListRenderContract`
- `ExerciseQuestionImageUploader`
- `getExerciseQuestionContractKey(question, fallbackIndex)`

### 3) Renderer registry helpers (UI-agnostic)

From `src/renderer-registry.ts`:

- `ExerciseRendererRegistry<TRenderer>`
- `getRendererDefinition(registry, questionType, fallback)`
- `getRendererForMode(registry, questionType, mode, fallback)`

Important behavior:

- `mode: 'view'` resolves to `'take'` internally in `getRendererForMode`.

### 4) Answer payload and serialization

Answer payload union (`src/question-answer-payload.ts`):

- `QuestionAnswerPayload` and per-type payload interfaces (`RadioAnswerPayload`, `CheckboxAnswerPayload`, etc.)

Answer codecs (`src/answer-codecs.ts`):

- `toApiPayload(answerData, questionId)`: structured `AnswerData` to the flat `{ questionId, optionId?, answer? }` payload a submission sends
- `fromApiPayload(questionTypeKey, payload, question)`: the reverse, for the API write path
- `ApiPayload`

### 5) Form state and scoring constants

Form state (`src/form-state.ts`):

- `ExerciseQuestionFormState`
- `createExerciseQuestionFormState(initialQuestions)`
- `getQuestionStateKey(question, fallbackIndex)`

Scoring constants (`src/question-scoring-rules.ts`):

- `QUESTION_SCORING_MODE`
- `ATTEMPT_SCORING_RULE`
- `SHOW_CORRECT_ANSWERS_POLICY`

### 6) Shuffled exercises

Shuffle helpers (`src/seeded-random.ts`, `src/option-shuffle-safety.ts`):

- `RandomSource`, `mulberry32(seed)`, `hashSeed(input)`, `shuffled(items, random)`
- `isShuffleSafe({ options })`: false with fewer than two options, when any option refers to other options ("All of the above", "Both of the above", and comparable phrases in several other languages), when every option contains a number and those first numbers run in ascending or descending order, or when any option is enumerated (such as "1. First")

Student copy and answer key (`src/exercise-presentation.ts`):

- `presentExercise(exercise, { randomizeQuestionOrder, randomizeOptionOrder, random? })`: the copy an enrolled student takes, with questions shuffled inside their section, options shuffled when safe, Ordering questions and Word bank chips scrambled (Ordering never in the correct order when a different order is possible), each question taking the `order` value of the slot it is shown in, and the answer key removed, plus the `presentedOrder` it used. `random` defaults to `Math.random`; pass `mulberry32(seed)` for a repeatable order.
- `extractExerciseAnswerKey(questions)` and `applyExerciseAnswerKey(questions, key)`: the key removed from the student copy, and putting it back for the results screen.
- `isQuestionReferential(title)`: questions that point at another question stay after the one written before them; a section containing a numbered reference (such as "Question 1") is not shuffled.

Recorded order (`src/presented-order.ts`):

- `PresentedOrder`, `parsePresentedOrder(value)`, `normalizePresentedOrder(order, questions)`
- `applyPresentedOrder(questions, order)`, `getSeenPositions(questions, order)`

## Deterministic contract guarantees

The following helpers are deterministic and should be treated as stable contracts:

- `getExerciseQuestionContractKey`
- `getQuestionStateKey`
- `getQuestionTypeById` / `getQuestionTypeId`
- `getRendererForMode`
- `toApiPayload`

If given the same inputs, they always return the same outputs.

## Usage examples

### Resolve question type from id

```ts
import { getQuestionTypeById } from '@cio/question-types';

const metadata = getQuestionTypeById(9);
// => { key: 'ORDERING', label: 'Ordering', ... }
```

### Build a renderer registry in another package

```ts
import {
  QUESTION_TYPE_KEY,
  getRendererForMode,
  type ExerciseRendererRegistry,
  type ExerciseRendererDefinition
} from '@cio/question-types';

type Renderer = unknown;

const registry: ExerciseRendererRegistry<Renderer> = {
  [QUESTION_TYPE_KEY.RADIO]: {
    edit: 'RadioEditRenderer',
    take: 'RadioTakeRenderer',
    preview: 'RadioPreviewRenderer'
  }
};

const fallback: ExerciseRendererDefinition<Renderer> = {
  edit: 'FallbackEdit',
  take: 'FallbackTake',
  preview: 'FallbackPreview'
};

const renderer = getRendererForMode(registry, QUESTION_TYPE_KEY.RADIO, 'view', fallback);
// 'view' resolves to 'take'
```

### Serialize answers for API submission

```ts
import { toApiPayload } from '@cio/question-types';

const payload = toApiPayload({ type: 'RADIO', optionId: 12 }, 7);
// => { questionId: 7, optionId: 12 }
```

### Create question form state

```ts
import { createExerciseQuestionFormState } from '@cio/question-types';

const state = createExerciseQuestionFormState(initialQuestions);
```

## Adding a new question type

See **[ADDING_A_QUESTION_TYPE.md](./ADDING_A_QUESTION_TYPE.md)** for a step-by-step guide. At a high level:

## Build

```bash
pnpm -C packages/question-types build
```

## Notes for consumers

- Prefer importing keys/lookup helpers from this package instead of duplicating constants.
- Use `getExerciseQuestionContractKey` consistently for stable answer maps.
- Keep UI implementation in `@cio/ui`; keep domain contracts in `@cio/question-types`.
