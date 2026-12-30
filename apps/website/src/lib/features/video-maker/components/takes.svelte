<div class="vm-takes" role="img" aria-label="Four recordings of the same lesson, three of them thrown away">
  {#each ['Take 1', 'Take 2', 'Take 3', 'Take 4'] as take, index (take)}
    <div class="vm-take" style="--take:{index}">
      <img src="/home/images/winner-trainer.jpg" alt="" loading="lazy" />
      <span class="vm-rec"><i></i>Rec</span>
      <b>{take}</b>
    </div>
  {/each}
</div>
