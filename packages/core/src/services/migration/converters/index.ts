import { findManifestEntry } from '@cio/activity-packages';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { convertCommonCartridge, isCommonCartridgeManifest } from './common-cartridge';
import { convertMoodleBackup } from './moodle';
import { MigrationConversionError, child, findExportFile, readExportXml, text, type TExportFiles } from './shared';

export { MigrationConversionError, type TExportFiles } from './shared';

/** The backup file of a Moodle 2.x+ backup (`moodle_backup.xml`), at the top or in one folder, top first. */
function moodleBackupPath(paths: string[]) {
  const found = paths.filter((path) => /^([^/]+\/)?moodle_backup\.xml$/i.test(path));

  return found.find((path) => !path.includes('/')) ?? found[0] ?? null;
}

/** Moodle 1.9 kept the whole course in one `moodle.xml`. */
function isMoodle19Backup(paths: string[]) {
  return paths.some((path) => /^([^/]+\/)?moodle\.xml$/i.test(path));
}

/**
 * Converts the files of an uploaded export into a migration package, choosing the converter from what the export
 * contains, never from the file name. Throws a MigrationConversionError saying why when it cannot be converted.
 */
export async function convertMigrationExport(files: TExportFiles): Promise<TMigrationConvertedPackage> {
  const backupPath = moodleBackupPath(files.paths);
  if (backupPath) return convertMoodleBackup(files, backupPath);
  if (isMoodle19Backup(files.paths)) {
    throw new MigrationConversionError(
      'UNSUPPORTED_FORMAT',
      'This is a Moodle 1.9 backup, which cannot be imported; restore it on Moodle 2 or later, back it up again and upload the new file'
    );
  }

  const lookup = findManifestEntry(files.paths);
  if (!lookup.found) {
    throw new MigrationConversionError(
      'UNSUPPORTED_FORMAT',
      'The archive is not a Moodle backup or a Common Cartridge export'
    );
  }

  const root = await readExportXml(files, lookup.path);
  if (!isCommonCartridgeManifest(root)) {
    const schema = text(child(child(root, 'manifest'), 'metadata', 'schema')).toLowerCase();
    if (
      schema.includes('scorm') ||
      files.paths.some((path) => path.toLowerCase().endsWith('.xsd') && path.includes('adlcp'))
    ) {
      throw new MigrationConversionError(
        'UNSUPPORTED_FORMAT',
        'This is a SCORM package; add it to a course as a SCORM activity instead'
      );
    }
    throw new MigrationConversionError(
      'UNSUPPORTED_FORMAT',
      'The archive has a manifest but is not a Common Cartridge export'
    );
  }

  const isCanvas = findExportFile(files.paths, `${lookup.prefix}course_settings/canvas_export.txt`) !== null;

  return convertCommonCartridge(files, lookup.path, {
    sourceSystem: isCanvas ? 'canvas' : 'common_cartridge',
    manifestRoot: root
  });
}
