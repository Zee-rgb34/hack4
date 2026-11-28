import type { LearningLevel } from '../types/lesson.ts';

export interface LearningLevelMeta {
  id: LearningLevel;
  label: string;
  subtitle: string;
  description: string;
}

export const LEARNING_LEVELS: LearningLevelMeta[] = [
  {
    id: 'beginner',
    label: 'Beginner',
    subtitle: 'Storytelling & Role-play',
    description:
      'Concepts taught through stories, characters, and everyday experiences, introducing scientific terms after explaining their meaning.',
  },
  {
    id: 'intermediate',
    label: 'Intermediate',
    subtitle: 'Teacher-style Explanation',
    description:
      'Clear, organized classroom explanations with practical examples covering what happens, how it happens, and why.',
  },
  {
    id: 'advanced',
    label: 'Advanced',
    subtitle: 'Detailed Teacher-style',
    description:
      'Comprehensive depth unpacking underlying mechanisms, relationships, and examples using accessible, well-explained terminology.',
  },
];

export function getLearningLevelMeta(level: LearningLevel): LearningLevelMeta {
  return LEARNING_LEVELS.find((l) => l.id === level) ?? LEARNING_LEVELS[1];
}
