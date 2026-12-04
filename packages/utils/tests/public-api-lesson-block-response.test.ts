import { describe, expect, it } from 'vitest';
import * as z from 'zod';

import { BLOCK_TYPES } from '../src/validation/block';
import { enrichPublicApiOpenApiSpec } from '../src/openapi/public-api';
import { ZPublicApiLessonBlockResponse } from '../src/validation/public-api/course-lesson-block';

type JsonSchema = {
  type?: string;
  const?: string;
  enum?: string[];
  $ref?: string;
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
};

const SHARED_FIELDS = [
  'contents',
  'createdAt',
  'id',
  'lessonId',
  'placementId',
  'position',
  'required',
  'schemaVersion',
  'updatedAt',
  'usageCount',
  'version',
  'watchThreshold'
];

const toJson = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as unknown as JsonSchema;

const blockSchema = toJson(ZPublicApiLessonBlockResponse);

function enrichedSpec() {
  const spec = enrichPublicApiOpenApiSpec({
    paths: {
      '/public-api/v1/blocks': {
        get: {
          responses: {
            200: { content: { 'application/json': { schema: { type: 'object', properties: { data: blockSchema } } } } }
          }
        }
      }
    }
  }) as unknown as {
    components: { schemas: Record<string, JsonSchema> };
    paths: Record<string, { get: { responses: Record<string, { content: Record<string, { schema: JsonSchema }> }> } }>;
  };

  return spec;
}

function componentName(schema: JsonSchema): string {
  return schema.$ref?.replace('#/components/schemas/', '') ?? '';
}

describe('public API lesson block response', () => {
  it('lists the fields every block carries once, beside its type and data', () => {
    expect(Object.keys(blockSchema.properties ?? {}).sort()).toEqual([...SHARED_FIELDS, 'data', 'type'].sort());
    expect(blockSchema.properties?.type?.enum).toEqual([...BLOCK_TYPES]);
  });

  it('documents one data shape per block type instead of repeating the block fields', () => {
    const spec = enrichedSpec();
    const components = spec.components.schemas;

    expect(Object.keys(components).sort()).toEqual(
      BLOCK_TYPES.map((type) => `LessonBlock${componentNameOf(type)}Data`).sort()
    );

    const responseSchema = spec.paths['/public-api/v1/blocks'].get.responses['200'].content['application/json'].schema;
    const data = responseSchema.properties?.data?.properties?.data;

    expect(data?.oneOf, 'data is a oneOf of named type schemas').toBeDefined();

    expect((data?.oneOf ?? []).map(componentName)).toEqual(
      BLOCK_TYPES.map((type) => `LessonBlock${componentNameOf(type)}Data`)
    );
  });

  it('keeps each data component to the fields of its own type', () => {
    const components = enrichedSpec().components.schemas;

    expect(Object.keys(components.LessonBlockMultipleChoiceData.properties ?? {}).sort()).toEqual([
      'correctOptionId',
      'explanation',
      'imageUrl',
      'options',
      'question'
    ]);
    expect(Object.keys(components.LessonBlockDocumentData.properties ?? {}).sort()).toEqual([
      'assetId',
      'link',
      'name',
      'size',
      'type'
    ]);
    expect(Object.keys(components.LessonBlockVideoData.properties ?? {})).toContain('playbackUrl');
    expect(Object.keys(components.LessonBlockHtmlData.properties ?? {})).toContain('url');
    expect(Object.keys(components.LessonBlockNoteData.properties ?? {})).toEqual(['contents']);
  });
});

function componentNameOf(type: string): string {
  return type
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}
