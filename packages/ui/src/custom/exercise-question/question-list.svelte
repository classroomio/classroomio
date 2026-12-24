<script lang="ts">
  import type { AnswerData, ExerciseQuestionListRenderContract, ExerciseQuestionModel } from '@cio/question-types';
  import { getExerciseQuestionContractKey } from '@cio/question-types';
  import { cn } from '../../tools';
  import QuestionRenderer from './question-renderer.svelte';

  interface Props {
    contract: ExerciseQuestionListRenderContract;
    onAnswerChange?: (question: ExerciseQuestionModel, answer: AnswerData | null) => void;
    onQuestionChange?: (question: ExerciseQuestionModel, updatedQuestion: ExerciseQuestionModel) => void;
    itemClass?: string;
    showContainer?: boolean;
    /** Muted header text per question key (see `getExerciseQuestionContractKey`), such as a median time. */
    metaByKey?: Record<string, string>;
    /** Explanation per question key for a missing time, shown as an empty time slot when the key has no meta. */
    emptyTimeHintByKey?: Record<string, string>;
  }

  let {
    contract,
    onAnswerChange = () => {},
    onQuestionChange = () => {},
    itemClass = '',
    showContainer = true,
    metaByKey = {},
    emptyTimeHintByKey = {}
  }: Props = $props();
</script>

{#each contract.questions as question, index (getExerciseQuestionContractKey(question, index))}
  {@const questionKey = getExerciseQuestionContractKey(question, index)}
  <div id={`question-${questionKey}`} class={cn('ui:scroll-mt-24', itemClass)}>
    <QuestionRenderer
      contract={{
        mode: contract.mode,
        question,
        answer: contract.answersByKey?.[questionKey],
        submissions: contract.submissions,
        maxSubmissionItems: contract.maxSubmissionItems,
        disabled: contract.disabled,
        labels: contract.labels,
        platformMaxFileSizeMb: contract.platformMaxFileSizeMb,
        onImageUpload: contract.onImageUpload,
        onFileUpload: contract.onFileUpload,
        onVideoRecordingUpload: contract.onVideoRecordingUpload
      }}
      onAnswerChange={(answer) => onAnswerChange(question, answer)}
      onQuestionChange={(updatedQuestion) => onQuestionChange(question, updatedQuestion)}
      questionNumber={index + 1}
      questionNumberActive={false}
      meta={metaByKey[questionKey]}
      emptyTimeHint={emptyTimeHintByKey[questionKey]}
      {showContainer}
    />
  </div>
{/each}
