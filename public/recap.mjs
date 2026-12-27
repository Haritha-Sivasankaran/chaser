// Your week: a short spoken look back, and a picture card to share. The card is drawn here in the browser.
// The names of tasks stay off the card unless the person turns them on, and they are never sent anywhere.
import { known, portrait } from './chasers.mjs';
import { cityName, stampArt } from './journey.mjs';
import { PICTURE } from './scene.mjs';
import { niceDate, t, weekday } from './i18n.mjs';

const $ = (id) => document.getElementById(id);
const [W, H] = [1080, 1350];
const INK = '#2a1458', SUN = '#ffc21a', CREAM = '#fff3d6';
let use = null;
let week = null;
let asked = 0;
let last = null; // { key, say, voice }: opening the panel again does not ask again

// What the page lends to the panel: api, week (the counts), chaser and language.
export function setUpRecap(page) {
  use = page;
  $('recap').addEventListener('toggle', (e) => { if (e.newState === 'closed') { asked++; $('recapVoice').pause(); } });
  $('recapNames').addEventListener('change', draw);
  $('recapHear').addEventListener('click', play);
  $('recapShare').addEventListener('click', share);
}

const play = () => { $('recapVoice').currentTime = 0; $('recapVoice').play().catch(() => {}); }; // the words are on the page too

export async function openRecap() {
  week = use.week();
  $('recapNames').checked = false;
  $('recapNames').closest('label').hidden = !week.finished.length;
  $('recapError').textContent = $('recapSay').textContent = '';
  $('recapReply').hidden = true;
  $('recapFace').innerHTML = portrait(known(use.chaser()));
  $('recap').showPopover();
  $('recapTitle').focus();
  draw();
  const mine = ++asked;
  const facts = { language: use.language(), chaser: use.chaser(), steps: week.steps, days: week.days.filter((d) => d.steps).length, finished: week.stamps.length, city: week.stamps.length ? cityName(week.stamps.at(-1)) : '' };
  const key = JSON.stringify(facts);
  try {
    if (last?.key !== key) {
      $('recapStatus').textContent = t('thinking');
      const reply = await use.api('/api/recap', facts);
      last = { key, ...reply };
    }
    if (mine !== asked) return;
    $('recapSay').textContent = last.say;
    $('recapReply').hidden = false;
    $('recapHear').hidden = !last.voice;
    if (last.voice) { $('recapVoice').src = `data:audio/mpeg;base64,${last.voice}`; play(); }
  } catch (err) {
    if (mine === asked) $('recapError').textContent = err.message;
  } finally {
    if (mine === asked) $('recapStatus').textContent = '';
  }
}

