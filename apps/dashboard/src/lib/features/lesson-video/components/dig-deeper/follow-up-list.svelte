<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import PlayIcon from '@lucide/svelte/icons/play';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Item from '@cio/ui/base/item';
  import { t } from '$lib/utils/functions/translations';
  import type { AddedFollowUp, DigDeeperQuestion } from '../../utils/dig-deeper-types';
  import { formatVideoTime } from '../../utils/dig-deeper-utils';

  interface Props {
    questions: DigDeeperQuestion[];
    added: AddedFollowUp[];
    openingId: string | null;
    onRead: (question: DigDeeperQuestion) => void;
    onPlay: (question: DigDeeperQuestion) => void;
    onPlayAdded: (followUp: AddedFollowUp) => void;
  }

  let { questions, added, openingId, onRead, onPlay, onPlayAdded }: Props = $props();

  const answered = $derived(questions.filter(({ outcome }) => outcome === 'answered'));
</script>

{#if added.length > 0}
  <section class="ui:mt-6">
    <h3 class="ui:font-medium">{$t('lesson_video.dig_deeper.added_title')}</h3>
    <Item.Group class="ui:mt-3 ui:gap-2">
      {#each added as followUp (followUp.id)}
        <Item.Root variant="outline" size="sm" class="ui:cursor-default">
          <Item.Content class="ui:min-w-0">
            <Item.Title class="ui:break-words">{followUp.title}</Item.Title>
            <Item.Description>
              {formatVideoTime(followUp.durationMs)}
              <Badge variant="success" class="ui:ml-2">{$t('lesson_video.dig_deeper.checked')}</Badge>
            </Item.Description>
          </Item.Content>
          <Item.Actions>
            <Button
              variant="outline"
              size="sm"
              loading={openingId === followUp.id}
              aria-label={`${$t('lesson_video.dig_deeper.watch')}: ${followUp.title}`}
              onclick={() => onPlayAdded(followUp)}
            >
              <PlayIcon class="size-4" />
              {$t('lesson_video.dig_deeper.watch')}
            </Button>
          </Item.Actions>
        </Item.Root>
      {/each}
    </Item.Group>
  </section>
{/if}

{#if answered.length > 0}
  <section class="ui:mt-6">
    <h3 class="ui:font-medium">{$t('lesson_video.dig_deeper.own_title')}</h3>
    <p class="ui:text-sm ui:text-muted-foreground">{$t('lesson_video.dig_deeper.own_description')}</p>
    <Item.Group class="ui:mt-3 ui:gap-2">
      {#each answered as question (question.id)}
        <Item.Root variant="outline" size="sm" class="ui:cursor-default">
          <Item.Content class="ui:min-w-0">
            <Item.Title class="ui:break-words">{question.question}</Item.Title>
            <Item.Description>
              {$t('lesson_video.dig_deeper.asked_at', { time: formatVideoTime(question.positionMs) })}
            </Item.Description>
          </Item.Content>
          <Item.Actions>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`${$t('lesson_video.dig_deeper.read')}: ${question.question}`}
              onclick={() => onRead(question)}
            >
              <BookOpenIcon class="size-4" />
              {$t('lesson_video.dig_deeper.read')}
            </Button>
            {#if question.hasVideo}
              <Button
                variant="outline"
                size="sm"
                loading={openingId === question.id}
                aria-label={`${$t('lesson_video.dig_deeper.watch')}: ${question.question}`}
                onclick={() => onPlay(question)}
              >
                <PlayIcon class="size-4" />
                {$t('lesson_video.dig_deeper.watch')}
              </Button>
            {/if}
          </Item.Actions>
        </Item.Root>
      {/each}
    </Item.Group>
  </section>
{/if}
