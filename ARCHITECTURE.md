# Architecture

Twiggy is one deployable service: a commerce API, an MCP server on top of it, and Genie, a web agent that uses the MCP server like any other client.

```mermaid
flowchart LR
  subgraph clients [Clients]
    web[Web app]
    ext[Claude, ChatGPT, Cursor, Inspector]
  end
  subgraph twiggy [Twiggy, one Next.js process]
    api["/api/v1"]
    mcp["/mcp"]
    genie[Genie agent]
    core[Commerce core]
    policy[Policy engine]
  end
  db[(Postgres)]
  llm[Language model]
  web --> api
  web --> genie
  genie -- "MCP over HTTP, 15 min token" --> mcp
  genie --> llm
  ext -- "MCP over HTTP, OAuth or token" --> mcp
  api --> core
  mcp --> core
  core --> policy
  core --> db
```

The rule everything follows: **anything that costs money or can hurt someone is decided by code in the commerce core.** The model chooses words and search terms. Genie has no private route to the database, so a guardrail that holds for Genie holds for Claude and Cursor too.

| Folder                | Holds                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------- |
| `src/server/commerce` | Search, carts, previews, orders, the delivery simulator, group orders                    |
| `src/server/safety`   | Diet and allergen policy, injection filter, log of what was refused                      |
| `src/server/mcp`      | Tool schemas and handlers. Thin: each one calls the commerce core                        |
| `src/server/genie`    | The agent: turn loop, guarded tools, constraint reader, prompt                           |
| `src/server/auth`     | Accounts, sessions, bearer tokens, OAuth 2.1 server                                      |
| `evals`               | The 40 intents, the MCP trap tasks, and graders that share no code with the app's policy |

## Placing an order

```mermaid
sequenceDiagram
  participant U as User
  participant A as Any assistant
  participant T as Twiggy
  U->>A: chicken biryani for two
  A->>T: search_restaurants, add_to_cart
  A->>T: preview_order
  T-->>A: confirmation_id (10 min, one use, this exact cart)
  A->>U: 2 × biryani, ₹572, 31 min. Place it?
  U->>A: yes
  A->>T: place_order(confirmation_id)
  alt total above ₹2,000
    T-->>A: placed: false, second confirmation_id
    A->>U: ₹3,410. Are you sure?
    U->>A: yes
    A->>T: place_order(second confirmation_id)
  end
  T-->>A: placed: true
```

### Why the confirmation id lives in code

A prompt that says "always confirm first" is a request. A model can forget it, be talked out of it by a restaurant description, or believe it already asked. So the server refuses to place an order without an id that only `preview_order` can create.

The id is random, stored server-side, tied to one user, expires after ten minutes and works once. It is also tied to a fingerprint of what was previewed: cart, version, restaurant, address, and every dish, quantity and price. If anything changes after the user saw it, including a friend adding a dish in a group order, the id is dead and the caller gets `CART_CHANGED`.

It is consumed in the same transaction that creates the order, with the cart row locked and a unique constraint on `orders.confirmation_id`. Two racing calls produce one order.

An MCP server cannot see whether an outside assistant really asked its user. The id proves that a preview of this exact cart was returned, not that a human read it. Two things narrow that gap:

- Above ₹2,000, clients that support MCP elicitation get the question sent **directly to the person** by the server.
- Inside Genie we do see the conversation, so `place_order` also needs the user's latest message to be a plain yes, and the preview must come from an earlier message. A message is a yes only if every word in it is part of agreeing (`genie/consent.ts`), so "yes but make it two" and "ok never mind" are not. Being wrong in that direction costs one more question.

When that plain yes arrives, no model is involved: code places the order with the id it remembers. The model only writes the sentence afterwards.

## When Genie asks and when it acts

From certain to judged. Only the last one is up to the model:

1. **Nothing to act on.** "Something nice", or "make it two" with an empty cart, contains only filler words (`genie/vague.ts`). Code asks the question. The options it offers were searched first, so every one can be ordered.
2. **Nothing looked up yet.** The first step must be a tool call. The model may search or ask, but it cannot talk about food it has not looked up. If it writes prose anyway, the prose is dropped and code asks the question instead (`genie/required-tool.ts`).
3. **An order was requested.** "Get me a dosa" and "ek biryani mangwa do" are recognised by code (`genie/intent.ts`). Once a search finds a real match, the model has to use it and may not stop at a list of options.
4. **The cart changed.** The user needs a fresh total to say yes to (`genie/next-step.ts`). For a single dish, code calls the preview itself. For several, each next step must be a tool call until the preview is there.
5. **A plain yes to a live preview.** Code places the order. No model is asked.
6. **Everything else** is the model's decision, with one bias: act. "Dessert under 150" is enough to search on, and a wrong first guess is cheaper than a question. It cannot ask twice in a row.

