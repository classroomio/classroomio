<script lang="ts">
  import { recordingSegments } from './recording-segments';

  const LEDGER = [
    { name: 'Ama Mensah', avatar: '/home/images/av-a.jpg', score: 100 },
    { name: 'James Okafor', avatar: '/home/images/av-b.jpg', score: 90 },
    { name: 'Lucia Ferreira', avatar: '/home/images/av-c.jpg', score: 90 },
    { name: 'Sanjay Patel', avatar: '/home/images/av-d.jpg', score: 80 },
    { name: 'Michael Adeyemi', avatar: '/home/images/av-e.jpg', score: 50 },
    { name: 'Kasia Nowak', avatar: '/home/images/av-f.jpg', score: 100 }
  ];

  let { initialSegmentId }: { initialSegmentId?: string } = $props();

  const initialIndex = Math.max(
    0,
    recordingSegments.findIndex((recordingSegment) => recordingSegment.id === initialSegmentId)
  );

  let activeIndex = $state(initialIndex);

  const segment = $derived(recordingSegments[activeIndex]);
  const passRate = $derived(Math.round((segment.passed / segment.learners) * 100));
</script>

<section class="rails df block" aria-label="Proof of attendance, grades and certificates">
  <div class="df-head">
    <div>
      <span class="tag-sm">Attendance, grades and certificates</span>
      <h2 class="h2">Anyone can say they ran the training. <span class="tone">Show who learned it.</span></h2>
    </div>
    <p class="sub">
      Invite everyone who was on the call by email. Each person takes the quiz, gets a grade, and earns a certificate
      when they reach the pass mark you set. When someone asks who completed the training, you send them the report.
    </p>
  </div>

  <div class="df-pills" role="group" aria-label="Who asks for proof">
    {#each recordingSegments as item, index (item.id)}
      <button
        type="button"
        class="pl"
        class:on={index === activeIndex}
        aria-pressed={index === activeIndex}
        onclick={() => (activeIndex = index)}
      >
        {item.label}
      </button>
    {/each}
  </div>

  {#key segment.id}
    <div class="df-panel">
      <div class="df-panel-top">
        <span>Requested by <b>{segment.askedBy}</b></span>
        <span class="df-rate"><b>{segment.passed}</b> of {segment.learners} passed · {passRate}%</span>
      </div>

      <div class="df-cards">
        <article class="df-card">
          <div class="df-vis df-vis-photo">
            <img src={segment.photo} alt="" />
            <span class="df-chip df-chip-dark">{segment.duration}</span>
          </div>
          <span class="df-step">1 · Attendance</span>
          <h3>{segment.recordingTitle}</h3>
          <p>{segment.learners} people from the call invited by email, each with their own record.</p>
        </article>

        <article class="df-card">
          <div class="df-vis df-quiz">
            <div class="df-quiz-top">
              <span>Question 4 of {segment.questionCount}</span>
              <span class="df-chip df-chip-blue">9/10 · Passed</span>
            </div>
            <p class="df-q">{segment.question}</p>
            <ul>
              {#each segment.options as option, index (option)}
                <li class:correct={index === segment.correctOption}>
                  <i>{String.fromCharCode(65 + index)}</i>{option}
                </li>
              {/each}
            </ul>
          </div>
          <span class="df-step">2 · Grade</span>
          <h3>A quiz with a pass mark</h3>
          <p>Graded automatically. Below {segment.passMark}%, they can retake it if you allow more than one attempt.</p>
        </article>

        <article class="df-card">
          <div class="df-vis df-ledger">
            <table>
              <tbody>
                {#each LEDGER as row (row.name)}
                  {@const hasPassed = row.score >= segment.passMark}
                  <tr>
                    <td><img src={row.avatar} alt="" />{row.name}</td>
                    <td>{row.score}%</td>
                    <td
                      ><span class="df-status" class:retake={!hasPassed}>{hasPassed ? 'Certified' : 'Retake'}</span></td
                    >
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <span class="df-step">3 · Certificate</span>
          <h3>The completion report</h3>
          <p>{segment.proof}</p>
        </article>
      </div>
    </div>
  {/key}
</section>

<style>
  .df-head {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    gap: 24px 64px;
    align-items: end;
    margin-bottom: 48px;
  }

  .df-head .sub {
    margin-top: 0;
  }

  .df-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 16px;
  }

  .df-panel {
    padding: 28px;
    border-radius: var(--radius);
    background: linear-gradient(120deg, #eaf0fd 0%, #dfe7f7 45%, #cddcfc 100%);
    animation: df-up 0.6s var(--ease) both;
  }

  .df-panel-top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 20px;
    font-size: 14.5px;
    color: var(--muted);
  }

  .df-panel-top b {
    font-weight: 500;
    color: var(--ink);
  }

  .df-rate b {
    color: var(--blue);
  }

  .df-cards {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
  }

  .df-card {
    padding: 10px 10px 26px;
    border-radius: var(--radius);
    background: #fff;
    box-shadow: 0 20px 40px -28px rgba(5, 66, 204, 0.35);
    animation: df-up 0.6s var(--ease) both;
  }

  .df-card:nth-child(2) {
    animation-delay: 0.06s;
  }

  .df-card:nth-child(3) {
    animation-delay: 0.12s;
  }

  .df-vis {
    position: relative;
    height: 250px;
    border-radius: 10px;
    overflow: hidden;
    background-color: #fbfbfa;
    background-image: radial-gradient(#e4e4e7 0.8px, transparent 1px);
    background-size: 12px 12px;
  }

  .df-vis-photo img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .df-step {
    display: block;
    margin: 22px 18px 0;
    font-size: 12.5px;
    font-weight: 500;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--blue);
  }

  .df-card h3 {
    margin: 8px 18px 0;
    font-size: 20px;
    font-weight: 500;
    letter-spacing: -0.02em;
  }

  .df-card p {
    margin: 6px 18px 0;
    font-size: 14.5px;
    color: var(--muted);
  }

  .df-chip {
    display: inline-flex;
    align-items: center;
    padding: 4px 9px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .df-chip-dark {
    position: absolute;
    left: 12px;
    bottom: 12px;
    background: rgba(14, 15, 19, 0.7);
    color: #fff;
  }

  .df-chip-blue {
    background: var(--blue-t);
    color: var(--blue);
  }

  .df-quiz {
    display: flex;
    flex-direction: column;
    padding: 18px;
  }

  .df-quiz-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    font-size: 12.5px;
    color: var(--muted);
  }

  .df-card .df-q {
    margin: 12px 0;
    font-size: 15px;
    font-weight: 500;
    line-height: 1.35;
    color: var(--ink);
  }

  .df-quiz ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .df-quiz li {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 7px 10px;
    border: 1px solid var(--line-2);
    border-radius: 8px;
    background: #fff;
    font-size: 13px;
  }

  .df-quiz li i {
    display: grid;
    place-items: center;
    flex: none;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    background: var(--panel);
    font-size: 11px;
    font-style: normal;
    font-weight: 500;
  }

  .df-quiz li.correct {
    border-color: var(--blue);
    background: var(--blue-t);
  }

  .df-quiz li.correct i {
    background: var(--blue);
    color: #fff;
  }

  .df-ledger {
    padding: 8px 14px;
  }

  .df-ledger table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }

  .df-ledger td {
    padding: 7.5px 0;
    border-bottom: 1px solid var(--line);
  }

  .df-ledger tr:last-child td {
    border-bottom: 0;
  }

  .df-ledger td:first-child {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 500;
    white-space: nowrap;
  }

  .df-ledger td:nth-child(2) {
    padding-right: 10px;
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }

  .df-ledger td:last-child {
    text-align: right;
  }

  .df-ledger img {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    object-fit: cover;
  }

  .df-status {
    display: inline-block;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--blue-t);
    font-size: 11.5px;
    font-weight: 500;
    color: var(--blue);
  }

  .df-status.retake {
    background: var(--panel);
    color: var(--muted);
  }

  @keyframes df-up {
    from {
      opacity: 0;
      transform: translateY(14px);
    }
  }

  @media (max-width: 960px) {
    .df-head,
    .df-cards {
      grid-template-columns: 1fr;
    }

    .df-panel {
      padding: 16px;
    }

    .df-pills {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .df-pills .pl {
      flex: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .df-panel,
    .df-card {
      animation: none;
    }
  }
</style>
