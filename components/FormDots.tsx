'use client';

import type { FormResult } from '@/lib/pitch-types';

interface FormDotsProps {
  form: FormResult[];
  showLabels?: boolean;
  size?: 'sm' | 'md';
}

export function FormDots({ form, showLabels = false, size = 'sm' }: FormDotsProps) {
  return (
    <div
      className="inline-flex items-center gap-1"
      aria-label={`Last ${form.length} form: ${form.join(' ')}`}
    >
      {form.map((res, idx) => {
        const bg =
          res === 'W'
            ? 'bg-[#15803D] text-white'
            : res === 'D'
              ? 'bg-[#D97706] text-white'
              : 'bg-[#E11D48] text-white';

        if (showLabels) {
          return (
            <span
              key={idx}
              className={`inline-flex items-center justify-center rounded-full font-mono font-semibold ${
                size === 'md' ? 'h-5 w-5 text-[10px]' : 'h-4 w-4 text-[9px]'
              } ${bg}`}
            >
              {res}
            </span>
          );
        }

        return (
          <span
            key={idx}
            title={res === 'W' ? 'Win' : res === 'D' ? 'Draw' : 'Loss'}
            className={`inline-block rounded-full ${
              size === 'md' ? 'h-2.5 w-2.5' : 'h-2 w-2'
            } ${bg}`}
          />
        );
      })}
    </div>
  );
}
