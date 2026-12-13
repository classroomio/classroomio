import { describe, expect, it } from 'vitest';

import { sanitizeHtml } from '@cio/ui/tools/sanitize';

describe('server-side sanitizeHtml fallback', () => {
  it('drops slash-separated event handlers', () => {
    const output = sanitizeHtml('<img src="x"/onerror="alert(1)"><img/onerror=alert(2) src=x>');

    expect(output.toLowerCase()).not.toContain('onerror');
  });

  it('drops entity-obfuscated script schemes in href', () => {
    const output = sanitizeHtml(
      '<a href="java&#115;cript:alert(1)">x</a><a href="jav&#x61;script&colon;alert(1)">y</a>'
    );

    expect(output.toLowerCase()).not.toContain('script');
  });

  it('keeps ordinary links and text', () => {
    const output = sanitizeHtml('<p>response = fetch()</p><a href="https://example.com">ok</a>');

    expect(output).toContain('response = fetch()');
    expect(output).toContain('https://example.com');
  });
});
