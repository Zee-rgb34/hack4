import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import Groq, { APIError, APIConnectionError } from 'groq-sdk';
import JSZip from 'jszip';
import { DEFAULT_HEADTTS_VOICE, HEADTTS_VOICES } from './src/constants/headttsVoices.ts';
import type { LearningLevel, LessonPlan } from './src/types/lesson.ts';
import { validateAndNormalizeLesson } from './src/utils/lessonValidator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configuredPort = Number(process.env.PORT);
const HAS_EXPLICIT_PORT = Number.isInteger(configuredPort) && configuredPort > 0;
const DEFAULT_PORT = HAS_EXPLICIT_PORT ? configuredPort : 3000;
let groqClient: Groq | null | undefined;
const HEADTTS_DATA_DIR = path.resolve(
  __dirname,
  process.env.HEADTTS_DATA_DIR || '.cache/headtts'
);
const HEADTTS_VOICE_DIR = path.join(HEADTTS_DATA_DIR, 'voices');
const HEADTTS_BASE_URL = new URL(
  process.env.HEADTTS_SERVER_URL ||
    `http://127.0.0.1:${process.env.HEADTTS_PORT || 8882}`
);
const HEADTTS_VOICE_BASE_URL =
  'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/main/voices/';
const ALLOWED_HEADTTS_VOICES = new Set(HEADTTS_VOICES.map(({ id }) => id));
const MAX_NARRATION_LENGTH = 10_000;
const speechAudioCache = new Map<
  string,
  { expiresAt: number; segment: { audio: string; words: string[]; wtimes: number[]; wdurations: number[] } }
>();
const lessonGenerationCache = new Map<
  string,
  { expiresAt: number; lesson: LessonPlan; learnerInsight: LearnerInsight | null }
>();
const lessonGenerationInFlight = new Map<string, Promise<LessonPlan>>();

interface SharedLessonRecord {
  id: string;
  ownerToken: string;
  visibility: 'public' | 'unlisted' | 'private';
  lesson: LessonPlan;
  createdAt: string;
  updatedAt: string;
}

const SHARES_FILE = path.join(
  process.env.LESSON_SHARE_DATA_DIR
    ? path.resolve(__dirname, process.env.LESSON_SHARE_DATA_DIR)
    : path.join(__dirname, '.cache', 'lesson-shares.json')
);
const sharedLessons = new Map<string, SharedLessonRecord>();

function loadSharedLessons(): void {
  try {
    const raw = fs.readFileSync(SHARES_FILE, 'utf8');
    const records = JSON.parse(raw) as SharedLessonRecord[];
    if (Array.isArray(records)) {
      for (const record of records) {
        if (record?.id && record?.lesson) sharedLessons.set(record.id, record);
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('Could not load lesson shares:', error instanceof Error ? error.message : error);
    }
  }
}

function persistSharedLessons(): void {
  try {
    fs.mkdirSync(path.dirname(SHARES_FILE), { recursive: true });
    fs.writeFileSync(SHARES_FILE, JSON.stringify([...sharedLessons.values()], null, 2), 'utf8');
  } catch (error) {
    console.warn('Could not persist lesson shares:', error instanceof Error ? error.message : error);
  }
}

loadSharedLessons();

class SpeechServiceError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 502
  ) {
    super(message);
    this.name = 'SpeechServiceError';
  }
}

