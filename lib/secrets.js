// Finds an OTP, PIN, password, card or account number in what someone said or wrote, in the ten languages.
// "PIN code" is a postcode, and பின் alone means "after" in Tamil, so neither counts by itself.
const words = [
  'o\\.?t\\.?p', 'pin(?! ?code)', 'cvv', 'passwords?', 'passcode', '(?:card|account|aadhaar) (?:number|no\\b)',
  'ओटीपी', 'पिन(?! ?कोड)', 'सीवीवी', 'पासवर्ड', '(?:कार्ड|अकाउंट|आधार) (?:नंबर|क्रमांक)', 'खाता (?:संख्या|नंबर)', 'खाते (?:क्रमांक|नंबर)',
  'ஓடிபி', 'ஒடிபி', 'பின் ?(?:நம்பர்|எண்)', 'கடவுச்சொல்', 'பாஸ்வேர்டு', '(?:கார்டு|அட்டை|கணக்கு|அக்கவுண்ட்) (?:எண்|நம்பர்)',
  'ఓటీపీ', 'ఓటిపి', 'పిన్(?! ?కోడ్)', 'పాస్‌?వర్డ్', '(?:కార్డ్|కార్డు|ఖాతా|అకౌంట్) (?:నంబర్|సంఖ్య)',
  'ಒಟಿಪಿ', 'ಪಿನ್(?! ?ಕೋಡ್)', 'ಪಾಸ್‌?ವರ್ಡ್', '(?:ಕಾರ್ಡ್|ಖಾತೆ|ಅಕೌಂಟ್) (?:ನಂಬರ್|ಸಂಖ್ಯೆ)',
  'ഒ\\.?ടി\\.?പി', 'പിൻ ?നമ്പ', 'പാസ്‌?വേഡ്', '(?:കാർഡ്|അക്കൗണ്ട്) നമ്പ',
  'ওটিপি', 'পিন(?! ?কোড)', 'পাসওয়ার্ড', '(?:কার্ড|অ্যাকাউন্ট) (?:নম্বর|নাম্বার)',
  'ઓટીપી', 'પિન(?! ?કોડ)', 'પાસવર્ડ', '(?:કાર્ડ|ખાતા|એકાઉન્ટ) નંબર',
  'ਓਟੀਪੀ', 'ਪਿੰ?ਨ(?! ?ਕੋਡ)', 'ਪਾਸਵਰਡ', '(?:ਕਾਰਡ|ਖਾਤਾ|ਅਕਾਊਂਟ) ਨੰਬਰ',
].map((w) => w.normalize('NFC'));
const SECRET = new RegExp(`(?<![\\p{L}\\p{M}])(?:${words.join('|')})`, 'iu');
const SPOKEN = /(?:\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple)\b[\s,-]*){4,}/i;

export const namesSecret = (text) => SECRET.test(text.normalize('NFC'));

