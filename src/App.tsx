import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AboutView } from './components/AboutView.tsx';
import { ExploreView } from './components/ExploreView.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { LessonWorkspace } from './components/LessonWorkspace.tsx';
import { MyLessonsView } from './components/MyLessonsView.tsx';
import { Navbar, type NavTab } from './components/Navbar.tsx';
import { ShareExportView } from './components/ShareExportView.tsx';
import { SAMPLE_LESSONS } from './data/sampleLessons.ts';
import {
  getSavedLessons,
  removeSavedLesson,
  saveLessonToHistory,
} from './services/lessonStorage.ts';
import type { CountryOption, LearnerContext, LearningLevel, LessonPlan, SubjectCategory } from './types/lesson.ts';
import { validateAndNormalizeLesson } from './utils/lessonValidator.ts';

const LOADING_MESSAGES = [
  'Analyzing your question and educational subject...',
  'Designing a step-by-step teaching storyline...',
  'Composing animated visual scenes and interactive controls...',
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [activeLesson, setActiveLesson] = useState<LessonPlan | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const sampleId = params.get('sample');
      if (sampleId) {
        return SAMPLE_LESSONS.find((s) => s.id === sampleId) ?? null;
      }
    }
    return null;
  });
  const [savedLessons, setSavedLessons] = useState<LessonPlan[]>(() => getSavedLessons());

  const [question, setQuestion] = useState('');
  const [subject, setSubject] = useState<SubjectCategory>('Auto-detect');
  const [learningLevel, setLearningLevel] = useState<LearningLevel>('intermediate');
  const [country, setCountry] = useState('');
  const [region, setRegion] = useState('');
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const questionInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    fetch('/api/countries')
      .then((r) => r.json())
      .then((d) => setCountries(Array.isArray(d.countries) ? d.countries : []))
      .catch(() => setCountries([]));
  }, []);

  useEffect(() => {
    if (!isGenerating) {
      setLoadingStep(0);
      return;
    }
    const timer = setInterval(() => {
      setLoadingStep((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 2200);
    return () => clearInterval(timer);
  }, [isGenerating]);

  const handleGenerate = async (
    q: string,
    subj: SubjectCategory = 'Auto-detect',
    lvl: LearningLevel = learningLevel
  ) => {
    const trimmed = q.trim();
    if (trimmed.length < 3 || isGenerating) return;

    const typedCountry = country.trim();
    if (
      typedCountry &&
      countries.length > 0 &&
      !countries.some((c) => c.name.toLowerCase() === typedCountry.toLowerCase())
    ) {
      setErrorMsg('Please pick your country from the list as you type, or clear the country box.');
      return;
    }

    setIsGenerating(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/lessons/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          subject: subj,
          learningLevel: lvl,
          country: typedCountry || undefined,
          region: region.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate a visual explanation.');
      }

      const check = validateAndNormalizeLesson(data.lesson, trimmed, 'ai', lvl);
      if (!check.valid) {
        throw new Error(`Invalid lesson layout: ${check.reason}`);
      }

      const learnerContext: LearnerContext | undefined = data.learnerInsight ?? undefined;
      const lesson = learnerContext ? { ...check.lesson, learnerContext } : check.lesson;
      const updated = saveLessonToHistory(lesson);
      setSavedLessons(updated);
      setActiveLesson(lesson);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reach the AI explanation service.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleOpenSample = (lesson: LessonPlan) => {
    setErrorMsg(null);
    const nextLesson: LessonPlan =
      lesson.source === 'sample' ? { ...lesson, learningLevel } : lesson;
    setActiveLesson(nextLesson);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleSave = (lesson: LessonPlan) => {
    const exists = savedLessons.some((l) => l.id === lesson.id);
    if (exists) {
      setSavedLessons(removeSavedLesson(lesson.id));
    } else {
      setSavedLessons(saveLessonToHistory(lesson));
    }
  };

  const handleDeleteSaved = (id: string) => {
    setSavedLessons(removeSavedLesson(id));
  };

  const handleNavigate = (tab: NavTab) => {
    setActiveLesson(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAskQuestionAction = () => {
    setActiveLesson(null);
    setActiveTab('home');
    setTimeout(() => {
      questionInputRef.current?.focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 40);
  };

  const handleVisualizeFollowUp = (followUpQ: string, subjectHint?: string) => {
    setQuestion(followUpQ);
    const validSubj = (subjectHint as SubjectCategory) || 'Auto-detect';
    setSubject(validSubj);
    handleGenerate(followUpQ, validSubj);
  };

  const isLessonSaved = activeLesson
    ? savedLessons.some((l) => l.id === activeLesson.id)
    : false;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar
        activeTab={activeTab}
        onNavigate={handleNavigate}
        onAskQuestion={handleAskQuestionAction}
      />

      {/* Generating Overlay Indicator */}
      {isGenerating && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="status"
          aria-live="polite"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-xl bg-indigo-50 text-indigo-800 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-slate-900">Creating Your Visual Lesson</h2>
              <p className="text-sm text-slate-600">{LOADING_MESSAGES[loadingStep]}</p>
            </div>
            <p className="text-xs text-slate-400">
              Preparing interactive scenes for “{question.trim()}”
            </p>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeLesson ? (
          <LessonWorkspace
            lesson={activeLesson}
            isSaved={isLessonSaved}
            onToggleSave={handleToggleSave}
            onBack={() => setActiveLesson(null)}
            onVisualizeQuestion={handleVisualizeFollowUp}
            onLessonUpdate={(updated) => {
              setLearningLevel(updated.learningLevel);
              setActiveLesson(updated);
            }}
          />
        ) : activeTab === 'home' ? (
          <LandingPage
            question={question}
            subject={subject}
            learningLevel={learningLevel}
            isGenerating={isGenerating}
            errorMsg={errorMsg}
            questionInputRef={questionInputRef}
            onQuestionChange={setQuestion}
            onSubjectChange={setSubject}
            onLearningLevelChange={setLearningLevel}
            country={country}
            region={region}
            countries={countries}
            onCountryChange={setCountry}
            onRegionChange={setRegion}
            onGenerate={handleGenerate}
            onOpenSample={handleOpenSample}
            onExploreSamples={() => handleNavigate('explore')}
          />
        ) : activeTab === 'explore' ? (
          <ExploreView
            learningLevel={learningLevel}
            onLearningLevelChange={setLearningLevel}
            onOpenSample={handleOpenSample}
            onAskTopic={(q, subj, lvl) => {
              setQuestion(q);
              setSubject(subj);
              setLearningLevel(lvl);
              handleGenerate(q, subj, lvl);
            }}
          />
        ) : activeTab === 'my-lessons' ? (
          <MyLessonsView
            lessons={savedLessons}
            onOpenLesson={handleOpenSample}
            onDeleteLesson={handleDeleteSaved}
            onGoExplore={() => handleNavigate('explore')}
          />
        ) : activeTab === 'about' ? (
          <AboutView onStartAsking={handleAskQuestionAction} />
        ) : (
          <ShareExportView />
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-semibold text-slate-800">VisualLearn</span> · Don’t Just Read It.
            See It. Understand It.
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('explore')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Explore
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('my-lessons')}
              className="hover:text-slate-900 cursor-pointer"
            >
              My Lessons
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('about')}
              className="hover:text-slate-900 cursor-pointer"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('share')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Share &amp; Export
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
