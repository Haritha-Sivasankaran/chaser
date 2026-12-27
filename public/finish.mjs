// The end of a task. The auto drives through a ribbon, the stamp misses, is embarrassed and tries again, the task
// tries to slip away, and the cow eats its garland. None of it can be pressed, so the buttons always work, and a tap ends it.
import { COW, chew, eye } from './jokes.mjs';
import { still } from './scene.mjs';

const K = '#2a1458';
const part = (className, html = '') => Object.assign(document.createElement('div'), { className, innerHTML: html });
const beads = (points) => points.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="7" fill="${i % 2 ? '#ff8a00' : '#ffc21a'}" stroke="${K}" stroke-width="3"/>`).join('');
const GARLAND = `<g class="garland">${beads([[74, 46], [66, 58], [64, 71], [70, 83], [82, 88], [93, 80], [98, 67]])}</g>`;

let end = () => {};
export function finale(stamp, home, street) {
  end();
  if (still() || !home) return;
  const show = part('finale'), clocks = [], moves = [], extras = [show];
  const at = (ms, run) => clocks.push(setTimeout(run, ms));
  const move = (node, frames, options) => { const one = node.animate(frames, { fill: 'both', ...options }); moves.push(one); return one; };
  const reveal = () => document.body.classList.remove('finishing');
  show.setAttribute('aria-hidden', 'true');
  document.body.append(show);
  document.body.classList.add('finishing');
  end = () => {
    clocks.forEach(clearTimeout);
    cancelAnimationFrame(frame);
    moves.forEach((one) => one.cancel());
    extras.forEach((node) => node.remove());
    removeEventListener('pointerdown', end);
    removeEventListener('hashchange', end);
    reveal();
    end = () => {};
  };
  addEventListener('pointerdown', end);
  addEventListener('hashchange', end);

  /* the ribbon stretches like elastic, and then it does not */
  const caught = street.querySelector('.caught'), rider = caught.querySelector('.rider');
  const line = caught.offsetLeft + caught.offsetWidth - 74, tall = caught.offsetHeight * .8;
  const ribbon = part('ribbon', `<svg width="10" height="${tall}" viewBox="0 0 10 ${tall}"><path fill="none" stroke="${K}" stroke-width="13" stroke-linecap="round"/><path fill="none" stroke="#dd1f67" stroke-width="8" stroke-linecap="round"/></svg>`);
  ribbon.style.left = `${line}px`;
  street.append(ribbon);
  extras.push(ribbon);
  const bend = (x) => ribbon.querySelectorAll('path').forEach((path) => path.setAttribute('d', `M5 4 Q${5 + x * 2} ${tall * .55} 5 ${tall - 4}`));
  bend(0);
  const away = -(caught.offsetLeft + caught.offsetWidth + 40);
  move(caught, [{ transform: `translateX(${away}px)`, easing: 'cubic-bezier(.3, .3, .8, .9)' }, { transform: 'translateX(-74px)', offset: .42, easing: 'cubic-bezier(0, .7, .3, 1)' }, { transform: 'translateX(-8px) rotate(-3deg)', offset: .74 }, { transform: 'translateX(-14px) rotate(-3deg)', offset: .8, easing: 'cubic-bezier(.2, .8, .3, 1)' }, { transform: 'translateX(26px) rotate(4deg)', offset: .9 }, { transform: 'none' }], { duration: 1400 });
  let frame = 0;
  const started = performance.now();
  const stretch = (now) => {
    const ms = now - started, snap = 1120;
    if (ms < snap) bend(ms < 588 ? 0 : Math.max(0, caught.getBoundingClientRect().right - street.getBoundingClientRect().left - line));
    else {
      const past = ms - snap;
      if (past > 700) return ribbon.remove();
      bend(Math.sin(past / 28) * 34 * Math.exp(-past / 170));
      ribbon.style.opacity = past > 420 ? 1 - (past - 420) / 280 : 1;
    }
    frame = requestAnimationFrame(stretch);
  };
  frame = requestAnimationFrame(stretch);

  /* the stamp: a miss, a pause, and then for real */
  const big = part('slam', stamp + '<svg class="oops" viewBox="0 0 84 84"><g class="see"><circle cx="31" cy="39" r="7.500" fill="#fff"/><circle cx="53" cy="39" r="7.500" fill="#fff"/><g class="balls"><circle cx="31" cy="39" r="3.500"/><circle cx="53" cy="39" r="3.500"/></g></g><path d="M37 55q5-4 10 0" fill="none" stroke-width="3" stroke-linecap="round"/><g fill="#ff8fab" stroke="none"><circle cx="21" cy="49" r="4.500"/><circle cx="63" cy="49" r="4.500"/></g></svg>'.replaceAll('.500', '.5'));
  show.append(big);
  const wide = innerWidth, off = Math.min(wide * .27, 260);
  const balls = big.querySelector('.balls');
  const from = big.getBoundingClientRect();
  move(big, [{ opacity: 0, transform: `translate(${off}px, -20vh) scale(2.4) rotate(26deg)`, easing: 'cubic-bezier(.6, 0, 1, .6)' }, { opacity: 1, transform: `translate(${off}px, 9vh) scale(.72, .6) rotate(17deg)`, offset: .3 }, { opacity: 1, transform: `translate(${off}px, 9vh) scale(.68) rotate(17deg)`, offset: .42 }, { opacity: 1, transform: `translate(${off}px, 9vh) scale(.68) rotate(17deg)` }], { duration: 700, delay: 950 });
  at(1450, () => big.classList.add('embarrassed'));
  at(1780, () => { balls.style.transform = 'translate(3px, -1px)'; });
  at(2000, () => { balls.style.transform = 'translate(-3px, 2px)'; });
  at(2200, () => {
    big.classList.remove('embarrassed');
    move(big, [{ transform: `translate(${off}px, 9vh) scale(.68) rotate(17deg)` }, { transform: `translate(${off * .5}px, -16vh) scale(.9) rotate(-4deg)`, offset: .4 }, { transform: 'translate(0, -24vh) scale(1.5) rotate(-12deg)', offset: .68, easing: 'cubic-bezier(.7, 0, 1, .5)' }, { transform: 'scale(1.06, .86) rotate(-8deg)', offset: .9 }, { transform: 'rotate(-8deg)' }], { duration: 620 });
  });
  at(2760, () => { // it lands, and the whole page feels it
    move(document.getElementById('done'), [{ transform: 'none' }, { transform: 'translateY(13px)' }, { transform: 'translateY(-7px)' }, { transform: 'translateY(4px)' }, { transform: 'none' }], { duration: 300, fill: 'none' });
    const colours = ['#ff8a00', '#ffc21a', '#ff5a36', '#8fdfff', '#ffb3cf'];
    for (let i = 0; i < 36; i++) {
      const petal = part(i % 5 > 2 ? 'petal scrap' : 'petal');
      petal.style.background = colours[i % 5];
      petal.style.left = '50%';
      show.append(petal);
      const angle = i / 36 * Math.PI * 2, out = wide * (.18 + (i * 7) % 10 / 28), side = i % 2 ? 1 : -1;
      const x = Math.cos(angle) * out, y = 40 + Math.sin(angle) * 24;
      move(petal, [{ transform: 'translate(0, 42vh) scale(.3)', opacity: 1 }, { transform: `translate(${x}px, ${y}vh) rotate(${side * 200}deg)`, opacity: 1, offset: .22, easing: 'ease-in' }, { transform: `translate(${x + side * 34}px, ${y + 22}vh) rotate(${side * 360}deg)`, opacity: 1, offset: .55 }, { transform: `translate(${x - side * 20}px, 112vh) rotate(${side * 640}deg)`, opacity: 1 }], { duration: 1700 + (i * 97) % 600 });
    }
  });

  /* the task thinks nobody is looking */
  const note = rider.firstElementChild, side = street.getBoundingClientRect().left;
  const place = { left: side + caught.offsetLeft + rider.offsetLeft, width: rider.offsetWidth }; // where it will be once the auto has stopped
  const slip = -Math.min(place.left - 8, place.width * 1.7);
  at(2900, () => move(rider, [{ transform: 'none' }, { transform: 'translate(-8px, -22px) rotate(-10deg)', offset: .2 }, { transform: `translate(${slip * .4}px, 0) rotate(5deg)`, offset: .45 }, { transform: `translate(${slip * .4}px, 0) rotate(5deg)`, offset: .62 }, { transform: `translate(${slip}px, 0) rotate(-5deg)` }], { duration: 900 }));
  at(3420, () => { // the stamp has noticed
    const to = home.getBoundingClientRect();
    const placed = `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${to.width / from.width})`;
    const spot = rider.getBoundingClientRect(), size = spot.width * 1.05 / from.width;
    const here = `translate(${place.left + slip + place.width / 2 - from.left - from.width / 2}px, ${spot.top + spot.height / 2 - from.top - from.height / 2}px)`;
    move(big, [{ transform: 'rotate(-8deg)' }, { transform: `${here} translateY(-90px) scale(${size * 1.4}) rotate(14deg)`, offset: .42, easing: 'cubic-bezier(.7, 0, 1, .5)' }, { transform: `${here} scale(${size * 1.1}, ${size * .8}) rotate(6deg)`, offset: .56 }, { transform: `${here} scale(${size}) rotate(6deg)`, offset: .68, easing: 'cubic-bezier(.5, 0, .3, 1)' }, { transform: placed }], { duration: 900 });
    reveal();
  });
  at(3930, () => { // crossed out, torn in two and thrown away
    note.insertAdjacentHTML('beforeend', `<path class="cross" d="M62 40L176 132M174 34L66 138" fill="none" stroke="#dd1f67" stroke-width="11" stroke-linecap="round"/>`);
  });
  at(4330, () => {
    const box = rider.getBoundingClientRect();
    [['polygon(0 0, 56% 0, 46% 30%, 55% 55%, 45% 100%, 0 100%)', -1], ['polygon(56% 0, 100% 0, 100% 100%, 45% 100%, 55% 55%, 46% 30%)', 1]].forEach(([shape, way]) => {
      const half = part('half', note.outerHTML);
      half.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;clip-path:${shape}`;
      show.append(half);
      move(half, [{ transform: 'none' }, { transform: `translate(${way * 10}px, -4px) rotate(${way * 8}deg)`, offset: .2, easing: 'cubic-bezier(.2, .6, .5, 1)' }, { transform: `translate(${way * 50}px, -70px) rotate(${way * 120}deg)`, offset: .5, easing: 'ease-in' }, { transform: `translate(${way * 90}px, 170px) rotate(${way * 330}deg)`, opacity: 0 }], { duration: 900 });
    });
    rider.style.visibility = 'hidden';
  });

  /* a garland, for the one who did the least. She thinks it is lunch. */
  at(4300, () => {
    const cow = part('passer cow guest', COW);
    cow.querySelector('svg > g').insertAdjacentHTML('beforeend', GARLAND);
    street.append(cow);
    const start = street.offsetWidth + 20, stop = Math.min(caught.offsetLeft + caught.offsetWidth + 14, street.offsetWidth - cow.offsetWidth * .92);
    extras.push(cow);
    move(cow, [{ transform: `translateX(${start}px)` }, { transform: `translateX(${stop}px)` }], { duration: 1500, easing: 'cubic-bezier(.3, .5, .6, 1)' });
    at(5900, () => { cow.classList.add('stands'); eye(cow, 0, 1); });
    [6350, 6950, 7550].forEach((ms, bite) => at(ms, () => {
      const left = [...cow.querySelectorAll('.garland circle')].filter((bead) => bead.style.opacity !== '0');
      left.slice(0, bite < 2 ? 2 : 3).forEach((bead) => { bead.style.opacity = '0'; });
      chew(cow);
    }));
    at(8300, () => eye(cow, 0, 1)); // what?
  });
  at(6000, () => show.replaceChildren());
}
