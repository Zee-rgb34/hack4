import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Captions,
  ChevronLeft,
  ChevronRight,
  Info,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LEARNING_LEVELS, getLearningLevelMeta } from '../constants/learningLevels.ts';
import { DEFAULT_HEADTTS_VOICE, HEADTTS_VOICES } from '../constants/headttsVoices.ts';
import { AnimationCanvas } from '../engine/AnimationCanvas.tsx';
import {
  LocalSpeechError,
  synthesizeLocalSpeech,
  type SpeechWordTiming,
} from '../services/localSpeech.ts';
import type {
  FollowUpMessage,
  LearningLevel,
  LessonPlan,
  VisualScene,
} from '../types/lesson.ts';
import { validateAndNormalizeLesson } from '../utils/lessonValidator.ts';

interface LessonWorkspaceProps {
  lesson: LessonPlan;
  isSaved: boolean;
  onToggleSave: (lesson: LessonPlan) => void;
  onBack: () => void;
  onVisualizeQuestion: (question: string, subjectHint?: string) => void;
  onLessonUpdate?: (updated: LessonPlan) => void;
}

function getDefaultParamsForScene(scene: VisualScene): Record<string, number> {
  const defaults: Record<string, number> = {};
  if (scene.interactiveParams) {
    for (const p of scene.interactiveParams) {
      defaults[p.key] = p.defaultValue;
    }
  }
  return defaults;
}

function splitNarrationSentences(text: string): { text: string; start: number; end: number }[] {
  const raw = text.trim();
  if (!raw) return [];
  const matches = raw.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [raw];
  const segments: { text: string; start: number; end: number }[] = [];
  let cursor = 0;
  for (const m of matches) {
    const idx = raw.indexOf(m, cursor);
    const start = idx >= 0 ? idx : cursor;
    const end = start + m.length;
    segments.push({ text: m.trim(), start, end });
    cursor = end;
  }
  return segments;
}

function resolveSceneContent(scene: VisualScene, level: LearningLevel) {
  const variant = scene.levelVariants?.[level];
  return {
    shortExplanation: variant?.shortExplanation || scene.shortExplanation,
    narration: variant?.narration || scene.narration,
    keyTakeaway: variant?.keyTakeaway || scene.keyTakeaway,
  };
}

interface CachedSpeech {
  url: string;
  wordTimings: SpeechWordTiming[];
}

