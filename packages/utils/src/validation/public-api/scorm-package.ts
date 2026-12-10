import * as z from 'zod';

import { ZPackageCreate, ZPackageMakeCurrent, ZPackageVersionCreate } from '../activity/package';
import { ZActivityCoursesCreate } from '../activity/course';
import { ZPublicApiPaginationQuery } from './pagination';

export const ZPublicApiScormPackageParam = z.object({
  assetId: z.string().uuid().describe('Package id, from GET /scorm-packages')
});
export type TPublicApiScormPackageParam = z.infer<typeof ZPublicApiScormPackageParam>;

export const ZPublicApiScormPackageVersionParam = ZPublicApiScormPackageParam.extend({
  versionId: z.string().uuid()
});
export type TPublicApiScormPackageVersionParam = z.infer<typeof ZPublicApiScormPackageVersionParam>;

export const ZPublicApiScormPackagesQuery = ZPublicApiPaginationQuery.extend({
  search: z.string().trim().max(200).optional().describe('Matches the package title.')
});
export type TPublicApiScormPackagesQuery = z.infer<typeof ZPublicApiScormPackagesQuery>;

export const ZPublicApiCreateScormPackage = ZPackageCreate.extend({
  fileName: ZPackageCreate.shape.fileName.describe('Original .zip file name; the default title comes from it.'),
  fileSize: ZPackageCreate.shape.fileSize.describe('Size of the ZIP in bytes, checked against the upload limit.'),
  title: ZPackageCreate.shape.title.describe('Library title. Default: the file name without .zip.')
});
export type TPublicApiCreateScormPackage = z.infer<typeof ZPublicApiCreateScormPackage>;

export const ZPublicApiCreateScormPackageVersion = ZPackageVersionCreate.extend({
  fileSize: ZPackageVersionCreate.shape.fileSize.describe('Size of the new ZIP in bytes.'),
  contentSha256: ZPackageVersionCreate.shape.contentSha256.describe(
    'Hex SHA-256 of the ZIP; when it matches the current version nothing is created and unchanged is true.'
  )
});
export type TPublicApiCreateScormPackageVersion = z.infer<typeof ZPublicApiCreateScormPackageVersion>;

export const ZPublicApiMakeScormPackageVersionCurrent = ZPackageMakeCurrent.extend({
  closeOpenAttempts: ZPackageMakeCurrent.shape.closeOpenAttempts.describe(
    'True closes open attempts on older versions so learners restart on this one. Default: false.'
  ),
  activityId: ZPackageMakeCurrent.shape.activityId
    .unwrap()
    .uuid()
    .optional()
    .describe('Limit closing attempts to this activity; it must use the package.')
});
export type TPublicApiMakeScormPackageVersionCurrent = z.infer<typeof ZPublicApiMakeScormPackageVersionCurrent>;

export const ZPublicApiCreateCoursesFromScormPackages = ZActivityCoursesCreate.extend({
  assetIds: ZActivityCoursesCreate.shape.assetIds.describe('Packages with a ready version; one course per package.'),
  titles: ZActivityCoursesCreate.shape.titles.describe('Course title per package id. Default: the package title.')
});
export type TPublicApiCreateCoursesFromScormPackages = z.infer<typeof ZPublicApiCreateCoursesFromScormPackages>;
