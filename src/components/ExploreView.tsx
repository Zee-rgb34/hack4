import React, { useMemo, useState } from 'react';
import { ArrowRight, Play } from 'lucide-react';
import { LEARNING_LEVELS } from '../constants/learningLevels.ts';
import { SAMPLE_LESSONS } from '../data/sampleLessons.ts';
import type { LearningLevel, LessonPlan, SubjectCategory } from '../types/lesson.ts';

interface ExploreViewProps {
  learningLevel: LearningLevel;
  onLearningLevelChange: (lvl: LearningLevel) => void;
  onOpenSample: (lesson: LessonPlan) => void;
  onAskTopic: (question: string, subject: SubjectCategory, lvl: LearningLevel) => void;
}

const CURATED_AI_TOPICS: { question: string; subject: SubjectCategory; focus: string }[] = [
  {
    question: 'Why does the Earth revolve around the Sun and why do we have seasons?',
    subject: 'Physics',
    focus: 'Orbital mechanics & axial tilt',
  },
  {
    question: 'How does the human heart pump blood through the body?',
    subject: 'Biology',
    focus: 'Four-chamber cardiac cycle & circulation',
  },
  {
    question: 'How does electricity flow through a circuit with voltage and resistance?',
    subject: 'Physics',
    focus: 'Ohm’s Law & charge flow',
  },
  {
    question: 'How do quadratic equations and parabolas work?',
    subject: 'Mathematics',
    focus: 'Interactive parabola coefficients',
  },
  {
    question: 'What happens during cellular respiration?',
    subject: 'Biology',
    focus: 'Glucose + oxygen to cellular ATP',
  },
  {
    question: 'How does supply and demand set market prices?',
    subject: 'Economics',
    focus: 'Equilibrium & resource flow',
  },
  {
    question: 'How does crop rotation improve soil nitrogen and plant growth?',
    subject: 'Agriculture',
    focus: 'Nitrogen fixation & nutrient cycle',
  },
  {
    question: 'How do binary numbers represent text and numbers in computers?',
    subject: 'Computer Studies',
    focus: 'Powers of 2 & bit representation',
  },
];

export const ExploreView: React.FC<ExploreViewProps> = ({
  learningLevel,
  onLearningLevelChange,
  onOpenSample,
  onAskTopic,
}) => {
  const [filter, setFilter] = useState<string>('All');

  const subjects = useMemo(() => {
    const set = new Set<string>(['All']);
    SAMPLE_LESSONS.forEach((l) => set.add(l.detectedSubject));
    CURATED_AI_TOPICS.forEach((t) => set.add(t.subject));
    return Array.from(set);
  }, []);

  const filteredSamples = SAMPLE_LESSONS.filter(
    (l) => filter === 'All' || l.detectedSubject === filter
  );
  const filteredTopics = CURATED_AI_TOPICS.filter(
    (t) => filter === 'All' || t.subject === filter
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Explore Visual Lessons</h1>
          <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
            Launch built-in interactive sample demonstrations immediately, or generate a fresh
            AI-powered visual explanation at your chosen learning level.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-slate-600">Learning Level</div>
          <div className="flex flex-wrap bg-slate-100 p-1 rounded-xl" role="group" aria-label="Explore learning level">
            {LEARNING_LEVELS.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                aria-pressed={learningLevel === lvl.id}
                onClick={() => onLearningLevelChange(lvl.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  learningLevel === lvl.id
                    ? 'bg-white text-indigo-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lvl.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 rounded-xl w-fit max-w-full">
        {subjects.map((subj) => (
          <button
            key={subj}
            type="button"
            onClick={() => setFilter(subj)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              filter === subj
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {subj}
          </button>
        ))}
      </div>

      {/* Built-in Samples */}
      {filteredSamples.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">Built-in Sample Demonstrations</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredSamples.map((lesson) => (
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
                    <span>Offline Ready</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-800 transition-colors">
                    {lesson.title}
                  </h3>
                  <p className="text-sm text-slate-600">{lesson.learningObjective}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
                  <Play className="w-3.5 h-3.5" />
                  Launch Demonstration
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* AI-Generated Topic Starters */}
      {filteredTopics.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">Generate With Groq AI</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredTopics.map((topic) => (
              <button
                key={topic.question}
                type="button"
                onClick={() => onAskTopic(topic.question, topic.subject, learningLevel)}
                className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-5 transition-colors flex items-center justify-between gap-4 cursor-pointer group"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-indigo-800">{topic.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>{topic.focus}</span>
                  </div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-indigo-800 transition-colors">
                    {topic.question}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-800 shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
