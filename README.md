# Chaser

Say what you’ve been putting off, from calling the bank to booking a dentist visit. Chaser breaks it into small steps,
then checks in with you by voice, in your language, until it is finished.

**Try it: https://chaser-henna.vercel.app/**

## What it does

1. **Say your tasks:** tell it what you’ve been putting off, in your language, and pick which tasks to keep.
2. **Or add paperwork:** a photo or PDF of a bill, notice or letter becomes a title, a summary, a deadline, two to five small steps and a draft reply.
3. **Check in:** it reminds you what needs doing and asks you to do one step now.
4. **Answer by voice, text or button:** "done" ticks the step, "later" sets a new day, "I'm stuck" gives you a smaller step.
5. **Do part of it for me:** it drafts the message, plans the phone call or lists what to gather, and leaves blanks for anything it doesn't know. You send it yourself.
6. **Stay with me:** a 5, 10 or 25 minute timer keeps one step on screen, then Chaser asks how it went. Time running out never ticks a step.
7. **Quick starts and Pick one for me:** tap an everyday task such as "Pay a bill", or let Chaser choose one of yours and say why.
8. **Small wins:** see how many steps you finished today and over the last seven days.
9. **Your language:** the whole app, not only the voice, works in ten languages. Change it from any main screen.

## Set up Chaser

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22.9 or newer. To check, run `node --version`. There is nothing else to install.

**1. Download Chaser**

```sh
git clone https://github.com/Haritha-Sivasankaran/chaser.git
cd chaser
```

**2. Create the settings file**

Mac or Linux:

```sh
cp .env.example .env
```

Windows:

```bat
copy .env.example .env
```

Open `.env` and put your Sarvam API key after `SARVAM_API_KEY=`. Leave the other line empty.

**3. Start it**

```sh
npm start
```

**4. Open Chaser**

Go to http://localhost:3000 in Chrome, choose **Say your tasks**, and allow the microphone. You can also type.

To stop Chaser, press Ctrl+C in the terminal.

### If something goes wrong

- **"SARVAM_API_KEY is not set":** add the key to `.env`, save it, and start Chaser again.
- **"running scripts is disabled on this system":** Windows PowerShell is blocking npm. Type `npm.cmd start` instead, or use Command Prompt.
- **"address already in use":** another program is using port 3000. Start Chaser on port 4000 and open http://localhost:4000 instead.

  Mac or Linux:

  ```sh
  PORT=4000 npm start
  ```

  Windows PowerShell:

  ```powershell
  $env:PORT = 4000; npm start
  ```

  Windows Command Prompt:

  ```bat
  set "PORT=4000" && npm start
  ```

- **The microphone is blocked:** allow it in the browser's site settings for this page, or type your tasks instead.

`npm test` runs the tests and needs no key.

## Send an email reply

This part is off until you add a Gmail client ID, and it is off on the public link. Without it, you can still copy the reply.

Open **Review email reply** on a task with a draft. Check the recipient, subject and message. Chaser suggests an address when it finds just one distinct address in the document. You can enter or replace the address yourself.

Connect Gmail, then use **Send reply** to review the recipient and confirm. You can also use **Read it aloud** to listen to the message in the document language. For voice approval, select **Approve by voice**, say **“Send it”** in English and stop recording. Chaser marks the email step complete when Gmail returns a message ID.

### Gmail setup

1. Enable the Gmail API in your Google Cloud project and configure the OAuth consent screen. If the OAuth app is in Testing, add the sending account as a test user.
2. Create a **Web application** OAuth client. Add `http://localhost:3000` for local development and your deployment origin for Vercel under **Authorized JavaScript origins**.
3. Set `GMAIL_CLIENT_ID` in your local `.env` file or in Vercel and restart or redeploy Chaser. Use the OAuth client ID. [Google OAuth setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)

## Sarvam products used

| Product | What it does here | Code |
|---|---|---|
| Document AI | Reads the photo or PDF | `api/explain.js` |
| Sarvam 105B | Finds your tasks, plans the steps, understands answers, drafts messages | `lib/sarvam.js` |
| Saaras | Turns spoken tasks and answers into text | `lib/sarvam.js` |
| Bulbul | Speaks the check-in and reads drafts aloud | `lib/sarvam.js` |
| Sarvam Translate | Translated the app's words, once, before release | `scripts/translate.mjs` |

Languages offered: English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati and Punjabi.

The app's own words are in `public/strings`, one file per language. Chaser follows the browser's language on a first visit, and there is a picker in the header.
They were translated once with Sarvam Translate and Sarvam 105B, then corrected, so visitors use no credits for them. No native speaker has checked them yet.
After changing `en.json`, delete the changed keys from the other files and run `node --env-file=.env scripts/translate.mjs hi ta te kn ml mr bn gu pa`.

## Deploy

1. Import the repo into Vercel and set `SARVAM_API_KEY` as an environment variable.
2. In the Vercel project's Firewall, add a rate limit rule for paths starting with `/api/`: 30 requests per IP address every 10 minutes.

Anyone with the link can use your Sarvam credits, so Chaser also stops after 60 documents and 400 voice turns a day on each server instance. It refuses PDFs that list more than 5 pages. Change the daily limits with `DAILY_DOCUMENTS` and `DAILY_TALKS`.

## Privacy

Documents, recordings and task details are sent to Sarvam for processing. The audio preview also sends the reply body to Sarvam. Tasks are saved only in your browser. Chaser requests Gmail’s send-only permission and keeps the short-lived access token in page memory. The confirmed email goes directly from the browser to Gmail.
