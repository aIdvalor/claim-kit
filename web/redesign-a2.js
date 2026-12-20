// A v2 only: moves the "Checked …" chip into the closed "Details and deadlines" disclosure. Moves a node; changes no text and sends nothing.
const chip = document.getElementById('checked-chip'), side = document.querySelector('details.s2-side');
if (chip && side) side.insertBefore(chip, side.querySelector('.src-line'));
// A v2: the sample note stays visible, next to the deadline (moved out of "Why?").
const pill = document.getElementById('example-note'), when = document.getElementById('when-line');
if (pill && when) when.after(pill);
