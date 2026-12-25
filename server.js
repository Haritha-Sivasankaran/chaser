// Local development server. On Vercel, public/ and api/ are served without this file.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import explain from './api/explain.js';
import checkin from './api/checkin.js';
import replyVoice from './api/reply-voice.js';
import gmailConfig from './api/gmail-config.js';

const port = process.env.PORT || 3000;
const routes = { '/api/explain': explain, '/api/checkin': checkin, '/api/gmail-config': gmailConfig, '/api/reply-voice': replyVoice };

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
  if (req.url === '/') {
    const page = await readFile(new URL('./public/index.html', import.meta.url));
    return res.setHeader('Content-Type', 'text/html; charset=utf-8').end(page);
  }
  if (req.url === '/gmail.mjs') {
    const module = await readFile(new URL('./public/gmail.mjs', import.meta.url));
    return res.setHeader('Content-Type', 'text/javascript; charset=utf-8').end(module);
  }
  res.writeHead(404).end();
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
