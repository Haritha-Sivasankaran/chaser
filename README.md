# Chaser

Say what you’ve been putting off. Chaser breaks it into small steps, then checks in with you by voice, in your language, until it is finished.

**Try it: https://chaser-henna.vercel.app/**

Chaser is a web app for phones and laptops. There is nothing to install and no account to create. It was made for the **Stop Procrastinating** track of the Year-End Hackathon and runs on [Sarvam AI](https://www.sarvam.ai/).

## What it is for

Most tasks people put off are small: calling the bank, booking a doctor’s visit, renewing a document, replying to someone, cleaning one corner. They wait because starting is hard, not because the work is.

Chaser helps with all three parts:

- **Starting:** it turns a vague task into a first step that is meant to take under two minutes.
- **Doing:** it drafts the message or plans the call, and keeps you company with a timer.
- **Finishing:** it asks how the step went, then gives you the next one.

It is for anyone who puts things off, and above all for people who would rather speak than type, in an Indian language.

## How to use it

1. Open [Chaser](https://chaser-henna.vercel.app/) in your browser and choose your language.
2. Select **Say your tasks**, allow the microphone and say what you’ve been putting off. You can type it instead.
3. Look over the tasks Chaser found, change anything that is wrong, and add the ones you want.
4. Open **Today** and do the one step it shows.
5. Select **Check in** and tell Chaser how it went. If you don’t feel like starting, select **But…** and say why.
6. Finish the task to reach the next city on your journey map, under **Finished**.

## What works today

| Feature | What it does |
|---|---|
| Say your tasks | Turns what you say or type into tasks with small steps. Nothing is saved until you add it. |
| Quick starts | Everyday tasks to tap when you don’t know where to begin |
| Add paperwork | Turns a photo or PDF of a bill, notice or letter into a task with a summary, a deadline, steps and a draft reply |
| Pick one for me | Chooses one of your tasks and says why. “Not this one” gives you another. |
| Do part for me | Drafts a message, plans a phone call or lists what to gather. You send it yourself. |
| Stay with me | Keeps one step on screen with a 5, 10 or 25 minute timer, then asks how it went |
| Voice check-in | Speaks to you and understands “done”, “later” and “I’m stuck”, by voice, text or button |
| Small wins | Shows the steps you finished today and over the last seven days |
| Choose your chaser | A calm friend, a strict amma or a joking auto driver, each with their own Sarvam voice, way of talking and drawing |
| Excuse buster | Tap “But…”, say what is stopping you, and get one funny line and a two-minute version of the step. Someone in distress gets kind words and a helpline instead of a joke |
| Your journey | Each finished task drives the auto to the next of twelve cities, from Kochi to Darjeeling, and you keep the stamp. There are no streaks to lose |
| Weekly recap | Your chaser tells you how your week went in under 20 seconds and makes a picture card to share. Task names stay off it unless you turn them on |
| Ten languages | English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati and Punjabi, for the whole app and the voice |

## Design

- **One step at a time.** Today shows a single step, not a long list.
- **An auto-rickshaw chases your runaway tasks.** Tasks are notes running down a road, steps are kilometre stones, and finishing a step drives the auto to the next one. If your device asks for less movement, it stays still.
- **Voice first, never voice only.** Everything you can say, you can also type or tap.
- **No guilt.** There are no streaks to lose. Even strict amma only teases, and “later” is a fine answer. If you sound upset, the jokes stop.
- **You stay in control.** Chaser suggests and you decide what to save, change, send or delete.

## Architecture

```mermaid
flowchart LR
  subgraph browser["Your browser"]
    page["<b>Chaser page</b><br/>keeps your<br/>saved tasks"]
  end

  subgraph vercel["Chaser on Vercel"]
    capture["<b>capture</b><br/>finds tasks in what you say,<br/>works out the dates"]
    checkin["<b>checkin</b><br/>one turn of a check-in,<br/>picks the step"]
    explain["<b>explain</b><br/>makes paperwork a task,<br/>checks the deadline"]
    help["<b>help</b><br/>does part of a step,<br/>blanks unknown details"]
    draft["<b>draft</b><br/>translates or dictates<br/>that draft"]
    excuse["<b>excuse</b><br/>answers a “But…”,<br/>watches for distress"]
    recap["<b>recap</b><br/>tells you<br/>about your week"]
  end

  subgraph sarvam["Sarvam AI"]
    saaras["<b>Saaras</b><br/>speech to text"]
    bulbul["<b>Bulbul</b><br/>text to speech"]
    prism["<b>Prism</b><br/>decides what<br/>an answer means"]
    llm["<b>Sarvam 105B</b><br/>understands and writes"]
    words["<b>Translate, Dictate</b><br/>change a draft"]
    doc["<b>Document AI</b><br/>reads photos and PDFs"]
  end

  page --> capture & checkin & explain & help & draft & excuse & recap
  capture --> saaras & llm
  checkin --> saaras & prism & llm & bulbul
  explain --> llm & doc
  help --> llm
  draft --> words
  excuse --> saaras & prism & llm & bulbul
  recap --> llm & bulbul
```

Every function also stops at a daily limit.

### What each Sarvam model does

| Model | Its job in Chaser |
|---|---|
| Saaras v4 | Turns spoken tasks and answers into text |
| Sarvam Prism | Decides what your answer in a check-in means, and how likely it is to be right. For a “But…”, it tells an everyday excuse from a real reason or from distress |
| Sarvam 105B | Finds the tasks, plans the steps, writes the replies, answers excuses, sums up your week and drafts messages |
| Bulbul v3 | Speaks the check-in, the answer to an excuse and your week, in the voice of the chaser you chose |
| Document AI | Reads the text in a photo or PDF |
| Sarvam Translate | Puts a draft into another language. It also helped translate the app’s own words before release |
| Dictate | Turns loose speech into a tidy draft, without the “um”s |
| Gemma 4, on Sarvam’s Token Factory | Steps in if Sarvam 105B is down or keeps giving nothing usable |

### One check-in, from start to finish

1. You select **Check in**. The page sends that task to `checkin`.
2. Chaser’s code picks the first unfinished step. Sarvam 105B writes one or two short sentences about it, and Bulbul speaks them.
3. You answer aloud. Saaras turns your answer into text.
4. If Chaser only heard its own question repeated, the step stays open. Otherwise Prism decides what you meant: step done, whole task done, later, stuck or something else.
5. A step is ticked only if Prism is at least 85% sure it is finished. If you say that everything is finished, Chaser ticks that step and asks whether the whole task is done. Only a clear yes finishes it. Below that, Chaser asks again. It also asks again if it is less than 60% sure you mean “later”. Sarvam 105B then writes the reply. “Later” is never earlier than tomorrow.
6. The page ticks the step, sets the new day or offers a smaller step, and Bulbul speaks the reply.

If the voice fails, the words are still on screen and the check-in carries on.

### The choices behind it

- **The model understands and the code decides.** For spoken tasks, the model only names the day you said, such as “next Friday”. The code works out the date, and drops it if you never said those words.
- **Unknown details become blanks.** In a draft, any number of three or more digits, email address or link that isn’t in your task becomes a blank for you to fill.
- **Time never ticks a step.** A step is finished only when you say so, tick it or send its email.
- **Incomplete answers get a second and third chance.** If the model’s reply is cut off or the wrong shape, Chaser asks once more, then asks a backup model, then tells you.
- **Distress comes before jokes.** If Prism sees even a 15% chance that someone is in distress, Chaser shows fixed, kind words and the Tele-MANAS helpline, 14416.
- **The recap uses real numbers.** Any figure in the spoken recap must match your week, or the text is not used.
- **Translation keeps the facts.** Blanks, links and email addresses are held back and put in again afterwards. If a number of two or more digits changes, the translation is not used.
- **No framework and no packages.** Chaser is plain HTML, CSS and JavaScript, so it stays small and easy to read.

### Where things are

| Folder | What is in it |
|---|---|
| `public/` | The page, its styles and the app’s words in ten languages |
| `api/` | The functions the page calls |
| `lib/` | Shared code for Sarvam, dates and daily limits |
| `scripts/` | The scripts used before release, for translations and the chasers’ recorded lines |

## Privacy

Your tasks are saved only in your browser. The words, recordings and documents you give Chaser, and the task you are working on, go to Sarvam AI to be processed. For the weekly recap, only counts, the language, the chaser and a city name are sent, never the names of tasks.

## What we are building now

- Testing on real phones, with real voices and accents.
- Asking native speakers to check the translations, because none has checked them yet.
- Sending an email reply with Gmail after you confirm it. This is built, but turned off on the public link, where you can copy the reply instead.

## What we want to add next

These are plans. None of them works yet.

- Reminders when Chaser is closed
- The same tasks on more than one device
- Repeating tasks, such as a monthly bill
- A friend or family member who helps you follow through
- Check-ins through a messaging app
