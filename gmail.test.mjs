import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeReply, sendReply } from './public/gmail.mjs';

const draft = { to: 'events@example.org', subject: 'விழா RSVP', message: 'நான் வருவேன்.\nநன்றி.' };

test('encodes the reviewed recipient, subject and body as a UTF-8 MIME message', () => {
  const mime = Buffer.from(encodeReply(draft), 'base64url').toString();
  const [headers, body] = mime.split('\r\n\r\n');
  assert.match(headers, /^To: events@example\.org\r\nSubject: /);
  const subject = headers.match(/=\?UTF-8\?B\?([^?]+)\?=/)[1];
  assert.equal(Buffer.from(subject, 'base64').toString(), draft.subject);
  assert.equal(Buffer.from(body, 'base64').toString(), draft.message.replace('\n', '\r\n'));
});

test('rejects additional recipients or injected headers', () => {
  for (const to of ['one@example.org, two@example.org', 'one@example.org\r\nBcc: two@example.org']) {
    assert.throws(() => encodeReply({ ...draft, to }));
  }
  assert.throws(() => encodeReply({ ...draft, subject: 'Hi\nBcc: two@example.org' }));
});

test('sends the reviewed draft once and returns Gmail’s message ID', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'message-1' }));
  assert.equal(await sendReply('mock-token', draft), 'message-1');
  assert.equal(fetch.mock.callCount(), 1);
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  assert.equal(request.headers.Authorization, 'Bearer mock-token');
  assert.equal(JSON.parse(request.body).raw, encodeReply(draft));
});

test('returns no message ID for an expired token and does not retry a failed send', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  assert.equal(await sendReply('expired', draft), null);
  fetch.mock.mockImplementation(async () => { throw new Error('network'); });
  await assert.rejects(sendReply('mock-token', draft), /Check Gmail Sent/);
  assert.equal(fetch.mock.callCount(), 2);
});
