// Shared Sarvam helpers: one function per product.
const BASE = 'https://api.sarvam.ai';

export const LANGUAGES = {
  'en-IN': 'English', 'hi-IN': 'Hindi', 'ta-IN': 'Tamil', 'te-IN': 'Telugu', 'kn-IN': 'Kannada',
  'ml-IN': 'Malayalam', 'mr-IN': 'Marathi', 'bn-IN': 'Bengali', 'gu-IN': 'Gujarati', 'pa-IN': 'Punjabi',
};

export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export const indiaDate = (addDays = 0) =>
  new Date(Date.now() + addDays * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export async function sarvam(path, options = {}) {
  const res = await fetch(BASE + path, {
    ...options,
    headers: { 'api-subscription-key': process.env.SARVAM_API_KEY, ...options.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const why = body.detail || body.message || body.error?.message || res.statusText;
    throw new Error(`Sarvam ${path} returned ${res.status}: ${why}`);
  }
  return body;
}

const postJson = (path, body) =>
  sarvam(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// Sarvam 105B: returns an object with exactly the given properties.
// In strict json_schema mode it returned every field blank in a live test, so the shape goes in the
// prompt and is checked here. An answer that fails `usable` gets one more try as plain text.
export async function decide(name, properties, system, user, usable = () => true) {
  const schema = { type: 'object', properties, required: Object.keys(properties) };
  const shape = `\nReply with only a JSON object that matches this JSON Schema: ${JSON.stringify(schema)}`;
  for (const format of ['json_object', 'text']) {
    const res = await postJson('/v2/chat/completions', {
      model: 'sarvam-105b',
      reasoning_effort: 'low',
      temperature: 0.3,
      max_tokens: 4000,
      response_format: { type: format },
      messages: [{ role: 'system', content: system + shape }, { role: 'user', content: user }],
    });
    const choice = res.choices?.[0];
    try {
      const raw = JSON.parse(choice.message.content.match(/{[^]*}/)[0]); // plain text may wrap it in a code fence
      const answer = {};
      for (const [key, { type }] of Object.entries(properties)) {
        answer[key] = raw[key] ?? (type === 'array' ? [] : '');
        if (Array.isArray(answer[key]) !== (type === 'array')) throw new TypeError(key);
      }
      if (usable(answer)) return answer;
    } catch {} // cut off, empty or the wrong shape: try again
    console.error(`Sarvam 105B gave no usable ${name} (finish_reason: ${choice?.finish_reason}).`);
  }
  throw new Error('Sarvam 105B gave an incomplete answer. Try again.');
}

// Saaras: speech (30 seconds at most) to text.
export async function listen(bytes, type, language) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), `answer.${type.split('/')[1]}`);
  form.append('model', 'saaras:v4');
  form.append('mode', 'transcribe');
  form.append('language_code', language);
  return (await sarvam('/speech-to-text', { method: 'POST', body: form })).transcript;
}

// Bulbul: text to base64 MP3.
export async function speak(text, language) {
  const res = await postJson('/text-to-speech', {
    text: text.slice(0, 2500),
    language_code: language,
    model: 'bulbul:v3',
    speaker: 'priya',
    output_audio_codec: 'mp3',
  });
  return res.audios[0];
}

// Checks shared by every endpoint, and one place that turns failures into a readable message.
export const endpoint = (run) => async (req, res, options) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  if (!process.env.SARVAM_API_KEY) {
    return res.status(500).json({ error: 'SARVAM_API_KEY is not set. Add it to the .env file and restart.' });
  }
  try {
    const { code = 200, ...body } = await run(req.body ?? {}, options);
    res.status(code).json(body);
  } catch (err) {
    console.error(err.message);
    res.status(502).json({ error: err.message });
  }
};
