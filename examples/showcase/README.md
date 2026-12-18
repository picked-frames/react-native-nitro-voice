# Showcase

A voice assistant that runs entirely on the phone. Type or talk, and it answers on screen and out loud. After the first launch it needs no connection.

It is one finished app on one set of models, where the [demo](../demo) has a screen for each part of the library and several models to compare. The interface is [react-native-soft-ui](https://github.com/picked-frames/react-native-soft-ui), in its Sage theme, with a dark version of it. Replies are drawn as markdown by [react-native-enriched-markdown](https://github.com/software-mansion/react-native-enriched-markdown), so code you ask for comes out as a highlighted code block. The voice leaves code out and says it's on screen.

The settings offer eight of Kokoro's voices, two of them British (Emma, at the fast speed, until you choose another), three speeds, whether replies to typed messages are read aloud, and light, dark or the phone's own setting.

## Models

| Job | Model | Size | Licence |
| --- | --- | --- | --- |
| Writes the replies | [LFM2.5 1.2B Instruct](https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct-GGUF), with [llama.rn](https://github.com/mybigday/llama.rn) | 696 MB | LFM Open License 1.0 |
| Turns speech into text | Parakeet TDT 110M, English | 136 MB | CC BY 4.0, NVIDIA |
| Reads replies aloud | [Kokoro v1.0](https://huggingface.co/hexgrad/Kokoro-82M) (int8), English | 155 MB | Apache 2.0 |
| Notices when you stop talking | Silero VAD | under 1 MB | MIT |

The LFM Open License allows commercial use by companies with less than $10 million in yearly revenue. Read it before you ship the model in an app of your own.

They were chosen to fit a phone with 4 GB of memory. With all four loaded and KittenTTS Micro, the voice the app had first, an iPhone 13 peaked at about 650 MB, wrote 32–37 tokens per second and started speaking 0.8 to 2.8 seconds after the question. Kokoro sounds better but is larger and slower, and these figures haven't been measured with it yet.

The app downloads them on first launch, straight from Hugging Face and GitHub, so there is no bucket to set up. Each file is pinned to an exact revision and checked against its MD5. The list is in [`src/models/catalog.ts`](src/models/catalog.ts).

## Run

Install once from the repo root, then build the app:

```bash
npm install
```

```bash
npm run showcase -- ios
```

```bash
npm run showcase -- android
```

Try it on a real phone if you can. A simulator runs all of it, but uses the computer's microphone and speakers.

## Tools

The assistant can do four things on the phone, and asks for permission the first time one needs it:

- **Set a timer.** "Set a timer for ten minutes for the pasta." It is a local notification, so it goes off with the app closed.
- **Calculate.** "What's 18% of $247.50?" Small models get arithmetic wrong, so the prompt tells it to use this instead.
- **Read the calendar.** "What's on my calendar on Friday?" It only reads.
- **Switch dark mode.** "Switch to dark mode." It changes the same setting as the settings sheet.

Each tool is in [`src/assistant/tools/`](src/assistant/tools), described the way an MCP tool is: a name, a description and a JSON Schema for its arguments. llama.rn passes them to the model through its chat template, and LFM2.5 calls them in its own format, which llama.cpp turns back into JSON. The app runs the tool, gives the model the result, and the model answers. What each tool did shows above the reply.

The model only sees the tools a question is about, picked by the words in it ("timer", "calendar", "18%", "dark mode"), or for a follow-up like "What about Saturday?", by the question before. Shown every tool every time, a 1.2B model takes them as the limit of what it may do, and turns down a recipe because none of them is for recipes.

[`plugins/withLocalNotificationsOnly.js`](plugins/withLocalNotificationsOnly.js) removes the push notification entitlement that expo-notifications adds, and the reminders permission that expo-calendar adds. The app uses neither.

## How it works

- [`src/assistant/assistant.ts`](src/assistant/assistant.ts) runs the conversation: listen, think, speak, listen again.
- [`src/assistant/speaker.ts`](src/assistant/speaker.ts) starts reading a reply aloud while the rest of it is still being written, pauses after headings and list items, and leaves code blocks out.
- [`src/ui/markdown.ts`](src/ui/markdown.ts) styles replies in the theme's type and colours, with code colours for light and dark. The `enriched-markdown` block in `package.json` leaves out its maths and video support and compiles ten of its languages, to keep the app small.
- [`src/assistant/llm.ts`](src/assistant/llm.ts) holds the prompt, runs the tools the model asks for, and shortens long conversations to fit the model.
- [`src/settings.ts`](src/settings.ts) lists the voices, speeds and appearances, and saves only what you choose, so a later change to a default still applies to anyone who hasn't chosen. The library sets both when a voice is loaded, so changing one loads it again.
- [`src/models/download.ts`](src/models/download.ts) downloads, resumes and checks the models.
- [`src/models/lexicons.ts`](src/models/lexicons.ts) adds the words Kokoro's lexicons leave out, such as "minutes" and "that's", from two lists in `assets/`. [`scripts/kokoro-extra-lexicon.py`](scripts/kokoro-extra-lexicon.py) makes them. The library writes numbers out as words itself.

The microphone is closed while the assistant speaks, because nothing removes its voice from the recording. To interrupt it, tap the dial.
