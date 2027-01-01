<script lang="ts">
  import * as Alert from '@cio/ui/base/alert';
  import type { MigrationIssue } from '../utils/types';

  interface Props {
    title: string;
    description: string;
    issues: MigrationIssue[];
  }

  let { title, description, issues }: Props = $props();
</script>

{#if issues.length > 0}
  <div class="space-y-2">
    <Alert.Callout variant="warning" {title} {description} />
    <ul class="max-h-64 space-y-2 overflow-auto rounded-md border p-3">
      {#each issues as issue, index (index)}
        <li class="text-sm">
          <span class="font-medium">{issue.label}</span>
          <span class="ui:text-muted-foreground"> — {issue.reason}</span>
        </li>
      {/each}
    </ul>
  </div>
{/if}
