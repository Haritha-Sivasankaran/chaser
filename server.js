// Local development server. On Vercel, public/ and api/ are served without this file.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import explain from './api/explain.js';
import checkin from './api/checkin.js';
import capture from './api/capture.js';
import excuse from './api/excuse.js';
import rehearse from './api/rehearse.js';
import ring from './api/ring.js';
import recap from './api/recap.js';
import help from './api/help.js';
import draft from './api/draft.js';
import replyVoice from './api/reply-voice.js';
import gmailConfig from './api/gmail-config.js';
import nudge from './api/nudge.js';

const port = process.env.PORT || 3000;
const routes = { '/api/explain': explain, '/api/checkin': checkin, '/api/capture': capture, '/api/help': help, '/api/excuse': excuse, '/api/recap': recap, '/api/ring': ring, '/api/rehearse': rehearse, '/api/draft': draft, '/api/gmail-config': gmailConfig, '/api/reply-voice': replyVoice, '/api/nudge': nudge };
const files = { '/': ['index.html', 'text/html'], '/app.css': ['app.css', 'text/css'], '/sw.js': ['sw.js', 'text/javascript'], '/offline.html': ['offline.html', 'text/html'], '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'] };

createServer(async (req, res) => {
  const handler = routes[req.url];
  if (handler) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4.5 * 1024 * 1024) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    try {
      req.body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    } catch {
      return res.writeHead(400).end();
    }
    res.status = (code) => ((res.statusCode = code), res);
    res.json = (value) => res.setHeader('Content-Type', 'application/json').end(JSON.stringify(value));
    return handler(req, res);
  }
  const path = req.url.split('?')[0];
  const [file, type] = files[path] || (/^\/[a-z0-9]+\.mjs$/.test(path) ? [path.slice(1), 'text/javascript'] : /^\/strings\/[a-z]{2}\.json$/.test(path) ? [path.slice(1), 'application/json']
    : /^\/voices\/[a-z]{2}-[a-z]+\.mp3$/.test(path) ? [path.slice(1), 'audio/mpeg']
    : /^\/icons\/[a-z0-9-]+\.png$/.test(path) ? [path.slice(1), 'image/png'] : []);
  if (file) {
    const body = await readFile(new URL(`./public/${file}`, import.meta.url)).catch(() => null);
    if (!body) return res.writeHead(404).end();
    return res.setHeader('Content-Type', type.startsWith('audio') || type.startsWith('image') ? type : `${type}; charset=utf-8`).end(body);
  }
  res.writeHead(404).end();
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
