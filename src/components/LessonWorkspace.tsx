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
import {
  DEFAULT_HEADTTS_VOICE,
  HEADTTS_VOICES,
} from '../constants/headttsVoices.ts';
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

function resolveSceneContent(scene: VisualScene, level: LearningLevel) {
  const variant = scene.levelVariants?.[level];
  return {
    shortExplanation: variant?.shortExplanation || scene.shortExplanation,
    narration: variant?.narration || scene.narration,
    keyTakeaway: variant?.keyTakeaway || scene.keyTakeaway,
  };
}

interface CachedSpeech {
  audio: HTMLAudioElement;
  objectUrl: string;
  wordTimings: SpeechWordTiming[];
  timingSource: 'headtts' | 'estimated';
}

interface ScenePlaybackOptions {
  autoplay?: boolean;
  level?: LearningLevel;
  voiceId?: string;
}

function loadAudioElement(audio: HTMLAudioElement, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let timeout = 0;
    const cleanup = () => {
      window.clearTimeout(timeout);
      audio.removeEventListener('canplay', handleReady);
      audio.removeEventListener('error', handleError);
    };
    const handleReady = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(
        new Error(
          `The browser could not load HeadTTS audio (media error ${audio.error?.code ?? 'unknown'}).`
        )
      );
    };

    if (audio.readyState >= 3) {
      resolve();
      return;
    }
    audio.addEventListener('canplay', handleReady);
    audio.addEventListener('error', handleError);
    timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('HeadTTS audio did not become ready within 30 seconds.'));
    }, 30_000);
    audio.src = url;
    audio.load();
  });
}

function clearAudioHandlers(audio: HTMLAudioElement): void {
  audio.onplay = null;
  audio.onpause = null;
  audio.ontimeupdate = null;
  audio.onseeked = null;
  audio.ondurationchange = null;
  audio.onended = null;
  audio.onerror = null;
}

function disposeCachedSpeech(speech: CachedSpeech): void {
  speech.audio.pause();
  clearAudioHandlers(speech.audio);
  speech.audio.removeAttribute('src');
  speech.audio.load();
  URL.revokeObjectURL(speech.objectUrl);
}

function disposePreviewAudio(audio: HTMLAudioElement, objectUrl: string | null): void {
  audio.pause();
  clearAudioHandlers(audio);
  audio.removeAttribute('src');
  audio.load();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
}

