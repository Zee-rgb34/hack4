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
// Switches for bisecting slowness. Set in .env.
const FAST_FIRST_CHUNK = process.env.TTS_FAST_FIRST_CHUNK === '1'; // off by default: extra chunks add Kokoro overhead
const PREFETCH_ENABLED = process.env.SPEECH_PREFETCH !== '0'; // set SPEECH_PREFETCH=0 to disable
// TTS_ENGINE=groq uses Groq's hosted Orpheus voices (fast, paid per character). Default is local HeadTTS/Kokoro.
const TTS_ENGINE: 'groq' | 'headtts' = process.env.TTS_ENGINE === 'groq' ? 'groq' : 'headtts';
const GROQ_TTS_MODEL = process.env.GROQ_TTS_MODEL?.trim() || 'canopylabs/orpheus-v1-english';
const GROQ_TTS_VOICE = process.env.GROQ_TTS_VOICE?.trim() || 'hannah';
const GROQ_TTS_MAX_CHARS = 190; // Groq Orpheus input limit is 200 characters

type Segment = { audio: string; words: string[]; wtimes: number[]; wdurations: number[] };

const speechAudioCache = new Map<string, { expiresAt: number; segment: Segment }>();
const speechInFlight = new Map<string, Promise<Segment>>();
// Allow as many parallel HeadTTS jobs as there are HeadTTS worker threads (HEADTTS_THREADS in .env).
const HEADTTS_CONCURRENCY = Math.max(1, Math.floor(Number(process.env.HEADTTS_THREADS) || 1));
let headttsActive = 0;
const headttsWaiters: Array<() => void> = [];
async function withHeadTTSSlot<T>(task: () => Promise<T>): Promise<T> {
  if (headttsActive >= HEADTTS_CONCURRENCY) {
    await new Promise<void>((resolve) => headttsWaiters.push(resolve)); // slot is handed over
  } else {
    headttsActive += 1;
  }
  try {
    return await task();
  } finally {
    const next = headttsWaiters.shift();
    if (next) next();
    else headttsActive -= 1;
  }
}

const lessonGenerationCache = new Map<
  string,
  { expiresAt: number; lesson: LessonPlan; learnerInsight: LearnerInsight | null }
>();
const lessonGenerationInFlight = new Map<string, Promise<LessonPlan>>();
const hookCache = new Map<string, { expiresAt: number; hook: string }>();
const hookInFlight = new Map<string, Promise<string>>();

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

  // Split the first chunk at its first sentence so playback can start sooner.
  if (FAST_FIRST_CHUNK && chunks.length > 0) {
    const first = chunks[0].match(/^[^.!?]+[.!?]+\s*/u)?.[0];
    if (first && first.length < chunks[0].length) {
      const rest = chunks[0].slice(first.length).trim();
      chunks.splice(0, 1, first.trim(), ...(rest ? [rest] : []));
    }
  }
  return chunks;
}

function splitNarrationMax(text: string, max: number): string[] {
  const sentences = text.trim().match(/[^.!?]+(?:[.!?]+|$)/gu) ?? [text.trim()];
  const chunks: string[] = [];
  let chunk = '';
  const flush = () => {
    if (chunk) chunks.push(chunk);
    chunk = '';
  };
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (sentence.length > max) {
      flush();
      for (const word of sentence.split(/\s+/)) {
        const next = chunk ? `${chunk} ${word}` : word;
        if (next.length > max) {
          flush();
          chunk = word.slice(0, max);
        } else {
          chunk = next;
        }
      }
      continue;
    }
    const candidate = chunk ? `${chunk} ${sentence}` : sentence;
    if (candidate.length > max) {
      flush();
      chunk = sentence;
    } else {
      chunk = candidate;
    }
  }
  flush();
  return chunks;
}

function splitForEngine(text: string): string[] {
  return TTS_ENGINE === 'groq'
    ? splitNarrationMax(text, GROQ_TTS_MAX_CHARS)
    : splitNarrationForHeadTTS(text);
}