// A drawing from the page as a picture for the canvas. What it borrows from the page has to be put inside it.
async function picture(svg, size) {
  const face = document.getElementById('face').innerHTML, shirt = getComputedStyle(document.documentElement).getPropertyValue('--shirt') || '#ff5a36';
  const whole = svg.replace('<svg', `<svg xmlns="http://www.w3.org/2000/svg" width="${size}"`).replace(/<use href="#face" ([^>]*)\/>/, `<svg $1 viewBox="0 0 120 120">${face}</svg>`).replace('var(--shirt)', shirt);
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(whole)}`;
  await image.decode();
  return image;
}

let drawing = 0;
async function draw() {
  const mine = ++drawing;
  const css = getComputedStyle(document.documentElement);
  const family = css.getPropertyValue('--display');
  const names = $('recapNames').checked ? week.finished : [];
  const words = { title: t('recapCard'), range: `${niceDate(week.days[0].date)} – ${niceDate(week.days.at(-1).date)}`, steps: t('recapSteps'), finished: week.stamps.length ? t('recapFinished', { count: week.stamps.length }) : '' };
  await document.fonts.load(`800 40px ${family}`, Object.values(words).join('') + names.join('') + '0123456789Chaser').catch(() => {});
  const cityArt = css.getPropertyValue('--city-art').match(/url\("(.*)"\)/s)[1];
  const skyline = new Image();
  skyline.src = cityArt;
  const [auto, ...stamps] = await Promise.all([picture(PICTURE, 460), ...week.stamps.slice(-3).map((n) => picture(stampArt(n), 240)), skyline.decode()]);
  if (mine !== drawing) return;

  const canvas = $('recapCanvas'), c = canvas.getContext('2d');
  const box = (x, y, w, h, colour, round = 0) => { c.fillStyle = colour; c.beginPath(); c.roundRect(x, y, w, h, round); c.fill(); };
  // One line of words, made smaller until it fits
  const write = (text, x, y, size, most, colour = INK, align = 'left', least = 24) => {
    do c.font = `800 ${size}px ${family}`; while (c.measureText(text).width > most && (size -= 2) >= least);
    while (c.measureText(text).width > most) text = [...text.replace(/…$/, '')].slice(0, -1).join('') + '…';
    c.fillStyle = colour; c.textAlign = align; c.fillText(text, x, y);
    return c.measureText(text).width;
  };
  box(0, 0, W, H, SUN);
  c.fillStyle = '#ff5a36'; c.beginPath(); c.arc(800, 700, 250, 0, 7); c.fill();
  write(words.title, 72, 140, 104, 936);
  write(words.range, 72, 204, 44, 936);
  const number = write(String(week.steps), 64, 520, 340, 600);
  write(words.steps, 72, 610, 64, 480);
  stamps.slice(0, -1).forEach((stamp, i, all) => c.drawImage(stamp, 1010 - 230 - (all.length - 1 - i) * 180, 250 + (all.length - 1 - i) * 26, 230, 230)); // the last picture is the skyline
  c.drawImage(skyline, 0, 704, 1250, 120);
  box(0, 820, W, 150, INK);
  for (let x = 30; x < W; x += 130) box(x, 912, 70, 12, SUN);
  c.drawImage(auto, 570, 588, 460, 460 * 235 / 330);
  box(0, 970, W, 380, CREAM);
  if (names.length) {
    const shown = names.slice(0, names.length > 3 ? 2 : 3);
    write(words.finished, 72, 1038, 46, 936, '#dd1f67');
    shown.forEach((name, i) => { box(72, 1060 + i * 64, 44, 44, '#17a673', 10); c.strokeStyle = '#fff'; c.lineWidth = 7; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(82, 1083 + i * 64); c.lineTo(91, 1093 + i * 64); c.lineTo(106, 1072 + i * 64); c.stroke(); write(name, 136, 1097 + i * 64, 44, 872, INK, 'left', 36); });
    if (names.length > 3) write(`+${names.length - 2}`, 136, 1097 + 128, 44, 872);
  } else {
    if (words.finished) write(words.finished, 72, 1044, 50, 936, '#dd1f67');
    const top = words.finished ? 1072 : 1030;
    week.days.forEach(({ date, steps }, i) => {
      const x = 72 + i * 137;
      box(x, top, 114, 104, steps ? '#17a673' : '#fff', [57, 57, 12, 12]);
      c.strokeStyle = INK; c.lineWidth = 6; c.stroke();
      if (steps) write(String(steps), x + 57, top + 76, 60, 96, '#fff', 'center');
      write(weekday(new Date(date + 'T00:00'), 'short'), x + 57, top + 146, 34, 130, INK, 'center');
    });
  }
  box(0, 1262, W, 88, INK);
  write('Chaser', 72, 1326, 56, 400, SUN);
  write(location.host, 1008, 1322, 36, 600, CREAM, 'right');
  canvas.setAttribute('aria-label', [words.title, words.range, `${words.steps}: ${week.steps}`, words.finished, ...names].filter(Boolean).join('. '));
}

async function share() {
  await draw();
  const blob = await new Promise((resolve) => $('recapCanvas').toBlob(resolve, 'image/png'));
  const file = new File([blob], 'my-week.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (err) { if (err.name === 'AbortError') return; } // closed without choosing an app
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
