/** What the lesson's Go deeper surfaces share: the page a learner points at and the page open in the reader. */
class KbLessonReadingState {
  activeCitationId = $state<string | null>(null);
  openCitationId = $state<string | null>(null);

  open(citationId: string) {
    this.openCitationId = citationId;
  }

  close() {
    this.openCitationId = null;
  }
}

export const kbLessonReading = new KbLessonReadingState();
