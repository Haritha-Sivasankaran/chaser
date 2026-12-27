// The phone line for a call with a Sarvam Voice Agent: sound and messages both ways over one WebSocket.
// It speaks the same messages as Sarvam's own browser SDK (@sarvam/voice-agents-sdk 0.0.42), which needs a build step
// and writes the call's address in the console. Nothing here is saved.
const RATE = 16000;
const toText = (bytes) => { let out = ''; for (const b of bytes) out += String.fromCharCode(b); return btoa(out); };
const QUIET = toText(new Uint8Array(960)); // 30 ms of silence, sent while muted so the other side knows the line is open

// Base64 16-bit sound to numbers from -1 to 1. Some pieces may carry a WAV header.
export function toWave(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  let from = 0;
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF') {
    const view = new DataView(bytes.buffer);
    for (from = 12; from + 8 < bytes.length && String.fromCharCode(...bytes.slice(from, from + 4)) !== 'data';) from += 8 + view.getUint32(from + 4, true) + view.getUint32(from + 4, true) % 2;
    from += 8;
  }
  const view = new DataView(bytes.buffer, Math.min(from, bytes.length));
  return Float32Array.from({ length: view.byteLength >> 1 }, (_, i) => view.getInt16(i * 2, true) / 32768);
}

// air: an AudioContext that is already allowed to play. onLine({ who, words }), onOpen(), onEnd('done' | 'lost').
export async function dial({ url, hello, stream, air, onOpen, onLine, onEnd }) {
  await air.audioWorklet.addModule('/mic.mjs');
  const mic = air.createMediaStreamSource(stream), ear = new AudioWorkletNode(air, 'mic'), silent = new GainNode(air, { gain: 0 });
  const voice = new GainNode(air), meter = new AnalyserNode(air, { fftSize: 512 });
  mic.connect(ear).connect(silent).connect(air.destination); // joined up only so that the browser keeps it running
  voice.connect(meter).connect(air.destination);

  const line = new WebSocket(url);
  const send = (type, more = {}) => { if (line.readyState === 1) line.send(JSON.stringify({ type: `client.${type}`, origin: 'client', timestamp: Date.now() / 1000, ...more })); };
  let muted = false, open = false, over = false, playUntil = 0;
  const playing = new Set();
  const hush = () => { playing.forEach((piece) => piece.stop()); playing.clear(); playUntil = 0; };
  const left = () => Math.max(0, playUntil - air.currentTime);

  function finish(how) {
    if (over) return;
    over = true;
    clearTimeout(noAnswer);
    hush();
    ear.port.onmessage = null;
    for (const part of [mic, ear, silent, voice, meter]) part.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    line.close();
    onEnd(how);
  }
  const ending = (how) => setTimeout(() => finish(how), left() * 1000 + 150); // the goodbye is heard to the end
  const noAnswer = setTimeout(() => finish('lost'), 12000);

  ear.port.onmessage = ({ data }) => send('media.audio_chunk', { audio_base64: muted ? QUIET : toText(new Uint8Array(data)), format: 'audio/wav', sample_rate: RATE });
  line.onopen = () => send('action.interaction_start', hello);
  line.onerror = () => finish('lost');
  line.onclose = () => ending(open ? 'done' : 'lost');
  line.onmessage = ({ data }) => {
    let news;
    try { news = JSON.parse(data); } catch { return; }
    const kind = String(news.type).replace('server.', '');
    // "interaction_connected" did not come in a real call, so the first sound or words count as an answer too
    if (!open && !over && /connected$|^media\.|transcription$/.test(kind)) { open = true; clearTimeout(noAnswer); onOpen(); }
    if (kind === 'system.ping') send('system.pong', { event_id: news.event_id });
    else if (kind === 'action.interaction_end') ending('done');
    else if (kind === 'event.user_interrupt') hush();
    else if (kind === 'event.transcription' && typeof news.content === 'string' && news.content.trim()) onLine({ who: news.role === 'bot' ? 'bot' : 'user', words: news.content.trim() });
    else if (kind === 'media.audio_chunk' && news.audio_base64 && !over) {
      const wave = toWave(news.audio_base64);
      if (!wave.length) return;
      const sound = air.createBuffer(1, wave.length, RATE); // the message says 8,000, but what comes is the 16,000 that was asked for
      sound.copyToChannel(wave, 0);
      const piece = new AudioBufferSourceNode(air, { buffer: sound });
      piece.connect(voice);
      piece.onended = () => playing.delete(piece);
      playing.add(piece);
      playUntil = Math.max(playUntil, air.currentTime + .03);
      piece.start(playUntil);
      playUntil += sound.duration;
    }
  };
  const wave = new Float32Array(512);
  return {
    hang: () => { send('action.interaction_end'); finish('done'); },
    mute: (on) => { muted = on; stream.getTracks().forEach((track) => { track.enabled = !on; }); },
    // How loud the voice is just now, from 0 to 1, for the mouth.
    level: () => { if (!playing.size) return 0; meter.getFloatTimeDomainData(wave); return Math.min(1, Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length) * 6); },
  };
}
