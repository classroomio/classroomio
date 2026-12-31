import { describe, expect, it } from 'vitest';

import { parseUntrustedXml } from './index.js';

const billionLaughs = () => {
  let xml = '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol">';
  let previous = 'lol';
  for (let level = 1; level <= 9; level++) {
    xml += `<!ENTITY lol${level} "${`&${previous};`.repeat(10)}">`;
    previous = `lol${level}`;
  }

  return `${xml}]><lolz>&${previous};</lolz>`;
};

describe('parseUntrustedXml', () => {
  it('parses plain XML and decodes the built-in entities', () => {
    expect(parseUntrustedXml('<course id="c1"><title>A &amp; B</title></course>', 1024)).toEqual({
      course: { '@_id': 'c1', title: 'A & B' }
    });
  });

  it('refuses an entity-expansion payload', () => {
    expect(() => parseUntrustedXml(billionLaughs(), 1024 * 1024)).toThrow('doctype_rejected');
  });

  it('refuses an external entity', () => {
    const xml = '<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]><r>&x;</r>';
    expect(() => parseUntrustedXml(xml, 1024)).toThrow('doctype_rejected');
  });

  it('refuses a DOCTYPE in any letter case, and an entity declared without one', () => {
    expect(() => parseUntrustedXml('<!doctype r><r/>', 1024)).toThrow('doctype_rejected');
    expect(() => parseUntrustedXml('<r><!ENTITY x "y"></r>', 1024)).toThrow('doctype_rejected');
  });

  it('refuses a document over the size limit and malformed XML', () => {
    expect(() => parseUntrustedXml(`<r>${'a'.repeat(2048)}</r>`, 1024)).toThrow('file_too_large');
    expect(() => parseUntrustedXml('<r><unclosed></r>', 1024)).toThrow('invalid_xml');
  });
});
