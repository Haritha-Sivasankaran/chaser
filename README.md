# Chaser

**Year-End Hackathon · Stop Procrastinating**

Chaser turns paperwork you’ve been putting off into one small action you can take right now. Upload a photo or PDF of a bill, notice, or letter. Chaser finds the deadline, builds a checklist, and checks in by voice in your language. When the paperwork needs a reply, Chaser drafts an email you can review and send through Gmail.

I built it because I can spend 20 minutes avoiding a two-minute email. Future Me has had enough.

<img src="docs/chaser-main-screen.png" alt="Chaser screen sketch showing a school RSVP deadline, a voice check-in, a checklist, and an email reply ready for review" width="420">

## Try it with a school notice

1. After [starting Chaser](#run-locally), upload a clear photo or PDF of a notice that asks for an RSVP. Choose the document language and your preferred check-in language. Chaser accepts PDF, JPEG, and PNG files up to 3 MB.
2. Check the extracted deadline and start the voice check-in. Try saying **I’m stuck** to get a smaller next action, **Later** to defer the task, or **Done** to check off the current step. You can also type or use the buttons.
3. Open **Review email reply** and check the recipient, subject, and message. With [Gmail configured](#optional-gmail-sending), select **Send reply** and confirm, or choose **Approve by voice** and say **Send it** in English. Chaser checks off the email step after Gmail returns a message ID.

For a test notice, make a simple PDF that says “Please confirm by January 6, 2027 whether you can attend the school meeting on January 8.” If you test sending, put an address you control on the notice.

## How Chaser uses Sarvam

| Sarvam product | Role in the workflow |
| --- | --- |
| **Document AI** | Reads the uploaded photo or PDF and extracts the notice text. [Upload handler](api/explain.js) |
| **Sarvam 105B** | Turns the notice into a deadline, summary, checklist, and draft reply. It also interprets check-in answers and suggests the next action. [Task planning](api/explain.js) · [Check-in logic](api/checkin.js) |
| **Saaras** | Transcribes spoken check-in answers and the voice approval phrase. [Speech helper](lib/sarvam.js) |
| **Bulbul** | Reads out the check-in and previews the drafted reply aloud. [Check-in audio](api/checkin.js) · [Reply audio](api/reply-voice.js) |

Check-in languages include English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati, and Punjabi.

## Run locally

You’ll need **Node.js 22 or later** and a **Sarvam API key**.

```bash
git clone --branch chaser-gmail-replies https://github.com/Haritha-Sivasankaran/chaser.git
cd chaser
```

Copy [`.env.example`](.env.example) to `.env` and fill in `SARVAM_API_KEY`. Leave `GMAIL_CLIENT_ID` blank to try uploads and check-ins on their own.

```bash
npm start
```

Open [http://localhost:3000](http://localhost:3000). To run the automated checks with mocked Sarvam and Gmail responses, use `npm test`. The tests run without API keys.

### Optional Gmail sending

1. Enable the Gmail API in your Google Cloud project and configure the OAuth consent screen. If the app is in **Testing**, add the sending account as a test user.
2. Create a **Web application** OAuth client. Add `http://localhost:3000` under **Authorized JavaScript origins**. For a hosted demo, add its HTTPS origin too. [Google OAuth setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)
3. Set `GMAIL_CLIENT_ID` to the OAuth client ID in `.env` and restart Chaser. In the app, open a draft and select **Connect Gmail**.

## Deploy on Vercel

Import the GitHub repo, select the **Other** framework preset, and use the `chaser-gmail-replies` branch for the deployment that includes email replies. Set `SARVAM_API_KEY` for that deployment environment. Add `GMAIL_CLIENT_ID` if you want to enable Gmail sending. [Vercel deployment guide](https://vercel.com/docs/git)

## Data handling

Chaser saves tasks in your browser. Sarvam processes uploaded documents, voice recordings, and the text used to generate or speak replies. Chaser requests Gmail’s send-only permission, keeps the access token in page memory, and sends approved emails directly from the browser to Gmail.
