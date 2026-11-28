# VisualLearn — AI-Powered Visual Learning Platform

**Tagline:** *Don't Just Read It. See It. Understand It.*

VisualLearn transforms educational questions and classroom concepts into interactive, step-by-step HTML5 Canvas animations accompanied by synchronized Web Speech API voiceover narration and subtitles.

## Running Locally in Visual Studio Code

1. **Unzip and open in VS Code**:
   - Extract the downloaded archive and open the folder in Visual Studio Code (`File > Open Folder...`).
   - Accept the recommended extensions prompt (Tailwind CSS IntelliSense) if shown.

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure environment variables**:
   - Copy `.env.example` to `.env`:
     ```bash
     cp .env.example .env
     ```
   - Set your Gemini API key inside `.env`:
     ```env
     GEMINI_API_KEY="your_gemini_api_key_here"
     ```
   *(Note: All 6 built-in Sample Demonstration Lessons also run offline without an API key.)*

4. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

5. **Typecheck and Production Build**:
   ```bash
   npm run lint
   npm run build
   NODE_ENV=production npm start
   ```

## Project Structure

- `server.ts` — Express server integrating the Gemini API (`@google/genai`), structured JSON validation/repair, follow-up Q&A, Vite dev middleware, and project source ZIP export.
- `src/App.tsx` — Root application shell, routing views, and lesson state management.
- `src/engine/` — Dynamic HTML5 Canvas animation engine (`AnimationCanvas.tsx` and 8 modular renderers for particles, math, process flows, orbital astronomy, circuits/waves, computer networks/binary, historical timelines, and anatomy/conceptual diagrams).
- `src/components/` — Landing page, interactive Lesson Workspace (with synchronized voiceover & subtitles), Explore gallery, My Lessons (`localStorage`), About, and Share & Export view.
- `src/data/sampleLessons.ts` — 6 offline-ready demonstration lessons across Physics, Mathematics, Biology, Geography, Computer Studies, and History.

## Learning data (CSV) integration

`data/learning_adjusted_years.csv` (Learning-Adjusted Years of School) is loaded by `server.ts` at startup.
- `GET /api/countries` lists the countries for the landing-page dropdown.
- When a student picks a country, the server finds its latest value, groups it into a learning-gap tier
  (below 4, 4 to 6.99, 7 to 9.49, 9.5+) and adds language and example rules to the Gemini prompt.
- Each lesson shows a banner with the country's value and tier. Country is optional.

## Voiceover accent
`src/constants/accents.ts` maps the student's country to an African English accent (for example Malawian, Nigerian, Kenyan).
The neural voice (`/api/tts/speak`) is told to speak clear standard English in that accent. If neural TTS is unavailable,
the browser fallback picks an en-NG, en-ZA, en-KE, en-GH or en-TZ voice if the device has one.
