export default function gmailConfig(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Use GET.' });
  return res.status(200).json({ clientId: process.env.GMAIL_CLIENT_ID || '' });
}
