# VisualLearn — AI-Powered Visual Learning Platform

**Tagline:** *Don't Just Read It. See It. Understand It.*

VisualLearn turns educational questions and classroom concepts into interactive, step-by-step HTML5 Canvas animations. Narration uses the official HeadTTS server implementation with its Kokoro model, alongside synchronized subtitles and animation.

## Requirements

- Node.js `^20.19.0` or `>=22.12.0`.
- Internet access on the inference host for the first model and voice downloads.
- For self-hosted HeadTTS production inference, a persistent Node.js process and writable cache directories.

## Run locally

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Copy `.env.example` to `.env`, then set `GROQ_API_KEY` and `GROQ_MODEL` to credentials and a chat-completion model available to your Groq account. These values are used only by the server. Sample lessons and HeadTTS narration do not require Groq credentials.
3. Start the website and the local CPU HeadTTS server:
   ```powershell
   npm run dev
   ```
4. Open the URL printed by the server (usually `http://localhost:3000`). HeadTTS loads its model on first use; the initial narration can take longer and downloads model/voice files from Hugging Face.

The combined command starts the app and HeadTTS as separate Node processes. To run only the inference server, use `npm run headtts`; to run the app with an already-running remote/private HeadTTS server, set `HEADTTS_SERVER_URL` and run `npm start`.

AI lesson generation and follow-up answers use the official Groq SDK from the server. Set `GROQ_MODEL` to a chat-completion model available to your account. The server uses JSON mode when supported and validates or repairs responses against the existing lesson structure, including the selected learning level, scene data, and level variants. Groq free-tier access may still have per-model request and token limits; rate-limit responses are surfaced with a retry message.

Check the app and inference server:
```powershell
Invoke-RestMethod http://localhost:3000/api/health
Invoke-RestMethod http://localhost:3000/api/speech/status
```

In the lesson workspace, use **Replay Voiceover** to generate/play the current scene. Play, pause/resume, stop, replay, volume, speed, voice selection, word highlighting, and subtitles are provided. If server narration is unavailable, the UI explicitly reports that it is using the lower-quality voice built into the browser; this fallback can be paused/resumed and stopped through the same controls.

Generated lessons use level-aware teaching prompts for Beginner, Intermediate and Advanced learners. Narrations are structured as concise conversational lessons, with local examples where appropriate, guided visual explanations, natural transitions and recaps. Beginner explanations prioritize foundational understanding; intermediate lessons explain mechanisms and cause and effect; advanced lessons include deeper principles, equations or limitations where relevant. Follow-up answers use the same selected learning level.

Run checks and a production build:
```powershell
npm run lint
npm run build
npm start
```

## HeadTTS architecture and deployment

The browser sends only the selected scene's actual narration text and approved voice ID to the same-origin `/api/speech/synthesize` route. Express validates the input, downloads the selected public voice file once, and proxies synthesis to the official HeadTTS REST endpoint. The bundled HeadTTS Node worker uses CPU inference with q8 weights; word timestamps returned by HeadTTS drive subtitle highlighting. Longer narration is split at whitespace to respect the official 500-character request limit.

The Node server is primary, so students do not need WebGPU or module Web Worker support. Transformers.js and HeadTTS are installed from npm; dictionaries are packaged locally. The model and voice assets are still downloaded from Hugging Face. If the server cannot be reached or synthesis fails, the browser's built-in Speech Synthesis API is used with a visible fallback notice. It does not use a paid API.

Configure:

- `HEADTTS_PORT` — local inference server port (default `8882`).
- `HEADTTS_SERVER_URL` — private HeadTTS REST server URL (default `http://127.0.0.1:8882`). A non-loopback URL means `npm start` will not launch a local inference process.
- `HEADTTS_DATA_DIR` — writable directory for downloaded voice files (default `.cache/headtts`).
- `PORT` — public app server port, set by many hosting platforms.

Keep the inference port private and firewall it from public access; expose the app port only. For production, deploy the app and inference process on a host that supports persistent Node.js processes, outbound HTTPS downloads, sufficient CPU/RAM, and writable storage. If they run separately, the app must be able to reach the private inference URL over the network. The HeadTTS model cache uses the Transformers.js default at `node_modules/@huggingface/transformers/.cache`; the voice cache is in `HEADTTS_DATA_DIR`. Persist these caches where the host permits, or expect model/assets to download again after an instance is replaced.

HeadTTS and Kokoro are free/open-source software; that does not make server hosting, compute, bandwidth, or persistent storage free. No hosting provider is configured in this repository, so production hosting costs and persistent-process/WebSocket/network support must be confirmed with your provider. This integration uses REST between the app and HeadTTS.

The English voice list includes American and British voices. The available model does not provide a Malawian voice or accent control; a subtle Malawian accent is not promised.

## Project structure

- `server.ts` — Express app, Groq lesson generation, follow-up Q&A, and the same-origin HeadTTS proxy.
- `scripts/start-headtts.mjs` — starts the official HeadTTS Node server with CPU/q8 inference and local REST access.
- `scripts/start-all.mjs` — manages the app and optional local inference processes.
- `src/services/localSpeech.ts` — requests server-generated audio and combines audio/timing segments.
- `src/components/LessonWorkspace.tsx` — audio player, voice selection, subtitles, and animation synchronization.
- `src/engine/` — dynamic HTML5 Canvas animation engine and modular renderers.
- `src/data/sampleLessons.ts` — offline-ready demonstration lessons.

## Learning data (CSV) integration

`data/learning_adjusted_years.csv` (Learning-Adjusted Years of School) is loaded by `server.ts` at startup.
- `GET /api/countries` lists the countries for the landing-page dropdown.
- When a student picks a country, the server finds its latest value, groups it into a learning-gap tier (below 4, 4 to 6.99, 7 to 9.49, 9.5+) and adds language and example rules to the Groq prompt.
- Each lesson shows a banner with the country's value and tier. Country is optional.

HeadTTS is MIT licensed; the Kokoro timestamped model and its voices are Apache-2.0 licensed. See the [HeadTTS license](https://github.com/met4citizen/HeadTTS/blob/main/LICENSE), [Kokoro model card/license](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped), and the bundled [third-party notices](./public/third-party-notices.txt).

## Deploy to Vercel

The repository includes a Vercel configuration for building the Vite frontend into `dist` and routing `/api/*` requests through the Express serverless function in `api/[...path].ts`. Import the repository into Vercel and add these server-side environment variables in the project settings:

- `GROQ_API_KEY` and `GROQ_MODEL` for lesson generation and follow-up answers.
- `TTS_ENGINE=groq` to use Groq-hosted speech instead of the local HeadTTS process. Set `GROQ_TTS_MODEL` and `GROQ_TTS_VOICE` only if you need to override their defaults.

HeadTTS's local inference process and writable model cache are not suitable for Vercel Functions. Vercel's filesystem is also ephemeral: shared lessons written by the current JSON-file store are not durable across deployments or function instances. Use a persistent database or object store before relying on saved shares in a Vercel deployment. Local `npm run dev` behavior remains unchanged.
