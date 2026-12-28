# Chaser

**Say what you've been putting off. Chaser turns it into small steps, then checks in with you by voice, in your language, until it is done.**

**Open Chaser: https://chaser-henna.vercel.app/**

![A short tour of Chaser: adding a task, today's step, ticking it off and finishing](docs/chaser.gif)

Chaser is a web app for phones and laptops, in ten languages. There is no account to create. It was built for the **Stop Procrastinating** track of the Year-End Hackathon and runs on [Sarvam AI](https://www.sarvam.ai/).

## The problem

The tasks people put off are usually small: calling the bank, booking a doctor's visit, renewing a document, replying to someone. They wait because starting is hard, not because the work is.

A to-do list only stores such a task. A reminder repeats its name. Neither helps with the uncomfortable part: knowing the first move, finding the words, or making the call. Most tools also expect you to type, in English.

Chaser is for anyone who puts things off, and above all for people who would rather speak, in an Indian language.

## What Chaser does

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

## How to use it

1. Open [Chaser](https://chaser-henna.vercel.app/) and choose your language.
2. Select **Add a task**, then say it, type it or take a photo of the paper.
3. Look over the steps, change anything that is wrong, and add the task.
4. Open **Today** and do the one step it shows. If it is hard to start, use the help below it.
5. Select **Say how it's going** and tell Chaser what happened.
6. Finish the task and open **Journey** to see the auto reach its next city.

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

## Design and architecture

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
- **Voice first, never voice only.** Everything you can say, you can also type or tap.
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