export const LessonWorkspace: React.FC<LessonWorkspaceProps> = ({
  lesson,
  isSaved,
  onToggleSave,
  onBack,
  onVisualizeQuestion,
  onLessonUpdate,
}) => {
  const [sceneIndex, setSceneIndex] = useState(0);
  const [activeLevel, setActiveLevel] = useState<LearningLevel>(lesson.learningLevel || 'intermediate');
  const [levelLoading, setLevelLoading] = useState(false);
  const [levelError, setLevelError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0); // 0..1 within current scene
  const [playbackSpeed, setPlaybackSpeed] = useState(0.9);
  const [audioVolume, setAudioVolume] = useState(1);
  const [paramOverrides, setParamOverrides] = useState<Record<string, Record<string, number>>>({});
  const [selectedRegion, setSelectedRegion] = useState<{
    id: string;
    label: string;
    detail: string;
  } | null>(null);

  // Cache AI-generated versions per question+level so switching back is instant
  const aiLevelCacheRef = useRef<Map<string, LessonPlan>>(new Map());

  // Voiceover & Subtitles state
  const [isMuted, setIsMuted] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [autoPlayNarration, setAutoPlayNarration] = useState(true);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(DEFAULT_HEADTTS_VOICE);
  const [speechBackend, setSpeechBackend] = useState<'headtts' | 'browser' | null>(null);
  const [audioProgressRatio, setAudioProgressRatio] = useState<number | null>(null);
  const [spokenWordRange, setSpokenWordRange] = useState<{ start: number; end: number } | null>(
    null
  );

  // Sync refs to prevent overlapping playback & hold scene transition until audio completes
  const speechPhaseRef = useRef<'idle' | 'loading' | 'speaking' | 'paused' | 'done'>('idle');
  const utteranceTokenRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const browserUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const browserSpeechActiveRef = useRef(false);
  const speechCacheRef = useRef<Map<string, CachedSpeech>>(new Map());
  const activeSpeechKeyRef = useRef<string | null>(null);
  const manuallyStoppedSpeechKeyRef = useRef<string | null>(null);
  const manualSpeechActiveRef = useRef(false);
  const speechBackendFailureRef = useRef(false);
  const isPlayingRef = useRef(isPlaying);
  const playbackSpeedRef = useRef(playbackSpeed);
  const audioVolumeRef = useRef(audioVolume);
  isPlayingRef.current = isPlaying;
  playbackSpeedRef.current = playbackSpeed;
  audioVolumeRef.current = audioVolume;

  // Follow-up Q&A state
  const [followUpInput, setFollowUpInput] = useState('');
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [messages, setMessages] = useState<FollowUpMessage[]>([]);

  useEffect(() => {
    setActiveLevel(lesson.learningLevel || 'intermediate');
    if (lesson.source === 'ai') {
      aiLevelCacheRef.current.set(`${lesson.question}::${lesson.learningLevel}`, lesson);
    }
  }, [lesson]);

  const currentScene = lesson.scenes[sceneIndex] ?? lesson.scenes[0];
  const resolvedScene = useMemo(
    () => resolveSceneContent(currentScene, activeLevel),
    [currentScene, activeLevel]
  );

  const subtitleSegments = useMemo(
    () => splitNarrationSentences(resolvedScene.narration),
    [resolvedScene.narration]
  );

  const cancelSpeech = useCallback(() => {
    utteranceTokenRef.current += 1;
    manualSpeechActiveRef.current = false;
    window.speechSynthesis?.cancel();
    browserUtteranceRef.current = null;
    browserSpeechActiveRef.current = false;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.src = '';
      audioRef.current = null;
    }
    activeSpeechKeyRef.current = null;
    setIsAudioLoading(false);
    setIsSpeaking(false);
    setAudioProgressRatio(null);
    setSpokenWordRange(null);
    setSpeechBackend(null);
    speechPhaseRef.current = 'idle';
  }, []);

  const playPreparedAudio = useCallback(
    async (prepared: CachedSpeech, key: string, token: number, restart: boolean) => {
      if (token !== utteranceTokenRef.current) return;

      let audio = audioRef.current;
      if (!audio || activeSpeechKeyRef.current !== key) {
        audio?.pause();
        audio = new Audio(prepared.url);
        audio.preload = 'auto';
        audioRef.current = audio;
        activeSpeechKeyRef.current = key;
      }

      if (restart) audio.currentTime = 0;
      audio.playbackRate = playbackSpeedRef.current;
      audio.volume = audioVolumeRef.current;
      audio.ontimeupdate = () => {
        if (utteranceTokenRef.current !== token) return;
        if (audio.duration > 0 && Number.isFinite(audio.duration)) {
          setAudioProgressRatio(audio.currentTime / audio.duration);
        }
        let currentWord: SpeechWordTiming | null = null;
        for (const word of prepared.wordTimings) {
          if (audio.currentTime < word.start) break;
          currentWord = word;
        }
        setSpokenWordRange(
          currentWord ? { start: currentWord.charStart, end: currentWord.charEnd } : null
        );
      };
      audio.onended = () => {
        if (utteranceTokenRef.current !== token) return;
        setIsSpeaking(false);
        setIsAudioLoading(false);
        setAudioProgressRatio(null);
        setSpokenWordRange(null);
        manualSpeechActiveRef.current = false;
        speechPhaseRef.current = 'done';
      };
      audio.onerror = () => {
        if (utteranceTokenRef.current !== token) return;
        setIsSpeaking(false);
        setIsAudioLoading(false);
        setAudioProgressRatio(null);
        setSpokenWordRange(null);
        manualSpeechActiveRef.current = false;
        speechPhaseRef.current = 'done';
        setSpeechNotice('Audio playback failed. Check this browser’s audio settings and try again.');
      };

      speechPhaseRef.current = 'speaking';
      setIsAudioLoading(false);
      setIsSpeaking(true);
      try {
        await audio.play();
      } catch (error: unknown) {
        if (token !== utteranceTokenRef.current) return;
        setIsSpeaking(false);
        setIsAudioLoading(false);
        manualSpeechActiveRef.current = false;
        speechPhaseRef.current = 'done';
        setSpeechNotice(
          error instanceof DOMException && error.name === 'NotAllowedError'
            ? 'Your browser blocked audio autoplay. Press Replay Voiceover to start it.'
            : 'Audio playback could not start. Check this browser’s audio settings and try again.'
        );
      }
    },
    []
  );

  const speakWithBrowser = useCallback((text: string, key: string, token: number) => {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      throw new LocalSpeechError(
        'browser-compatibility',
        'This browser does not support built-in speech synthesis.'
      );
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = playbackSpeedRef.current;
    utterance.volume = audioVolumeRef.current;
    browserSpeechActiveRef.current = true;
    browserUtteranceRef.current = utterance;
    activeSpeechKeyRef.current = key;
    speechPhaseRef.current = 'speaking';
    setSpeechBackend('browser');
    setIsAudioLoading(false);
    setIsSpeaking(true);

    utterance.onboundary = (event) => {
      if (token !== utteranceTokenRef.current) return;
      const start = event.charIndex;
      if (start < 0 || start >= text.length) return;
      const matchedWord = text
        .slice(start)
        .match(/^[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/u)?.[0];
      const length = event.charLength > 0 ? event.charLength : matchedWord?.length ?? 0;
      if (length > 0) setSpokenWordRange({ start, end: start + length });
    };
    utterance.onend = () => {
      if (token !== utteranceTokenRef.current) return;
      browserSpeechActiveRef.current = false;
      browserUtteranceRef.current = null;
      setIsSpeaking(false);
      setSpokenWordRange(null);
      speechPhaseRef.current = 'done';
    };
    utterance.onerror = (event) => {
      if (token !== utteranceTokenRef.current || event.error === 'canceled') return;
      browserSpeechActiveRef.current = false;
      browserUtteranceRef.current = null;
      setIsSpeaking(false);
      setSpokenWordRange(null);
      speechPhaseRef.current = 'done';
      speechBackendFailureRef.current = true;
      setSpeechNotice(`Browser speech could not play: ${event.error}.`);
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, []);

  const speakCurrentScene = useCallback(
    async (
      sceneToSpeak: VisualScene,
      level: LearningLevel,
      voiceId: string,
      manual = false
    ) => {
      cancelSpeech();
      manualSpeechActiveRef.current = manual;
      if (manual) speechBackendFailureRef.current = false;
      const token = utteranceTokenRef.current;
      const content = resolveSceneContent(sceneToSpeak, level);
      const text = content.narration.trim();

      if (!text) {
        speechPhaseRef.current = 'done';
        return;
      }

      const key = `${voiceId}:${text}`;
      activeSpeechKeyRef.current = key;
      speechPhaseRef.current = 'loading';
      setIsAudioLoading(true);
      setSpeechNotice(null);

      try {
        let prepared = speechCacheRef.current.get(key);
        if (!prepared) {
          const generated = await synthesizeLocalSpeech(text, voiceId);
          if (utteranceTokenRef.current !== token) return;

          speechBackendFailureRef.current = false;
          prepared = {
            url: URL.createObjectURL(generated.audio),
            wordTimings: generated.wordTimings,
          };
          speechCacheRef.current.set(key, prepared);
          while (speechCacheRef.current.size > 6) {
            const oldestKey = speechCacheRef.current.keys().next().value;
            if (!oldestKey) break;
            const oldest = speechCacheRef.current.get(oldestKey);
            speechCacheRef.current.delete(oldestKey);
            if (oldest) URL.revokeObjectURL(oldest.url);
          }
        }
        if (utteranceTokenRef.current !== token) return;
        setSpeechBackend('headtts');

        if (!isPlayingRef.current && !manualSpeechActiveRef.current) {
          speechPhaseRef.current = 'paused';
          setIsAudioLoading(false);
          return;
        }

        await playPreparedAudio(prepared, key, token, true);
      } catch (err: unknown) {
        if (utteranceTokenRef.current !== token) return;
        setIsAudioLoading(false);
        setAudioProgressRatio(null);
        setSpokenWordRange(null);
        const detail = err instanceof Error ? err.message : String(err);
        console.error('HeadTTS narration failed; attempting browser speech fallback:', err);
        setSpeechNotice(
          `${err instanceof LocalSpeechError ? err.message : `HeadTTS narration failed: ${detail}`}. Using the lower-quality voice built into this browser.`
        );
        if (!isPlayingRef.current && !manualSpeechActiveRef.current) {
          speechPhaseRef.current = 'paused';
          return;
        }
        try {
          speakWithBrowser(text, key, token);
        } catch (fallbackError: unknown) {
          setIsSpeaking(false);
          manualSpeechActiveRef.current = false;
          speechPhaseRef.current = 'done';
          speechBackendFailureRef.current = true;
          const fallbackDetail =
            fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
          setSpeechNotice(
            `HeadTTS narration failed (${detail.slice(0, 100)}); browser speech is unavailable (${fallbackDetail}).`
          );
        }
      }
    },
    [cancelSpeech, playPreparedAudio, speakWithBrowser]
  );

  useEffect(() => {
    const cache = speechCacheRef.current;
    return () => {
      cancelSpeech();
      for (const speech of cache.values()) {
        URL.revokeObjectURL(speech.url);
      }
      cache.clear();
    };
  }, [cancelSpeech]);

  // Reset workspace state when opening a genuinely different lesson topic
  const lessonResetKey = `${lesson.id}::${lesson.question}`;
  const prevQuestionRef = useRef<string>(lesson.question);
  useEffect(() => {
    const isNewQuestion = prevQuestionRef.current !== lesson.question;
    prevQuestionRef.current = lesson.question;
    if (isNewQuestion || lesson.source === 'sample') {
      setSceneIndex(0);
      setProgress(0);
      setIsPlaying(true);
      setParamOverrides({});
      setSelectedRegion(null);
      setMessages([]);
      setFollowUpError(null);
    } else {
      // Regenerated AI lesson for a different level of the same question
      setSceneIndex(0);
      setProgress(0);
      setIsPlaying(true);
      setSelectedRegion(null);
    }
    setSpeechNotice(null);
    manuallyStoppedSpeechKeyRef.current = null;
    speechBackendFailureRef.current = false;
    cancelSpeech();
  }, [lessonResetKey, lesson.source, cancelSpeech]);

  // Apply playback settings to active server audio or browser speech.
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = Math.max(0.75, Math.min(1.5, playbackSpeed));
    }
    if (browserUtteranceRef.current) {
      browserUtteranceRef.current.rate = Math.max(0.75, Math.min(1.5, playbackSpeed));
    }
  }, [playbackSpeed]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = audioVolume;
    if (browserUtteranceRef.current) browserUtteranceRef.current.volume = audioVolume;
  }, [audioVolume]);

  // Clear selected canvas region when changing scenes
  useEffect(() => {
    setSelectedRegion(null);
  }, [sceneIndex]);

  // Keep the narration transport aligned with scene and animation playback.
  useEffect(() => {
    if (isMuted) {
      cancelSpeech();
      speechPhaseRef.current = 'done';
      return;
    }
    const text = resolveSceneContent(currentScene, activeLevel).narration.trim();
    const key = `${selectedVoiceId}:${text}`;

    if (!isPlaying) {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsSpeaking(false);
        speechPhaseRef.current = 'paused';
      } else if (
        browserSpeechActiveRef.current &&
        window.speechSynthesis.speaking &&
        !window.speechSynthesis.paused
      ) {
        window.speechSynthesis.pause();
        setIsSpeaking(false);
        speechPhaseRef.current = 'paused';
      }
      return;
    }

    if (manuallyStoppedSpeechKeyRef.current === key) {
      speechPhaseRef.current = 'done';
      return;
    }
    if (speechBackendFailureRef.current && !manualSpeechActiveRef.current) {
      speechPhaseRef.current = 'done';
      return;
    }
    if (
      !autoPlayNarration &&
      !(manualSpeechActiveRef.current && activeSpeechKeyRef.current === key)
    ) {
      cancelSpeech();
      manualSpeechActiveRef.current = false;
      speechPhaseRef.current = 'done';
      return;
    }
    if (
      (speechPhaseRef.current === 'loading' || speechPhaseRef.current === 'speaking') &&
      activeSpeechKeyRef.current === key
    ) {
      return;
    }
    if (speechPhaseRef.current === 'paused' && activeSpeechKeyRef.current === key) {
      if (browserSpeechActiveRef.current) {
        window.speechSynthesis.resume();
        setIsSpeaking(true);
        speechPhaseRef.current = 'speaking';
        return;
      }
      const cached = speechCacheRef.current.get(key);
      if (audioRef.current) {
        const prepared = cached ?? {
          url: audioRef.current.src,
          wordTimings: [],
        };
        void playPreparedAudio(prepared, key, utteranceTokenRef.current, false);
      } else if (cached) {
        void playPreparedAudio(cached, key, utteranceTokenRef.current, false);
      } else if (
        autoPlayNarration ||
        (manualSpeechActiveRef.current && activeSpeechKeyRef.current === key)
      ) {
        manualSpeechActiveRef.current = false;
        void speakCurrentScene(currentScene, activeLevel, selectedVoiceId);
      }
      return;
    }

    if (speechPhaseRef.current === 'done' && activeSpeechKeyRef.current === key) return;
    if (speechPhaseRef.current === 'loading' && activeSpeechKeyRef.current === key) return;
    manualSpeechActiveRef.current = false;
    void speakCurrentScene(currentScene, activeLevel, selectedVoiceId);
  }, [
    lesson.id,
    sceneIndex,
    activeLevel,
    isPlaying,
    isMuted,
    autoPlayNarration,
    selectedVoiceId,
    currentScene,
    speakCurrentScene,
    cancelSpeech,
    playPreparedAudio,
  ]);

  // Hold each scene at its end until local narration has finished.
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const duration = Math.max(4, currentScene.durationSec || 8);

      setProgress((prev) => {
        const next = Math.min(1, prev + (dt * playbackSpeed) / duration);
        if (next >= 1) {
          const speechStillActive =
            !isMuted &&
            (speechPhaseRef.current === 'loading' || speechPhaseRef.current === 'speaking');
          if (speechStillActive) {
            return 1;
          }

          if (sceneIndex < lesson.scenes.length - 1) {
            setSceneIndex((idx) => idx + 1);
            return 0;
          } else {
            setIsPlaying(false);
            return 1;
          }
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    isMuted,
    playbackSpeed,
    sceneIndex,
    lesson.scenes.length,
    currentScene.durationSec,
  ]);

  const handleSwitchLevel = async (nextLevel: LearningLevel) => {
    if (nextLevel === activeLevel || levelLoading) return;
    setLevelError(null);

    if (lesson.source === 'sample') {
      setActiveLevel(nextLevel);
      setProgress(0);
      setIsPlaying(true);
      onLessonUpdate?.({ ...lesson, learningLevel: nextLevel });
      return;
    }

    // AI lesson: check cache first
    const cacheKey = `${lesson.question}::${nextLevel}`;
    const cached = aiLevelCacheRef.current.get(cacheKey);
    if (cached) {
      setActiveLevel(nextLevel);
      onLessonUpdate?.(cached);
      return;
    }

    setLevelLoading(true);
    cancelSpeech();
    try {
      const res = await fetch('/api/lessons/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: lesson.question,
          subject: lesson.detectedSubject,
          learningLevel: nextLevel,
          country: lesson.learnerContext?.country,
          region: lesson.learnerContext?.region,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not regenerate lesson at this level.');
      }
      const check = validateAndNormalizeLesson(data.lesson, lesson.question, 'ai', nextLevel);
      if (!check.valid) {
        throw new Error(check.reason);
      }
      const withContext = lesson.learnerContext
        ? { ...check.lesson, learnerContext: lesson.learnerContext }
        : check.lesson;
      aiLevelCacheRef.current.set(cacheKey, withContext);
      setActiveLevel(nextLevel);
      onLessonUpdate?.(withContext);
    } catch (err: unknown) {
      setLevelError(
        err instanceof Error ? err.message : 'Unable to switch learning level right now.'
      );
    } finally {
      setLevelLoading(false);
    }
  };

  const activeParams = useMemo(() => {
    return {
      ...getDefaultParamsForScene(currentScene),
      ...(paramOverrides[currentScene.id] ?? {}),
    };
  }, [currentScene, paramOverrides]);

  const handleParamChange = (key: string, value: number) => {
    setParamOverrides((prev) => ({
      ...prev,
      [currentScene.id]: {
        ...(prev[currentScene.id] ?? {}),
        [key]: value,
      },
    }));
  };

  const resetSceneParams = () => {
    setParamOverrides((prev) => {
      const next = { ...prev };
      delete next[currentScene.id];
      return next;
    });
  };

  const handleReplayScene = () => {
    setProgress(0);
    setIsPlaying(true);
    if (!isMuted) {
      manuallyStoppedSpeechKeyRef.current = null;
      void speakCurrentScene(currentScene, activeLevel, selectedVoiceId, true);
    }
  };

  const handleReplayVoiceover = () => {
    manuallyStoppedSpeechKeyRef.current = null;
    if (isMuted) {
      setIsMuted(false);
    }
    void speakCurrentScene(currentScene, activeLevel, selectedVoiceId, true);
  };

  const handleStopNarration = () => {
    const text = resolveSceneContent(currentScene, activeLevel).narration.trim();
    manuallyStoppedSpeechKeyRef.current = `${selectedVoiceId}:${text}`;
    manualSpeechActiveRef.current = false;
    cancelSpeech();
    speechPhaseRef.current = 'done';
  };

  const handleRestartLesson = () => {
    manuallyStoppedSpeechKeyRef.current = null;
    speechBackendFailureRef.current = false;
    setSceneIndex(0);
    setProgress(0);
    setIsPlaying(true);
    if (!isMuted && sceneIndex === 0 && autoPlayNarration) {
      manuallyStoppedSpeechKeyRef.current = null;
      void speakCurrentScene(lesson.scenes[0], activeLevel, selectedVoiceId);
    }
  };

  const handlePrevScene = () => {
    if (sceneIndex > 0) {
      setSceneIndex(sceneIndex - 1);
      setProgress(0);
      setIsPlaying(true);
    }
  };

  const handleNextScene = () => {
    if (sceneIndex < lesson.scenes.length - 1) {
      setSceneIndex(sceneIndex + 1);
      setProgress(0);
      setIsPlaying(true);
    }
  };

  // Prefer Kokoro word timings, then audio position, and finally animation progress.
  const activeSubtitleSegment = useMemo(() => {
    if (subtitleSegments.length === 0) return null;
    if (spokenWordRange && isSpeaking) {
      const found = subtitleSegments.find(
        (segment) =>
          spokenWordRange.start >= segment.start && spokenWordRange.start <= segment.end + 2
      );
      if (found) return found;
    }
    if (audioProgressRatio !== null && isSpeaking) {
      const index = Math.min(
        subtitleSegments.length - 1,
        Math.floor(audioProgressRatio * subtitleSegments.length)
      );
      return subtitleSegments[index] ?? null;
    }
    const index = Math.min(
      subtitleSegments.length - 1,
      Math.floor(progress * subtitleSegments.length)
    );
    return subtitleSegments[index] ?? null;
  }, [
    subtitleSegments,
    audioProgressRatio,
    spokenWordRange,
    isSpeaking,
    progress,
  ]);
  const activeSubtitleText = activeSubtitleSegment?.text ?? resolvedScene.shortExplanation;
  const highlightedSubtitleWord =
    isSpeaking &&
    spokenWordRange &&
    activeSubtitleSegment &&
    spokenWordRange.start >= activeSubtitleSegment.start &&
    spokenWordRange.end <= activeSubtitleSegment.end
      ? {
          start: spokenWordRange.start - activeSubtitleSegment.start,
          end: spokenWordRange.end - activeSubtitleSegment.start,
        }
      : null;

  const sendFollowUp = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || followUpLoading) return;

    const userMsg: FollowUpMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'student',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setFollowUpInput('');
    setFollowUpLoading(true);
    setFollowUpError(null);

    try {
      const res = await fetch('/api/lessons/followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lessonTitle: lesson.title,
          subject: lesson.detectedSubject,
          learningLevel: activeLevel,
          country: lesson.learnerContext?.country,
          region: lesson.learnerContext?.region,
          currentScene: {
            title: currentScene.title,
            narration: resolvedScene.narration,
          },
          question: trimmed,
          history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not retrieve answer.');
      }

      const aiMsg: FollowUpMessage = {
        id: `msg-${Date.now()}-a`,
        role: 'teacher',
        text: data.answer,
        suggestedVisualQuestion: data.canVisualize ? data.suggestedVisualQuestion : undefined,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err: unknown) {
      setFollowUpError(err instanceof Error ? err.message : 'Unable to reach AI tutor right now.');
    } finally {
      setFollowUpLoading(false);
    }
  };

  const quickFollowUps = [
    'Why did that happen?',
    'Explain this in simpler terms',
    'Can you give me another example?',
  ];

  const hasDiagramHints =
    currentScene.componentType === 'process_flow' ||
    currentScene.componentType === 'anatomy_diagram' ||
    (currentScene.componentType === 'network_cs' && currentScene.networkCs?.mode === 'network');

  const activeLevelMeta = getLearningLevelMeta(activeLevel);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
            <button
              type="button"
              onClick={() => {
                cancelSpeech();
                onBack();
              }}
              className="inline-flex items-center gap-1.5 text-slate-700 hover:text-indigo-800 font-semibold cursor-pointer mr-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <span aria-hidden="true">·</span>
            <span className="text-indigo-800 font-semibold">{lesson.detectedSubject}</span>
            <span aria-hidden="true">·</span>
            <span>{activeLevelMeta.label} ({activeLevelMeta.subtitle})</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{lesson.scenes.length} Scenes</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            {lesson.title}
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">{lesson.learningObjective}</p>
          {lesson.learnerContext && (
            <div className="max-w-3xl rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-950 space-y-1.5">
              <p className="leading-snug">
                <span className="font-semibold">
                  {lesson.learnerContext.region
                    ? `${lesson.learnerContext.region}, ${lesson.learnerContext.country}`
                    : lesson.learnerContext.country}
                  :
                </span>{' '}
                school years are worth about{' '}
                <span className="font-semibold tabular-nums">
                  {lesson.learnerContext.lays.toFixed(1)} years
                </span>{' '}
                of real learning ({lesson.learnerContext.year}). This lesson is adjusted for a{' '}
                {lesson.learnerContext.tierLabel}.
              </p>
              <div
                className="h-1.5 rounded-full bg-teal-100 overflow-hidden"
                role="img"
                aria-label={`${lesson.learnerContext.lays.toFixed(1)} of 14 learning-adjusted years`}
              >
                <div
                  className="h-full bg-teal-600"
                  style={{ width: `${Math.min(100, (lesson.learnerContext.lays / 14) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {/* Learning Level Switcher */}
          <div className="flex flex-col items-start lg:items-end gap-1">
            <div
              className="inline-flex items-center bg-slate-100 p-1 rounded-lg"
              role="group"
              aria-label="Lesson learning level"
            >
              {LEARNING_LEVELS.map((lvl) => {
                const active = activeLevel === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={levelLoading}
                    aria-pressed={active}
                    onClick={() => handleSwitchLevel(lvl.id)}
                    className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                      active
                        ? 'bg-white text-indigo-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lvl.label}
                  </button>
                );
              })}
            </div>
            {levelLoading && (
              <span className="text-[11px] text-indigo-800 inline-flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Adapting explanation depth...
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onToggleSave({ ...lesson, learningLevel: activeLevel })}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              isSaved
                ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            {isSaved ? 'Saved' : 'Save Lesson'}
          </button>
        </div>
      </div>

      {levelError && (
        <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-800">
          {levelError}
        </div>
      )}

      {/* Main Two-Zone Sandbox Layout */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Zone: Animation Stage & Playback Controls */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          {/* Scene Banner Above Stage */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-mono font-semibold text-indigo-800 tabular-nums">
                  Scene {sceneIndex + 1} of {lesson.scenes.length}
                </span>
                {!isMuted && isAudioLoading && (
                  <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                    · <Loader2 className="w-3 h-3 animate-spin" />
                    Generating HeadTTS narration...
                  </span>
                )}
                {!isMuted && isSpeaking && (
                  <span className="text-xs text-slate-500">
                    · {speechBackend === 'browser' ? 'Browser fallback speaking' : 'HeadTTS voice speaking'}
                  </span>
                )}
              </div>
              {hasDiagramHints && (
                <span className="text-xs text-slate-500">
                  Click any labeled element on the stage to inspect it
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">{currentScene.title}</h2>
            <p className="text-sm text-slate-600 mt-1">{resolvedScene.shortExplanation}</p>
          </div>

          {/* Interactive HTML5 Canvas Stage + Subtitles */}
          <div className="relative bg-slate-950 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
            <div className="h-[340px] sm:h-[430px] lg:h-[470px] w-full">
              <AnimationCanvas
                scene={currentScene}
                isPlaying={isPlaying}
                progress={progress}
                playbackSpeed={playbackSpeed}
                interactiveParams={activeParams}
                selectedRegionId={selectedRegion?.id ?? null}
                onSelectRegion={setSelectedRegion}
              />
            </div>

            {/* On-Screen Subtitles Bar matching spoken narration */}
            {showSubtitles && (
              <div className="bg-slate-950/92 border-t border-slate-800/80 px-4 py-3 text-center">
                <p className="text-xs sm:text-sm font-medium text-slate-100 leading-relaxed max-w-3xl mx-auto">
                  {highlightedSubtitleWord ? (
                    <>
                      {activeSubtitleText.slice(0, highlightedSubtitleWord.start)}
                      <span className="rounded bg-amber-300/25 text-amber-100">
                        {activeSubtitleText.slice(
                          highlightedSubtitleWord.start,
                          highlightedSubtitleWord.end
                        )}
                      </span>
                      {activeSubtitleText.slice(highlightedSubtitleWord.end)}
                    </>
                  ) : (
                    activeSubtitleText
                  )}
                </p>
              </div>
            )}

            {/* Selected Region Inspector Overlay */}
            {selectedRegion && (
              <div className="absolute bottom-16 left-3 right-3 sm:left-4 sm:right-auto sm:max-w-md bg-slate-900/95 backdrop-blur border border-amber-400/50 rounded-lg p-3.5 text-white shadow-lg">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-amber-300">Selected Element</div>
                    <div className="text-sm font-semibold mt-0.5">{selectedRegion.label}</div>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {selectedRegion.detail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedRegion(null)}
                    className="text-xs text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Playback & Voiceover Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            {/* Scrubber */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-slate-500 tabular-nums w-10">
                {Math.round(progress * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={progress}
                onChange={(e) => {
                  setProgress(Number(e.target.value));
                  setIsPlaying(false);
                }}
                aria-label="Scene animation progress"
                className="w-full accent-indigo-700 cursor-pointer"
              />
              <span className="text-xs font-mono text-slate-500 tabular-nums w-12 text-right">
                {currentScene.durationSec}s
              </span>
            </div>

            {/* Primary Transport & Audio Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (progress >= 0.99 && sceneIndex === lesson.scenes.length - 1) {
                      handleRestartLesson();
                    } else {
                      setIsPlaying((p) => !p);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-800 hover:bg-indigo-900 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isPlaying
                    ? 'Pause'
                    : progress >= 0.99 && sceneIndex === lesson.scenes.length - 1
                    ? 'Replay All'
                    : 'Play'}
                </button>

                <button
                  type="button"
                  onClick={handlePrevScene}
                  disabled={sceneIndex === 0}
                  className="inline-flex items-center gap-1 px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors cursor-pointer"
                  aria-label="Previous scene"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Prev
                </button>

                <button
                  type="button"
                  onClick={handleNextScene}
                  disabled={sceneIndex === lesson.scenes.length - 1}
                  className="inline-flex items-center gap-1 px-3 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors cursor-pointer"
                  aria-label="Next scene"
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleReplayScene}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  title="Replay current scene animation and narration"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className="hidden sm:inline">Replay Scene</span>
                </button>

                <button
                  type="button"
                  onClick={handleStopNarration}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  aria-label="Stop narration"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Stop Narration</span>
                </button>

                <button
                  type="button"
                  onClick={handleRestartLesson}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Restart Lesson
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    isMuted
                      ? 'bg-slate-100 border-slate-200 text-slate-600'
                      : 'bg-indigo-50 border-indigo-200 text-indigo-800'
                  }`}
                  aria-label={isMuted ? 'Unmute voiceover' : 'Mute voiceover'}
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  {isMuted ? 'Muted' : 'Audio On'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowSubtitles((s) => !s)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    showSubtitles
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                  aria-label="Toggle subtitles"
                >
                  <Captions className="w-4 h-4" />
                  Subtitles
                </button>

                <div className="flex items-center bg-slate-100 p-1 rounded-lg">
                  {[0.75, 0.9, 1, 1.25, 1.5].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setPlaybackSpeed(spd)}
                      className={`px-2 py-1 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer tabular-nums ${
                        playbackSpeed === spd
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <Volume2 className="w-4 h-4" />
                  <span className="sr-only">Voiceover volume</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={audioVolume}
                    onChange={(event) => setAudioVolume(Number(event.target.value))}
                    aria-label="Voiceover volume"
                    className="w-20 accent-indigo-700"
                  />
                </label>
              </div>
            </div>

            {/* HeadTTS voice controls */}
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReplayVoiceover}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Replay Voiceover
                </button>
                {speechNotice && (
                  <span className="text-xs text-rose-700" role="status">{speechNotice}</span>
                )}
              </div>

              <div className="flex flex-col sm:items-end gap-2">
                <div className="flex items-center gap-2">
                  <label htmlFor="voice-select" className="text-xs text-slate-500 whitespace-nowrap">
                    Voice
                  </label>
                  <select
                    id="voice-select"
                    value={selectedVoiceId}
                    onChange={(e) => setSelectedVoiceId(e.target.value)}
                    className="max-w-[270px] truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-700 focus:outline-none"
                  >
                    <optgroup label="HeadTTS · server narration">
                      {HEADTTS_VOICES.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoPlayNarration}
                    onChange={(event) => setAutoPlayNarration(event.target.checked)}
                    className="accent-indigo-700"
                  />
                  Auto-play narration
                </label>
              </div>
            </div>

            {/* Scene Progression Selector Strip */}
            <div className="pt-2 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {lesson.scenes.map((sc, idx) => {
                const active = idx === sceneIndex;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      setSceneIndex(idx);
                      setProgress(0);
                      setIsPlaying(true);
                    }}
                    className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-950'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-[11px] font-mono font-semibold tabular-nums text-indigo-700">
                      Scene {idx + 1}
                    </div>
                    <div className="text-xs font-semibold truncate mt-0.5">{sc.title}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Zone: Concept Deck, Interactive Sliders, & Follow-up Tutor */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-5">
          {/* Scene Narration & Takeaway */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Voiceover Script & Explanation</h3>
              <button
                type="button"
                onClick={handleReplayVoiceover}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                {isSpeaking ? 'Restart Audio' : 'Speak'}
              </button>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">{resolvedScene.narration}</p>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              <div className="text-xs font-semibold text-indigo-800">Key Takeaway</div>
              <p className="text-sm text-slate-800 font-medium mt-1">{resolvedScene.keyTakeaway}</p>
            </div>

            {(currentScene.simplificationNote || lesson.accuracyNote || lesson.uncertaintyNote) && (
              <div className="flex items-start gap-2.5 text-xs text-slate-600 bg-amber-50/70 border border-amber-200/80 rounded-lg p-3">
                <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  {currentScene.simplificationNote && <p>{currentScene.simplificationNote}</p>}
                  {lesson.accuracyNote && <p>{lesson.accuracyNote}</p>}
                  {lesson.uncertaintyNote && <p>{lesson.uncertaintyNote}</p>}
                </div>
              </div>
            )}
          </div>

          {/* Interactive Variables */}
          {currentScene.interactiveParams && currentScene.interactiveParams.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-indigo-700" />
                  <h3 className="text-sm font-bold text-slate-900">Interactive Variables</h3>
                </div>
                <button
                  type="button"
                  onClick={resetSceneParams}
                  className="text-xs font-medium text-indigo-700 hover:text-indigo-900 cursor-pointer"
                >
                  Reset
                </button>
              </div>

              <div className="space-y-4">
                {currentScene.interactiveParams.map((param) => {
                  const val = activeParams[param.key] ?? param.defaultValue;
                  return (
                    <div key={param.key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor={`slider-${param.key}`} className="font-semibold text-slate-700">
                          {param.label}
                        </label>
                        <span className="font-mono font-semibold text-indigo-800 tabular-nums">
                          {Number.isInteger(param.step) ? val : val.toFixed(1)} {param.unit}
                        </span>
                      </div>
                      <input
                        id={`slider-${param.key}`}
                        type="range"
                        min={param.min}
                        max={param.max}
                        step={param.step}
                        value={val}
                        onChange={(e) => handleParamChange(param.key, Number(e.target.value))}
                        className="w-full accent-indigo-700 cursor-pointer"
                      />
                      <div className="flex justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                        <span>
                          {param.min} {param.unit}
                        </span>
                        <span>
                          {param.max} {param.unit}
                        </span>
                      </div>
                      {param.description && (
                        <p className="text-xs text-slate-500">{param.description}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Ask Follow-Up Question */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-indigo-700" />
              <h3 className="text-sm font-bold text-slate-900">Ask a Follow-up Question</h3>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {quickFollowUps.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendFollowUp(q)}
                  disabled={followUpLoading}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>

            {messages.length > 0 && (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg p-3 text-sm ${
                      msg.role === 'student'
                        ? 'bg-indigo-50 text-slate-900 ml-4'
                        : 'bg-slate-50 border border-slate-200 text-slate-800 mr-2'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">
                      {msg.role === 'student' ? 'You' : 'VisualLearn Tutor'}
                    </div>
                    <p className="leading-relaxed">{msg.text}</p>
                    {msg.suggestedVisualQuestion && (
                      <button
                        type="button"
                        onClick={() => {
                          cancelSpeech();
                          onVisualizeQuestion(
                            msg.suggestedVisualQuestion!,
                            lesson.detectedSubject
                          );
                        }}
                        className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800 hover:text-indigo-950 underline underline-offset-2 cursor-pointer"
                      >
                        Visualize: “{msg.suggestedVisualQuestion}”
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {followUpError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                {followUpError}
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendFollowUp(followUpInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={followUpInput}
                onChange={(e) => setFollowUpInput(e.target.value)}
                placeholder="Ask about this scene..."
                className="flex-1 min-w-0 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-600 focus:bg-white"
              />
              <button
                type="submit"
                disabled={followUpLoading || !followUpInput.trim()}
                className="px-3.5 py-2 bg-indigo-800 hover:bg-indigo-900 disabled:opacity-45 text-white rounded-lg text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {followUpLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
