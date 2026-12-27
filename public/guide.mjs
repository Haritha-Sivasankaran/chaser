// The first-visit guide: three short tips, each beside the real button it is about.
import { t } from './i18n.mjs';

const $ = (id) => document.getElementById(id);
const TIPS = [[() => t('guideAdd'), '#addTask'], [() => t('guideToday'), '#nav a[href="#today"]'], [() => t('guideYou'), '#nav a[href="#you"]']];
let at = -1;

function place() {
  if (at < 0) return;
  const box = $('guide'), button = document.querySelector(TIPS[at][1]).getBoundingClientRect();
  const middle = button.left + button.width / 2;
  const left = Math.max(12, Math.min(innerWidth - box.offsetWidth - 12, middle - box.offsetWidth / 2));
  const above = button.top > innerHeight / 2; // the menu is at the bottom on a phone
  box.classList.toggle('above', above);
  box.style.left = `${left}px`;
  box.style.top = above ? 'auto' : `${button.bottom + 18}px`;
  box.style.bottom = above ? `${innerHeight - button.top + (at ? 18 : 30)}px` : 'auto';
  box.style.setProperty('--at', `${middle - left}px`);
}

function show(i) {
  document.querySelector('.pointed')?.classList.remove('pointed');
  at = i;
  document.querySelector(TIPS[i][1]).classList.add('pointed');
  $('guideText').textContent = TIPS[i][0]();
  $('guideNext').textContent = t(i < TIPS.length - 1 ? 'guideNext' : 'guideDone');
  $('guideSkip').hidden = i === TIPS.length - 1;
  place();
  $('guideText').focus({ preventScroll: true });
}

export const guiding = () => at >= 0;
export function startGuide() {
  $('guide').showPopover();
  show(0);
}
export function endGuide() {
  if (at < 0) return;
  at = -1;
  document.querySelector('.pointed')?.classList.remove('pointed');
  $('guide').hidePopover();
}

$('guideNext').addEventListener('click', () => (at < TIPS.length - 1 ? show(at + 1) : endGuide()));
$('guideSkip').addEventListener('click', endGuide);
addEventListener('resize', place);
