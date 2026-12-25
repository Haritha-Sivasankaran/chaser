export const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

const base64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(''));

export function encodeReply({ to, subject, message }) {
  if (!/^[a-z0-9.!#$%&'*+/=?^_{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(to) || to.length > 254) {
    throw new Error('Enter one valid recipient email address.');
  }
  if (!subject.trim() || subject.length > 160 || /[\r\n]/.test(subject) || !message.trim() || message.length > 2000) {
    throw new Error('Enter a subject and a message of up to 2,000 characters.');
  }
  const subjectParts = Array.from(subject);
  const encodedSubject = [];
  while (subjectParts.length) {
    encodedSubject.push('=?UTF-8?B?' + base64(subjectParts.splice(0, 12).join('')) + '?=');
  }
  const body = base64(message.replace(/\r\n?|\n/g, '\r\n')).match(/.{1,76}/g).join('\r\n');
  const mime = [
    'To: ' + to,
    'Subject: ' + encodedSubject.join('\r\n '),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
  return base64(mime).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function sendReply(token, draft) {
  const raw = encodeReply(draft);
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
  }).catch(() => {
    throw new Error('Could not confirm the send. Check Gmail Sent before trying again.');
  });
  if (response.status === 401) return null;
  if (response.status >= 500) throw new Error('Could not confirm the send. Check Gmail Sent before trying again.');
  if (!response.ok) throw new Error('Gmail rejected the send. Check the recipient and your Gmail access.');
  const sent = await response.json().catch(() => null);
  if (!sent?.id) throw new Error('Could not confirm the send. Check Gmail Sent before trying again.');
  return sent.id;
}
