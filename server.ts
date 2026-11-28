import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import JSZip from 'jszip';
import type { LearningLevel } from './src/types/lesson.ts';
import { validateAndNormalizeLesson } from './src/utils/lessonValidator.ts';
import { getAccent } from './src/constants/accents.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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
- Spread processFlow/networkCs/anatomyDiagram x,y coordinates well apart (x: 18..82, y: 24..76) so labels never overlap.
- Use high-contrast colors on dark canvas (#38BDF8, #10B981, #F59E0B, #F43F5E, #A78BFA, #22D3EE).
- Use exact interactiveParams keys supported by the renderer: temperatureK (particles), leftValue/rightValue (math objects), coeffA/coeffB/coeffC (math graph), paramA/paramB (math geometry), flowSpeed (process_flow), orbitalSpeed/axialTiltDeg (orbital_astronomy), voltage/resistance (circuit), amplitude/frequency (wave), speedMultiplier/decimalValue (network_cs), rateMultiplier (anatomy_diagram).`;

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 750 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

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
    return `LEARNING LEVEL: BEGINNER (Storytelling and Role-play)
- Teach through engaging, imaginative stories, relatable characters, and everyday situations (such as friends sharing mangoes, tiny travelers, or a warm classroom adventure).
- Use vivid comparisons and familiar experiences to build intuition first.
- Make learning fun, warm, and encouraging.
- Introduce scientific or technical terms naturally ONLY AFTER explaining their meaning in everyday words.
- Narration should sound like an inspiring storyteller guiding a young learner.`;
  }
  if (level === 'advanced') {
    return `LEARNING LEVEL: ADVANCED (Detailed Teacher-style Explanation)
- Provide a deeper, comprehensive explanation unpacking underlying processes, causes, quantitative or structural relationships, and real-world mechanisms.
- Include relevant examples, edge cases, or connected phenomena that deepen conceptual mastery.
- Use scientific or technical terminology only when genuinely necessary, and explain any unfamiliar term clearly right when introduced.
- Keep language natural, clear, and accessible—never make explanations deliberately complicated just to sound advanced.`;
  }
  return `LEARNING LEVEL: INTERMEDIATE (Teacher-style Explanation)
- Teach as an experienced, warm classroom teacher explaining clearly at the board.
- Use clear, organized, logical progression covering WHAT happens, HOW it happens, and WHY it happens.
- Include practical real-world examples, demonstrations, and relatable scenarios.
- Do NOT turn the explanation into a fictional story or role-play.`;
}

async function generateLessonWithGemini(
  ai: GoogleGenAI,
  question: string,
  subjectHint?: string,
  learningLevel: LearningLevel = 'intermediate',
  insight: LearnerInsight | null = null
) {
  const levelGuide = [getLevelPedagogyInstruction(learningLevel), getLearnerInstruction(insight)]
    .filter(Boolean)
    .join('\n\n');
  const prompt =
    subjectHint && subjectHint !== 'Auto-detect'
      ? `Subject hint: ${subjectHint}\n${levelGuide}\nStudent question: "${question}"\n\nDesign a 3-4 scene animated visual lesson matching this exact learning level.`
      : `${levelGuide}\nStudent question: "${question}"\n\nDetect the subject automatically and design a 3-4 scene animated visual lesson matching this exact learning level.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  let validationError = 'Malformed JSON output';
  const parsedRes = safeParseJson(text);
  if (parsedRes.ok) {
    const check = validateAndNormalizeLesson(parsedRes.data, question, 'ai', learningLevel);
    if (check.valid) {
      return check.lesson;
    }
    validationError = check.reason;
  }

  // Attempt one structured repair/regeneration pass
  const repairResp = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: `${getLearnerInstruction(insight)}
Produce valid, complete JSON matching the schema for "${question}" at learningLevel "${learningLevel}". Previous attempt failed because: ${validationError}.`,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const repairedText = (repairResp.text ?? '').trim();
  const repairedParsed = safeParseJson(repairedText);
  if (!repairedParsed.ok) {
    throw new Error('AI response could not be parsed as valid lesson JSON. Please try again.');
  }
  const recheck = validateAndNormalizeLesson(repairedParsed.data, question, 'ai', learningLevel);
  if (!recheck.valid) {
    throw new Error(`Unable to construct a valid visual lesson: ${recheck.reason}`);
  }
  return recheck.lesson;
}

