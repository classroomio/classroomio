import { WritingProcessRecorder } from '@cio/ui/custom/writing-process';
import type { TWritingTraceInput } from '@cio/utils/validation/integrity';

/**
 * One writing-process recorder per essay question of an exercise attempt, kept while the student moves
 * between questions.
 */
export class WritingTraceSession {
  private readonly recorders = new Map<number, WritingProcessRecorder>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  recorderFor(questionId: number): WritingProcessRecorder {
    const existing = this.recorders.get(questionId);
    if (existing) return existing;

    const recorder = new WritingProcessRecorder({ now: this.now });
    this.recorders.set(questionId, recorder);

    return recorder;
  }

  /**
   * Traces of the given answered questions the student wrote in; questions without activity are left out.
   */
  collect(answeredQuestionIds: number[]): TWritingTraceInput[] {
    const finishedAt = this.now();

    return answeredQuestionIds.flatMap((questionId) => {
      const recording = this.recorders.get(questionId)?.finish(finishedAt);

      return recording ? [{ questionId, ...recording }] : [];
    });
  }

  reset() {
    this.recorders.clear();
  }
}
