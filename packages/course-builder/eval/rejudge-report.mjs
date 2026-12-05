/**
 * The rejudged report after a run of `judge` over `files`: the run's rows and failures replace those files' earlier
 * entries, and every other file's entries from `previous` are kept. A previous report from another judge is dropped.
 */
export function mergedReport(previous, judge, files, rows, failed) {
  const sameJudge = JSON.stringify(previous?.judge) === JSON.stringify(judge);
  const judged = new Set(files);
  const earlier = (entries) => (sameJudge ? (entries ?? []).filter((entry) => !judged.has(entry.file)) : []);
  const byFile = (left, right) => left.file.localeCompare(right.file);

  return {
    judge,
    rows: [...earlier(previous?.rows), ...rows].sort(byFile),
    failed: [...earlier(previous?.failed), ...failed].sort(byFile)
  };
}
