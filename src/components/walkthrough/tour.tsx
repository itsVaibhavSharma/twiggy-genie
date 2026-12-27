'use client';

import { Check, ChevronRight, LoaderCircle, RotateCcw, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { ToolOutcome } from '@/lib/tool-outcome';
import { Copyable } from '../copy';
import { Button, cx } from '../ui';
import { asExpected, type Memory, NO_MEMORY, requestBody, runStep, STEPS, type Step } from './steps';

interface Done {
  request: Record<string, unknown>;
  outcome: ToolOutcome;
}

const PAUSE_MS = 500;
const FAILED: ToolOutcome = {
  ok: false,
  error: { code: 'NO_ANSWER', message: 'The server could not be reached. Check your connection and retry.' },
};

/** Runs real MCP calls against this server, one after the other, and shows what went over the wire. */
export function Tour({ mcpUrl }: { mcpUrl: string }) {
  const [done, setDone] = useState<Done[]>([]);
  const [memory, setMemory] = useState<Memory>(NO_MEMORY);
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  const run = async (until: number) => {
    setRunning(true);
    let known = memory;
    for (let index = done.length; index < until; index++) {
      const step = STEPS[index] as Step;
      const request = requestBody(step, known);
      const outcome = await runStep(step, known).catch(() => FAILED);
      if (outcome.ok) known = { ...known, ...step.remember?.(outcome.data) };
      setDone((before) => [...before, { request, outcome }]);
      setMemory(known);
      setOpen(index);
      if (!asExpected(step, outcome)) break;
      if (index < until - 1) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
    setRunning(false);
  };

  const restart = () => {
    setDone([]);
    setMemory(NO_MEMORY);
    setOpen(null);
  };

  const last = done.at(-1);
  const stuck = last !== undefined && !asExpected(STEPS[done.length - 1] as Step, last.outcome);
  const finished = done.length === STEPS.length && !stuck;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {done.length === 0 || (!finished && !stuck) ? (
          <>
            <Button onClick={() => run(STEPS.length)} busy={running}>
              {done.length === 0 ? 'Run all ten calls' : 'Run the rest'}
            </Button>
            <Button kind="quiet" onClick={() => run(done.length + 1)} disabled={running}>
              {done.length === 0 ? 'One at a time' : 'Next call'}
            </Button>
          </>
        ) : (
          <Button kind="quiet" onClick={restart}>
            <RotateCcw aria-hidden className="size-4" />
            Start over with a new user
          </Button>
        )}
      </div>

      <ol className="mt-6 divide-y divide-line border-line border-y">
        {STEPS.map((step, index) => (
          <StepRow
            key={step.title}
            step={step}
            number={index + 1}
            done={done[index]}
            running={running && index === done.length}
            open={open === index}
            onToggle={() => setOpen(open === index ? null : index)}
          />
        ))}
      </ol>

      <div aria-live="polite">
        {finished && (
          <div className="mt-8">
            <p className="max-w-prose text-lg">
              That was ten real calls. The token still works, so you can carry on as the same user in your own
              client:
            </p>
            <div className="mt-3">
              <Copyable
                label="Inspector command"
                value={`npx @modelcontextprotocol/inspector --cli ${mcpUrl} --transport http \\\n  --header "Authorization: Bearer ${memory.token}" --method tools/list`}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StepRow({
  step,
  number,
  done,
  running,
  open,
  onToggle,
}: {
  step: Step;
  number: number;
  done: Done | undefined;
  running: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const expected = done && asExpected(step, done.outcome);
  const Icon = running
    ? LoaderCircle
    : !done
      ? null
      : !expected
        ? TriangleAlert
        : step.refusal
          ? ShieldCheck
          : Check;
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        disabled={!done}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center gap-3 py-2 text-left disabled:cursor-default"
      >
        <span
          className={cx(
            'grid size-8 shrink-0 place-items-center rounded-full font-ticket text-[0.9375rem]',
            !done && 'border border-line text-muted',
            done && expected && 'bg-leaf text-on-leaf',
            done && !expected && 'bg-mirchi-soft text-mirchi',
          )}
        >
          {Icon ? <Icon aria-hidden className={cx('size-4', running && 'animate-spin')} /> : number}
        </span>
        <span className={cx('min-w-0 flex-1 text-lg', done ? 'font-semibold' : 'text-muted')}>
          {step.title}
        </span>
        {step.tool && (
          <code className="font-ticket text-[0.875rem] text-muted max-sm:hidden">{step.tool}</code>
        )}
        {done && (
          <span
            className={cx('w-20 text-right', done.outcome.ok ? 'text-link' : 'font-semibold text-mirchi')}
          >
            {done.outcome.ok ? 'Done' : 'Refused'}
          </span>
        )}
        {done && (
          <ChevronRight
            aria-hidden
            className={cx('size-4 shrink-0 text-muted transition', open && 'rotate-90')}
          />
        )}
      </button>
      {done && open && (
        <div className="space-y-3 pb-5 sm:pl-11">
          <p className="max-w-prose">
            {expected
              ? step.notice
              : done.outcome.ok
                ? 'This should have been refused. That is a bug, please tell us.'
                : done.outcome.error.message}
          </p>
          <Payload title="Request" value={done.request} />
          <Payload
            title="Response"
            value={done.outcome.ok ? done.outcome.data : { error: done.outcome.error }}
          />
        </div>
      )}
    </li>
  );
}

function Payload({ title, value }: { title: string; value: unknown }) {
  return (
    <section aria-label={title}>
      <h4 className="mb-1 text-[0.9375rem] text-muted">{title}</h4>
      <pre className="max-h-72 overflow-auto rounded-lg border border-line bg-raised p-3 font-ticket text-[0.8125rem] leading-relaxed">
        {JSON.stringify(value, null, 2)}
      </pre>
    </section>
  );
}
