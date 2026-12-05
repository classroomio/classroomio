import { describe, expect, it } from 'vitest';
import * as z from 'zod';

import { BLOCK_TYPES } from '../src/validation/block';
import { ZPublicApiLessonBlockResponse } from '../src/validation/public-api/course-lesson-block';

type JsonSchema = {
  type?: string;
  const?: string;
  enum?: string[];
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
};

type Variant = {
  title?: string;
  properties?: Record<string, JsonSchema> & { type?: JsonSchema; data?: JsonSchema };
};

const variants = (z.toJSONSchema(ZPublicApiLessonBlockResponse, { io: 'output', unrepresentable: 'any' }).oneOf ??
  []) as Variant[];

function typeOf(variant: Variant): string | undefined {
  const discriminator = variant.properties?.type;

  return discriminator?.enum?.[0] ?? discriminator?.const;
}

function dataOf(type: string): JsonSchema | undefined {
  return variants.find((variant) => typeOf(variant) === type)?.properties?.data;
}

function hasDocumentedFields(schema: JsonSchema | undefined): boolean {
  if (!schema || schema.type !== 'object') return false;

  return Object.keys(schema.properties ?? {}).length > 0 || schema.additionalProperties === false;
}

describe('public API lesson block response', () => {
  it('documents one response variant per block type, each naming its data shape', () => {
    const documentedTypes = variants.map(typeOf).sort();

    expect(documentedTypes).toEqual([...BLOCK_TYPES].sort());

    for (const type of BLOCK_TYPES) {
      expect(hasDocumentedFields(dataOf(type)), `${type} data has no documented fields`).toBe(true);
    }
  });

  it('names each variant after its block type', () => {
    for (const type of BLOCK_TYPES) {
      const variant = variants.find((candidate) => typeOf(candidate) === type);

      expect(variant?.title).toBe(`${type} block`);
    }
  });

  it('documents the fields every block carries', () => {
    const sharedFields = [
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

    for (const variant of variants) {
      expect(
        Object.keys(variant.properties ?? {})
          .filter((field) => field !== 'type' && field !== 'data')
          .sort()
      ).toEqual(sharedFields);
    }
  });

  it('documents the stored data of a multiple choice block', () => {
    const data = dataOf('multiple_choice');

    expect(Object.keys(data?.properties ?? {}).sort()).toEqual(['correctOptionId', 'imageUrl', 'options', 'question']);
  });

  it('documents the stored data of a document block without its storage key', () => {
    const data = dataOf('document');

    expect(Object.keys(data?.properties ?? {}).sort()).toEqual(['assetId', 'link', 'name', 'size', 'type']);
  });

  it('documents the signed fields a read returns but a write does not send', () => {
    expect(Object.keys(dataOf('video')?.properties ?? {})).toContain('playbackUrl');
    expect(Object.keys(dataOf('html')?.properties ?? {})).toContain('url');
  });
});
