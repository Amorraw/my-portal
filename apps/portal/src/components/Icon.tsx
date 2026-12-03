import {
  Book, Briefcase, Globe, Heart, Layers, LayoutGrid, Star, Sun, Circle, type LucideProps,
} from "lucide-react";

// Icon names used in @my-portal/core SPACES, mapped to the icon set.
const ICONS = { grid: LayoutGrid, heart: Heart, book: Book, briefcase: Briefcase, layers: Layers, star: Star, sun: Sun, globe: Globe };

export function SpaceIcon({ name, ...rest }: { name: string } & LucideProps) {
  const C = (ICONS as Record<string, typeof Circle>)[name] || Circle;
  return <C aria-hidden="true" {...rest} />;
}
