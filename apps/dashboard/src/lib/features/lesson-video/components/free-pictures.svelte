<script lang="ts">
  import SearchIcon from '@lucide/svelte/icons/search';
  import { Button } from '@cio/ui/base/button';
  import { Input } from '@cio/ui/base/input';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Spinner } from '@cio/ui/base/spinner';
  import { t } from '$lib/utils/functions/translations';
  import type {
    LessonVideoFoundPicture,
    LessonVideoPictureRequest,
    LessonVideoPictureSearchFailure
  } from '../utils/types';

  interface Props {
    request: LessonVideoPictureRequest;
    /** Called with the request once the video shows the chosen picture. */
    onDone: (request: LessonVideoPictureRequest) => void;
  }

  let { request, onDone }: Props = $props();

  const KEY = 'lesson_video.free_pictures';
  const PLACEHOLDER_COUNT = 8;
  const MIN_SEARCH_LENGTH = 2;
  const gridClass = 'grid grid-cols-2 gap-3 p-1 sm:grid-cols-4';

  let query = $state(request.picture.words);
  let searchedWords = $state('');
  let isSearching = $state(false);
  let pictures = $state.raw<LessonVideoFoundPicture[]>([]);
  let failure = $state<LessonVideoPictureSearchFailure>('');
  let savingId = $state('');
  let refusal = $state('');
  let latestSearch = 0;

  const canSearch = $derived(query.trim().length >= MIN_SEARCH_LENGTH);

  async function search() {
    if (!canSearch || savingId) return;

    const searchNumber = ++latestSearch;
    searchedWords = query.trim();
    isSearching = true;
    refusal = '';

    try {
      const found = await request.searchPictures(searchedWords);
      if (searchNumber !== latestSearch) return;

      pictures = found.pictures;
      failure = found.failure;
    } catch (error) {
      console.error('lesson-video: the picture search failed', error);
      if (searchNumber === latestSearch) failure = 'offline';
    } finally {
      if (searchNumber === latestSearch) isSearching = false;
    }
  }

  async function choose(picture: LessonVideoFoundPicture) {
    if (savingId) return;

    const askedBy = request;
    savingId = picture.id;
    refusal = '';

    try {
      refusal = await askedBy.onPickFound(picture.id);
      if (!refusal) onDone(askedBy);
    } catch (error) {
      console.error('lesson-video: the picture could not be replaced', error);
      refusal = $t('lesson_video.state.unavailable');
    } finally {
      savingId = '';
    }
  }

  void search();
</script>

<div class="min-w-0 space-y-3 pt-1">
  {#if refusal}
    <p class="ui:text-destructive truncate text-sm" title={refusal} role="alert">{refusal}</p>
  {:else}
    <p class="ui:text-muted-foreground truncate text-sm">
      {$t(`${KEY}.replaces`, { name: request.picture.name, scene: request.picture.scene })}
    </p>
  {/if}

  <form
    class="flex gap-2"
    onsubmit={(event) => {
      event.preventDefault();
      void search();
    }}
  >
    <Input
      bind:value={query}
      class="min-w-0 flex-1"
      placeholder={$t(`${KEY}.placeholder`)}
      aria-label={$t(`${KEY}.placeholder`)}
      maxlength={100}
    />
    <Button
      type="submit"
      variant="outline"
      aria-label={$t(`${KEY}.search`)}
      loading={isSearching}
      disabled={!canSearch || !!savingId}
    >
      <SearchIcon size={16} />
    </Button>
  </form>

  <div
    class="h-[clamp(8rem,calc(100dvh-17rem),25.5rem)] overflow-x-hidden overflow-y-auto"
    aria-busy={isSearching || !!savingId}
  >
    {#if isSearching}
      <div class={gridClass} data-testid="free-pictures-loading">
        {#each { length: PLACEHOLDER_COUNT } as _, index (index)}
          <div>
            <Skeleton class="aspect-[3/2] w-full" />
            <Skeleton class="mt-1 h-3 w-4/5" />
            <Skeleton class="mt-1 h-3 w-1/2" />
          </div>
        {/each}
      </div>
    {:else if failure}
      <div class="flex h-full flex-col items-center justify-center gap-3 text-center" role="alert">
        <p class="text-sm">{$t(`${KEY}.failure.${failure}`)}</p>
        <Button variant="outline" size="sm" onclick={() => void search()}>{$t('lesson_video.action.retry')}</Button>
      </div>
    {:else if pictures.length > 0}
      <div class={gridClass}>
        {#each pictures as picture (picture.id)}
          <button
            type="button"
            class="group ui:focus-visible:ring-ring min-w-0 cursor-pointer rounded-md text-left outline-none focus-visible:ring-2 disabled:cursor-default"
            title={picture.title}
            disabled={!!savingId}
            onclick={() => void choose(picture)}
          >
            <div class="ui:bg-muted relative aspect-[3/2] overflow-hidden rounded-md border">
              <img
                src={picture.thumbnailUrl}
                alt=""
                loading="lazy"
                class="h-full w-full object-contain transition-opacity group-hover:opacity-80"
                class:opacity-40={!!savingId}
              />
              {#if savingId === picture.id}
                <span class="absolute inset-0 flex items-center justify-center">
                  <span class="ui:bg-background rounded-full p-2 shadow-sm"><Spinner /></span>
                </span>
              {/if}
            </div>
            <p class="mt-1 truncate text-xs">{picture.title}</p>
            <p class="ui:text-muted-foreground line-clamp-2 text-xs break-words" title={picture.credit}>
              {picture.credit}
            </p>
          </button>
        {/each}
      </div>
    {:else if searchedWords}
      <div class="flex h-full flex-col items-center justify-center gap-1 text-center" role="status">
        <p class="text-sm font-medium">{$t(`${KEY}.none`, { words: searchedWords })}</p>
        <p class="ui:text-muted-foreground text-sm">{$t(`${KEY}.none_tip`)}</p>
      </div>
    {/if}
  </div>
</div>
