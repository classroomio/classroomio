import { describe, expect, it } from 'vitest';
import { inlineTextToHtml } from '@cio/ui/custom/site-builder/inline-edit';

describe('inlineTextToHtml', () => {
  it('keeps strong, em and br and escapes everything else', () => {
    expect(inlineTextToHtml('Build <strong>skills</strong> & <script>x</script><br>now')).toBe(
      'Build <strong>skills</strong> &amp; &lt;script&gt;x&lt;/script&gt;<br>now'
    );
  });
});
