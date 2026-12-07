import React from 'react';
import { buildHighlightSegments } from '../lib/highlights';
import type { HighlightColor, StudentHighlightSpan } from '../types';

const COLOR_CLASSES: Record<HighlightColor, string> = {
  yellow: 'bg-amber-200/85 dark:bg-amber-500/35 text-slate-950 dark:text-amber-50 rounded-xs px-0.5',
  blue: 'bg-sky-200/85 dark:bg-sky-500/35 text-slate-950 dark:text-sky-50 rounded-xs px-0.5',
  green: 'bg-emerald-200/85 dark:bg-emerald-500/35 text-slate-950 dark:text-emerald-50 rounded-xs px-0.5',
  pink: 'bg-rose-200/85 dark:bg-rose-500/35 text-slate-950 dark:text-rose-50 rounded-xs px-0.5',
};

interface HighlightedTextProps {
  text: string;
  studentHighlights?: StudentHighlightSpan[];
  className?: string;
}

export const HighlightedText: React.FC<HighlightedTextProps> = ({
  text,
  studentHighlights = [],
  className,
}) => {
  const { segments } = buildHighlightSegments(text, studentHighlights);

  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.color ? (
          <mark
            key={`${seg.start}-${idx}`}
            data-highlight-source={seg.source ?? undefined}
            className={COLOR_CLASSES[seg.color]}
          >
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={`${seg.start}-${idx}`}>{seg.text}</React.Fragment>
        )
      )}
    </span>
  );
};
