/** What the lesson's Go deeper surfaces share: the page a learner points at and the page open in the reader. */
class KbLessonReadingState {
  activeCitationId = $state<string | null>(null);
  openCitationId = $state<string | null>(null);
  /** The heading the open page scrolls to: its stable id or readable anchor, or null for the top. */
  openSection = $state<string | null>(null);

  open(citationId: string, section: string | null = null) {
    this.openCitationId = citationId;
    this.openSection = section;
  }

  close() {
    this.openCitationId = null;
    this.openSection = null;
  }
}

export const kbLessonReading = new KbLessonReadingState();
