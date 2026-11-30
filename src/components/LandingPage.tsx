import React, { useState } from 'react';
import {
  ArrowRight,
  Atom,
  BookOpen,
  Compass,
  Cpu,
  Dna,
  FlaskConical,
  Globe,
  Landmark,
  Layers,
  Loader2,
  Play,
  Sigma,
  Sprout,
  TrendingUp,
} from 'lucide-react';
import { LEARNING_LEVELS, getLearningLevelMeta } from '../constants/learningLevels.ts';
import { SAMPLE_LESSONS } from '../data/sampleLessons.ts';
import type { CountryOption, LearningLevel, LessonPlan, SubjectCategory } from '../types/lesson.ts';
import { LandingCanvasPreview } from './LandingCanvasPreview.tsx';

interface LandingPageProps {
  question: string;
  subject: SubjectCategory;
  learningLevel: LearningLevel;
  isGenerating: boolean;
  errorMsg: string | null;
  questionInputRef: React.RefObject<HTMLTextAreaElement | null>;
  onQuestionChange: (q: string) => void;
  onSubjectChange: (s: SubjectCategory) => void;
  onLearningLevelChange: (lvl: LearningLevel) => void;
  country: string;
  region: string;
  countries: CountryOption[];
  onCountryFocus: () => void;
  onCountryChange: (c: string) => void;
  onRegionChange: (r: string) => void;
  onGenerate: (q: string, subj: SubjectCategory, lvl?: LearningLevel) => void;
  onOpenSample: (lesson: LessonPlan) => void;
  onExploreSamples: () => void;
}

const SUBJECT_OPTIONS: SubjectCategory[] = [
  'Auto-detect',
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Geography',
  'History',
  'Computer Studies',
  'Economics',
  'Agriculture',
  'Environmental Science',
  'General Science',
  'Other',
];

const EXAMPLE_PROMPTS: { label: string; subject: SubjectCategory; isSample?: boolean; sampleId?: string }[] = [
  {
    label: 'How heat affects the movement of molecules',
    subject: 'Physics',
    isSample: true,
    sampleId: 'sample-physics-heat-molecules',
  },
  {
    label: 'Why does 1 + 1 equal 2?',
    subject: 'Mathematics',
    isSample: true,
    sampleId: 'sample-math-visual-addition',
  },
  {
    label: 'How does photosynthesis work?',
    subject: 'Biology',
    isSample: true,
    sampleId: 'sample-biology-photosynthesis',
  },
  {
    label: 'Why does the Earth revolve around the Sun?',
    subject: 'Physics',
  },
  {
    label: 'How does electricity flow through a circuit?',
    subject: 'Physics',
  },
  {
    label: 'How does the human heart pump blood?',
    subject: 'Biology',
  },
];

