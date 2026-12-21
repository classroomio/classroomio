import { createHash } from 'node:crypto';

/** Builds the files of a Moodle 2.x+ course backup, so tests can describe one in a few lines. */

export type TMoodleFileSpec = {
  contextId: string;
  component: string;
  fileArea: string;
  itemId?: string;
  path?: string;
  name: string;
  data: Buffer;
  sortorder?: number;
};
export type TMoodleActivitySpec = {
  moduleId: string;
  sectionId: string;
  name: string;
  title: string;
  contextId?: string;
  instanceId?: string;
  /** The inner XML of the `<name>` element in `{name}.xml`. */
  body?: string;
  visible?: boolean;
  availability?: string;
};
export type TMoodleSectionSpec = {
  id: string;
  number: number;
  name?: string;
  summary?: string;
  sequence: string[];
  visible?: boolean;
  /** Moodle 4.5 subsections. */
  component?: string;
  itemId?: string;
};

const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function moodleBackup(spec: {
  siteHash?: string;
  courseId?: string;
  fullname: string;
  summary?: string;
  sections: TMoodleSectionSpec[];
  activities: TMoodleActivitySpec[];
  files?: TMoodleFileSpec[];
  questions?: string;
  users?: boolean;
  type?: string;
}) {
  const entries: Array<{ name: string; data: Buffer }> = [];
  const add = (name: string, xml: string) => entries.push({ name, data: Buffer.from(xml) });
  const courseId = spec.courseId ?? '7';

  add(
    'moodle_backup.xml',
    `<?xml version="1.0" encoding="UTF-8"?><moodle_backup><information><name>backup.mbz</name><moodle_version>2024100700</moodle_version><original_site_identifier_hash>${spec.siteHash ?? 'abc123def4567890abc123def4567890abc12345'}</original_site_identifier_hash><original_course_id>${courseId}</original_course_id><original_course_fullname>${esc(spec.fullname)}</original_course_fullname><details><detail backup_id="b1"><type>${spec.type ?? 'course'}</type><format>moodle2</format></detail></details><contents><activities>${spec.activities
      .map(
        (activity) =>
          `<activity><moduleid>${activity.moduleId}</moduleid><sectionid>${activity.sectionId}</sectionid><modulename>${activity.name}</modulename><title>${esc(activity.title)}</title><directory>activities/${activity.name}_${activity.moduleId}</directory></activity>`
      )
      .join('')}</activities><sections>${spec.sections
      .map(
        (section) =>
          `<section><sectionid>${section.id}</sectionid><title>${esc(section.name ?? '$@NULL@$')}</title><directory>sections/section_${section.id}</directory></section>`
      )
      .join(
        ''
      )}</sections><course><courseid>${courseId}</courseid><title>${esc(spec.fullname)}</title><directory>course</directory></course></contents><settings><setting><level>root</level><name>users</name><value>${spec.users ? 1 : 0}</value></setting></settings></information></moodle_backup>`
  );
  add(
    'course/course.xml',
    `<course id="${courseId}" contextid="900"><shortname>C</shortname><fullname>${esc(spec.fullname)}</fullname><summary>${esc(spec.summary ?? '')}</summary><summaryformat>1</summaryformat></course>`
  );
  for (const section of spec.sections) {
    add(
      `sections/section_${section.id}/section.xml`,
      `<section id="${section.id}"><number>${section.number}</number><name>${esc(section.name ?? '$@NULL@$')}</name><summary>${esc(section.summary ?? '')}</summary><summaryformat>1</summaryformat><sequence>${section.sequence.join(',')}</sequence><visible>${section.visible === false ? 0 : 1}</visible><availabilityjson>$@NULL@$</availabilityjson><component>${section.component ?? '$@NULL@$'}</component><itemid>${section.itemId ?? '$@NULL@$'}</itemid></section>`
    );
  }
  for (const activity of spec.activities) {
    const dir = `activities/${activity.name}_${activity.moduleId}`;
    add(
      `${dir}/module.xml`,
      `<module id="${activity.moduleId}" version="2024100700"><modulename>${activity.name}</modulename><sectionid>${activity.sectionId}</sectionid><visible>${activity.visible === false ? 0 : 1}</visible><availability>${esc(activity.availability ?? '$@NULL@$')}</availability></module>`
    );
    add(
      `${dir}/${activity.name}.xml`,
      `<activity id="${activity.instanceId ?? activity.moduleId}" moduleid="${activity.moduleId}" modulename="${activity.name}" contextid="${activity.contextId ?? `1${activity.moduleId}`}"><${activity.name} id="${activity.instanceId ?? activity.moduleId}"><name>${esc(activity.title)}</name>${activity.body ?? ''}</${activity.name}></activity>`
    );
  }

  const files = (spec.files ?? []).map((file) => ({
    ...file,
    hash: createHash('sha1').update(file.data).digest('hex')
  }));
  add(
    'files.xml',
    `<files>${files
      .map(
        (file, index) =>
          `<file id="${index + 1}"><contenthash>${file.hash}</contenthash><contextid>${file.contextId}</contextid><component>${file.component}</component><filearea>${file.fileArea}</filearea><itemid>${file.itemId ?? '0'}</itemid><filepath>${esc(file.path ?? '/')}</filepath><filename>${esc(file.name)}</filename><sortorder>${file.sortorder ?? 0}</sortorder></file>`
      )
      .join('')}</files>`
  );
  for (const file of files) {
    if (!entries.some((entry) => entry.name === `files/${file.hash.slice(0, 2)}/${file.hash}`)) {
      entries.push({ name: `files/${file.hash.slice(0, 2)}/${file.hash}`, data: file.data });
    }
  }
  add('questions.xml', `<question_categories>${spec.questions ?? ''}</question_categories>`);

  return entries;
}