/** Groq Orpheus synthesis. Runs in parallel (no CPU queue). Word timings are omitted; the client estimates them. */
function synthesizeGroqChunk(input: string): Promise<Segment> {
  const cacheKey = `groq:${GROQ_TTS_MODEL}:${GROQ_TTS_VOICE}:${input}`;
  const cached = speechAudioCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.segment);
  const existing = speechInFlight.get(cacheKey);
  if (existing) return existing;

  const job = (async (): Promise<Segment> => {
    const client = getGroqClient();
    if (!client) throw new Error('Groq is not configured. Set GROQ_API_KEY.');
    const startedAt = Date.now();
    const response = await client.audio.speech.create({
      model: GROQ_TTS_MODEL,
      voice: GROQ_TTS_VOICE,
      input,
      response_format: 'wav',
    } as Parameters<typeof client.audio.speech.create>[0]);
    const audio = Buffer.from(await response.arrayBuffer()).toString('base64');
    console.log(`Groq TTS chunk (${input.length} chars) took ${Date.now() - startedAt}ms`);
    const segment: Segment = { audio, words: [], wtimes: [], wdurations: [] };
    speechAudioCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, segment });
    return segment;
  })();

  speechInFlight.set(cacheKey, job);
  const cleanup = () => {
    if (speechInFlight.get(cacheKey) === job) speechInFlight.delete(cacheKey);
  };
  job.then(cleanup, cleanup);
  return job;
}

/**
 * Single shared HeadTTS queue. Runs one synthesis at a time (Kokoro is CPU-bound),
 * de-duplicates identical in-flight requests, and caches results.
 */
function synthesizeChunk(input: string, voice: string): Promise<Segment> {
  if (TTS_ENGINE === 'groq') return synthesizeGroqChunk(input);
  const cacheKey = `${voice}:${input}`;
  const cached = speechAudioCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.segment);
  const existing = speechInFlight.get(cacheKey);
  if (existing) return existing;

  const job = withHeadTTSSlot(async (): Promise<Segment> => {
      const startedAt = Date.now();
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
      const responseText = await response.text();

let result: Record<string, unknown>;

try {
  result = JSON.parse(responseText) as Record<string, unknown>;
} catch {
  throw new Error(
    `HeadTTS returned a non-JSON response (HTTP ${response.status}): ${responseText.slice(0, 300)}`
  );
}

if (
  !response.ok ||
  result.error ||
  typeof result.audio !== 'string'
) {
  throw new Error(
    typeof result.error === 'string'
      ? result.error
      : `HeadTTS returned HTTP ${response.status}.`
  );
}
      const segment: Segment = {
        audio: result.audio,
        words: Array.isArray(result.words)
          ? result.words.filter((w): w is string => typeof w === 'string')
          : [],
        wtimes: Array.isArray(result.wtimes)
          ? result.wtimes.filter((n): n is number => typeof n === 'number')
          : [],
        wdurations: Array.isArray(result.wdurations)
          ? result.wdurations.filter((n): n is number => typeof n === 'number')
          : [],
      };
      console.log(`TTS chunk (${input.length} chars) took ${Date.now() - startedAt}ms`);
      speechAudioCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, segment });
      if (speechAudioCache.size > 500) {
        const now = Date.now();
        for (const [key, value] of speechAudioCache) {
          if (value.expiresAt <= now) speechAudioCache.delete(key);
        }
      }
      return segment;
    });

  speechInFlight.set(cacheKey, job);
  const cleanup = () => {
    if (speechInFlight.get(cacheKey) === job) speechInFlight.delete(cacheKey);
  };
  job.then(cleanup, cleanup);
  return job;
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

/** Small, fast model for the story hook. Falls back to the main model. */
function getGroqHookModel(): string | null {
  const model = process.env.GROQ_HOOK_MODEL?.trim();
  return model || getGroqModel();
}

// ---------- Learning-Adjusted Years of School (CSV) ----------
interface CountryLearning {
  name: string;
  code: string;
  lays: number;
}

type LearningGapTier = 'very_large' | 'large' | 'moderate' | 'small';

