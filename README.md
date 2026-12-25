# Chaser

Take a photo of a bill, notice or letter. Chaser turns it into a task with small
steps, then checks in with you by voice, in your language, until it is finished.

1. **Add paperwork:** a photo or PDF becomes a title, a summary, a deadline, two to five small steps and a draft reply.
2. **Check in:** it tells you what is due and asks you to do one step now.
3. **Answer by voice, text or button:** "done" ticks the step, "later" sets a new day, "I'm stuck" gives you a smaller step.

## Sarvam products used

| Product | What it does here | Code |
|---|---|---|
| Document AI | Reads the photo or PDF | `api/explain.js` |
| Sarvam 105B | Plans the steps, understands answers, decides what to say | `lib/sarvam.js` |
| Saaras | Turns spoken answers into text | `lib/sarvam.js` |
| Bulbul | Speaks the check-in | `lib/sarvam.js` |

Languages offered: English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati and Punjabi.

## Deploy

Import the repo into Vercel and set `SARVAM_API_KEY` as an environment variable.
Anyone with the link can then spend your credits, so add a usage limit before sharing it widely.

## Privacy

Documents, recordings and task details are sent to Sarvam for processing. Tasks are saved only in your browser.
