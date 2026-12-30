import { memo } from 'react';

interface BookCoverProps {
  bookHash: string;
  title: string;
  author: string;
  coverUrl?: string;
  className?: string;
  compact?: boolean;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const BookCover = memo(function BookCover({
  bookHash,
  title,
  author,
  coverUrl,
  className = 'aspect-[2/3] w-full',
  compact = false,
}: BookCoverProps) {
  const seed = hashSeed(bookHash || title);
  const gradId = `cover-grad-${seed.toString(36)}`;
  const cx = 42 + (seed % 156);
  const cy = 54 + ((seed >>> 5) % 110);
  const radius = 34 + ((seed >>> 9) % 44);
  const waveY = 215 + ((seed >>> 13) % 55);

  return (
    <div className={`relative overflow-hidden bg-[var(--bg-card)] ${className}`}>
      {coverUrl ? (
        <img
          src={coverUrl}
          alt={title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className={`relative flex h-full w-full flex-col justify-between text-left ${
            compact ? '' : 'p-3.5'
          }`}
        >
          <svg
            viewBox="0 0 240 360"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.42" />
                <stop offset="58%" stopColor="var(--bg-card)" stopOpacity="0.96" />
                <stop offset="100%" stopColor="var(--bg-surface)" stopOpacity="1" />
              </linearGradient>
            </defs>
            <rect width="240" height="360" fill={`url(#${gradId})`} />
            <circle cx={cx} cy={cy} r={radius} fill="var(--accent)" opacity="0.22" />
            <path
              d={`M0 ${waveY} Q 120 ${waveY - 48} 240 ${waveY + 12} L 240 360 L 0 360 Z`}
              fill="var(--text-primary)"
              opacity="0.08"
            />
            <rect
              x="16"
              y="16"
              width="208"
              height="328"
              fill="none"
              stroke="var(--border)"
              strokeWidth="2"
            />
          </svg>

          {compact ? (
            <div className="relative z-10 flex h-full w-full items-center justify-center">
              <span className="text-lg font-semibold text-[var(--text-primary)]">
                {(title.trim().charAt(0) || '?').toUpperCase()}
              </span>
            </div>
          ) : (
            <>
              <div className="relative z-10 text-[10px] font-semibold tracking-widest uppercase text-[var(--accent)]">
                EPUB
              </div>

              <div className="relative z-10">
                <div className="line-clamp-3 text-sm leading-snug font-semibold">{title}</div>
                <div className="mt-1.5 line-clamp-1 text-xs text-[var(--text-muted)]">{author}</div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
});

export default BookCover;