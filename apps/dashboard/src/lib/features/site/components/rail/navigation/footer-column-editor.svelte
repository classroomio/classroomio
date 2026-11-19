<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { InputField } from '@cio/ui/custom/input-field';
  import type { TSiteFooter } from '@cio/utils/validation/site';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import FooterLinkList from './footer-link-list.svelte';
  import LabeledLinkEditor from './labeled-link-editor.svelte';
  import { createEmptyLink, FOOTER_LINKS_MAX, type TLabeledLink } from './navigation-utils';

  type FooterColumn = TSiteFooter['columns'][number];

  interface Props {
    column: FooterColumn;
    path: string;
    onchange: (column: FooterColumn) => void;
  }

  let { column, path, onchange }: Props = $props();

  const errorFor = getChromeIssuesContext();
</script>

<InputField
  label={$t('site.navigation.footer.column_heading')}
  value={column.heading}
  errorMessage={errorFor(`${path}.heading`)}
  maxLength={120}
  onInput={(event) => onchange({ ...column, heading: event.currentTarget.value })}
/>

<FooterLinkList
  links={column.links}
  path={`${path}.links`}
  max={FOOTER_LINKS_MAX}
  listType={`footer-links-${column.id}`}
  heading={$t('site.navigation.footer.column_links')}
  addText={$t('site.navigation.footer.add_link')}
  onchange={(links) => onchange({ ...column, links })}
/>

<LabeledLinkEditor
  path={`${path}.cta`}
  labelText={$t('site.navigation.footer.column_cta_label')}
  linkText={$t('site.navigation.footer.column_cta_link')}
  toggleText={$t('site.navigation.footer.column_cta_toggle')}
  value={column.cta}
  createValue={(): TLabeledLink => ({
    label: $t('site.navigation.footer.column_cta_default'),
    link: createEmptyLink()
  })}
  onchange={(cta) => onchange({ ...column, cta })}
/>
