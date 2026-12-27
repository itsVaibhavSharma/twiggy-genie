'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, getToolName, isToolUIPart } from 'ai';
import { ArrowUp, Mic, Square, Volume2, VolumeX } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { GenieMessage } from '@/lib/chat-types';
import { isToolOutcome, type ToolOutcome } from '@/lib/tool-outcome';
import type { Cart } from '@/server/commerce/cart';
import { useLive } from '../live';
import { OrderCard } from '../order-card';
import { Button, cx } from '../ui';
import { DishResults, PreviewCard, SecondYesCard, toOrder } from './cards';
import { plainText, RichText } from './rich-text';
import { Starters } from './starters';
import { Trace, type TraceCall } from './trace';
import { useVoice } from './use-voice';

const CONFIRM_TEXT = 'Yes, place the order';
const MAX_LENGTH = 1000;

/** The API answers failed requests with JSON. Show its message, not its syntax. */
function readableError(error: Error): string {
  try {
    const message = JSON.parse(error.message)?.error?.message;
    if (typeof message === 'string') return message;
  } catch {
    // Already plain text.
  }
  return error.message === 'Failed to fetch'
    ? 'Twiggy could not be reached. Check your connection.'
    : error.message;
}

type Part = GenieMessage['parts'][number];

const STOPPED: ToolOutcome = {
  ok: false,
  error: { code: 'STOPPED', message: 'Stopped before this finished.' },
};

function toCall(part: Part, running = false): TraceCall | null {
  if (!isToolUIPart(part)) return null;
  let outcome = running ? undefined : STOPPED;
  if (part.state === 'output-available' && isToolOutcome(part.output)) outcome = part.output;
  if (part.state === 'output-error')
    outcome = { ok: false, error: { code: 'INTERNAL', message: part.errorText } };
  return {
    id: part.toolCallId,
    tool: getToolName(part),
    input: (part.input as Record<string, unknown> | undefined) ?? {},
    outcome,
  };
}

const textOf = (message: GenieMessage) =>
  message.parts
    .flatMap((part) => {
      if (part.type === 'text') return [part.text];
      const call = toCall(part);
      return call?.tool === 'ask_user' && call.outcome?.ok ? [String(call.outcome.data.question)] : [];
    })
    .join('\n');

/** Whether the cart on screen is still the one a preview described. The server checks this again. */
function sameCart(preview: Parameters<typeof PreviewCard>[0]['result'], cart: Cart | null): boolean {
  return (
    cart !== null &&
    cart.total === preview.cart.total &&
    cart.lines.length === preview.cart.items.length &&
    preview.cart.items.every((item) =>
      cart.lines.some((line) => line.dishId === item.dish_id && line.quantity === item.quantity),
    )
  );
}

