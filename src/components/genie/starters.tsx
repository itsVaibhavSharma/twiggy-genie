'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { suggestionsFor } from '@/server/context/suggestions';

type Suggestions = Awaited<ReturnType<typeof suggestionsFor>>;

/** An empty chat, filled with things this person can actually have at this hour and in this weather. */
export function Starters({ name, onPick }: { name: string; onPick: (prompt: string) => void }) {
  const [data, setData] = useState<Suggestions | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api<Suggestions>('/api/suggestions').then(setData, () => setFailed(true));
  }, []);

  const weather = data?.weather;
  return (
    <div className="pt-[8dvh] pb-6">
      <h1 className="display text-4xl sm:text-5xl">
        What are you hungry for{name === 'Guest' ? '' : `, ${name}`}?
      </h1>
      <p className="mt-3 max-w-prose text-lg text-muted">
        Say it in English, हिन्दी or Hinglish.
        {weather &&
          ` It is ${Math.round(weather.temperature)}° ${weather.raining ? 'and raining' : ''} outside.`}
      </p>
      {!failed && (
        <ul className="mt-8 divide-y divide-line border-line border-y" aria-busy={!data}>
          {data
            ? data.suggestions.map(({ prompt, detail }) => (
                <li key={prompt}>
                  <button
                    type="button"
                    onClick={() => onPick(prompt)}
                    className="group flex w-full flex-wrap items-baseline justify-between gap-x-6 py-3 text-left"
                  >
                    <span className="font-semibold text-lg group-hover:text-link">{prompt}</span>
                    <span className="text-muted">{detail}</span>
                  </button>
                </li>
              ))
            : [1, 2, 3, 4].map((row) => <li key={row} className="animate-wait h-[3.25rem]" />)}
        </ul>
      )}
    </div>
  );
}
