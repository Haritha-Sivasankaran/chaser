// Every word on the page comes from strings/<language>.json, looked up by key. English fills any gap.
export const LANGUAGES = { 'en-IN': 'English', 'hi-IN': 'हिन्दी', 'ta-IN': 'தமிழ்', 'te-IN': 'తెలుగు', 'kn-IN': 'ಕನ್ನಡ',
  'ml-IN': 'മലയാളം', 'mr-IN': 'मराठी', 'bn-IN': 'বাংলা', 'gu-IN': 'ગુજરાતી', 'pa-IN': 'ਪੰਜਾਬੀ' }; // all left to right

let english = {};
let strings = {};
let locale = 'en-IN';

export const firstLanguage = (wanted) =>
  wanted.map((tag) => Object.keys(LANGUAGES).find((l) => l.slice(0, 2) === tag.slice(0, 2).toLowerCase() && !/^[a-z]{3}/i.test(tag))).find(Boolean) || 'en-IN';

const file = async (language) => {
  const res = await fetch(`/strings/${language.slice(0, 2)}.json`);
  if (!res.ok) throw new Error(`No strings for ${language}`);
  return res.json();
};

let latest = '';
// Returns false if another language was picked while this one was loading.
export async function loadLanguage(language) {
  latest = language;
  if (!english.errWrong) english = await file('en-IN').catch(() => ({}));
  const loaded = language === 'en-IN' ? {} : await file(language).catch(() => ({}));
  if (latest !== language) return false;
  strings = loaded;
  locale = `${language}-u-nu-latn`; // the same digits everywhere, as on bills and phones
  return true;
}

export function t(key, values = {}) {
  return (strings[key] || english[key] || key).replace(/\{(\w+)\}/g, (gap, name) => {
    const value = values[name];
    return value === undefined ? gap : typeof value === 'number' ? new Intl.NumberFormat(locale).format(value) : value;
  });
}

export const niceDate = (date) => new Date(date + 'T00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' });

// Errors from the server and Gmail arrive as the English text in en.json, so they can be shown in any language.
// Anything else is a technical message: useful in English, a plain apology in the other languages.
export function explain(message) {
  const key = Object.keys(english).find((k) => english[k] === message);
  return key ? t(key) : locale.startsWith('en') ? message : t('errWrong');
}

// Fills elements marked data-t, and attributes marked data-t-label, data-t-hint and data-t-alt.
export function fillPage(root) {
  for (const [name, attribute] of [['t'], ['tLabel', 'aria-label'], ['tHint', 'placeholder'], ['tAlt', 'alt']]) {
    const selector = `[data-${name.replace(/[A-Z]/, (c) => '-' + c.toLowerCase())}]`;
    root.querySelectorAll(selector).forEach((node) => {
      if (attribute) node.setAttribute(attribute, t(node.dataset[name])); else node.textContent = t(node.dataset[name]);
    });
  }
}
