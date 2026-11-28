import React from 'react';
import { BookOpen, Play, Trash2 } from 'lucide-react';
import { getLearningLevelMeta } from '../constants/learningLevels.ts';
import type { LessonPlan } from '../types/lesson.ts';

interface MyLessonsViewProps {
  lessons: LessonPlan[];
  onOpenLesson: (lesson: LessonPlan) => void;
  onDeleteLesson: (id: string) => void;
  onGoExplore: () => void;
}

export const MyLessonsView: React.FC<MyLessonsViewProps> = ({
  lessons,
  onOpenLesson,
  onDeleteLesson,
  onGoExplore,
}) => {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-slate-900 tracking-tight">My Lessons</h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
          Lessons you generate or bookmark are saved locally in your browser so you can revisit
          any animation anytime.
        </p>
      </div>

      {lessons.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-indigo-800">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">No saved lessons yet</h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Ask an educational question on the Home page or open a sample demonstration and click
              Save Lesson to keep it here.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoExplore}
            className="px-4 py-2 bg-indigo-800 hover:bg-indigo-900 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Explore Sample Lessons
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {lessons.map((lesson) => {
            const levelMeta = getLearningLevelMeta(lesson.learningLevel || 'intermediate');
            return (
            <div
              key={lesson.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-indigo-800">{lesson.detectedSubject}</span>
                  <span aria-hidden="true">·</span>
                  <span>{levelMeta.label}</span>
                  <span aria-hidden="true">·</span>
                  <span>{lesson.source === 'ai' ? 'AI-Generated' : 'Sample Demo'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{lesson.scenes.length} Scenes</span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{lesson.title}</h3>
                <p className="text-sm text-slate-600 line-clamp-2">{lesson.overview}</p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onOpenLesson(lesson)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800 hover:text-indigo-950 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Open Lesson
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteLesson(lesson.id)}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-700 cursor-pointer"
                  aria-label={`Remove ${lesson.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
