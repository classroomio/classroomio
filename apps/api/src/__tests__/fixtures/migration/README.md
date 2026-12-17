# Migration fixtures

Real exports, kept small. Each entry records who made it, the platform and version, and where it came from.

| File | Made by | Platform and version | Origin | Licence |
| --- | --- | --- | --- | --- |
| `canvas-cc13-course.imscc` | Instructure | Canvas LMS (hosted, December 2018 to April 2019; Canvas has no version number), Common Cartridge 1.3 export | [instructure/common-cartridge-viewer](https://github.com/instructure/common-cartridge-viewer) `public/test-cartridges/course-1`, zipped as is. Instructure edited it for their tests: some files are missing and some resource ids are reused. | MIT |
| `canvas-cc13-all-question-types.imscc` | Instructure | Canvas LMS (hosted, December 2018), Common Cartridge 1.3 export | Same repository, `public/test-cartridges/all-question-types`, zipped as is. One quiz, in both CC QTI and `non_cc_assessments`. | MIT |