function splitNarrationForHeadTTS(text: string): string[] {
  const chunks: string[] = [];
  let chunk = '';
  for (const word of text.trim().split(/\s+/)) {
    if (word.length > 500) {
      throw new SpeechServiceError(
        'INVALID_NARRATION',
        'A word in the narration exceeds HeadTTS’s 500-character input limit.',
        400
      );
    }
    const candidate = chunk ? `${chunk} ${word}` : word;
    if (candidate.length > 500) {
      chunks.push(chunk);
      chunk = word;
    } else {
      chunk = candidate;
    }
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

function splitNarrationForStreaming(text: string): string[] {
  const sentenceMatches =
    text.trim().match(/[^.!?]+(?:[.!?]+|$)/gu) ?? [text.trim()];
  const chunks: string[] = [];
  let chunk = '';
  for (const match of sentenceMatches) {
    const sentence = match.trim();
    if (!sentence) continue;
    const candidate = chunk ? `${chunk} ${sentence}` : sentence;
    if (candidate.length <= 500 && (chunk ? chunk.length + sentence.length : sentence.length) <= 180) {
      chunk = candidate;
    } else if (chunk) {
      chunks.push(chunk);
      chunk = sentence;
    } else {
      for (const word of sentence.split(/\s+/)) {
        const next = chunk ? `${chunk} ${word}` : word;
        if (next.length > 500) {
          if (chunk) chunks.push(chunk);
          chunk = word;
        } else {
          chunk = next;
        }
      }
    }
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

async function ensureHeadTTSVoice(voice: string): Promise<void> {
  const voicePath = path.join(HEADTTS_VOICE_DIR, `${voice}.bin`);
  try {
    await fs.promises.access(voicePath);
    return;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  const response = await fetch(new URL(`${voice}.bin`, HEADTTS_VOICE_BASE_URL), {
    signal: AbortSignal.timeout(45_000),
  }).catch((error: unknown) => {
    throw new SpeechServiceError(
      'VOICE_DOWNLOAD_FAILED',
      `Could not download the selected HeadTTS voice: ${error instanceof Error ? error.message : String(error)}`
    );
  });
  if (!response.ok) {
    throw new SpeechServiceError(
      'VOICE_DOWNLOAD_FAILED',
      `The selected HeadTTS voice download returned HTTP ${response.status}.`
    );
  }

  const voiceData = Buffer.from(await response.arrayBuffer());
  if (voiceData.length < 1024 || voiceData.length > 25 * 1024 * 1024) {
    throw new SpeechServiceError(
      'VOICE_DOWNLOAD_FAILED',
      'The selected HeadTTS voice download was empty or unexpectedly large.'
    );
  }

  await fs.promises.mkdir(HEADTTS_VOICE_DIR, { recursive: true });
  const temporaryPath = `${voicePath}.${process.pid}.tmp`;
  try {
    await fs.promises.writeFile(temporaryPath, voiceData, { flag: 'wx' });
    await fs.promises.rename(temporaryPath, voicePath);
  } catch (error) {
    await fs.promises.rm(temporaryPath, { force: true });
    try {
      await fs.promises.access(voicePath);
    } catch {
      throw new SpeechServiceError(
        'VOICE_CACHE_FAILED',
        `Could not save the selected HeadTTS voice: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
}

async function probeHeadTTSServer(timeoutMs = 3_000): Promise<boolean> {
  try {
    const response = await fetch(new URL('/v1/hello', HEADTTS_BASE_URL), {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function findAvailablePort(startPort: number): Promise<number> {
  for (let port = startPort; port < startPort + 100; port += 1) {
    const available = await new Promise<boolean>((resolve, reject) => {
      const probe = createNetServer();
      probe.once('error', (error: NodeJS.ErrnoException) => {
        if (error.code === 'EADDRINUSE') {
          resolve(false);
        } else {
          reject(error);
        }
      });
      probe.listen(port, '0.0.0.0', () => {
        probe.close((error) => {
          if (error) {
            reject(error);
          } else {
            resolve(true);
          }
        });
      });
    });
    if (available) return port;
  }
  throw new Error(`No free port found between ${startPort} and ${startPort + 99}.`);
}

function getGroqClient(): Groq | null {
  if (groqClient !== undefined) return groqClient;
  const apiKey = process.env.GROQ_API_KEY?.trim();
  groqClient = apiKey && apiKey !== 'MY_GROQ_API_KEY' ? new Groq({ apiKey }) : null;
  return groqClient;
}

function getGroqModel(): string | null {
  const model = process.env.GROQ_MODEL?.trim();
  return model && model !== 'MY_GROQ_MODEL' ? model : null;
}

// ---------- Learning-Adjusted Years of School (CSV) ----------
interface CountryLearning {
  name: string;
  code: string;
  year: number;
  lays: number;
  trend?: number; // change since 2017, if available
}

type LearningGapTier = 'very_large' | 'large' | 'moderate' | 'small';

function loadLearningData(): Map<string, CountryLearning> {
  const result = new Map<string, CountryLearning>();
  try {
    const csvPath = path.join(__dirname, 'data', 'learning_adjusted_years.csv');
    const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).slice(1);
    const byCountry = new Map<string, { code: string; years: Map<number, number> }>();
    for (const line of lines) {
      if (!line.trim()) continue;
      const parts = line.split(',');
      const value = parseFloat(parts[parts.length - 1]);
      const year = parseInt(parts[parts.length - 2], 10);
      const code = (parts[parts.length - 3] ?? '').trim();
      const name = parts.slice(0, parts.length - 3).join(',').replace(/^"|"$/g, '').trim();
      // Rows without a country code are regions or income groups: skip them.
      if (!name || !code || Number.isNaN(value) || Number.isNaN(year)) continue;
      const entry = byCountry.get(name) ?? { code, years: new Map<number, number>() };
      entry.years.set(year, value);
      byCountry.set(name, entry);
    }
    for (const [name, { code, years }] of byCountry) {
      const latestYear = Math.max(...years.keys());
      const lays = years.get(latestYear)!;
      const old = years.get(2017);
      result.set(name.toLowerCase(), {
        name,
        code,
        year: latestYear,
        lays: Math.round(lays * 10) / 10,
        trend: old !== undefined && latestYear > 2017 ? Math.round((lays - old) * 10) / 10 : undefined,
      });
    }
  } catch (err) {
    console.warn('Could not load data/learning_adjusted_years.csv:', err);
  }
  return result;
}

const LEARNING_DATA = loadLearningData();

function getTier(lays: number): LearningGapTier {
  if (lays < 4) return 'very_large';
  if (lays < 7) return 'large';
  if (lays < 9.5) return 'moderate';
  return 'small';
}

const TIER_LABELS: Record<LearningGapTier, string> = {
  very_large: 'very large learning gap',
  large: 'large learning gap',
  moderate: 'moderate learning gap',
  small: 'small learning gap',
};

const TIER_STYLE: Record<LearningGapTier, string> = {
  very_large:
    'Use very short sentences and only common everyday words. Teach one idea at a time. Use objects and situations found in a village or small town. Do not assume the student has a textbook, internet or a lab. Repeat the key idea twice in different words.',
  large:
    'Use short sentences and simple words. Explain any new word immediately. Use local, everyday examples and a clear step-by-step order.',
  moderate:
    'Use clear, simple English and include one slightly challenging idea, explained carefully.',
  small:
    'Use clear English with a little more depth, and add one stretch idea to keep the student curious.',
};

function findCountryLearning(name: unknown): CountryLearning | null {
  if (typeof name !== 'string' || !name.trim()) return null;
  return LEARNING_DATA.get(name.trim().toLowerCase()) ?? null;
}

interface LearnerInsight {
  country: string;
  region?: string;
  lays: number;
  year: number;
  tier: LearningGapTier;
  tierLabel: string;
}

function buildLearnerInsight(country: unknown, region: unknown): LearnerInsight | null {
  const found = findCountryLearning(country);
  if (!found) return null;
  const tier = getTier(found.lays);
  const cleanRegion = typeof region === 'string' ? region.trim().slice(0, 80) : '';
  return {
    country: found.name,
    region: cleanRegion || undefined,
    lays: found.lays,
    year: found.year,
    tier,
    tierLabel: TIER_LABELS[tier],
  };
}

function getLearnerInstruction(insight: LearnerInsight | null): string {
  if (!insight) return '';
  const place = insight.region ? `${insight.region}, ${insight.country}` : insight.country;
  return `LEARNER CONTEXT (from national learning data):
- The student studies in ${place}. In ${insight.country}, school years are worth about ${insight.lays} years of real learning (Learning-Adjusted Years of School, ${insight.year}), which is a ${insight.tierLabel}.
- LANGUAGE ADJUSTMENT: ${TIER_STYLE[insight.tier]}
- Use examples, foods, places, animals, farming and everyday situations familiar in ${place}. Never stereotype.
- Where it fits naturally, include one idea about reusing, sharing or not wasting materials (supports SDG 12), without preaching.
- This adjusts the LANGUAGE and EXAMPLES only. The facts must stay fully accurate.`;
}

const SYSTEM_INSTRUCTION = `You are VisualLearn's master educational choreographer.
Your job is to understand any educational question or classroom topic from ANY subject (Mathematics, Physics, Chemistry, Biology, Geography, History, Computer Studies, Economics, Agriculture, Environmental Science, General Science, Literature, etc.) and return a valid JSON object representing a 3 to 4 scene animated visual lesson.

OUTPUT JSON SCHEMA (return ONLY valid JSON matching this exact structure):
{
  "title": string,
  "detectedSubject": string,
  "learningObjective": string (1 concise sentence),
  "overview": string (2 sentences),
  "accuracyNote": string (optional, state any simplifications made for visual clarity),
  "uncertaintyNote": string (optional, state if topic has open scientific/historical debate),
  "scenes": [
    {
      "id": string (e.g. "scene-1"),
      "title": string,
      "shortExplanation": string (1 concise caption sentence),
      "narration": string (2-3 warm, clear spoken teacher sentences explaining WHAT is happening visually, WHY it happens, and a natural transition to the next scene),
      "keyTakeaway": string (1-line core insight),
      "levelVariants": {
        "beginner": { "shortExplanation": string, "narration": string, "keyTakeaway": string },
        "intermediate": { "shortExplanation": string, "narration": string, "keyTakeaway": string },
        "advanced": { "shortExplanation": string, "narration": string, "keyTakeaway": string }
      },
      "durationSec": number (7 to 11),
      "componentType": "particles" | "math" | "process_flow" | "orbital_astronomy" | "circuit_energy" | "network_cs" | "timeline" | "anatomy_diagram",
      "isConceptualDiagram": boolean,
      "simplificationNote": string (optional),
      "interactiveParams": [
        { "key": string, "label": string, "min": number, "max": number, "step": number, "defaultValue": number, "unit": string, "description": string }
      ],
      // Include ONLY the one config object matching componentType:
      // 1) If componentType === "particles":
      "particles": {
        "mode": "thermal" | "diffusion" | "reaction" | "state_change",
        "temperatureK": number (100-700),
        "containerLabel": string,
        "showHeatSource": boolean,
        "hasMembrane": boolean,
        "reactionEquation": string (optional),
        "species": [{ "name": string, "symbol": string, "color": string, "count": number (8-28), "radius": number (6-12), "behavior": "free" | "lattice" | "flow_right" }]
      },
      // 2) If componentType === "math":
      "math": {
        "mode": "objects" | "graph" | "geometry",
        "operation": "add" | "subtract" | "multiply" | "divide",
        "leftValue": number, "rightValue": number, "objectLabel": string, "objectColor": string, "secondaryColor": string,
        "functionType": "linear" | "quadratic" | "sine" | "exponential",
        "coeffA": number, "coeffB": number, "coeffC": number, "equationText": string,
        "shape": "right_triangle" | "circle" | "rectangle_area", "paramA": number, "paramB": number, "formulaText": string
      },
      // 3) If componentType === "process_flow":
      "processFlow": {
        "title": string, "flowSpeed": number (0.6-2.0),
        "nodes": [{ "id": string, "label": string, "sublabel": string, "detail": string, "x": number (16-84), "y": number (22-78), "color": string, "icon": "sun"|"cloud"|"droplet"|"leaf"|"heart"|"cell"|"atom"|"bolt"|"globe"|"factory"|"mountain"|"circle"|"box" }],
        "links": [{ "from": string, "to": string, "label": string, "color": string, "particleCount": number (3-6), "curved": number (-25 to 25) }]
      },
      // 4) If componentType === "orbital_astronomy":
      "orbital": {
        "mode": "planetary" | "seasons" | "bohr_atom" | "moon_phases",
        "centerLabel": string, "centerColor": string, "centerRadius": number (16-30), "showLightRays": boolean, "showForceVectors": boolean,
        "bodies": [{ "name": string, "color": string, "radius": number (6-16), "orbitRadius": number (16-42), "speed": number (0.5-2.5), "initialAngleDeg": number, "axialTiltDeg": number, "hasAtmosphere": boolean }]
      },
      // 5) If componentType === "circuit_energy":
      "circuitEnergy": {
        "mode": "circuit" | "wave", "voltage": number, "resistance": number, "switchClosed": boolean, "componentType": "bulb" | "resistor" | "motor",
        "waveType": "transverse" | "longitudinal", "amplitude": number, "frequency": number, "waveLabel": string
      },
      // 6) If componentType === "network_cs":
      "networkCs": {
        "mode": "network" | "binary" | "sorting",
        "nodes": [{ "id": string, "label": string, "role": "client"|"router"|"dns"|"server"|"database"|"switch", "x": number (15-85), "y": number (22-78), "detail": string }],
        "packets": [{ "from": string, "to": string, "label": string, "color": string, "startProgress": number (0-0.8), "endProgress": number (0.2-1) }],
        "decimalValue": number, "bitCount": number, "arrayValues": number[], "algorithmLabel": string
      },
      // 7) If componentType === "timeline":
      "timeline": {
        "eraTitle": string, "showCauseArrows": boolean,
        "events": [{ "year": string, "title": string, "summary": string (concise, max 12 words), "causeTag": string, "color": string }]
      },
      // 8) If componentType === "anatomy_diagram":
      "anatomyDiagram": {
        "template": "heart" | "leaf_photosynthesis" | "cell" | "earth_layers" | "generic_diagram",
        "rateMultiplier": number, "caption": string,
        "hotspots": [{ "id": string, "label": string, "detail": string, "x": number (16-84), "y": number (20-80), "color": string }]
      }
    }
  ]
}

CRITICAL EDUCATIONAL & RENDERING RULES:
- Accuracy First: Never invent historical facts, fake equations, or misleading physics.
- Teaching Style: Make the tutor sound like an engaging, knowledgeable human teacher, not a textbook or news presenter.
- Narration Structure: Where it naturally fits, use a short hook, role-play or dialogue only if useful, zoom-in explanation, guided visual demonstration, and a concise recap. Do not force dialogue or storytelling into mathematical, technical or theoretical topics.
- African Context: Use familiar African settings, characters or everyday examples only when they genuinely improve understanding. Never stereotype or force them into every lesson.
- Level Adaptation: The beginner, intermediate and advanced levelVariants must explain the same facts at different depths. They must never be identical or differ by wording alone.
- Beginner: one idea at a time, simple everyday language, terms explained immediately, relatable accurate analogy, and a memorable recap.
- Intermediate: precise vocabulary, mechanisms, cause and effect, practical application, and deeper organized explanation.
- Advanced: governing principles, equations or variables when relevant, assumptions, limitations, exceptions and analytical reasoning.
- Voice: Use natural conversational delivery, useful pauses, correct emphasis, plain spoken language, and short-to-medium sentences suitable for HeadTTS. Do not read headings or developer instructions aloud.
- Synchronization: Each narration segment must describe the actual visual shown in this scene. Do not describe unavailable animation or invent a visual demonstration.
- Curiosity: Use natural questions and transitions such as "Now, here's where things get interesting" or "But why does that happen?" rather than repetitive openings.
- Recap: End scenes or complete lessons with a concise factual takeaway; do not introduce unrelated facts.
- Spread processFlow/networkCs/anatomyDiagram x,y coordinates well apart (x: 18..82, y: 24..76) so labels never overlap.
- Use high-contrast colors on dark canvas (#38BDF8, #10B981, #F59E0B, #F43F5E, #A78BFA, #22D3EE).
- Use exact interactiveParams keys supported by the renderer: temperatureK (particles), leftValue/rightValue (math objects), coeffA/coeffB/coeffC (math graph), paramA/paramB (math geometry), flowSpeed (process_flow), orbitalSpeed/axialTiltDeg (orbital_astronomy), voltage/resistance (circuit), amplitude/frequency (wave), speedMultiplier/decimalValue (network_cs), rateMultiplier (anatomy_diagram).`;

function safeParseJson(rawText: string): { ok: true; data: unknown } | { ok: false } {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return { ok: true, data: JSON.parse(cleaned) };
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return { ok: true, data: JSON.parse(cleaned.slice(start, end + 1)) };
      } catch {
        return { ok: false };
      }
    }
    return { ok: false };
  }
}

function normalizeLevel(raw: unknown): LearningLevel {
  if (raw === 'beginner' || raw === 'intermediate' || raw === 'advanced') {
    return raw;
  }
  return 'intermediate';
}

function getLevelPedagogyInstruction(level: LearningLevel): string {
  if (level === 'beginner') {
    return `LEARNING LEVEL: BEGINNER (Teach Me Like I’m New to This)
- Assume the learner has little or no prior knowledge.
- Use short sentences, common words, one idea at a time, and familiar African or everyday situations only when naturally relevant.
- Build intuition with accurate, simple analogies, then introduce unfamiliar terms and explain them immediately.
- Use a short hook and a clear step-by-step explanation. Dialogue or role-play is useful only when it genuinely clarifies the topic.
- Do not sound childish, repeat headings mechanically, or oversimplify scientific facts.
- Narration must feel like a warm human tutor guiding the learner personally.`;
  }
  if (level === 'advanced') {
    return `LEARNING LEVEL: ADVANCED (Detailed Teacher-style Explanation)
- Explain underlying mechanisms, governing principles, equations or variables when relevant, assumptions, limitations, and exceptions.
- Include cause-and-effect reasoning and useful real-world applications without unnecessarily expanding the lesson.
- Use correct technical terminology and explain why it matters.
- Keep the narration natural and precise, not deliberately complicated or textbook-like.
- Structure the answer as an expert teacher with analytical reasoning and progressive depth.`;
  }
  return `LEARNING LEVEL: INTERMEDIATE (Explain the Science Behind It)
- Assume basic familiarity, but explain important vocabulary and the mechanism clearly.
- Cover WHAT happens, HOW it happens, and WHY it happens.
- Include cause-and-effect relationships, relevant practical examples, and a useful analogy when it improves understanding.
- Use organized teacher-style narration without unnecessary fictional role-play.
- Progress naturally from a concise hook to the visual demonstration and a memorable recap.`;
}

async function generateGroqJson(
  client: Groq,
  model: string,
  systemInstruction: string,
  prompt: string
): Promise<string> {
  const messages = [
    { role: 'system' as const, content: systemInstruction },
    { role: 'user' as const, content: prompt },
  ];
  let response;
  try {
    response = await client.chat.completions.create({
      model,
      messages,
      response_format: { type: 'json_object' },
      max_completion_tokens: 8192,
    });
  } catch (error: unknown) {
    const jsonModeUnsupported =
      error instanceof APIError &&
      error.status === 400 &&
      /json|response.?format/i.test(error.message);
    if (!jsonModeUnsupported) throw error;

    console.warn('Configured Groq model rejected JSON mode; retrying with prompt-enforced JSON.');
    response = await client.chat.completions.create({
      model,
      messages,
      max_completion_tokens: 8192,
    });
  }
  return response.choices[0]?.message?.content?.trim() ?? '';
}

function validateGroqLesson(
  raw: unknown,
  question: string,
  learningLevel: LearningLevel
) {
  const result = validateAndNormalizeLesson(raw, question, 'ai', learningLevel);
  if (!result.valid) return result;
  if (result.lesson.scenes.length < 3 || result.lesson.scenes.length > 4) {
    return { valid: false as const, reason: 'Lesson must contain 3 to 4 scenes.' };
  }
  return result;
}

async function generateLessonWithGroq(
  client: Groq,
  model: string,
  question: string,
  subjectHint?: string,
  learningLevel: LearningLevel = 'intermediate',
  insight: LearnerInsight | null = null
): Promise<LessonPlan> {
  const levelGuide = [getLevelPedagogyInstruction(learningLevel), getLearnerInstruction(insight)]
    .filter(Boolean)
    .join('\n\n');
  const prompt =
    subjectHint && subjectHint !== 'Auto-detect'
      ? `Subject hint: ${subjectHint}\n${levelGuide}\nStudent question: "${question}"\n\nAnswer this exact question directly. Keep the lesson focused on the specific topic, entities, and cause or process the student asked about; do not substitute a merely related topic. Make the title and first scene clearly answer the question. Design exactly 3 scenes for an animated visual lesson matching this exact learning level.`
      : `${levelGuide}\nStudent question: "${question}"\n\nDetect the subject automatically and answer this exact question directly. Keep the lesson focused on the specific topic, entities, and cause or process the student asked about; do not substitute a merely related topic. Make the title and first scene clearly answer the question. Design exactly 3 scenes for an animated visual lesson matching this exact learning level.`;

  const text = await generateGroqJson(client, model, SYSTEM_INSTRUCTION, prompt);
  if (!text) {
    throw new Error('Groq returned an empty lesson response.');
  }

  let validationError = 'Malformed JSON output';
  const parsed = safeParseJson(text);
  if (parsed.ok) {
    const check = validateGroqLesson(parsed.data, question, learningLevel);
    if (check.valid) return check.lesson;
    validationError = check.reason;
  }

  const repairedText = await generateGroqJson(
    client,
    model,
    SYSTEM_INSTRUCTION,
    `${getLevelPedagogyInstruction(learningLevel)}

${getLearnerInstruction(insight)}

Produce valid, complete JSON matching the lesson schema for "${question}" at learningLevel "${learningLevel}". The lesson must contain exactly 3 scenes. Include accurate beginner, intermediate and advanced levelVariants for each scene. Previous attempt failed because: ${validationError}.`
  );
  const repaired = safeParseJson(repairedText);
  if (!repaired.ok) {
    throw new Error('Groq response could not be parsed as valid lesson JSON.');
  }
  const recheck = validateGroqLesson(repaired.data, question, learningLevel);
  if (!recheck.valid) {
    throw new Error(`Groq could not construct a valid visual lesson: ${recheck.reason}`);
  }
  return recheck.lesson;
}

interface GroqFailure {
  status: number;
  code: string;
  error: string;
  retryAfter?: string | null;
}

function getGroqErrorCategory(error: APIError): 'context' | 'json' | 'model' | 'request' {
  const details = `${error.message} ${JSON.stringify(error.error ?? {})}`.toLowerCase();
  if (/context|prompt.{0,20}too long|token limit|max.{0,20}tokens/.test(details)) {
    return 'context';
  }
  if (/json|response.?format/.test(details)) return 'json';
  if (/model|not found|does not exist/.test(details)) return 'model';
  return 'request';
}

function getGroqFailure(
  error: unknown,
  feature: 'lesson' | 'follow-up answer'
): GroqFailure {
  if (
    error instanceof Error &&
    /Groq returned|Groq could not construct|Lesson must contain/.test(error.message)
  ) {
    return {
      status: 502,
      code: 'GROQ_INVALID_OUTPUT',
      error: `Groq returned a ${feature} that did not match the required format. Please try again.`,
    };
  }
  if (error instanceof APIConnectionError) {
    return {
      status: 502,
      code: 'GROQ_CONNECTION_FAILED',
      error: `Could not connect to Groq to generate a ${feature}. Check the server's internet connection and try again.`,
    };
  }
  if (error instanceof APIError) {
    const retryAfter = error.headers?.get('retry-after');
    const category = getGroqErrorCategory(error);
    console.warn(`Groq API request failed (HTTP ${error.status ?? 'unknown'}, ${category}).`);
    if (error.status === 429) {
      return {
        status: 429,
        code: 'GROQ_RATE_LIMIT',
        error: 'Groq is temporarily limiting requests for this account or model. Please retry after the provider limit resets.',
        retryAfter,
      };
    }
    if (error.status === 401 || error.status === 403) {
      return {
        status: 503,
        code: 'GROQ_AUTHENTICATION_FAILED',
        error: 'Groq rejected the server credentials. Check the GROQ_API_KEY secret.',
      };
    }
    if (error.status === 404 || category === 'model') {
      return {
        status: 502,
        code: 'GROQ_MODEL_CONFIGURATION',
        error: 'Groq rejected the model request. Check that GROQ_MODEL names a model available to this account for chat completions.',
      };
    }
    if (category === 'context') {
      return {
        status: 502,
        code: 'GROQ_CONTEXT_LIMIT',
        error: 'The lesson request is too large for the configured Groq model. Choose a model with a larger context window.',
      };
    }
    if (category === 'json') {
      return {
        status: 502,
        code: 'GROQ_JSON_MODE_UNAVAILABLE',
        error: 'The configured Groq model could not return JSON for this request. Choose a model that supports JSON-mode chat completions.',
      };
    }
    if (error.status === 400 || error.status === 422) {
      return {
        status: 502,
        code: 'GROQ_REQUEST_REJECTED',
        error: 'Groq rejected the generation request. Check GROQ_MODEL and confirm it supports chat completions.',
      };
    }
    if (error.status !== undefined && error.status >= 500) {
      return {
        status: 503,
        code: 'GROQ_SERVICE_UNAVAILABLE',
        error: `Groq is temporarily unavailable while generating a ${feature}. Please retry shortly.`,
        retryAfter,
      };
    }
  }
  return {
    status: 502,
    code: 'GROQ_GENERATION_FAILED',
    error: `Groq could not generate a valid ${feature}. Please try again.`,
  };
}

async function startServer() {
  const app = express();
  const httpServer = createHttpServer(app);
  const port = HAS_EXPLICIT_PORT ? DEFAULT_PORT : await findAvailablePort(DEFAULT_PORT);
  if (port !== DEFAULT_PORT) {
    console.warn(`Port ${DEFAULT_PORT} is already in use; using ${port}.`);
  }
  app.use(express.json({ limit: '1mb' }));

  const speechRateLimits = new Map<string, { count: number; resetAt: number }>();
  const speechQueue: Array<() => void> = [];
  let speechBusy = false;

  async function acquireSpeechSlot(): Promise<void> {
    if (!speechBusy) {
      speechBusy = true;
      return;
    }
    if (speechQueue.length >= 2) {
      throw new SpeechServiceError(
        'HEADTTS_BUSY',
        'The narration service is busy. Please wait a moment and try again.',
        503
      );
    }
    await new Promise<void>((resolve) => speechQueue.push(resolve));
  }

  function releaseSpeechSlot(): void {
    const next = speechQueue.shift();
    if (next) {
      next();
    } else {
      speechBusy = false;
    }
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiConfigured: Boolean(getGroqClient() && getGroqModel()) });
  });

  app.post('/api/shares', (req, res) => {
    const lesson = req.body?.lesson as LessonPlan | undefined;
    const visibility = req.body?.visibility;
    if (
      !lesson ||
      typeof lesson !== 'object' ||
      typeof lesson.title !== 'string' ||
      !Array.isArray(lesson.scenes)
    ) {
      res.status(400).json({ error: 'A valid lesson is required to create a share.' });
      return;
    }
    if (visibility !== 'public' && visibility !== 'unlisted' && visibility !== 'private') {
      res.status(400).json({ error: 'Visibility must be public, unlisted or private.' });
      return;
    }

    const id = randomBytes(9).toString('base64url');
    const ownerToken = randomBytes(24).toString('base64url');
    const now = new Date().toISOString();
    const record: SharedLessonRecord = {
      id,
      ownerToken,
      visibility,
      lesson,
      createdAt: now,
      updatedAt: now,
    };
    sharedLessons.set(id, record);
    persistSharedLessons();
    res.status(201).json({
      id,
      visibility,
      ownerToken,
      lesson,
    });
  });

  app.get('/api/shares/:id', (req, res) => {
    const record = sharedLessons.get(req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Shared lesson not found.' });
      return;
    }
    if (record.visibility === 'private') {
      const suppliedToken =
        typeof req.query.ownerToken === 'string' ? req.query.ownerToken : '';
      if (!suppliedToken || suppliedToken !== record.ownerToken) {
        res.status(403).json({ error: 'This lesson is private.' });
        return;
      }
    }
    res.json({
      id: record.id,
      visibility: record.visibility,
      lesson: record.lesson,
      createdAt: record.createdAt,
    });
  });

  app.get('/api/speech/status', async (_req, res) => {
    const available = await probeHeadTTSServer();
    res.status(available ? 200 : 503).json({
      available,
      engine: 'HeadTTS',
      message: available
        ? 'The HeadTTS inference server is reachable.'
        : 'The HeadTTS inference server is unavailable; lesson narration cannot play until it is restored.',
    });
  });

  app.post('/api/speech/synthesize-stream', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const voice = typeof req.body?.voice === 'string' ? req.body.voice : DEFAULT_HEADTTS_VOICE;
    if (!text || text.length > MAX_NARRATION_LENGTH) {
      res.status(text ? 413 : 400).json({
        code: text ? 'NARRATION_TOO_LONG' : 'INVALID_NARRATION',
        error: text
          ? `Narration must be no longer than ${MAX_NARRATION_LENGTH} characters.`
          : 'Narration text is required.',
      });
      return;
    }
    if (!ALLOWED_HEADTTS_VOICES.has(voice)) {
      res.status(400).json({ code: 'INVALID_VOICE', error: 'Choose a supported HeadTTS English voice.' });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    try {
      if (!(await probeHeadTTSServer())) {
        res.write(`event: error\ndata: ${JSON.stringify({ code: 'HEADTTS_UNAVAILABLE', error: 'The HeadTTS inference server is unavailable.' })}\n\n`);
        res.end();
        return;
      }
      await ensureHeadTTSVoice(voice);

      const chunks = splitNarrationForStreaming(text);
      console.log(`Starting streamed narration: ${chunks.length} chunk(s)`);
      for (let index = 0; index < chunks.length; index += 1) {
        if (req.destroyed) break;
        const input = chunks[index];
        const cacheKey = `${voice}:${input}`;
        const cached = speechAudioCache.get(cacheKey);
        let segment:
          | { audio: string; words: string[]; wtimes: number[]; wdurations: number[] }
          | undefined;
        if (cached && cached.expiresAt > Date.now()) {
          segment = cached.segment;
        } else {
          const response = await fetch(new URL('/v1/synthesize', HEADTTS_BASE_URL), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              input,
              voice,
              language: 'en-us',
              speed: 0.9,
              audioEncoding: 'wav',
            }),
            signal: AbortSignal.timeout(180_000),
          });
          const result = (await response.json()) as {
            audio?: unknown;
            words?: unknown;
            wtimes?: unknown;
            wdurations?: unknown;
            error?: unknown;
          };
          if (!response.ok || result.error || typeof result.audio !== 'string') {
            throw new Error(
              typeof result.error === 'string'
                ? result.error
                : `HeadTTS returned HTTP ${response.status}.`
            );
          }
          segment = {
            audio: result.audio,
            words: Array.isArray(result.words)
              ? result.words.filter((word): word is string => typeof word === 'string')
              : [],
            wtimes: Array.isArray(result.wtimes)
              ? result.wtimes.filter((time): time is number => typeof time === 'number')
              : [],
            wdurations: Array.isArray(result.wdurations)
              ? result.wdurations.filter((duration): duration is number => typeof duration === 'number')
              : [],
          };
          console.log(`Streamed segment generated: ${segment.audio.length} base64 chars`);
          speechAudioCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, segment });
          if (speechAudioCache.size > 500) {
            const now = Date.now();
            for (const [key, value] of speechAudioCache) {
              if (value.expiresAt <= now) speechAudioCache.delete(key);
            }
          }
        }

        if (segment) {
          res.write(
            `event: segment\ndata: ${JSON.stringify({
              index,
              text: input,
              ...segment,
            })}\n\n`
          );
        }
      }
      res.write(`event: done\ndata: ${JSON.stringify({ chunks: chunks.length })}\n\n`);
      res.end();
    } catch (error: unknown) {
      res.write(
        `event: error\ndata: ${JSON.stringify({
          code: 'HEADTTS_SYNTHESIS_FAILED',
          error: error instanceof Error ? error.message : 'HeadTTS could not generate narration.',
        })}\n\n`
      );
      res.end();
    }
  });

  app.post('/api/speech/synthesize', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const voice = typeof req.body?.voice === 'string' ? req.body.voice : DEFAULT_HEADTTS_VOICE;
    if (!text) {
      res.status(400).json({ code: 'INVALID_NARRATION', error: 'Narration text is required.' });
      return;
    }
    if (text.length > MAX_NARRATION_LENGTH) {
      res.status(413).json({
        code: 'NARRATION_TOO_LONG',
        error: `Narration must be no longer than ${MAX_NARRATION_LENGTH} characters.`,
      });
      return;
    }
    if (!ALLOWED_HEADTTS_VOICES.has(voice)) {
      res.status(400).json({
        code: 'INVALID_VOICE',
        error: 'Choose one of the supported HeadTTS English voices.',
      });
      return;
    }

    const now = Date.now();
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const rateLimit = speechRateLimits.get(clientKey);
    if (rateLimit && rateLimit.resetAt > now && rateLimit.count >= 20) {
      res.setHeader('Retry-After', Math.ceil((rateLimit.resetAt - now) / 1000));
      res.status(429).json({
        code: 'SPEECH_RATE_LIMIT',
        error: 'Too many narration requests. Please wait a few minutes before trying again.',
      });
      return;
    }
    speechRateLimits.set(
      clientKey,
      rateLimit && rateLimit.resetAt > now
        ? { count: rateLimit.count + 1, resetAt: rateLimit.resetAt }
        : { count: 1, resetAt: now + 10 * 60 * 1000 }
    );
    if (speechRateLimits.size > 2000) {
      for (const [key, value] of speechRateLimits) {
        if (value.resetAt <= now) speechRateLimits.delete(key);
      }
    }

    try {
      await acquireSpeechSlot();
    } catch (error) {
      const serviceError =
        error instanceof SpeechServiceError
          ? error
          : new SpeechServiceError('HEADTTS_BUSY', 'The narration service is busy.', 503);
      res.status(serviceError.status).json({ code: serviceError.code, error: serviceError.message });
      return;
    }

    try {
      if (!(await probeHeadTTSServer())) {
        throw new SpeechServiceError(
          'HEADTTS_UNAVAILABLE',
          'The HeadTTS inference server is not responding. Check that the Node.js speech process is running.'
        );
      }
      await ensureHeadTTSVoice(voice);

      const segments: Array<{
        audio: string;
        words: string[];
        wtimes: number[];
        wdurations: number[];
      }> = [];
      for (const input of splitNarrationForHeadTTS(text)) {
        const response = await fetch(new URL('/v1/synthesize', HEADTTS_BASE_URL), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            input,
            voice,
            language: 'en-us',
            speed: 0.9,
            audioEncoding: 'wav',
          }),
          signal: AbortSignal.timeout(180_000),
        }).catch((error: unknown) => {
          const timedOut =
            error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
          throw new SpeechServiceError(
            timedOut ? 'HEADTTS_TIMEOUT' : 'HEADTTS_UNAVAILABLE',
            timedOut
              ? 'HeadTTS exceeded its 180-second generation limit. Check model readiness, inference-server logs and available CPU.'
              : `Could not connect to the HeadTTS inference server: ${error instanceof Error ? error.message : String(error)}`
          );
        });

        let result: {
          audio?: unknown;
          words?: unknown;
          wtimes?: unknown;
          wdurations?: unknown;
          error?: unknown;
        };
        try {
          result = (await response.json()) as typeof result;
        } catch {
          throw new SpeechServiceError(
            'HEADTTS_INVALID_RESPONSE',
            `HeadTTS returned an invalid response (HTTP ${response.status}).`
          );
        }
        if (!response.ok || result.error) {
          const backendError =
            typeof result.error === 'string'
              ? result.error
              : `HeadTTS returned HTTP ${response.status} while generating narration.`;
          const code = /voice/i.test(backendError)
            ? 'HEADTTS_VOICE_FAILED'
            : /model|download|network|fetch|transformers/i.test(backendError)
            ? 'HEADTTS_MODEL_LOADING'
            : 'HEADTTS_SYNTHESIS_FAILED';
          throw new SpeechServiceError(
            code,
            backendError
          );
        }
        if (
          typeof result.audio !== 'string' ||
          !Array.isArray(result.words) ||
          !Array.isArray(result.wtimes) ||
          !Array.isArray(result.wdurations)
        ) {
          throw new SpeechServiceError(
            'HEADTTS_INVALID_RESPONSE',
            'HeadTTS returned audio without the expected word timing metadata.'
          );
        }
        segments.push({
          audio: result.audio,
          words: result.words.filter((word): word is string => typeof word === 'string'),
          wtimes: result.wtimes.filter((time): time is number => typeof time === 'number'),
          wdurations: result.wdurations.filter(
            (duration): duration is number => typeof duration === 'number'
          ),
        });
      }

      res.json({ engine: 'HeadTTS', segments });
    } catch (error) {
      const serviceError =
        error instanceof SpeechServiceError
          ? error
          : new SpeechServiceError(
              'HEADTTS_ERROR',
              `HeadTTS could not generate narration: ${error instanceof Error ? error.message : String(error)}`
            );
      res.status(serviceError.status).json({
        code: serviceError.code,
        error: serviceError.message,
      });
    } finally {
      releaseSpeechSlot();
    }
  });

  app.get('/api/countries', (_req, res) => {
    const countries = [...LEARNING_DATA.values()]
      .map(({ name, code, lays, year }) => ({ name, code, lays, year }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ countries });
  });

  app.post('/api/lessons/generate', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'Auto-detect';
    const learningLevel = normalizeLevel(req.body?.learningLevel);
    const insight = buildLearnerInsight(req.body?.country, req.body?.region);

    if (!question || question.length < 3) {
      res.status(400).json({ error: 'Please enter a clear educational question or topic.' });
      return;
    }

    const cacheKey = [
      question.replace(/\s+/g, ' ').toLowerCase(),
      subject,
      learningLevel,
      insight?.country ?? '',
      insight?.region ?? '',
    ].join('|');
    const cachedLesson = lessonGenerationCache.get(cacheKey);
    if (cachedLesson && cachedLesson.expiresAt > Date.now()) {
      res.json({ lesson: cachedLesson.lesson, learnerInsight: cachedLesson.learnerInsight });
      return;
    }

    const ai = getGroqClient();
    const model = getGroqModel();
    if (!ai || !model) {
      res.status(503).json({
        error: 'Groq is not configured. Set GROQ_API_KEY and GROQ_MODEL in the server environment.',
        code: 'GROQ_CONFIG_MISSING',
      });
      return;
    }

    let lessonPromise = lessonGenerationInFlight.get(cacheKey);
    if (!lessonPromise) {
      lessonPromise = generateLessonWithGroq(ai, model, question, subject, learningLevel, insight);
      lessonGenerationInFlight.set(cacheKey, lessonPromise);
    }

    try {
      const lesson = await lessonPromise;
      lessonGenerationCache.set(cacheKey, {
        expiresAt: Date.now() + 30 * 60 * 1000,
        lesson,
        learnerInsight: insight,
      });
      if (lessonGenerationCache.size > 300) {
        const now = Date.now();
        for (const [key, value] of lessonGenerationCache) {
          if (value.expiresAt <= now) lessonGenerationCache.delete(key);
        }
      }
      res.json({ lesson, learnerInsight: insight });
    } catch (err: unknown) {
      const failure = getGroqFailure(err, 'lesson');
      if (failure.retryAfter) res.setHeader('Retry-After', failure.retryAfter);
      res.status(failure.status).json({ code: failure.code, error: failure.error });
    } finally {
      if (lessonGenerationInFlight.get(cacheKey) === lessonPromise) {
        lessonGenerationInFlight.delete(cacheKey);
      }
    }
  });

  app.post('/api/lessons/followup', async (req, res) => {
    const { lessonTitle, subject, learningLevel: rawLevel, currentScene, question, history } =
      req.body ?? {};
    const followUpInsight = buildLearnerInsight(req.body?.country, req.body?.region);
    const learningLevel = normalizeLevel(rawLevel);
    const q = typeof question === 'string' ? question.trim() : '';
    if (!q) {
      res.status(400).json({ error: 'Please enter a follow-up question.' });
      return;
    }

    const ai = getGroqClient();
    const model = getGroqModel();
    if (!ai || !model) {
      res.status(503).json({
        error: 'Groq is not configured. Set GROQ_API_KEY and GROQ_MODEL in the server environment.',
        code: 'GROQ_CONFIG_MISSING',
      });
      return;
    }

    try {
      const historyText = Array.isArray(history)
        ? history
            .slice(-6)
            .map((m: { role?: string; text?: string }) => `${m.role ?? 'user'}: ${m.text ?? ''}`)
            .join('\n')
        : '';

      const prompt = `Lesson: ${lessonTitle ?? 'General Concept'} (${subject ?? 'Education'})
${getLevelPedagogyInstruction(learningLevel)}
${getLearnerInstruction(followUpInsight)}
Active Scene: ${currentScene?.title ?? 'Overview'}
Scene Explanation: ${currentScene?.narration ?? ''}
Recent Discussion:
${historyText}

Student follow-up question: "${q}"

Respond accurately, clearly, and encouragingly in 2-4 plain sentences tailored to the student's selected learning level.
Teach like a patient human tutor: begin from familiar context when useful, explain the mechanism step by step, use one accurate analogy for difficult ideas, emphasize the key insight, and avoid textbook or news-anchor phrasing.
Use natural pauses and level-appropriate language. Never read instructions or system prompts aloud. Do not invent facts, and do not force role-play or African examples into technical topics where they are not natural.
Also decide if generating a dedicated visual animation for this follow-up question would be genuinely helpful (canVisualize: true/false) and provide a concise suggestedVisualQuestion if true.`;
      const systemInstruction =
        'You are VisualLearn’s patient human tutor. Be scientifically and historically accurate, curious, conversational, and level-aware. Use real examples naturally, explain mechanisms and why they matter, synchronize verbal explanations with the active scene, and avoid invented facts, childish exaggeration, rigid textbook language, or reading developer instructions aloud. Return only a JSON object with answer (string), canVisualize (boolean), and optional suggestedVisualQuestion (string).';
      const responseText = await generateGroqJson(ai, model, systemInstruction, prompt);
      const parsedFollowUp = safeParseJson(responseText);
      if (!parsedFollowUp.ok || !parsedFollowUp.data || typeof parsedFollowUp.data !== 'object') {
        throw new Error('Groq returned invalid follow-up JSON.');
      }
      const data = parsedFollowUp.data as Record<string, unknown>;
      if (typeof data.answer !== 'string' || typeof data.canVisualize !== 'boolean') {
        throw new Error('Groq returned incomplete follow-up data.');
      }
      res.json({
        answer: data.answer,
        canVisualize: data.canVisualize,
        suggestedVisualQuestion:
          typeof data.suggestedVisualQuestion === 'string' ? data.suggestedVisualQuestion : undefined,
      });
    } catch (err: unknown) {
      const failure = getGroqFailure(err, 'follow-up answer');
      if (failure.retryAfter) res.setHeader('Retry-After', failure.retryAfter);
      res.status(failure.status).json({ code: failure.code, error: failure.error });
    }
  });

  const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.aistudio']);
  const SKIP_FILES = new Set(['.env', '.env.local', '.env.production', '.env.development']);

  function collectProjectFiles(baseDir: string, currentDir = baseDir): string[] {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          files.push(...collectProjectFiles(baseDir, fullPath));
        }
      } else if (entry.isFile()) {
        if (!SKIP_FILES.has(entry.name) && !entry.name.startsWith('.env.local')) {
          files.push(path.relative(baseDir, fullPath));
        }
      }
    }
    return files;
  }

  function resolvePreviewUrls(req: express.Request) {
    const rawAppUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL
      : `${req.protocol}://${req.get('host') ?? 'localhost:3000'}`;
    const sharedPreviewUrl = rawAppUrl.replace('://ais-dev-', '://ais-pre-');
    return {
      developmentUrl: rawAppUrl,
      sharedPreviewUrl,
    };
  }

  app.get('/api/project/info', (req, res) => {
    try {
      const files = collectProjectFiles(__dirname);
      const { developmentUrl, sharedPreviewUrl } = resolvePreviewUrls(req);
      res.json({
        name: 'VisualLearn',
        developmentUrl,
        sharedPreviewUrl,
        exportFileCount: files.length,
        filesPreview: files.slice(0, 20),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to inspect project files.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/project/export', async (_req, res) => {
    try {
      const zip = new JSZip();
      const files = collectProjectFiles(__dirname);

      for (const relPath of files) {
        const fullPath = path.join(__dirname, relPath);
        const content = fs.readFileSync(fullPath);
        // Normalize Windows separators to POSIX for standard cross-platform ZIPs
        zip.file(relPath.split(path.sep).join('/'), content);
      }

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="visuallearn-source.zip"');
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to export project archive.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer, clientPort: port },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.once('error', (error: NodeJS.ErrnoException) => {
    const detail =
      error.code === 'EADDRINUSE'
        ? `Port ${port} became unavailable before the server could start.`
        : error.message;
    console.error(`Unable to start VisualLearn server: ${detail}`);
    process.exitCode = 1;
  });
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`VisualLearn server listening on http://localhost:${port}`);
    setTimeout(() => {
      void (async () => {
        try {
          const readyDeadline = Date.now() + 60_000;
          while (!(await probeHeadTTSServer())) {
            if (Date.now() >= readyDeadline) {
              console.warn('HeadTTS prewarm deferred: inference server did not become ready.');
              return;
            }
            await new Promise((resolve) => setTimeout(resolve, 1_000));
          }
          await ensureHeadTTSVoice(DEFAULT_HEADTTS_VOICE);
          const response = await fetch(new URL('/v1/synthesize', HEADTTS_BASE_URL), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              input: 'Ready.',
              voice: DEFAULT_HEADTTS_VOICE,
              language: 'en-us',
              speed: 0.9,
              audioEncoding: 'wav',
            }),
            signal: AbortSignal.timeout(180_000),
          });
          if (!response.ok) {
            throw new Error(`HeadTTS prewarm returned HTTP ${response.status}.`);
          }
          console.log('HeadTTS model and default voice prewarmed.');
        } catch (error) {
          console.warn(
            'HeadTTS prewarm deferred:',
            error instanceof Error ? error.message : String(error)
          );
        }
      })();
    }, 2_000);
  });
}

void startServer().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Unable to start VisualLearn server: ${message}`);
  process.exitCode = 1;
});