// For what the pretend person says. A model told not to ask for an account number asked for "the last four digits of the
// account" instead, so digits, IDs and dates of birth are out too, and accounts and cards unless the caller spoke of them first.
const match = (list) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${list.map((w) => w.normalize('NFC')).join('|')})`, 'iu');
const ASKS = match(['digits?\\b', 'last (?:four|4|six|6)', 'aadhaar', 'pan\\b', 'id\\b', 'i\\.d\\.', 'date of birth', 'verify your', 'verification', 'account details', 'card details', 'registered (?:mobile|phone|number)',
  'अंक', 'आधार', 'आईडी', 'पहचान पत्र', 'जन्म ?तिथि', 'जन्म ?तारीख', 'पंजीकृत', 'नोंदणीकृत', 'सत्यापन',
  'இலக்க', 'ஆதார்', 'ஐடி', 'அடையாள அட்டை', 'பிறந்த ?தேதி', 'பதிவு செய்யப்பட்ட', 'అంకె', 'ఆధార్', 'ఐడి', 'పుట్టిన ?తేదీ', 'రిజిస్టర్డ్',
  'ಅಂಕಿ', 'ಅಂಕೆ', 'ಆಧಾರ್', 'ಐಡಿ', 'ಹುಟ್ಟಿದ ?ದಿನಾಂಕ', 'ಜನ್ಮ ?ದಿನಾಂಕ', 'ನೋಂದಾಯಿತ', 'അക്ക(?!ൗ)', 'ആധാർ', 'ഐഡി', 'ജനന ?തീയതി', 'ജനനത്തീയതി', 'രജിസ്റ്റർ ചെയ്ത',
  'সংখ্যা', 'ডিজিট', 'আধার', 'আইডি', 'জন্ম ?তারিখ', 'নিবন্ধিত', 'આંકડા', 'અંક', 'આધાર', 'આઈડી', 'જન્મ ?તારીખ', 'રજિસ્ટર્ડ',
  'ਅੰਕ', 'ਆਧਾਰ', 'ਆਈਡੀ', 'ਜਨਮ ?ਮਿਤੀ', 'ਜਨਮ ?ਤਾਰੀਖ', 'ਰਜਿਸਟਰਡ', 'डिजिट', 'டிஜிட்', 'డిజిట్', 'ಡಿಜಿಟ್', 'ഡിജിറ്റ്', 'ડિજિટ', 'ਡਿਜਿਟ']);
// The same words typed in English letters
const ROMAN = match(['cvc\\b', 'security code', '(?:customer|client|policy|member) (?:id|number|no\\b)', '(?:khata|khaata|khate|kanakku|khaatha|khate ka) (?:number|no\\b|sankhya|en\\b)', '(?:aakhri|akhri|aakhiri|antim) (?:char|chaar|4|chhe|6)', 'kadaisi (?:naa?l|naa?ngu|4)', 'chivari (?:naa?lugu|4)', 'koneya (?:naa?lku|4)', 'avasana (?:naa?lu|4)', 'shes(?:h)? (?:char|4)', 'shevatche', 'chhella (?:char|4)',
  'an(?:k|kh)\\b', 'ilakka', 'anke', 'akkangal', 'aa?dh?aa?r\\b', 'janm(?:a)? ?(?:tithi|tarikh|dinank)', 'pirandha', 'pirantha', 'puttina', 'huttida', 'janana', 'kadavuchol', 'pasword']);
const MONEY = match(['accounts?\\b', 'cards?\\b', 'अकाउंट', 'खात', 'कार्ड', 'கணக்கு', 'அக்கவுண்ட்', 'கார்டு', 'ఖాతా', 'అకౌంట్', 'కార్డ', 'ಖಾತೆ', 'ಅಕೌಂಟ್', 'ಕಾರ್ಡ್', 'അക്കൗണ്ട', 'കാർഡ',
  'অ্যাকাউন্ট', 'কার্ড', 'ખાત', 'એકાઉન્ટ', 'કાર્ડ', 'ਖਾਤ', 'ਅਕਾਊਂਟ', 'ਕਾਰਡ']);
export const asksSecret = (line, known = '') => namesSecret(line) || ASKS.test(line.normalize('NFC')) || ROMAN.test(line) || (MONEY.test(line.normalize('NFC')) && !MONEY.test(known.normalize('NFC')));

// True when someone starts to give one away. `before` is what they said just before this.
export function givesSecret(text, before = '') {
  const named = namesSecret(text) || namesSecret(before);
  if (SPOKEN.test(text)) return true;
  if (named) return /(?:\p{Nd}[\s,.-]*){3,}/u.test(text);
  const plain = text
    .replace(/\p{Nd}{1,2}[-/. ]\p{Nd}{1,2}[-/. ]\p{Nd}{2,4}/gu, ' ') // a date
    .replace(/\p{Nd}{1,3}(?:,\p{Nd}{2,3})+/gu, ' '); // an amount
  return /(?:\p{Nd}[\s.-]?){6,}/u.test(plain);
}