const SUPPORTED_SUBJECTS: {
  name: SubjectCategory;
  examples: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { name: 'Mathematics', examples: 'Arithmetic, algebra, quadratic graphs, geometry', icon: Sigma },
  { name: 'Physics', examples: 'Thermodynamics, circuits, waves, orbital gravity', icon: Atom },
  { name: 'Chemistry', examples: 'Atomic models, molecular bonds, chemical reactions', icon: FlaskConical },
  { name: 'Biology', examples: 'Cells, photosynthesis, heart & circulation', icon: Dna },
  { name: 'Geography', examples: 'Water cycle, weather systems, tectonic plates', icon: Globe },
  { name: 'History', examples: 'Timelines, revolutions, cause-and-effect chains', icon: Landmark },
  { name: 'Computer Studies', examples: 'Networks, packets, binary encoding, algorithms', icon: Cpu },
  { name: 'Economics', examples: 'Supply & demand, inflation, market flows', icon: TrendingUp },
  { name: 'Agriculture', examples: 'Soil nutrients, crop rotation, irrigation cycles', icon: Sprout },
  { name: 'Environmental Science', examples: 'Carbon cycle, ecosystems, renewable energy', icon: Compass },
  { name: 'General Science', examples: 'Energy transfer, matter, scientific inquiry', icon: Layers },
  { name: 'Other', examples: 'Any classroom topic explained step by step', icon: BookOpen },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  question,
  subject,
  learningLevel,
  isGenerating,
  errorMsg,
  questionInputRef,
  onQuestionChange,
  onSubjectChange,
  onLearningLevelChange,
  country,
  region,
  countries,
  onCountryFocus,
  onCountryChange,
  onRegionChange,
  onGenerate,
  onOpenSample,
  onExploreSamples,
}) => {
  const previewSamples = [SAMPLE_LESSONS[0], SAMPLE_LESSONS[3], SAMPLE_LESSONS[4]];
  const [previewIdx, setPreviewIdx] = useState(0);

  const activePreviewLesson = previewSamples[previewIdx] ?? SAMPLE_LESSONS[0];
  const activePreviewScene = activePreviewLesson.scenes[0];

  const handlePromptClick = (item: (typeof EXAMPLE_PROMPTS)[number]) => {
    onQuestionChange(item.label);
    onSubjectChange(item.subject);
    if (item.isSample && item.sampleId) {
      const found = SAMPLE_LESSONS.find((s) => s.id === item.sampleId);
      if (found) {
        onOpenSample(found);
        return;
      }
    }
    onGenerate(item.label, item.subject, learningLevel);
  };

  const selectedLevelMeta = getLearningLevelMeta(learningLevel);

  return (
    <div>
      {/* Hero + Universal Question Composer */}
      <section className="bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left Column: Brand Message + Universal Input */}
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-3">
                <p className="text-sm font-semibold text-sky-300 tracking-wide">
                  Don’t Just Read It. See It. Understand It.
                </p>
                <h1
                  className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.12]"
                  style={{ textWrap: 'balance' }}
                >
                  Turn any classroom question into an animated visual explanation.
                </h1>
                <p className="text-base text-slate-300 max-w-2xl leading-relaxed">
                  Describe anything you learned in school or ask any question across science,
                  mathematics, history, geography, or computing. VisualLearn turns complex ideas
                  into interactive animated scenes guided by spoken voiceover narration and
                  subtitles.
                </p>
              </div>

              {/* Universal Question Input Box */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onGenerate(question, subject, learningLevel);
                }}
                className="bg-white text-slate-900 rounded-xl p-4 sm:p-5 shadow-xl border border-slate-200 space-y-4"
              >
                <div>
                  <label
                    htmlFor="universal-question-input"
                    className="block text-xs font-semibold text-slate-600 mb-2"
                  >
                    Ask any educational question or describe a concept you want to understand
                  </label>
                  <textarea
                    ref={questionInputRef}
                    id="universal-question-input"
                    rows={3}
                    value={question}
                    onChange={(e) => onQuestionChange(e.target.value)}
                    placeholder="e.g., How does the human heart pump blood? or Why does 1 + 1 equal 2? or How do computer networks communicate?"
                    className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-700 focus:outline-none"
                  />
                </div>

                {/* Where the student learns (drives the learning-data adjustment) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="country-input"
                      className="block text-xs font-semibold text-slate-600 mb-1.5"
                    >
                      Your country
                    </label>
                    <input
                      id="country-input"
                      list="country-options"
                      value={country}
                      onFocus={onCountryFocus}
                      onChange={(e) => onCountryChange(e.target.value)}
                      autoComplete="off"
                      placeholder="Start typing, e.g. Malawi"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-700 focus:outline-none"
                    />
                    <datalist id="country-options">
                      {countries.map((c) => (
                        <option key={c.code} value={c.name} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label
                      htmlFor="region-input"
                      className="block text-xs font-semibold text-slate-600 mb-1.5"
                    >
                      Your region or town
                    </label>
                    <input
                      id="region-input"
                      value={region}
                      onChange={(e) => onRegionChange(e.target.value)}
                      maxLength={80}
                      placeholder="e.g. Blantyre, Southern Region"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-700 focus:outline-none"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug -mt-2">
                  Optional. Your country helps us match the language and examples to how students
                  learn where you live.
                </p>

                {/* Learning Level Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600">Learning Level</span>
                    <span className="text-[11px] text-slate-500">{selectedLevelMeta.subtitle}</span>
                  </div>
                  <div
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                    role="group"
                    aria-label="Learning level"
                  >
                    {LEARNING_LEVELS.map((lvl) => {
                      const active = lvl.id === learningLevel;
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onLearningLevelChange(lvl.id)}
                          className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-indigo-50 border-indigo-400 text-indigo-950'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="text-xs font-bold">{lvl.label}</div>
                          <div className="text-[11px] text-slate-500 truncate">{lvl.subtitle}</div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    {selectedLevelMeta.description}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <label htmlFor="subject-select" className="text-xs font-medium text-slate-600 shrink-0">
                      Subject
                    </label>
                    <select
                      id="subject-select"
                      value={subject}
                      onChange={(e) => onSubjectChange(e.target.value as SubjectCategory)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-indigo-700 focus:outline-none"
                    >
                      {SUBJECT_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt === 'Auto-detect' ? 'Auto-detect Subject' : opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={isGenerating || question.trim().length < 3}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-800 hover:bg-indigo-900 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Generating Visual Lesson...
                      </>
                    ) : (
                      <>
                        Generate Visual Explanation
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>

                {errorMsg && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>{errorMsg}</span>
                    <div className="flex items-center gap-3">
                      {/temporarily|rate limit|could not connect to Groq|did not match the required format/i.test(
                        errorMsg
                      ) && (
                        <button
                          type="button"
                          onClick={() => onGenerate(question, subject, learningLevel)}
                          className="font-semibold text-indigo-800 hover:underline whitespace-nowrap text-left cursor-pointer"
                        >
                          Try Again
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onExploreSamples}
                        className="font-semibold text-indigo-800 hover:underline whitespace-nowrap text-left cursor-pointer"
                      >
                        Open Sample Lessons
                      </button>
                    </div>
                  </div>
                )}
              </form>

              {/* Clickable Example Prompts */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-400">
                  Try an example question:
                </div>
                <div className="flex flex-wrap gap-2">
                  {EXAMPLE_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => handlePromptClick(item)}
                      className="text-left text-xs px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Live Interactive Canvas Preview */}
            <div className="lg:col-span-5 flex flex-col justify-between bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden shadow-2xl">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-sky-300">Live Engine Preview</div>
                  <div className="text-sm font-semibold text-white truncate">
                    {activePreviewLesson.title}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSample(activePreviewLesson)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  Open Lesson
                </button>
              </div>

              <div className="h-[290px] sm:h-[330px] lg:flex-1 min-h-[280px]">
                <LandingCanvasPreview scene={activePreviewScene} />
              </div>

              <div className="p-3 bg-slate-950/80 border-t border-slate-800 flex items-center gap-1.5 overflow-x-auto">
                {previewSamples.map((sample, idx) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      setPreviewIdx(idx);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      previewIdx === idx
                        ? 'bg-slate-800 text-white border border-slate-700'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sample.detectedSubject}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How VisualLearn Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 border-b border-slate-200">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            How VisualLearn Turns Questions Into Understanding
          </h2>
          <p className="text-sm sm:text-base text-slate-600 mt-2">
            No static walls of text. Every prompt passes through a structured pedagogical pipeline
            into our live HTML5 Canvas visualization engine.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
            <div className="text-xs font-mono font-semibold text-indigo-800">01. Ask Any Concept</div>
            <h3 className="text-lg font-bold text-slate-900">Enter a Question or Topic</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Type anything you encountered in class—from cellular respiration and quadratic curves
              to the causes of World War I or network packets.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
            <div className="text-xs font-mono font-semibold text-indigo-800">
              02. AI Teaching Storyline
            </div>
            <h3 className="text-lg font-bold text-slate-900">Scene-by-Scene Visual Plan</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Groq identifies the subject and learning objective, breaks the explanation into
              logical scenes, and selects accurate visual components.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
            <div className="text-xs font-mono font-semibold text-indigo-800">
              03. Interactive Exploration
            </div>
            <h3 className="text-lg font-bold text-slate-900">Play, Adjust & Ask Follow-Ups</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Step through animated scenes, adjust live parameters like temperature or voltage,
              inspect labeled parts, and ask contextual follow-up questions.
            </p>
          </div>
        </div>
      </section>

      {/* Built-in Sample Demonstrations Preview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 border-b border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Interactive Sample Demonstrations
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-1.5">
              Ready-to-run lessons demonstrating our dynamic physics, math, biology, geography,
              computer studies, and history renderers.
            </p>
          </div>
          <button
            type="button"
            onClick={onExploreSamples}
            className="text-sm font-semibold text-indigo-800 hover:text-indigo-950 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            View all samples
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {SAMPLE_LESSONS.map((lesson) => (
            <button
              key={lesson.id}
              type="button"
              onClick={() => onOpenSample(lesson)}
              className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-5 transition-colors flex flex-col justify-between gap-4 cursor-pointer group"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-indigo-800">{lesson.detectedSubject}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{lesson.scenes.length} Scenes</span>
                  <span aria-hidden="true">·</span>
                  <span>Sample Demo</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-800 transition-colors">
                  {lesson.title}
                </h3>
                <p className="text-sm text-slate-600 line-clamp-2">{lesson.overview}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
                <Play className="w-3.5 h-3.5" />
                Launch Interactive Lesson
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Supported Educational Subjects */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="max-w-2xl mb-8">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Built for Every School Subject
          </h2>
          <p className="text-sm sm:text-base text-slate-600 mt-1.5">
            Select a subject below to jump straight to asking a question, or let VisualLearn detect
            the subject automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {SUPPORTED_SUBJECTS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.name}
                type="button"
                onClick={() => {
                  onSubjectChange(item.name);
                  questionInputRef.current?.focus();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-4 transition-colors flex items-start gap-3.5 cursor-pointer"
              >
                <div className="p-2 rounded-lg bg-slate-100 text-indigo-800 shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900">{item.name}</div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.examples}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
