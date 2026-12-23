const $ = (id) => document.getElementById(id);
const signed = (n) => (n > 0 ? '+' : '') + n.toLocaleString('en-US');

// Inspect a real, frozen solver sample. Only the comparison changes when
// flipping the sign. It never enters the simulation or the exported stats.
export function inspector(sim, scene, paused, pause) {
  const dialog = $('inspector');
  const toggle = $('flip');
  let resume = false;

  $('inspect').onclick = () => {
    if (!$('stats').hidden) $('metrics').click();
    resume = !paused();
    if (resume) pause();
    const sample = sim.contact();
    const active = sim.w.stat(13);
    $('ledger').textContent =
      active === sim.count
        ? active.toLocaleString() + ' drops accounted for'
        : 'Water count mismatch';
    $('pair').hidden = !sample;
    $('empty').hidden = !!sample;
    $('impactPoint').hidden = !sample;
    if (sample) {
      const [left, top] = scene.locate(sample.point);
      $('impactPoint').style.left = left + 'px';
      $('impactPoint').style.top = top + 'px';
      $('material').textContent = sample.other;
      $('first').textContent = signed(sample.water);
      const compare = (broken) => {
        const second = broken ? sample.normal - sample.drag : sample.reaction;
        const net = sample.water + second;
        $('second').textContent = signed(second);
        $('net').textContent = signed(net);
        $('net').classList.toggle('wrong', net !== 0);
        $('reason').textContent = broken
          ? 'Reversing one sign adds a kick. AnTT rejects this rule at build time.'
          : 'Both sides cancel. Open Rattle’s AnTT proves this for every integer input.';
        toggle.textContent = broken ? 'Restore the rule' : 'Reverse one sign';
        toggle.onclick = () => compare(!broken);
      };
      compare(false);
    }
    dialog.showModal();
  };
  $('close').onclick = () => dialog.close();
  dialog.onclose = () => {
    $('impactPoint').hidden = true;
    if (resume) pause();
  };
}
