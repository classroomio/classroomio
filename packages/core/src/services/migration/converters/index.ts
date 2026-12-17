import { findManifestEntry } from '@cio/activity-packages';
import type { TMigrationConvertedPackage } from '@cio/utils/validation/migration';

import { convertCommonCartridge, isCommonCartridgeManifest } from './common-cartridge';
import { MigrationConversionError, child, findExportFile, readExportXml, text, type TExportFiles } from './shared';

export { MigrationConversionError, type TExportFiles } from './shared';

function isMoodleBackup(paths: string[]) {
  return paths.some((path) => /^([^/]+\/)?(moodle_backup|moodle)\.xml$/i.test(path));
}

/**
 * Converts the files of an uploaded export into a migration package, choosing the converter from what the export
 * contains, never from the file name. Throws a MigrationConversionError saying why when it cannot be converted.
 */
export async function convertMigrationExport(files: TExportFiles): Promise<TMigrationConvertedPackage> {
  const lookup = findManifestEntry(files.paths);
  if (!lookup.found) {
    if (isMoodleBackup(files.paths)) {
      throw new MigrationConversionError('UNSUPPORTED_FORMAT', 'Moodle backups cannot be imported yet');
    }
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
