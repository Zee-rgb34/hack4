# VisualLearn — AI-Powered Visual Learning Platform

**Tagline:** *Don't Just Read It. See It. Understand It.*

VisualLearn transforms educational questions and classroom concepts into interactive, step-by-step HTML5 Canvas animations accompanied by synchronized, in-browser Kokoro voiceover narration and subtitles.

## Running Locally in Visual Studio Code

1. **Unzip and open in VS Code**:
   - Extract the downloaded archive and open the folder in Visual Studio Code (`File > Open Folder...`).
   - Accept the recommended extensions prompt (Tailwind CSS IntelliSense) if shown.

2. **Install dependencies**:
   ```powershell
   npm install
   ```

3. **Configure environment variables**:
   - Copy `.env.example` to `.env`:
     ```powershell
     Copy-Item .env.example .env
     ```
     - Set your Gemini API key inside `.env` for AI lesson generation and follow-up answers:
     ```env
     GEMINI_API_KEY="your_gemini_api_key_here"
     ```
     *(The Kokoro voiceover does not use this key or any speech API. All 6 built-in sample lessons work without a Gemini key.)*

4. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

5. **Typecheck and Production Build**:
   ```bash
   npm run lint
   npm run build
   $env:NODE_ENV = 'production'; npm start
   ```

## Project Structure

- `server.ts` — Express server integrating the Gemini API (`@google/genai`), structured JSON validation/repair, follow-up Q&A, Vite dev middleware, and project source ZIP export.
- `src/App.tsx` — Root application shell, routing views, and lesson state management.
- `src/services/localSpeech.ts` — Lazy-loaded HeadTTS/Kokoro inference in the learner's browser, with WebGPU/WASM backends and word timing data.
- `src/engine/` — Dynamic HTML5 Canvas animation engine (`AnimationCanvas.tsx` and 8 modular renderers for particles, math, process flows, orbital astronomy, circuits/waves, computer networks/binary, historical timelines, and anatomy/conceptual diagrams).
- `src/components/` — Landing page, interactive Lesson Workspace (with synchronized voiceover & subtitles), Explore gallery, My Lessons (`localStorage`), About, and Share & Export view.
- `src/data/sampleLessons.ts` — 6 offline-ready demonstration lessons across Physics, Mathematics, Biology, Geography, Computer Studies, and History.

## Learning data (CSV) integration

`data/learning_adjusted_years.csv` (Learning-Adjusted Years of School) is loaded by `server.ts` at startup.
- `GET /api/countries` lists the countries for the landing-page dropdown.
- When a student picks a country, the server finds its latest value, groups it into a learning-gap tier
  (below 4, 4 to 6.99, 7 to 9.49, 9.5+) and adds language and example rules to the Gemini prompt.
- Each lesson shows a banner with the country's value and tier. Country is optional.

## Free in-browser voiceover

Lesson narration is synthesized locally in the browser with [HeadTTS](https://github.com/met4citizen/HeadTTS) and the [Kokoro 82M timestamped model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped). HeadTTS tries WebGPU first and falls back to WASM. Speech generation does not use Gemini, require an API key, or send narration text to a speech provider. Gemini remains a separate requirement only for generating new AI lessons and follow-up answers.

The speech model is loaded only when narration is first requested. Its model and voice assets are fetched from jsDelivr and Hugging Face; browsers cache downloaded assets where supported, so later lessons do not normally download the model again. The initial download can be large and requires an internet connection.

Available Kokoro English voices are American and British English. This model does not provide a Malawian voice or a Malawian accent control, so the interface does not claim that it does. Voice selection and playback speed are available in the lesson controls.

HeadTTS is MIT licensed; the Kokoro timestamped model and its voices are Apache-2.0 licensed. The browser runtime, Transformers.js, is Apache-2.0 licensed. See the [HeadTTS license](https://github.com/met4citizen/HeadTTS/blob/main/LICENSE), [Kokoro model card/license](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped), and [Transformers.js license](https://github.com/huggingface/transformers.js/blob/main/LICENSE) for terms and attribution. The bundled HeadTTS MIT notice is also included in [`public/third-party-notices.txt`](./public/third-party-notices.txt).
