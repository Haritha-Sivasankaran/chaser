# Chaser

**Finish what you keep putting off. Say it, snap it or type it, and Chaser turns it into small steps, then checks in by voice until it is done.**

[![Open the live app](https://img.shields.io/badge/live_app-open-dd1e63)](https://chaser-henna.vercel.app/)
[![Built with Sarvam AI](https://img.shields.io/badge/built_with-Sarvam_AI-2b1457)](https://www.sarvam.ai/)
![Node.js 22.9 or later](https://img.shields.io/badge/Node.js-22.9+-17a673)

**[Watch the demo](https://drive.google.com/file/d/1GOtP2gkhWnRsFIbsrrpPk0CGS5oH3wxO/view?usp=sharing)** (2 minutes) or [download it](docs/chaser-demo.mp4). No sound? [Read the transcript](docs/demo-transcript.md).

[![Play the demo video: Chaser finds a task from what you say](https://chaser-henna.vercel.app/readme/demo-poster.jpg)](https://drive.google.com/file/d/1GOtP2gkhWnRsFIbsrrpPk0CGS5oH3wxO/view?usp=sharing)

![A short tour of Chaser: adding a task, today's step, ticking it off and finishing](https://chaser-henna.vercel.app/readme/chaser.gif)

Chaser is a web app for phones and laptops, in ten languages. It was built for the **Stop Procrastinating** track of the Year-End Hackathon.

**[Why Chaser](#why-chaser)** · **[What it does](#what-it-does)** · **[Try it](#try-it)** · **[Set it up yourself](#set-it-up-yourself)** · **[Sarvam AI](#where-sarvam-ai-is-used)** · **[How it is built](#how-it-is-built)** · **[Privacy](#privacy-and-limits)** · **[Testing](#what-has-been-tested)** · **[What comes next](#what-comes-next)**

## Pictures

<p>
  <img src="https://chaser-henna.vercel.app/readme/chaser-post.png" height="280" alt="Poster: That thing you keep putting off? Chased until it's done. An auto-rickshaw chases a note that says Call the bank.">
  <img src="https://chaser-henna.vercel.app/readme/chaser-post-2.png" height="280" alt="Poster: Stop putting it off. Say it, get small steps, hear it check in. Beside it, a drawing of a phone.">
</p>

These are posters. The phone in the second one is a drawing, so the real app looks a little different.

## Why Chaser

The tasks people put off are usually small: calling the bank, booking a doctor's visit, renewing a document. They wait because starting is hard, not because the work is.

A to-do list only stores the task, and a reminder only repeats its name. Chaser helps with the uncomfortable part: knowing the first move, finding the words and making the call. You can speak to it in your own language instead of typing in English.

## What it does

### Get it out of your head
- **Say it, type it or photograph it.** Speak about everything on your mind and Chaser finds the separate tasks. A photo or PDF of a bill, notice or letter becomes a task with a summary, a deadline and a draft reply.
- **Small steps.** Each task becomes a few plain steps, and the first is meant to take under two minutes. You check everything before it is saved.

### Start
- **One step at a time.** Today shows the next step, not the whole list.
- **Pick one for me.** Chaser chooses a task and says why.
- **Excuse buster.** Say why you don't feel like it. You get one light-hearted line and a two-minute version of the step.
- **Stay with me.** A 5, 10 or 25 minute timer keeps you company on one step.

### Do the hard part
- **Do part for me.** Chaser drafts the message, plans the phone call or lists what to gather. It can put the draft in another language.
- **Rehearse the call.** Practise with Chaser playing the bank, landlord, clinic, repair service, customer care or office. Nobody is really called.
- **Send it.** Chaser opens your own WhatsApp, email or phone app with everything filled in. You press send.

### Keep going
- **Voice check-in.** Chaser asks how the step went and understands "done", "later" and "I'm stuck".
- **Chaser calls you.** Chaser rings on your screen, now or at a time you choose, for a real two-way talk of up to two minutes. Chaser must be open.
- **Nudges when Chaser is closed.** Turn them on and your device reminds you the evening before a due date and on the morning itself, never between 9 pm and 8 am.
- **Calendar and Ask a friend.** Put the date in your own calendar, or ask someone you trust to check on you.

### Enjoy finishing
- **Your journey.** Every finished task drives an auto-rickshaw to the next of twelve Indian cities. There are no streaks to lose.
- **Weekly recap.** Hear how your week went and make a picture card to share.
- **Choose your chaser.** A calm friend, a strict amma or a joking auto driver.

## Try it

There is nothing to install and no account to create.

1. Open **[Chaser](https://chaser-henna.vercel.app/)** and choose your language.
2. Select **Add a task**, then say it, type it or take a photo of the paper.
3. Look over the steps, change anything that is wrong, and add the task.
4. Open **Today** and do the one step it shows. If it is hard to start, use the help below it.
5. Select **Say how it's going** and tell Chaser what happened.
6. Finish the task and open **Journey** to see the auto reach its next city.

## Set it up yourself

You need this only to run your own copy. To use Chaser, open the [live app](https://chaser-henna.vercel.app/).

### Run it on your computer

You need [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org/en/download) 22.9 or later, and a [Sarvam API key](https://indus.sarvam.ai/key-management). Sarvam charges for use; see its [prices](https://docs.sarvam.ai/api/getting-started/pricing).

1. Get the code. There are no packages to install.

   ```sh
   git clone https://github.com/Haritha-Sivasankaran/chaser.git
   cd chaser
   ```

2. Make your own settings file. In the Windows Command Prompt, use `copy` instead of `cp`.

   ```sh
   cp .env.example .env
   ```

3. Open `.env` in a text editor and put your key after `SARVAM_API_KEY=`. The rest can stay blank.

   ```ini
   SARVAM_API_KEY=your_sarvam_key
   ```

4. Start Chaser, then open **http://localhost:3000**. Press `Ctrl+C` to stop it.

   ```sh
   npm start
   ```

5. Run the tests. They use stand-ins for the outside services, so they need no key and cost nothing.

   ```sh
   npm test
   ```

> [!WARNING]
> `.env` holds your secret keys. Git already ignores it. Never commit it, share it or paste it anywhere.

If you see "SARVAM_API_KEY is not set", check step 3, then stop Chaser and start it again.

### Settings

Only the first one is required.

| Setting | What it turns on | Where to get it | Without it |
|---|---|---|---|
| `SARVAM_API_KEY` **(required)** | Everything that listens, reads, thinks or speaks | [Sarvam dashboard](https://indus.sarvam.ai/key-management) | The page opens, but these features show a missing-key message |
| `SARVAM_AGENTS_API_KEY` | Live calls, together with [your own voice agent](#live-calls) | [Sarvam Voice Agents](https://docs.sarvam.ai/voice-agents) | Chaser says calls are switched off, and offers the ordinary check-in |
| `QSTASH_TOKEN` | Nudges when Chaser is closed, on a deployed site only | [Upstash console](https://console.upstash.com/), under QStash | Nudges are not offered |
| `QSTASH_URL` | Your Upstash region | Next to the token | Chaser tries the known regions |
| `GMAIL_CLIENT_ID` | Sending an email reply with Gmail | [Google's guide](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) | The Gmail button is hidden. You can still copy a reply |

These switches and limits are optional too:

| Setting | What it does | If blank |
|---|---|---|
| `CALLS_OFF` | Any value switches live calls off | Calls follow their key |
| `NUDGES_OFF` | Any value switches nudges off | Nudges follow their token |
| `DAILY_TALKS` | Most requests to the language features in a day | 400 |
| `DAILY_DOCUMENTS` | Most photos and PDFs read in a day | 60 |
| `DAILY_LINES` | Most call lines checked for distress in a day | 600 |
| `DAILY_CALLS` | Most live calls in a day | 15 |
| `DAILY_NUDGES` | Most nudges planned in a day | 850 |
| `PORT` | The port on your own computer | 3000 |

The daily limits cover all visitors together. Each running server keeps its own count and a restart clears it, so treat them as a guard, not an exact cap.

### Put it on Vercel

1. Fork this repository, then import your fork at [vercel.com/new](https://vercel.com/new). The settings it needs are in [`vercel.json`](vercel.json).
2. Under **Environment Variables**, add `SARVAM_API_KEY` and any optional settings you want. Do not upload `.env`.
3. Select **Deploy**. After changing a setting later, redeploy so that it takes effect.
4. For nudges, keep Vercel's **Automatically expose System Environment Variables** setting on. Chaser uses it to find its own address.
5. Before sharing the link, add a [rate limit rule](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) for paths starting with `/api/`. It stops one visitor from using up your Sarvam credits.

### Live calls

The call feature points at this project's own Sarvam voice agent, so a key from another account is not enough. To have calls in your copy, build an agent in Sarvam Voice Agents and put its address in `AGENT` in [`api/ring.js`](api/ring.js). Chaser sends it these variables: `task_name`, `next_step`, `due_words`, `chaser_style` and `today_words`.

### Gmail replies

Turn on the Gmail API in Google Cloud and create a **Web application** client. Add `http://localhost:3000` and your site's address as authorised JavaScript origins. While the Google app is in testing, add each sender as a test user.

## Where Sarvam AI is used

| Sarvam product | What it does in Chaser | Main file |
|---|---|---|
| Saaras v4 | Turns spoken tasks, answers and practice calls into text | [`lib/sarvam.js`](lib/sarvam.js) |
| Bulbul v3 | Speaks the check-ins, excuses, practice calls and weekly recap | [`lib/sarvam.js`](lib/sarvam.js) |
| Sarvam 105B | Finds tasks, plans steps, writes drafts and replies, and plays the other person in a practice call | [`api/capture.js`](api/capture.js), [`api/help.js`](api/help.js), [`api/rehearse.js`](api/rehearse.js) |
| Sarvam Prism | Decides what an answer means, and tells an everyday excuse from distress | [`api/checkin.js`](api/checkin.js), [`api/excuse.js`](api/excuse.js) |
| Document AI | Reads the text in a photo or PDF | [`api/explain.js`](api/explain.js) |
| Voice Agents | Holds the live talk when Chaser calls you | [`api/ring.js`](api/ring.js) |
| Sarvam Translate | Puts a draft into another language | [`api/draft.js`](api/draft.js) |
| Dictate | Turns loose speech into a tidy draft | [`api/draft.js`](api/draft.js) |

If Sarvam 105B gives nothing usable, a backup model on Sarvam's Token Factory is tried before Chaser reports a problem.

## How it is built

Chaser is plain HTML, CSS and JavaScript, with no framework and no packages. The page keeps the tasks. Small functions on Vercel hold the secret keys, check the limits and talk to Sarvam.

```mermaid
flowchart LR
  you["You<br/>voice, text or photo"] --> page["Chaser page<br/>saves your tasks<br/>in your browser"]
  page --> api["Functions on Vercel<br/>check limits and rules"]
  api --> sarvam["Sarvam AI<br/>listens, reads, thinks<br/>and speaks"]
  api --> clock["Upstash QStash<br/>keeps nudge times"]
  clock --> api
  api --> push["Your browser's<br/>push service"]
  push --> you
```

The ideas behind it:

- **The model understands, the code decides.** The model picks out the day you named, such as "next Friday". The code works out the date.
- **Nothing is ticked on a guess.** In a check-in, a step is ticked only when Prism is at least 85% sure you said it is done. After a call, Chaser asks you first.
- **Unknown details become blanks.** If a phone number, amount, email address or link in a draft isn't in your task, Chaser leaves a gap for you to fill.
- **Care comes before jokes.** If someone sounds distressed, the jokes stop and Chaser shows kind words with the Tele-MANAS helpline, 14416.
- **Voice first, never voice only.** Apart from live calls, everything you can say, you can also type or tap.
- **Movement is optional.** One switch turns the animations off, and Chaser follows your device's reduced-motion setting.

| Folder | What is in it |
|---|---|
| [`public/`](public) | The page, its styles, the nudge worker and the words in ten languages |
| [`api/`](api) | One function for each thing the page asks for |
| [`lib/`](lib) | Shared code for Sarvam, dates, nudges and daily limits |

## Privacy and limits

- Your tasks are saved only in your browser. They do not appear on your other devices, and clearing the browser's data removes them.
- What you say, your documents and the task you are working on are sent to Sarvam AI to be processed. Sarvam may keep a record of calls.
- For nudges, Upstash holds your browser's push address and the times. Task names are not sent, and you can hide them on your screen.
- The weekly recap uses counts, not task names.
- Chaser never sends a message or rings a phone number by itself.
- Live calls are limited to three a day for each person, and other features have daily limits too.
- Chaser can make mistakes. Check dates, amounts and drafts before you use them.

## What has been tested

- **Tested:** automatic tests of the rules in the code, and the main screens in a desktop browser at phone and laptop sizes. The Sarvam features were also tried with the real services, using computer-made voices. A real nudge arrived on time in a desktop browser with Chaser closed.
- **Not tested yet:** a wide range of real phones, real voices and accents, and nudges arriving on phones.
- **Translations:** no native speaker has checked them yet.

## What comes next

- Checks by native speakers, and trials with real voices and accents
- The same tasks on more than one device
- Repeating tasks, such as a monthly bill
- Check-ins through a messaging app