const NEURAL_VOICE_PROFILES = [
  {
    id: 'gemini-kore-african-educator',
    voiceName: 'Kore',
    label: 'Warm Educator (Female · Neural Voice Design)',
    description: 'Warm, expressive African English classroom educator cadence with natural pacing.',
    styleBase:
      'Speak as a warm, friendly, expressive African English educator teaching students in a bright classroom. Use natural conversational rhythm, clear pauses between ideas, gentle emphasis on key concepts, and clear pronunciation of scientific terms and numbers. Never sound robotic or monotone.',
  },
  {
    id: 'gemini-charon-african-educator',
    voiceName: 'Charon',
    label: 'Calm Mentor (Male · Neural Voice Design)',
    description: 'Composed, reassuring African English mentor tone with clear articulation.',
    styleBase:
      'Speak as a calm, reassuring, articulate African English teacher guiding a student step by step. Use natural intonation, measured pacing, warm human expression, and thoughtful pauses. Avoid monotone delivery.',
  },
  {
    id: 'gemini-zephyr-african-storyteller',
    voiceName: 'Zephyr',
    label: 'Expressive Storyteller (Neural Voice Design)',
    description: 'Lively, curious storytelling cadence ideal for Beginner narratives and analogies.',
    styleBase:
      'Speak as an engaging, lively African English storyteller and teacher who sparks curiosity. Use expressive warmth, dynamic emphasis, realistic pauses, and friendly conversational rhythm.',
  },
  {
    id: 'gemini-puck-african-guide',
    voiceName: 'Puck',
    label: 'Energetic Guide (Neural Voice Design)',
    description: 'Upbeat, encouraging educator voice with clear conversational flow.',
    styleBase:
      'Speak as an upbeat, encouraging African English science and math guide. Use crisp articulation, energetic human warmth, and natural teaching pauses.',
  },
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiConfigured: Boolean(getGeminiClient()) });
  });

  app.get('/api/countries', (_req, res) => {
    const countries = [...LEARNING_DATA.values()]
      .map(({ name, code, lays, year }) => ({ name, code, lays, year }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ countries });
  });

  app.get('/api/tts/voices', (_req, res) => {
    res.json({
      provider: 'gemini-neural-tts',
      aiConfigured: Boolean(getGeminiClient()),
      voices: NEURAL_VOICE_PROFILES.map(({ id, voiceName, label, description }) => ({
        id,
        voiceName,
        label,
        description,
      })),
    });
  });

  const TTS_CACHE_MAX = 40;
  const ttsAudioCache = new Map<string, { audioBase64: string; model: string; voiceId: string }>();

  function getCachedTts(key: string) {
    const hit = ttsAudioCache.get(key);
    if (!hit) return null;
    ttsAudioCache.delete(key);
    ttsAudioCache.set(key, hit);
    return hit;
  }

  function setCachedTts(key: string, val: { audioBase64: string; model: string; voiceId: string }) {
    if (ttsAudioCache.has(key)) {
      ttsAudioCache.delete(key);
    } else if (ttsAudioCache.size >= TTS_CACHE_MAX) {
      const oldestKey = ttsAudioCache.keys().next().value;
      if (oldestKey) ttsAudioCache.delete(oldestKey);
    }
    ttsAudioCache.set(key, val);
  }

  app.post('/api/tts/speak', async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const profileId = typeof req.body?.voiceId === 'string' ? req.body.voiceId : '';
    const learningLevel = normalizeLevel(req.body?.learningLevel);
    const accent = getAccent(typeof req.body?.country === 'string' ? req.body.country : '');

    if (!text) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured for neural voiceover.',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    const profile =
      NEURAL_VOICE_PROFILES.find((v) => v.id === profileId) ?? NEURAL_VOICE_PROFILES[0];

    const cacheKey = `${profile.id}:${learningLevel}:${accent.label}:${text}`;
    const cached = getCachedTts(cacheKey);
    if (cached) {
      res.json({
        audioBase64: cached.audioBase64,
        mimeType: 'audio/wav',
        model: cached.model,
        voiceId: cached.voiceId,
        cached: true,
      });
      return;
    }


    async function synthesizeWithModel(model: string) {
      const aiAlpha = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        apiVersion: 'v1alpha',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await withRetry(() =>
        aiAlpha.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Say in clear standard English, as a kind, real human teacher. Pronounce every word fully and correctly, especially w, th, r and l sounds, so a young learner understands each word. Keep only a very light ${accent.label} flavour, never exaggerated. Steady, slightly slow pace with gentle pauses: ${text}`,
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: profile.voiceName },
              },
            },
          },
        })
      );
      return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? null;
    }

    try {
      let base64Audio: string | null = null;
      let usedModel = 'gemini-3.8-flash-tts';
      try {
        base64Audio = await synthesizeWithModel('gemini-3.8-flash-tts');
      } catch {
        usedModel = 'gemini-3.8-flash-lite-tts';
        base64Audio = await synthesizeWithModel('gemini-3.8-flash-lite-tts');
      }

      if (!base64Audio) {
        res.status(502).json({ error: 'Neural TTS returned no audio data.' });
        return;
      }

      setCachedTts(cacheKey, {
        audioBase64: base64Audio,
        model: usedModel,
        voiceId: profile.id,
      });

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        model: usedModel,
        voiceId: profile.id,
        cached: false,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to generate neural voiceover.';
      res.status(503).json({ error: message });
    }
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

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured in the server environment. You can still explore all built-in interactive sample lessons.',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    try {
      const lesson = await generateLessonWithGemini(ai, question, subject, learningLevel, insight);
      res.json({ lesson, learnerInsight: insight });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to generate visual lesson.';
      const status =
        message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : message.includes('503') || message.includes('UNAVAILABLE')
          ? 503
          : message.includes('403') || message.includes('API_KEY')
          ? 403
          : 500;
      res.status(status).json({
        error:
          status === 429
            ? 'AI rate limit reached. Please wait a moment and try again, or try a built-in sample lesson.'
            : status === 503
            ? 'The AI service is experiencing temporary high demand. Please retry in a few seconds, or open a built-in sample lesson.'
            : status === 403
            ? 'Gemini API key permission error. Please check your key in Settings > Secrets.'
            : `Could not generate lesson: ${message}`,
      });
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

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured for live follow-up answers.',
        code: 'API_KEY_MISSING',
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

Respond accurately, clearly, and encouragingly in 2-4 plain sentences tailored to the student's selected learning level. Also decide if generating a dedicated visual animation for this follow-up question would be genuinely helpful (canVisualize: true/false) and provide a concise suggestedVisualQuestion if true.`;

      const resp = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction:
              'You are a patient, scientifically and historically accurate tutor on VisualLearn. Keep answers clear, concise, and free of invented facts.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                answer: { type: Type.STRING },
                canVisualize: { type: Type.BOOLEAN },
                suggestedVisualQuestion: { type: Type.STRING },
              },
              required: ['answer', 'canVisualize'],
            },
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );

      const parsedFollowUp = safeParseJson((resp.text ?? '{}').trim());
      const data = (parsedFollowUp.ok ? parsedFollowUp.data : {}) as Record<string, unknown>;
      res.json({
        answer: typeof data.answer === 'string' ? data.answer : 'Here is a helpful clarification.',
        canVisualize: Boolean(data.canVisualize),
        suggestedVisualQuestion:
          typeof data.suggestedVisualQuestion === 'string' ? data.suggestedVisualQuestion : undefined,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to answer follow-up question.';
      res.status(500).json({ error: message });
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
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VisualLearn server listening on http://localhost:${PORT}`);
  });
}

startServer();