function AssistantMessage({
  message,
  running,
  live,
  onSend,
}: {
  message: GenieMessage;
  /** This message is still being written. */
  running: boolean;
  /** Newest message and nothing running: its buttons may be pressed. */
  live: boolean;
  onSend: (text: string) => void;
}) {
  const { cart } = useLive();
  const body: ReactNode[] = [];
  const cards: ReactNode[] = [];
  let run: TraceCall[] = [];
  const calls: TraceCall[] = [];

  const flush = () => {
    if (run.length > 0) body.push(<Trace key={run[0]?.id} calls={run} />);
    run = [];
  };
  for (const part of message.parts) {
    const call = toCall(part, running);
    if (call) {
      calls.push(call);
      if (call.tool !== 'ask_user') run.push(call);
    } else if (part.type === 'text' && part.text.trim()) {
      flush();
      body.push(<RichText key={`text-${body.length}`} text={part.text} />);
    }
  }
  flush();

  const last = (tool: string) => calls.findLast((call) => call.tool === tool && call.outcome?.ok);
  const data = <T,>(call: TraceCall | undefined) =>
    call?.outcome?.ok ? (call.outcome.data as T) : undefined;

  const placed = data<Parameters<typeof SecondYesCard>[0]['result']>(last('place_order'));
  const preview = data<Parameters<typeof PreviewCard>[0]['result']>(last('preview_order'));
  const tracked = data<Parameters<typeof toOrder>[0]>(last('cancel_order') ?? last('track_order'));
  const found = data<Parameters<typeof DishResults>[0]['result']>(last('search_restaurants'));
  const asked = data<{ question: string; options: string[] }>(last('ask_user'));
  const changedCart = last('add_to_cart') || last('update_cart_item');

  if (placed?.order) cards.push(<OrderCard key="order" order={toOrder(placed.order)} />);
  else if (placed) {
    cards.push(
      <SecondYesCard key="second" result={placed} active={live} onConfirm={() => onSend(CONFIRM_TEXT)} />,
    );
  } else if (preview) {
    cards.push(
      <PreviewCard
        key="preview"
        result={preview}
        active={live && sameCart(preview, cart)}
        onConfirm={() => onSend(CONFIRM_TEXT)}
      />,
    );
  } else if (tracked) cards.push(<OrderCard key="tracked" order={toOrder(tracked)} />);
  // Once something is in the cart, the options it was picked from are noise.
  else if (found && !changedCart) cards.push(<DishResults key="found" result={found} />);

  if (asked) {
    cards.push(
      <div key="asked">
        <p className="font-medium">{asked.question}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {asked.options.map((option) => (
            <Button key={option} kind="quiet" disabled={!live} onClick={() => onSend(option)}>
              {option}
            </Button>
          ))}
        </div>
      </div>,
    );
  }

  return (
    <div className="space-y-3">
      {body}
      {cards}
      {message.metadata?.latencyMs !== undefined && (
        <p className="text-sm text-muted">
          {(message.metadata.latencyMs / 1000).toFixed(1)} s, {message.metadata.toolCalls}{' '}
          {message.metadata.toolCalls === 1 ? 'tool call' : 'tool calls'}
        </p>
      )}
    </div>
  );
}