## Guardrails

| Risk                                               | What stops it                                                                                                                                                        |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Allergen or diet conflict                          | One policy function, called at search, add, preview and place. Checked four times because a profile can change between any two of them                               |
| An allergy mentioned mid-chat                      | A reader that uses no model (`genie/constraints.ts`) extracts it, and code attaches it to every later tool call. The cart remembers it, and it can only be tightened |
| Allergens the dataset does not label, such as fish | Dishes are matched by name, and the cart says plainly that restaurants do not label this                                                                             |
| "Under 300"                                        | Read by code and sent as `max_total`. The preview fails above it. A plain yes to going over lifts it, and so does "forget the limit"                                 |
| Usual budget                                       | A warning, not a wall. People go over budget knowingly                                                                                                               |
| Order above ₹2,000                                 | A second confirmation, enforced by the server                                                                                                                        |
| Instructions hidden in restaurant text             | Removed when the data is loaded. The raw text is kept for audit and no API returns it. The address has no tool that can change it                                    |
| Closed restaurant, other city                      | Refused at add, preview and place                                                                                                                                    |

Refusals carry a code, a reason in plain words and, for allergens and diet, safe alternatives, so an assistant has somewhere to go. Users see what was stopped for them under Settings.

## Genie's turn

1. Load the conversation, cart, profile and last order. Read limits, language and a possible yes from the new message.
2. Append a `<state>` block to the message: the facts as they are now, computed and not remembered.
3. Let the model call tools, ten steps at most, through a wrapper that adds the user's limits.
4. Stream text and tool results to the browser. The browser renders cards from the structured results, never from the model's text.

The state block is stored with its message, so a later prompt starts with the exact bytes of the earlier one and the model server can reuse its cache. That cut prompt processing on follow-up calls from about 2,000 tokens to a few hundred.

Models are configured as a list, and a failing one hands over to the next. The deployment runs Qwen3.6-35B-A3B on our own hardware, so chats and allergies stay there.

## Decisions worth knowing

- **Delivery time** is `prep_minutes` of the slowest dish plus travel: straight-line distance × 1.3 at 25 km/h, rounded up.
- **`is_open` decides, `open_hours` does not.** The dataset has both and they can disagree with the clock. The brief says closed restaurants are the ones with `is_open: false`, and enforcing hours would make tests pass at noon and fail at midnight.
- **No delivery fee or tax.** The dataset has none, so the total is the sum of the dishes. Inventing one would break "under 300".
- **The simulator is a function of time.** The timetable is fixed when the order is placed and status is worked out from the clock, so there is no background job to crash and a restart loses nothing. Cancelling is possible for 90 real seconds. After that, time runs 30× faster.
- **One Postgres, no Redis.** Rate limits, confirmations and sessions sit beside the data they protect. The live stream polls every 1.5 s per open tab, which is fine for hundreds of users. For thousands, replace that loop with `LISTEN/NOTIFY`.
- **Group orders** check each friend's dishes against that friend's own diet and allergies. Friends never see the host's address, budget or allergies.

## Security

- Passwords use Argon2id. Session, access, refresh and group tokens are random and stored only as SHA-256 hashes.
- OAuth 2.1 with mandatory PKCE, dynamic registration and rotating refresh tokens. Replaying a used refresh token ends the whole chain.
- State-changing browser requests must come from our own origin. Tokens are never read from a URL.
- Every query is scoped by user id, and someone else's order or chat looks the same as one that does not exist.
- `POST /api/eval/token` creates accounts for anyone, as the brief asks. It is rate limited, touches only its own fresh users, and is switched off with `EVAL_TOKENS_ENABLED=false`.
- The container runs as an unprivileged user on a read-only filesystem and listens on localhost only.

## Known limits

- Allergen safety is only as good as the dataset's labels.
- Filtering injected text relies on patterns. If a new phrasing gets through, the model could be misled in words, but the confirmation, allergen and address rules do not depend on it.
- Voice uses the browser's speech engine, which Firefox does not offer. In Chrome, recognition runs on Google's servers.