function getCaptionTimeline(
  text: string,
  wordTimings: SpeechWordTiming[],
  currentTime: number,
  duration: number,
  ended = false
): { progress: number; revealEnd: number; spokenWord: { start: number; end: number } | null } {
  if (ended) return { progress: 1, revealEnd: text.length, spokenWord: null };
  const progress = duration > 0 && Number.isFinite(duration)
    ? Math.max(0, Math.min(1, currentTime / duration))
    : 0;
  let lastSpoken: SpeechWordTiming | null = null;
  let activeWord: SpeechWordTiming | null = null;

  for (const timing of wordTimings) {
    if (currentTime < timing.start) break;
    lastSpoken = timing;
    if (currentTime <= timing.end) activeWord = timing;
  }

  let revealEnd = 0;
  if (lastSpoken) {
    revealEnd = lastSpoken.charEnd;
    while (
      revealEnd < text.length &&
      !/[\p{L}\p{N}]/u.test(text[revealEnd])
    ) {
      revealEnd += 1;
    }
  }

  return {
    progress,
    revealEnd,
    spokenWord: activeWord
      ? { start: activeWord.charStart, end: activeWord.charEnd }
      : null,
  };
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

  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1 within current scene
  const [playbackSpeed, setPlaybackSpeed] = useState(0.9);
  const [audioDuration, setAudioDuration] = useState<number | null>(null);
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
  const [isAudioReady, setIsAudioReady] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(DEFAULT_HEADTTS_VOICE);
  const [spokenWordRange, setSpokenWordRange] = useState<{ start: number; end: number } | null>(
    null
  );
  const [captionRevealEnd, setCaptionRevealEnd] = useState(0);
  const [timingSource, setTimingSource] = useState<'headtts' | 'estimated' | null>(null);

  // All playback state is driven by this one media element's clock and events.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);
  const previewRequestRef = useRef(0);
  const speechCacheRef = useRef<Map<string, CachedSpeech>>(new Map());
  const speechPreparationRef = useRef<Map<string, Promise<CachedSpeech>>>(new Map());
  const playbackRequestRef = useRef(0);
  const isMountedRef = useRef(true);
  const isPlayingRef = useRef(isPlaying);
  const playbackSpeedRef = useRef(playbackSpeed);
  const audioVolumeRef = useRef(audioVolume);
  const isMutedRef = useRef(isMuted);
  const autoPlayNarrationRef = useRef(autoPlayNarration);
  const lessonRef = useRef(lesson);
  const activeLevelRef = useRef(activeLevel);
  const selectedVoiceIdRef = useRef(selectedVoiceId);
  isPlayingRef.current = isPlaying;
  playbackSpeedRef.current = playbackSpeed;
  audioVolumeRef.current = audioVolume;
  isMutedRef.current = isMuted;
  autoPlayNarrationRef.current = autoPlayNarration;
  lessonRef.current = lesson;
  activeLevelRef.current = activeLevel;
  selectedVoiceIdRef.current = selectedVoiceId;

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

  const prepareSpeech = useCallback((text: string, voiceId: string): Promise<CachedSpeech> => {
    const key = `${voiceId}:${text}`;
    const cached = speechCacheRef.current.get(key);
    if (cached) return Promise.resolve(cached);
    const pending = speechPreparationRef.current.get(key);
    if (pending) return pending;

    const task = (async () => {
      const generated = await synthesizeLocalSpeech(text, voiceId);
      if (generated.audio.size <= 44) {
        throw new LocalSpeechError('invalid-response', 'HeadTTS returned empty audio.');
      }

      const objectUrl = URL.createObjectURL(generated.audio);
      const audio = new Audio();
      audio.preload = 'auto';
      try {
        await loadAudioElement(audio, objectUrl);
        if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
          throw new LocalSpeechError('invalid-response', 'HeadTTS returned audio with no duration.');
        }
        if (!isMountedRef.current) {
          throw new LocalSpeechError('synthesis', 'The lesson was closed before narration was ready.');
        }

        const prepared: CachedSpeech = {
          audio,
          objectUrl,
          wordTimings: generated.wordTimings,
          timingSource: generated.timingSource,
        };
        speechCacheRef.current.set(key, prepared);
        while (speechCacheRef.current.size > 12) {
          const oldest = speechCacheRef.current.entries().next().value as
            | [string, CachedSpeech]
            | undefined;
          if (!oldest || oldest[1].audio === audioRef.current) break;
          speechCacheRef.current.delete(oldest[0]);
          disposeCachedSpeech(oldest[1]);
        }
        return prepared;
      } catch (error: unknown) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        URL.revokeObjectURL(objectUrl);
        throw error;
      }
    })();

    speechPreparationRef.current.set(key, task);
    void task.then(
      () => {
        if (speechPreparationRef.current.get(key) === task) speechPreparationRef.current.delete(key);
      },
      () => {
        if (speechPreparationRef.current.get(key) === task) speechPreparationRef.current.delete(key);
      }
    );
    return task;
  }, []);

  const playScene = useCallback(
    async (index: number, options: ScenePlaybackOptions = {}) => {
      const request = ++playbackRequestRef.current;
      previewRequestRef.current += 1;
      const activeLesson = lessonRef.current;
      const scene = activeLesson.scenes[index];
      if (!scene) return;

      const level = options.level ?? activeLevelRef.current;
      const voiceId = options.voiceId ?? selectedVoiceIdRef.current;
      const narration = resolveSceneContent(scene, level).narration.trim();
      const previousAudio = audioRef.current;
      if (previousAudio) {
        previousAudio.pause();
        clearAudioHandlers(previousAudio);
      }
      const previousPreview = previewAudioRef.current;
      if (previousPreview) {
        disposePreviewAudio(previousPreview, previewObjectUrlRef.current);
      }
      previewAudioRef.current = null;
      previewObjectUrlRef.current = null;
      audioRef.current = null;
      isPlayingRef.current = false;
      setIsPlaying(false);
      setIsSpeaking(false);
      setIsAudioReady(false);
      setIsAudioLoading(true);
      setAudioDuration(null);
      setProgress(0);
      setCaptionRevealEnd(0);
      setSpokenWordRange(null);
      setTimingSource(null);
      setSceneIndex(index);
      setSpeechNotice(null);

      if (!narration) {
        setIsAudioLoading(false);
        setSpeechNotice('This scene has no narration. Playback is paused to keep the video synchronized.');
        return;
      }

      let prepared: CachedSpeech;
      try {
        prepared = await prepareSpeech(narration, voiceId);
      } catch (error: unknown) {
        if (request !== playbackRequestRef.current || !isMountedRef.current) return;
        const detail = error instanceof Error ? error.message : String(error);
        console.error('HeadTTS scene audio preparation failed:', error);
        setIsAudioLoading(false);
        setSpeechNotice(`HeadTTS could not prepare this scene. ${detail}`);
        return;
      }
      if (request !== playbackRequestRef.current || !isMountedRef.current) return;

      const audio = prepared.audio;
      audio.pause();
      clearAudioHandlers(audio);
      audio.currentTime = 0;
      audio.playbackRate = playbackSpeedRef.current;
      audio.volume = isMutedRef.current ? 0 : audioVolumeRef.current;
      audioRef.current = audio;
      setAudioDuration(audio.duration);
      setTimingSource(prepared.timingSource);
      setIsAudioReady(true);
      setIsAudioLoading(false);

      const updateTimeline = (ended = false) => {
        if (request !== playbackRequestRef.current) return;
        const timeline = getCaptionTimeline(
          narration,
          prepared.wordTimings,
          audio.currentTime,
          audio.duration,
          ended
        );
        setProgress(timeline.progress);
        setCaptionRevealEnd(timeline.revealEnd);
        setSpokenWordRange(timeline.spokenWord);
      };

      audio.onplay = () => {
        if (request !== playbackRequestRef.current) return;
        isPlayingRef.current = true;
        setIsPlaying(true);
        setIsSpeaking(true);
        setSpeechNotice(null);
      };
      audio.onpause = () => {
        if (request !== playbackRequestRef.current) return;
        updateTimeline();
        isPlayingRef.current = false;
        setIsPlaying(false);
        setIsSpeaking(false);
      };
      audio.ontimeupdate = () => updateTimeline();
      audio.onseeked = () => updateTimeline();
      audio.ondurationchange = () => {
        if (request === playbackRequestRef.current && Number.isFinite(audio.duration)) {
          setAudioDuration(audio.duration);
          updateTimeline();
        }
      };
      audio.onended = () => {
        if (request !== playbackRequestRef.current) return;
        updateTimeline(true);
        isPlayingRef.current = false;
        setIsPlaying(false);
        setIsSpeaking(false);
        const nextIndex = index + 1;
        if (nextIndex < lessonRef.current.scenes.length) {
          void playScene(nextIndex, { autoplay: autoPlayNarrationRef.current });
        }
      };
      audio.onerror = () => {
        if (request !== playbackRequestRef.current) return;
        isPlayingRef.current = false;
        setIsPlaying(false);
        setIsSpeaking(false);
        setIsAudioReady(false);
        setIsAudioLoading(false);
        audioRef.current = null;
        const failedSpeechKey = `${voiceId}:${narration}`;
        const failedSpeech = speechCacheRef.current.get(failedSpeechKey);
        if (failedSpeech) {
          speechCacheRef.current.delete(failedSpeechKey);
          disposeCachedSpeech(failedSpeech);
        }
        setSpeechNotice('HeadTTS audio playback failed. Check the browser audio output and retry this scene.');
      };
      updateTimeline();

      if (options.autoplay ?? true) {
        try {
          await audio.play();
        } catch (error: unknown) {
          if (request !== playbackRequestRef.current) return;
          isPlayingRef.current = false;
          setIsPlaying(false);
          setIsSpeaking(false);
          setSpeechNotice(
            error instanceof DOMException && error.name === 'NotAllowedError'
              ? 'The browser blocked audio autoplay. Press Play to start the synchronized scene.'
              : 'HeadTTS audio could not start. Check the browser audio output and retry.'
          );
        }
      }

      const nextScene = lessonRef.current.scenes[index + 1];
      const nextNarration = nextScene
        ? resolveSceneContent(nextScene, level).narration.trim()
        : '';
      if (nextNarration) {
        void prepareSpeech(nextNarration, voiceId).catch((error: unknown) => {
          console.warn('HeadTTS could not prefetch the next scene; it will retry at transition.', error);
        });
      }
    },
    [prepareSpeech]
  );

  const lessonResetKey = `${lesson.id}::${lesson.question}`;
  const prevQuestionRef = useRef<string>(lesson.question);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      playbackRequestRef.current += 1;
      previewRequestRef.current += 1;
      const activeAudio = audioRef.current;
      if (activeAudio) {
        activeAudio.pause();
        clearAudioHandlers(activeAudio);
      }
      const previewAudio = previewAudioRef.current;
      if (previewAudio) {
        disposePreviewAudio(previewAudio, previewObjectUrlRef.current);
      }
      previewObjectUrlRef.current = null;
      previewAudioRef.current = null;
      for (const speech of speechCacheRef.current.values()) {
        disposeCachedSpeech(speech);
      }
      speechCacheRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const isNewQuestion = prevQuestionRef.current !== lesson.question;
    prevQuestionRef.current = lesson.question;
    const initialLevel = lesson.learningLevel || 'intermediate';
    setActiveLevel(initialLevel);
    setSceneIndex(0);
    setProgress(0);
    setSelectedRegion(null);
    if (isNewQuestion || lesson.source === 'sample') {
      setParamOverrides({});
      setMessages([]);
      setFollowUpError(null);
    }
    void playScene(0, {
      autoplay: autoPlayNarrationRef.current,
      level: initialLevel,
    });

    return () => {
      playbackRequestRef.current += 1;
      const activeAudio = audioRef.current;
      if (activeAudio) {
        activeAudio.pause();
        clearAudioHandlers(activeAudio);
      }
      audioRef.current = null;
    };
  }, [lessonResetKey, lesson.source, lesson.learningLevel, playScene]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = Math.max(0.75, Math.min(1.5, playbackSpeed));
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.playbackRate = Math.max(0.75, Math.min(1.5, playbackSpeed));
    }
  }, [playbackSpeed]);

  useEffect(() => {
    const volume = isMuted ? 0 : audioVolume;
    if (audioRef.current) audioRef.current.volume = volume;
    if (previewAudioRef.current) previewAudioRef.current.volume = volume;
  }, [audioVolume, isMuted]);

  useEffect(() => {
    setSelectedRegion(null);
  }, [sceneIndex]);

  const handleSwitchLevel = async (nextLevel: LearningLevel) => {
    if (nextLevel === activeLevel || levelLoading) return;
    setLevelError(null);

    if (lesson.source === 'sample') {
      setActiveLevel(nextLevel);
      setProgress(0);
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
    audioRef.current?.pause();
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
      const withContext = {
        ...check.lesson,
        openingHook: lesson.openingHook,
        ...(lesson.learnerContext ? { learnerContext: lesson.learnerContext } : {}),
      };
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
    void playScene(sceneIndex, { autoplay: true });
  };

  const handleReplayVoiceover = () => {
    if (isMuted) {
      isMutedRef.current = false;
      setIsMuted(false);
    }
    void playScene(sceneIndex, { autoplay: true });
  };

  const handlePreviewVoice = () => {
    const previewText =
      'Hello! This is a natural teacher voice preview. I will explain each idea clearly and patiently.';
    const request = ++previewRequestRef.current;
    const voiceId = selectedVoiceId;

    void (async () => {
      let preview: HTMLAudioElement | null = null;
      let url: string | null = null;
      try {
        const generated = await synthesizeLocalSpeech(previewText, voiceId);
        if (
          request !== previewRequestRef.current ||
          !isMountedRef.current ||
          selectedVoiceIdRef.current !== voiceId
        ) {
          return;
        }
        if (generated.audio.size <= 44) {
          throw new LocalSpeechError('invalid-response', 'HeadTTS returned empty audio.');
        }
        audioRef.current?.pause();
        if (previewAudioRef.current) {
          disposePreviewAudio(previewAudioRef.current, previewObjectUrlRef.current);
        }
        previewAudioRef.current = null;
        previewObjectUrlRef.current = null;
        const objectUrl = URL.createObjectURL(generated.audio);
        url = objectUrl;
        const previewAudio = new Audio();
        preview = previewAudio;
        previewObjectUrlRef.current = objectUrl;
        previewAudioRef.current = previewAudio;
        previewAudio.preload = 'auto';
        previewAudio.volume = isMuted ? 0 : audioVolume;
        previewAudio.playbackRate = playbackSpeed;
        previewAudio.onended = () => {
          disposePreviewAudio(previewAudio, objectUrl);
          if (previewAudioRef.current === previewAudio) {
            previewAudioRef.current = null;
            previewObjectUrlRef.current = null;
          }
        };
        previewAudio.onerror = () => {
          disposePreviewAudio(previewAudio, objectUrl);
          if (previewAudioRef.current === previewAudio) {
            previewAudioRef.current = null;
            previewObjectUrlRef.current = null;
          }
          setSpeechNotice('HeadTTS voice preview could not play.');
        };
        await loadAudioElement(previewAudio, objectUrl);
        if (request !== previewRequestRef.current || !isMountedRef.current) {
          disposePreviewAudio(previewAudio, objectUrl);
          return;
        }
        await previewAudio.play();
        setSpeechNotice('Previewing the selected HeadTTS voice.');
      } catch (error: unknown) {
        if (preview && url) {
          disposePreviewAudio(preview, url);
          if (previewAudioRef.current === preview) {
            previewAudioRef.current = null;
            previewObjectUrlRef.current = null;
          }
        }
        if (request !== previewRequestRef.current || !isMountedRef.current) return;
        setSpeechNotice(
          error instanceof Error
            ? `Voice preview unavailable: ${error.message}`
            : 'Voice preview is unavailable.'
        );
      }
    })();
  };

  const handleStopNarration = () => {
    audioRef.current?.pause();
  };

  const handleRestartLesson = () => {
    void playScene(0, { autoplay: true });
  };

  const handlePrevScene = () => {
    if (sceneIndex > 0) void playScene(sceneIndex - 1, { autoplay: isPlayingRef.current });
  };

  const handleNextScene = () => {
    if (sceneIndex < lesson.scenes.length - 1) {
      void playScene(sceneIndex + 1, { autoplay: isPlayingRef.current });
    }
  };

  const activeSubtitleText = resolvedScene.narration.slice(0, captionRevealEnd).trimEnd();
  const highlightedSubtitleWord =
    spokenWordRange &&
    spokenWordRange.start >= 0 &&
    spokenWordRange.end <= activeSubtitleText.length
      ? {
          start: spokenWordRange.start,
          end: spokenWordRange.end,
        }
      : null;

  const togglePlayback = () => {
    const audio = audioRef.current;
    if (!audio || !isAudioReady) return;
    if (audio.paused) {
      if (audio.ended) audio.currentTime = 0;
      void audio.play().catch((error: unknown) => {
        setSpeechNotice(
          error instanceof DOMException && error.name === 'NotAllowedError'
            ? 'The browser blocked audio playback. Press Play again to start the synchronized scene.'
            : 'HeadTTS audio could not start. Check the browser audio output and retry.'
        );
      });
    } else {
      audio.pause();
    }
  };

  const seekPlayback = (nextProgress: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.max(0, Math.min(1, nextProgress)) * audio.duration;
  };

  const changeVoice = (voiceId: string) => {
    setSelectedVoiceId(voiceId);
    void playScene(sceneIndex, { voiceId, autoplay: isPlayingRef.current });
  };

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
      {lesson.openingHook && (
        <section className="mb-6 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">
            Opening story
          </p>
          <p className="mt-2 text-sm sm:text-base leading-relaxed text-slate-800">
            {lesson.openingHook}
          </p>
        </section>
      )}

      {/* Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
            <button
              type="button"
              onClick={() => {
                audioRef.current?.pause();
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
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight break-words">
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
                    · HeadTTS narration playing
                  </span>
                )}
              </div>
              {hasDiagramHints && (
                <span className="text-xs text-slate-500">
                  Click any labeled element on the stage to inspect it
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 break-words">{currentScene.title}</h2>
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
                audioElement={audioRef.current}
                interactiveParams={activeParams}
                selectedRegionId={selectedRegion?.id ?? null}
                onSelectRegion={setSelectedRegion}
              />
            </div>

            {/* On-Screen Subtitles Bar matching spoken narration */}
            {showSubtitles && (
              <div className="bg-slate-950/92 border-t border-slate-800/80 px-4 py-3 text-center">
                {timingSource === 'estimated' && (
                  <span
                    className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-amber-300"
                    title="HeadTTS did not provide complete word alignment; caption timing is estimated from the generated audio duration."
                  >
                    Estimated word timing
                  </span>
                )}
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
                onChange={(e) => seekPlayback(Number(e.target.value))}
                disabled={!isAudioReady}
                aria-label="Scene playback position"
                className="w-full accent-indigo-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              />
              <span className="text-xs font-mono text-slate-500 tabular-nums w-12 text-right">
                {audioDuration ? `${Math.ceil(audioDuration)}s` : '--'}
              </span>
            </div>

            {/* Primary Transport & Audio Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlayback}
                  disabled={!isAudioReady}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-800 hover:bg-indigo-900 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isAudioLoading ? 'Preparing…' : isPlaying ? 'Pause' : 'Play'}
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
                  aria-label="Pause synchronized playback"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Pause Narration</span>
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
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <label htmlFor="voice-select" className="text-xs text-slate-500 whitespace-nowrap">
                    Voice
                  </label>
                  <select
                    id="voice-select"
                    value={selectedVoiceId}
                    onChange={(e) => changeVoice(e.target.value)}
                    className="min-w-0 flex-1 sm:flex-none sm:max-w-[270px] truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-700 focus:outline-none"
                  >
                    {HEADTTS_VOICES.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handlePreviewVoice}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Preview
                  </button>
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
                    onClick={() => void playScene(idx, { autoplay: isPlayingRef.current })}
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
                          audioRef.current?.pause();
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
