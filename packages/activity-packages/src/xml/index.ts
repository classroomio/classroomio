import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { PackageError } from '../errors.js';

const untrustedParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseAttributeValue: false,
  parseTagValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: false
});

/**
 * Parses XML from an uploaded archive. A document type declaration is refused outright, so no entity can be
 * declared, expanded or fetched; only the five built-in XML entities are decoded.
 */
export function parseUntrustedXml(xml: string, maxBytes: number): Record<string, unknown> {
  if (new TextEncoder().encode(xml).length > maxBytes) {
    throw new PackageError('file_too_large', { max: maxBytes });
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new PackageError('doctype_rejected');
  }

  try {
    if (XMLValidator.validate(xml) !== true) throw new PackageError('invalid_xml');

    return untrustedParser.parse(xml) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof PackageError) throw error;

    throw new PackageError('invalid_xml');
  }
}
