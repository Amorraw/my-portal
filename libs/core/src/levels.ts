// Learning levels, shared by Education (courses, Mathematics), Careers and the bookshelf.
export const LEVELS = ["Review", "Core", "Intermediate", "Advanced", "Specialisation"] as const;
export type Level = (typeof LEVELS)[number];
export const levelRank = (l: string): number => { const i = (LEVELS as readonly string[]).indexOf(l); return i < 0 ? LEVELS.length : i; };