export function Chat({
  conversationId,
  initialMessages,
  name,
}: {
  conversationId: string;
  initialMessages: GenieMessage[];
  name: string;
}) {
  const { notify } = useLive();
  const [draft, setDraft] = useState('');
  const [aloud, setAloud] = useState(false);
  const aloudRef = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport<GenieMessage>({
        api: '/api/genie/chat',
        // The server owns the history. The browser sends only what is new, so it cannot rewrite the past.
        prepareSendMessagesRequest: ({ id, messages }) => ({
          body: { conversationId: id, text: textOf(messages.at(-1) as GenieMessage) },
        }),
      }),
    [],
  );
  const { messages, sendMessage, setMessages, status, stop, error, clearError } = useChat<GenieMessage>({
    id: conversationId,
    messages: initialMessages,
    transport,
    onFinish: ({ message, isError }) => {
      if (aloudRef.current && !isError) voice.speak(plainText(textOf(message)));
    },
  });
  const busy = status === 'submitted' || status === 'streaming';

  const send = (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    setDraft('');
    // Give a new chat its own address without a reload, so it can be refreshed and shared between tabs.
    window.history.replaceState(null, '', `/genie/${conversationId}`);
    sendMessage({ text: message });
  };

  const hearReplies = (on: boolean) => {
    aloudRef.current = on;
    setAloud(on);
    if (!on) window.speechSynthesis?.cancel();
  };

  const voice = useVoice({
    onInterim: setDraft,
    onFinal: (text) => {
      // Someone who talks to Genie wants to be talked to.
      hearReplies(true);
      send(text);
    },
    onError: notify,
  });

  const retry = () => {
    const lastUser = messages.findLast((message) => message.role === 'user');
    if (!lastUser) return;
    clearError();
    setMessages(messages.slice(0, messages.lastIndexOf(lastUser)));
    sendMessage({ text: textOf(lastUser) });
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: follow the conversation as it grows
  useEffect(() => {
    if (messages.length > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [messages, status]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(draft);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-4 py-6">
          {messages.length === 0 && <Starters name={name} onPick={send} />}
          <ol className="space-y-6" aria-label="Conversation">
            {messages.map((message, index) => (
              <li key={message.id}>
                {message.role === 'user' ? (
                  <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-leaf px-4 py-2.5 text-on-leaf">
                    {textOf(message)}
                  </p>
                ) : (
                  <AssistantMessage
                    message={message}
                    running={busy && index === messages.length - 1}
                    live={!busy && index === messages.length - 1}
                    onSend={send}
                  />
                )}
              </li>
            ))}
          </ol>
          <div aria-live="polite">
            {status === 'submitted' && <p className="animate-wait mt-6 text-muted">Genie is thinking</p>}
          </div>
          {error && (
            <div
              role="alert"
              className="mt-6 flex flex-wrap items-center gap-3 rounded-lg bg-mirchi-soft px-4 py-3"
            >
              <p className="flex-1 text-mirchi">{readableError(error)}</p>
              <Button kind="danger" onClick={retry}>
                Try again
              </Button>
            </div>
          )}
          <div ref={end} className="h-4" />
        </div>
      </div>

      <form onSubmit={submit} className="border-line border-t bg-surface px-4 py-3">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-end gap-1 rounded-2xl border border-line bg-raised p-1.5 focus-within:border-muted">
            <textarea
              ref={input}
              value={draft}
              rows={1}
              maxLength={MAX_LENGTH}
              aria-label="Message Genie"
              placeholder={voice.listening ? 'Listening' : 'What do you feel like eating?'}
              className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 placeholder:text-muted focus-visible:outline-none"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                event.preventDefault();
                send(draft);
              }}
            />
            {voice.supported && (
              <IconButton
                label={voice.listening ? 'Stop listening' : 'Speak your order'}
                active={voice.listening}
                disabled={busy}
                onClick={voice.listening ? voice.stop : voice.listen}
              >
                <Mic aria-hidden className={cx('size-5', voice.listening && 'animate-wait')} />
              </IconButton>
            )}
            {busy ? (
              <IconButton label="Stop" active onClick={stop}>
                <Square aria-hidden className="size-4 fill-current" />
              </IconButton>
            ) : (
              <button
                type="submit"
                aria-label="Send"
                disabled={!draft.trim()}
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-haldi text-on-haldi disabled:opacity-40"
              >
                <ArrowUp aria-hidden className="size-5" strokeWidth={2.5} />
              </button>
            )}
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-3 text-[0.9375rem] text-muted">
            {voice.supported ? (
              <span className="flex items-center gap-3">
                <button
                  type="button"
                  className="min-h-8 hover:text-ink"
                  onClick={() => voice.setLanguage(voice.language === 'en-IN' ? 'hi-IN' : 'en-IN')}
                >
                  Voice: {voice.language === 'en-IN' ? 'English' : 'हिन्दी'}
                </button>
                <button
                  type="button"
                  aria-pressed={aloud}
                  className="inline-flex min-h-8 items-center gap-1.5 hover:text-ink"
                  onClick={() => hearReplies(!aloud)}
                >
                  {aloud ? (
                    <Volume2 aria-hidden className="size-4" />
                  ) : (
                    <VolumeX aria-hidden className="size-4" />
                  )}
                  {aloud ? 'Replies read aloud' : 'Replies silent'}
                </button>
              </span>
            ) : (
              <span />
            )}
            <span className="max-sm:hidden">Nothing is ordered until you say yes.</span>
          </div>
        </div>
      </form>
    </div>
  );
}

function IconButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'grid size-11 shrink-0 place-items-center rounded-xl disabled:opacity-40',
        active ? 'bg-leaf text-on-leaf' : 'text-muted hover:bg-ground hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}
