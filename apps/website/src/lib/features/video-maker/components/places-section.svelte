<script lang="ts">
  import Download from '@lucide/svelte/icons/download';
  import Play from '@lucide/svelte/icons/play';
  import { CHAT_BOARD, DEFAULT_LOOK, heroBoard, REUSE_BOARD } from '../boards';

  const COURSES = ['Customer onboarding', 'Partner training', 'New to the team'];
</script>

<section class="vm-sec" id="places" aria-labelledby="places-title">
  <div class="k-head" data-rv>
    <div>
      <span class="k-eyebrow">Where it goes</span>
      <h2 class="h2" id="places-title">Make it once. <span class="tone">Share it anywhere.</span></h2>
    </div>
    <p>
      Keep it in your lesson, use it in other courses, or download it and share it with your customers and your team.
    </p>
  </div>

  <div class="vm-places">
    <article class="kg-card" data-rv>
      <div class="vm-ill vm-ill-lesson">
        <img src="/video-maker/screen-student.webp" alt="" loading="lazy" width="1440" height="900" />
      </div>
      <div class="kg-txt">
        <h3>Inside the lesson</h3>
        <p>Add it to the lesson, publish it, and learners watch it there, with captions, speed and full screen.</p>
      </div>
    </article>

    <article class="kg-card" data-rv style="--rv:1">
      <div class="vm-ill vm-ill-file" aria-hidden="true">
        <div class="vm-file">
          <img src={heroBoard(DEFAULT_LOOK).still} alt="" loading="lazy" />
          <p><b>reply-in-a-thread.webm</b><span>With the ClassroomIO watermark</span></p>
          <i><Download size={16} /></i>
        </div>
      </div>
      <div class="kg-txt">
        <h3>Download the file</h3>
        <p>Save the whole video with its voice. It carries the ClassroomIO watermark.</p>
      </div>
    </article>

    <article class="kg-card" data-rv>
      <div class="vm-ill vm-ill-chat" aria-hidden="true">
        <p class="vm-msg">New security video. Watch it before lunch?</p>
        <div class="vm-msg vm-msg-video">
          <img src={CHAT_BOARD.still} alt="" loading="lazy" /><i><Play size={18} /></i>
        </div>
        <p class="vm-msg vm-msg-in">Watched it. I got one of those emails today</p>
      </div>
      <div class="kg-txt">
        <h3>Share it</h3>
        <p>
          Post the file on social media or send it to your customers or your team. Some apps need it as an MP4 first.
        </p>
      </div>
    </article>

    <article class="kg-card" data-rv style="--rv:1">
      <div class="vm-ill vm-ill-reuse" aria-hidden="true">
        <img src={REUSE_BOARD.still} alt="" loading="lazy" />
        <svg viewBox="0 0 300 60" preserveAspectRatio="none"
          ><path d="M150 0 C150 34 50 26 50 60" /><path d="M150 0 V60" /><path d="M150 0 C150 34 250 26 250 60" /></svg
        >
        <ul>
          {#each COURSES as course (course)}<li>{course}</li>{/each}
        </ul>
      </div>
      <div class="kg-txt">
        <h3>Reuse it in other courses</h3>
        <p>
          Add a copy to your media library, then place it in any lesson of any course in your organization. Edit that
          copy, and it changes in every lesson that uses it.
        </p>
      </div>
    </article>
  </div>
</section>
