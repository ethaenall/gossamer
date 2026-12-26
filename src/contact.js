import { contactPlot } from './contact-plot.js';
import { step } from './sim.js';

const $ = (id) => document.getElementById(id);
const signed = (n) => (n > 0 ? '+' : '') + n.toLocaleString('en-US');

function showHistory(rows) {
  const plot = contactPlot(rows);
  const slider = $('historyTick');
  $('history').hidden = !plot;
  if (!plot) {
    slider.oninput = null;
    return;
  }
  const { first, last, paths } = plot;
  // Each row accounts for a whole physics step, including the first.
  const hundredths = Math.round((last - first + 1) * 100 * step);
  $('historyTime').textContent = (hundredths / 100).toFixed(2) + ' s';
  $('waterBars').setAttribute('d', paths.Water);
  $('clothBars').setAttribute('d', paths.Cloth);
  $('hairBars').setAttribute('d', paths.Hair);
  slider.min = first;
  slider.max = last;
  slider.value = plot.selected;
  slider.oninput = () => {
    const tick = slider.valueAsNumber;
    const row = rows.find((r) => r.tick === tick);
    let values = row ? 'No contact' : 'No sample';
    if (row && row.water !== null)
      values = 'Water ' + signed(row.water) + ' · ' + row.other + ' ' + signed(row.reaction);
    const reading = 'Tick ' + tick + ' · ' + values;
    $('historyValue').value = reading;
    slider.setAttribute('aria-valuetext', reading);
    $('tickMarker').setAttribute('transform', 'translate(' + plot.x(tick) + ' 0)');
  };
  slider.oninput();
}

// Inspect a real, frozen solver sample. Only the comparison changes when
// flipping the sign. It never enters the simulation or the exported stats.
export function inspector(sim, scene, paused, pause, history) {
  const dialog = $('inspector');
  const toggle = $('flip');
  let resume = false;
  let impact;
  function position() {
    if (!dialog.open || !impact) return;
    const [left, top] = scene.locate(impact);
    // Use the larger free side of the marker. On a phone leave room
    // for the ring and scroll the dialog, including the recording.
    dialog.classList.toggle('aboveImpact', top > innerHeight / 2);
    dialog.classList.toggle('rightOfImpact', left < innerWidth / 2);
    dialog.style.setProperty('--space', Math.max(top, innerHeight - top) + 'px');
    $('impactPoint').style.left = left + 'px';
    $('impactPoint').style.top = top + 'px';
  }

  $('inspect').onclick = () => {
    if (!$('stats').hidden) $('metrics').click();
    resume = !paused();
    if (resume) pause();
    showHistory(history.snapshot());
    const sample = sim.contact();
    impact = sample?.point;
    const active = sim.w.stat(13);
    $('ledger').textContent =
      active === sim.count
        ? active.toLocaleString() + ' drops accounted for'
        : 'Water count mismatch';
    $('pair').hidden = !sample;
    $('empty').hidden = !!sample;
    $('impactPoint').hidden = !sample;
    dialog.classList.toggle('withImpact', !!sample);
    if (sample) {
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
    position();
  };
  $('close').onclick = () => dialog.close();
  dialog.onclose = () => {
    $('impactPoint').hidden = true;
    if (resume) pause();
  };
  return position;
}