function loadLearningData(): Map<string, CountryLearning> {
  const result = new Map<string, CountryLearning>();
  try {
    const csvPath = path.join(__dirname, 'data', 'learning_adjusted_years.csv');
    const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).slice(1);
    for (const line of lines) {
      if (!line.trim()) continue;
      const parts = line.split(',');
      const value = parseFloat(parts[parts.length - 1]);
      const year = parseInt(parts[parts.length - 2], 10);
      const code = (parts[parts.length - 3] ?? '').trim();
      const name = parts.slice(0, parts.length - 3).join(',').replace(/^"|"$/g, '').trim();
      // Rows without a country code are regions or income groups: skip them.
      if (!name || !code || year !== 2020 || Number.isNaN(value)) continue;
      result.set(name.toLowerCase(), {
        name,
        code,
        lays: value,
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

const DEFAULT_LEVELS: Record<LearningGapTier, LearningLevel> = {
  very_large: 'beginner',
  large: 'beginner',
  moderate: 'intermediate',
  small: 'advanced',
};

const TIER_LANGUAGE: Record<LearningGapTier, string> = {
  very_large:
    'Use very short sentences and very simple, common words. Explain one idea at a time. Include several short, accurate examples drawn from everyday life in the selected place.',
  large:
    'Use short sentences and simple words. Explain new terms immediately. Include a relevant, accurate everyday example from the selected place.',
  moderate:
    'Use normal-length sentences and clear words. Explain unfamiliar terms and use a relevant local example when it helps.',
  small:
    'Use normal sentences and clear, richer vocabulary. Explain specialized terms where needed.',
};

function findCountryLearning(name: unknown): CountryLearning | null {
  if (typeof name !== 'string' || !name.trim()) return null;
  return LEARNING_DATA.get(name.trim().toLowerCase()) ?? null;
}

interface LearnerInsight {
  country: string;
  region?: string;
  tier: LearningGapTier;
}

interface PublicLearnerContext {
  country: string;
  region?: string;
}

function getDefaultLearningLevel(tier: LearningGapTier): LearningLevel {
  return DEFAULT_LEVELS[tier];
}

function buildLearnerInsight(country: unknown, region: unknown): LearnerInsight | null {
  const found = findCountryLearning(country);
  if (!found) return null;
  const tier = getTier(found.lays);
  const cleanRegion = typeof region === 'string' ? region.trim().slice(0, 80) : '';
  return {
    country: found.name,
    region: cleanRegion || undefined,
    tier,
  };
}

function getPublicLearnerContext(insight: LearnerInsight | null): PublicLearnerContext | null {
  if (!insight) return null;
  return { country: insight.country, region: insight.region };
}

function getLearnerInstruction(
  insight: LearnerInsight | null,
  learningLevel: LearningLevel
): string {
  if (!insight) return '';

  const place = insight.region
    ? `${insight.region}, ${insight.country}`
    : insight.country;

  const countryLanguageStyle =
    learningLevel === getDefaultLearningLevel(insight.tier)
      ? TIER_LANGUAGE[insight.tier]
      : '';

  const languageGuidance = countryLanguageStyle
    ? `Language guidance: ${countryLanguageStyle}`
    : "The student's selected learning level overrides the country-based language default.";

  return `LEARNER CONTEXT:
- The student selected ${place}. ${languageGuidance}
- Use accurate examples from everyday life in ${place} when it genuinely helps explain the requested topic. Never stereotype or infer facts from the learner's location.
- Where it fits naturally, include one idea about reusing, sharing or not wasting materials (supports SDG 12), without preaching.
- Country context and learning data may affect language only; they must never change the lesson's facts. Never mention scores, tiers, or learning data in student-facing lesson content.`;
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
- Accuracy First: Never invent historical facts, fake equations, or misleading physics. Every level variant must preserve the same factual claims, values, mechanisms, and qualifications; simplify wording, not the underlying facts.
- Never let country data change which facts are taught. Never mention learning scores, tiers, or learning data in student-facing lesson content.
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
- Use exact interactiveParams keys supported by the renderer: temperatureK (particles), leftValue/rightValue (math objects), coeffA/coeffB/coeffC (math graph), paramA/paramB (math geometry), flowSpeed (process_flow), orbitalSpeed/axialTiltDeg (orbital_astronomy), voltage/resistance (circuit), amplitude/frequency (wave), speedMultiplier/decimalValue (network_cs), rateMultiplier (anatomy_diagram).
- SPEED: Keep output compact. The levelVariants for the student's selected learning level get the full-quality narration (2-3 sentences). The other two levels must still be accurate and different in depth, but keep their narration to 1-2 short sentences. Keep every scene's top-level "narration" under 55 words.`;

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

const HOOK_ALREADY_TOLD_NOTE =
  'A short story hook has ALREADY been presented to the student. Do NOT repeat or retell a story opening. Scene 1 must pick up directly by starting to answer the question the story raised.';
async function generateLessonWithGroq(
  client: Groq,
  model: string,
  question: string,
  subjectHint?: string,
  learningLevel: LearningLevel = 'intermediate',
  insight: LearnerInsight | null = null,
  hookTold = false
): Promise<LessonPlan> {
  const levelGuide = [
    getLevelPedagogyInstruction(learningLevel),
    getLearnerInstruction(insight, learningLevel),
    hookTold ? HOOK_ALREADY_TOLD_NOTE : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const prompt =
    subjectHint && subjectHint !== 'Auto-detect'
      ? `Subject hint: ${subjectHint}\n${levelGuide}\nStudent question: "${question}"\n\nAnswer this exact question directly. Keep the lesson focused on the specific topic, entities, and cause or process the student asked about; do not substitute a merely related topic. Make the title and first scene clearly answer the question. Design exactly 3 scenes for an animated visual lesson matching this exact learning level.`
      : `${levelGuide}\nStudent question: "${question}"\n\nDetect the subject automatically and answer this exact question directly. Keep the lesson focused on the specific topic, entities, and cause or process the student asked about; do not substitute a merely related topic. Make the title and first scene clearly answer the question. Design exactly 3 scenes for an animated visual lesson matching this exact learning level.`;

  const text = await generateGroqJson(
    client,
    model,
    SYSTEM_INSTRUCTION,
    prompt
  );

  if (!text) {
    throw new Error('Groq returned an empty lesson response.');
  }

  let validationError = 'Malformed JSON output';
  const parsed = safeParseJson(text);

  if (parsed.ok) {
    const check = validateGroqLesson(
      parsed.data,
      question,
      learningLevel
    );

    if (check.valid) {
      return check.lesson;
    }

    validationError = check.reason;

    console.error(
      '[Groq] Initial lesson validation failed:',
      validationError
    );
  } else {
    console.error(
      '[Groq] Initial response contained invalid JSON.'
    );
  }

  // Ask Groq to repair the rejected response.
  const repairedText = await generateGroqJson(
    client,
    model,
    SYSTEM_INSTRUCTION,
    `${prompt}

The previous response did not pass validation.
Validation error: ${validationError}

Previous response:
${text}

Repair the previous response so it satisfies every requirement in the original prompt and JSON schema.

Important:
- Preserve the requested topic and subject.
- Preserve the selected learning level.
- Include all required fields.
- Include all three learning-level variants for every scene.
- Return exactly 3 scenes.
- Return one complete valid JSON object only.
- Do not include Markdown fences or explanations.`
  );

  if (!repairedText) {
    console.error('[Groq] Repair attempt returned an empty response.');
    throw new Error('Groq returned an empty repaired lesson response.');
  }

  const repaired = safeParseJson(repairedText);

  if (!repaired.ok) {
    console.error(
      '[Groq] Repaired response contained invalid JSON.'
    );

    throw new Error(
      'Groq response could not be parsed as valid lesson JSON.'
    );
  }

  const recheck = validateGroqLesson(
    repaired.data,
    question,
    learningLevel
  );

  if (!recheck.valid) {
    console.error(
      '[Groq] Repaired lesson validation failed:',
      recheck.reason
    );

    throw new Error(
      `Groq could not construct a valid visual lesson: ${recheck.reason}`
    );
  }

  console.info('[Groq] Lesson generated and validated successfully.');

  return recheck.lesson;
}
/** Short story hook set in the student's country. Fast model, small token budget. */
async function generateHookWithGroq(
  client: Groq,
  model: string,
  topic: string,
  country: string,
  region: string,
  level: LearningLevel
): Promise<string> {
  const place = country
    ? region
      ? `${region}, ${country}`
      : country
    : region || 'a familiar everyday setting';
  const countryContext = country
    ? `The learner selected ${country} as their country${region ? ` and ${region} as their region or town` : ''}. Set the story in ${place} and use details that are accurate for this location.`
    : `The learner did not select a country${region ? ` but provided ${region} as their region or town` : ''}. Do not invent a country or claim that a custom or place is local; use a broadly familiar everyday setting and avoid forced cultural references.`;
  const response = await client.chat.completions.create({
    model,
    temperature: 0.8,
    max_completion_tokens: 260,
    messages: [
      {
        role: 'system',
        content:
          'You are a warm, culturally attentive storyteller. Return ONLY the opening hook as spoken story text: no title, no markdown, no stage directions, no lesson explanation, and no quotation marks around the whole story.',
      },
      {
        role: 'user',
        content: `The student selected this country and location: ${countryContext}
They want to learn about: "${topic}" at the ${level} learning level.

Write an opening hook of 2-4 sentences (prefer 3), set in ${place}, that makes the student curious to continue.
- Introduce one relatable character with a natural, culturally appropriate local name.
- Put the character in a familiar everyday situation that connects naturally to the topic, across any school subject.
- Introduce an interesting event, challenge, or unanswered problem; leave it unresolved so the learner wants to know what happens next.
- Use simple, natural, conversational language appropriate to the ${level} level.
- Keep cultural and local details accurate and respectful. Include them only when they genuinely fit; never stereotype or force local references.
- Do NOT explain, define, teach, or reveal the answer to the topic. Generate only the opening hook, not any part of the lesson explanation.
- Avoid generic openings such as "Today we are going to learn about...".`,
      },
    ],
  });
  const choice = response.choices[0];
const rawContent = choice?.message?.content;

console.warn('[HOOK] Groq response diagnostics:', {
  model: response.model,
  finishReason: choice?.finish_reason,
  contentType: typeof rawContent,
  contentLength: typeof rawContent === 'string' ? rawContent.length : null,
  usage: response.usage,
});

const hook = typeof rawContent === 'string' ? rawContent.trim() : '';

if (!hook) {
  throw new Error(
    `Groq returned an empty hook response. Finish reason: ${choice?.finish_reason ?? 'unknown'}`
  );
}

return hook;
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

/** Warm the TTS cache for every scene's narration (default voice) right after a lesson is generated. */
async function prefetchLessonNarration(lesson: LessonPlan, voice: string = DEFAULT_HEADTTS_VOICE): Promise<void> {
  try {
    if (TTS_ENGINE === 'headtts' && !(await probeHeadTTSServer())) return;
    if (TTS_ENGINE === 'headtts') await ensureHeadTTSVoice(voice);
    for (const scene of lesson.scenes as Array<{ narration?: string }>) {
      const text = scene.narration?.trim();
      if (!text || text.length > MAX_NARRATION_LENGTH) continue;
      await Promise.all(splitForEngine(text).map((chunk) => synthesizeChunk(chunk, voice)));
    }
    console.log('Lesson narration prefetched.');
  } catch (error) {
    console.warn('Lesson narration prefetch failed:', error instanceof Error ? error.message : error);
  }
}

async function createServerApp() {
  const app = express();
  const httpServer = createHttpServer(app);
  const isVercel = process.env.VERCEL === '1';
  const port = isVercel || HAS_EXPLICIT_PORT ? DEFAULT_PORT : await findAvailablePort(DEFAULT_PORT);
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
  res.json({
    ok: true,
    groqKeyPresent: Boolean(process.env.GROQ_API_KEY?.trim()),
    groqModelPresent: Boolean(process.env.GROQ_MODEL?.trim()),
    groqClientCreated: Boolean(getGroqClient()),
    groqModelLoaded: Boolean(getGroqModel()),
    aiConfigured: Boolean(getGroqClient() && getGroqModel()),
  });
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
    const available = TTS_ENGINE === 'groq' ? Boolean(getGroqClient()) : await probeHeadTTSServer();
    res.status(available ? 200 : 503).json({
      available,
      engine: TTS_ENGINE === 'groq' ? 'Groq' : 'HeadTTS',
      message: available
        ? `The ${TTS_ENGINE === 'groq' ? 'Groq speech service' : 'HeadTTS inference server'} is available.`
        : TTS_ENGINE === 'groq'
          ? 'Groq speech is not configured; lesson narration cannot play until it is configured.'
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
      if (TTS_ENGINE === 'headtts' && !(await probeHeadTTSServer())) {
        res.write(`event: error\ndata: ${JSON.stringify({ code: 'HEADTTS_UNAVAILABLE', error: 'The HeadTTS inference server is unavailable.' })}\n\n`);
        res.end();
        return;
      }
      if (TTS_ENGINE === 'headtts') await ensureHeadTTSVoice(voice);

      const chunks = TTS_ENGINE === 'groq' ? splitNarrationMax(text, GROQ_TTS_MAX_CHARS) : splitNarrationForStreaming(text);
      if (TTS_ENGINE === 'groq') chunks.forEach((chunk) => void synthesizeChunk(chunk, voice).catch(() => undefined));
      console.log(`Starting streamed narration: ${chunks.length} chunk(s)`);
      for (let index = 0; index < chunks.length; index += 1) {
        if (req.destroyed) break;
        const input = chunks[index];
        const segment = await synthesizeChunk(input, voice);
        res.write(
          `event: segment\ndata: ${JSON.stringify({ index, text: input, ...segment })}\n\n`
        );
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

  // Warm the audio cache for upcoming scenes so they start instantly.
  app.post('/api/speech/prefetch', async (req, res) => {
    const texts: string[] = Array.isArray(req.body?.texts)
      ? req.body.texts
          .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t: string) => t.trim())
          .filter((t: string) => t.length <= MAX_NARRATION_LENGTH)
          .slice(0, 6)
      : [];
    const voice = typeof req.body?.voice === 'string' ? req.body.voice : DEFAULT_HEADTTS_VOICE;
    if (!ALLOWED_HEADTTS_VOICES.has(voice)) {
      res.status(400).json({ code: 'INVALID_VOICE', error: 'Choose a supported HeadTTS English voice.' });
      return;
    }
    res.status(202).json({ queued: texts.length });
    if (!PREFETCH_ENABLED) return;

    try {
      if (TTS_ENGINE === 'headtts' && !(await probeHeadTTSServer())) return;
      if (TTS_ENGINE === 'headtts') await ensureHeadTTSVoice(voice);
      for (const text of texts) {
        // Scene order, one at a time, through the shared queue.
        await Promise.all(splitForEngine(text).map((chunk) => synthesizeChunk(chunk, voice)));
      }
      console.log(`Speech prefetch complete for ${texts.length} narration(s).`);
    } catch (error) {
      console.warn('Speech prefetch failed:', error instanceof Error ? error.message : error);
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
      if (TTS_ENGINE === 'headtts' && !(await probeHeadTTSServer())) {
        throw new SpeechServiceError(
          'HEADTTS_UNAVAILABLE',
          'The HeadTTS inference server is not responding. Check that the Node.js speech process is running.'
        );
      }
      if (TTS_ENGINE === 'headtts') await ensureHeadTTSVoice(voice);

      const segments: Segment[] = [];
      const pending = splitForEngine(text).map((chunk) => synthesizeChunk(chunk, voice));
      pending.forEach((task) => void task.catch(() => undefined));
      for (const task of pending) {
        try {
          segments.push(await task);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
          throw new SpeechServiceError(
            timedOut
              ? 'HEADTTS_TIMEOUT'
              : /voice/i.test(message)
              ? 'HEADTTS_VOICE_FAILED'
              : /model|download|network|fetch|transformers/i.test(message)
              ? 'HEADTTS_MODEL_LOADING'
              : 'HEADTTS_SYNTHESIS_FAILED',
            message
          );
        }
      }

      res.json({ engine: TTS_ENGINE === 'groq' ? 'Groq' : 'HeadTTS', segments });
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
      .map(({ name, code, lays }) => ({
        name,
        code,
        defaultLevel: getDefaultLearningLevel(getTier(lays)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ countries });
  });

  // Fast story hook, set in the student's country. Call this in parallel with /api/lessons/generate.
  app.post('/api/lessons/hook', async (req, res) => {
    const topic = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const country = typeof req.body?.country === 'string' ? req.body.country.trim().slice(0, 80) : '';
    const region = typeof req.body?.region === 'string' ? req.body.region.trim().slice(0, 80) : '';
    const level = normalizeLevel(req.body?.learningLevel);
    if (topic.length < 3) {
      res.status(400).json({ error: 'A topic is required.' });
      return;
    }

    const key = [topic.replace(/\s+/g, ' ').toLowerCase(), country.toLowerCase(), region.toLowerCase(), level].join('|');
    const hit = hookCache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      res.json({ hook: hit.hook });
      return;
    }

    const ai = getGroqClient();
    const model = getGroqHookModel();
    if (!ai || !model) {
      res.status(503).json({
        code: 'GROQ_CONFIG_MISSING',
        error: 'Groq is not configured. Set GROQ_API_KEY and GROQ_MODEL in the server environment.',
      });
      return;
    }

    let hookPromise = hookInFlight.get(key);
    if (!hookPromise) {
      hookPromise = generateHookWithGroq(ai, model, topic, country, region, level);
      hookInFlight.set(key, hookPromise);
    }

    try {
      const startedAt = Date.now();
      const hook = await hookPromise;
      console.log(`Hook generated in ${Date.now() - startedAt}ms`);
      hookCache.set(key, { expiresAt: Date.now() + 30 * 60 * 1000, hook });
      if (hookCache.size > 300) {
        const now = Date.now();
        for (const [k, v] of hookCache) {
          if (v.expiresAt <= now) hookCache.delete(k);
        }
      }
      res.json({ hook });
    } catch (err: unknown) {
      const failure = getGroqFailure(err, 'lesson');
      if (failure.retryAfter) res.setHeader('Retry-After', failure.retryAfter);
      res.status(failure.status).json({ code: failure.code, error: failure.error });
    } finally {
      if (hookInFlight.get(key) === hookPromise) hookInFlight.delete(key);
    }
  });

  app.post('/api/lessons/generate', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'Auto-detect';
    const learningLevel = normalizeLevel(req.body?.learningLevel);
    const insight = buildLearnerInsight(req.body?.country, req.body?.region);
    // Send hookTold: true when the client presents the opening story before the lesson.
    const hookTold = req.body?.hookTold === true;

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
      hookTold ? 'hook' : 'nohook',
    ].join('|');
    const cachedLesson = lessonGenerationCache.get(cacheKey);
    if (cachedLesson && cachedLesson.expiresAt > Date.now()) {
      res.json({
        lesson: cachedLesson.lesson,
        learnerInsight: getPublicLearnerContext(cachedLesson.learnerInsight),
      });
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
      lessonPromise = generateLessonWithGroq(ai, model, question, subject, learningLevel, insight, hookTold);
      lessonGenerationInFlight.set(cacheKey, lessonPromise);
    }

    try {
      const startedAt = Date.now();
      const lesson = await lessonPromise;
      console.log(`Lesson generated in ${Date.now() - startedAt}ms`);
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
      res.json({ lesson, learnerInsight: getPublicLearnerContext(insight) });
      void prefetchLessonNarration(lesson);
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
${getLearnerInstruction(followUpInsight, learningLevel)}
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

  if (!isVercel && process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer, clientPort: port },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (!isVercel) {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  return { app, httpServer, port };
}

export const serverApp = createServerApp();

if (process.env.VERCEL !== '1') {
  void serverApp.then(({ httpServer, port }) => {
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
            if (TTS_ENGINE === 'groq') return;
            const readyDeadline = Date.now() + 60_000;
            while (!(await probeHeadTTSServer())) {
              if (Date.now() >= readyDeadline) {
                console.warn('HeadTTS prewarm deferred: inference server did not become ready.');
                return;
              }
              await new Promise((resolve) => setTimeout(resolve, 1_000));
            }
            await ensureHeadTTSVoice(DEFAULT_HEADTTS_VOICE);
            await synthesizeChunk('Ready.', DEFAULT_HEADTTS_VOICE);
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
  }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Unable to start VisualLearn server: ${message}`);
    process.exitCode = 1;
  });
}