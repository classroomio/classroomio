<script lang="ts">
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import XIcon from '@lucide/svelte/icons/x';
  import { CourseTagPicker } from '$features/course/components';
  import { tagApi } from '$features/tag/api';
  import { currentOrg } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    tagIds?: string[];
  }

  let { tagIds = $bindable([]) }: Props = $props();

  let isPickerOpen = $state(false);
  let loadedTagsForOrgId = '';

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || organizationId === loadedTagsForOrgId) return;

    loadedTagsForOrgId = organizationId;
    void tagApi.getTagGroups();
  });

  const allTags = $derived(tagApi.tagGroups.flatMap((group) => group.tags));
  const selectedTags = $derived(allTags.filter((tag) => tagIds.includes(tag.id)));
  const hasAnyTags = $derived(allTags.length > 0);

  function toggleTag(tagId: string) {
    tagIds = tagIds.includes(tagId) ? tagIds.filter((id) => id !== tagId) : [...tagIds, tagId];
  }

  function removeTag(tagId: string) {
    tagIds = tagIds.filter((id) => id !== tagId);
  }
</script>

<Field.Set id="topics">
  <Field.Legend>{$t('learningPath.settings.topics.legend')}</Field.Legend>
  <Field.Description>{$t('learningPath.settings.topics.desc')}</Field.Description>
  <Field.Field>
    <div class="flex flex-wrap items-center gap-2">
      {#if !selectedTags.length && !hasAnyTags}
        <p class="ui:text-muted-foreground text-sm">{$t('course.navItem.settings.tags.none_created')}</p>
      {:else if !selectedTags.length}
        <p class="ui:text-muted-foreground text-sm">{$t('course.navItem.settings.tags.empty')}</p>
      {:else}
        {#each selectedTags as tag (tag.id)}
          <Badge variant="outline" class="flex items-center gap-2">
            <span
              class="inline-block h-2.5 w-2.5 rounded-full border"
              style={`background-color: ${tag.color}`}
              aria-hidden="true"
            ></span>
            <span>{tag.name}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              class="h-5 w-5"
              aria-label={$t('learningPath.settings.topics.remove', { name: tag.name })}
              onclick={() => removeTag(tag.id)}
            >
              <XIcon />
            </Button>
          </Badge>
        {/each}
      {/if}

      <CourseTagPicker
        tagGroups={tagApi.tagGroups}
        selectedTagIds={tagIds}
        bind:open={isPickerOpen}
        onTagToggle={toggleTag}
        onTagCreated={toggleTag}
      />
    </div>
  </Field.Field>
</Field.Set>