type TAnswer = { id: string; text: string; fraction: number; format?: number };

const answersXml = (answers: TAnswer[]) =>
  `<answers>${answers
    .map(
      (answer) =>
        `<answer id="${answer.id}"><answertext>${esc(answer.text)}</answertext><answerformat>${answer.format ?? 1}</answerformat><fraction>${answer.fraction.toFixed(7)}</fraction><feedback></feedback></answer>`
    )
    .join('')}</answers>`;

/** The `<question>` element of one Moodle question, with its type's plugin data. */
export function moodleQuestion(spec: {
  id: string;
  qtype: string;
  text: string;
  name?: string;
  answers?: TAnswer[];
  extra?: string;
  hidden?: boolean;
  defaultmark?: number;
}) {
  const plugin =
    spec.answers || spec.extra
      ? `<plugin_qtype_${spec.qtype}_question>${spec.answers ? answersXml(spec.answers) : ''}${spec.extra ?? ''}</plugin_qtype_${spec.qtype}_question>`
      : '';

  return `<question id="${spec.id}"><parent>0</parent><name>${esc(spec.name ?? `Question ${spec.id}`)}</name><questiontext>${esc(spec.text)}</questiontext><questiontextformat>1</questiontextformat><defaultmark>${(spec.defaultmark ?? 1).toFixed(7)}</defaultmark><qtype>${spec.qtype}</qtype><hidden>${spec.hidden ? 1 : 0}</hidden>${plugin}</question>`;
}

/** A Moodle 4.x bank entry with its versions. */
export function moodleEntry(id: string, versions: Array<{ version: number; status?: string; question: string }>) {
  return `<question_bank_entry id="${id}"><question_version>${versions
    .map(
      (version, index) =>
        `<question_versions id="${id}${index}"><version>${version.version}</version><status>${version.status ?? 'ready'}</status><questions>${version.question}</questions></question_versions>`
    )
    .join('')}</question_version></question_bank_entry>`;
}
