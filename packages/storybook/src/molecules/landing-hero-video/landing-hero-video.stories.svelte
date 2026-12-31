<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { LandingHeroVideoPlayer } from '@cio/ui/custom/org-landing-page';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/Landing/LandingHeroVideo',
    component: LandingHeroVideoPlayer,
    parameters: { layout: 'centered', controls: { include: FIELDS } },
    argTypes: {
      size: { control: 'inline-radio', options: ['md', 'lg'] }
    },
    tags: ['autodocs']
  });

  const THUMBNAIL = 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=1280&q=80';

  const YOUTUBE_VIDEO = {
    type: 'youtube',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    thumbnailUrl: THUMBNAIL,
    title: 'Course trailer',
    playLabel: 'Play video'
  };
  const VIMEO_VIDEO = {
    type: 'vimeo',
    url: 'https://vimeo.com/76979871',
    thumbnailUrl: THUMBNAIL,
    title: 'Welcome to the academy',
    playLabel: 'Play video'
  };
  const UPLOAD_VIDEO = {
    type: 'upload',
    url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
    hls: false,
    thumbnailUrl: THUMBNAIL,
    title: 'Uploaded video',
    playLabel: 'Play video'
  };
  const NO_THUMBNAIL_VIDEO = { ...UPLOAD_VIDEO, thumbnailUrl: null, title: null };
</script>

<Story name="YouTube">
  {#snippet template()}
    <div class="w-[40rem]">
      <LandingHeroVideoPlayer video={YOUTUBE_VIDEO} />
    </div>
  {/snippet}
</Story>

<Story name="Vimeo">
  {#snippet template()}
    <div class="w-[40rem]">
      <LandingHeroVideoPlayer video={VIMEO_VIDEO} />
    </div>
  {/snippet}
</Story>

<Story name="Uploaded video">
  {#snippet template()}
    <div class="w-[40rem]">
      <LandingHeroVideoPlayer video={UPLOAD_VIDEO} />
    </div>
  {/snippet}
</Story>

<Story name="No thumbnail">
  {#snippet template()}
    <div class="w-[40rem]">
      <LandingHeroVideoPlayer video={NO_THUMBNAIL_VIDEO} />
    </div>
  {/snippet}
</Story>

<Story name="Small play button (enroll card)">
  {#snippet template()}
    <div class="w-80">
      <LandingHeroVideoPlayer video={YOUTUBE_VIDEO} size="md" />
    </div>
  {/snippet}
</Story>
