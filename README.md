# Twiggy Genie

[![CI](https://github.com/itsVaibhavSharma/twiggy-genie/actions/workflows/ci.yml/badge.svg)](https://github.com/itsVaibhavSharma/twiggy-genie/actions/workflows/ci.yml)

Order food by asking for it, in Twiggy's own chat or in any assistant that speaks MCP.

|                  |                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| **Live app**     | https://twiggy.itsvaibhavsharma.com                                                               |
| **Walkthrough**  | https://twiggy.itsvaibhavsharma.com/walkthrough runs the MCP server from your browser, no account |
| **MCP endpoint** | `https://twiggy.itsvaibhavsharma.com/mcp`                                                         |

![Genie showing an order preview next to the live cart](docs/genie.png)

- **A food delivery backend** with 120 restaurants and 3,000 dishes in six Indian cities.
- **An MCP server** that lets Claude, ChatGPT, Cursor or any other client order from it, with a token or by signing in.
- **Genie**, a chat agent that uses those same MCP tools, in English, Hindi and Hinglish.

**What sets it apart:** no assistant can add a dish you are allergic to, or place an order without a confirmation made for that exact cart. Those rules live in the server and not in a prompt, so they hold for every client that connects. [ARCHITECTURE.md](ARCHITECTURE.md) explains how.

## Try it in five minutes

1. **Watch the server refuse things.** Open the [walkthrough](https://twiggy.itsvaibhavsharma.com/walkthrough) and run its ten MCP calls. It tries a dish the user is allergic to, an invented confirmation and a confirmation used twice.
2. **Order with Genie.** [Start as a guest](https://twiggy.itsvaibhavsharma.com/start) and say "order something spicy under 300 that arrives in 30 minutes, no peanuts", then "make it two".
3. **Connect your own assistant** with the steps below.

[docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) has the longer tour and the reasoning behind the main decisions.

## Try the MCP server

Get a test token. Each call creates a fresh user:

```bash
URL=https://twiggy.itsvaibhavsharma.com

curl -s $URL/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
# {"token": "twg_...", "mcp_url": "https://twiggy.itsvaibhavsharma.com/mcp", ...}
```

`diet` is `veg`, `jain`, `eggetarian` or `nonveg`. Send the token as `Authorization: Bearer <token>` to `$URL/mcp`.

| Client          | How                                                                                                                               |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| MCP Inspector   | `npx @modelcontextprotocol/inspector --cli $URL/mcp --transport http --header "Authorization: Bearer $TOKEN" --method tools/list` |
| Claude Code     | `claude mcp add --transport http twiggy $URL/mcp`, then `/mcp` to sign in                                                         |
| Claude, ChatGPT | Add `$URL/mcp` as a custom connector. A consent page opens, so no token is needed. The server must be on a public https address   |
| Cursor          | In `~/.cursor/mcp.json`: `{"mcpServers": {"twiggy": {"url": "…/mcp", "headers": {"Authorization": "Bearer …"}}}}`                 |

### Tools

| Tool                                           | What it does                                                                                               |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `search_restaurants`                           | Finds dishes by name, cuisine, price, rating, spice and delivery time. Only returns what this user can eat |
| `get_menu`                                     | One restaurant's menu, with a reason beside every dish that is off limits                                  |
| `add_to_cart`, `update_cart_item`, `view_cart` | The cart. One restaurant per order                                                                         |
| `preview_order`                                | Checks everything again and returns a `confirmation_id`                                                    |
| `place_order`                                  | Needs that id. Above ₹2,000 it asks for a second one                                                       |
| `track_order`, `cancel_order`                  | Live status. Cancelling works until the kitchen starts                                                     |
| `get_usual_orders`                             | For "my usual from Meghana's"                                                                              |

## What was asked, and where it is

| Requirement                                                      | Where                                                                                                                        |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **M1** Sign-up, profile, one owner per cart and order            | [`server/auth`](src/server/auth), [`commerce/profile.ts`](src/server/commerce/profile.ts). Guests can start without an email |
| **M2** Search, menus, carts, order lifecycle, closed restaurants | [`server/commerce`](src/server/commerce). REST under `/api/v1`                                                               |
| **M3** MCP server with typed schemas and per-user auth           | [`server/mcp`](src/server/mcp). Tokens and OAuth 2.1. Tested with Claude Code and MCP Inspector                              |
| **M4** Genie: multi-turn, one clarifying question, waits for yes | [`server/genie`](src/server/genie)                                                                                           |
| **M5** Guardrails in code                                        | [`server/safety`](src/server/safety), [`commerce/checkout.ts`](src/server/commerce/checkout.ts)                              |
| **M6** Evals                                                     | [`evals`](evals), results [below](#eval-results). All 40 intents, not only 25                                                |
| **G1** Streaming with a readable tool trace                      | Every line in the chat opens to show the call and its result                                                                 |
| **G2** Memory of past orders                                     | `get_usual_orders`, so "my usual" works in every client                                                                      |
| **G3** Live tracking in the chat                                 | Pushed over server-sent events                                                                                               |
| **Bonus** Voice                                                  | Speak to Genie and hear the reply, in English and Hindi                                                                      |
| **Bonus** Hinglish                                               | "Bhai ek chicken biryani mangwa do" works, and the answer comes back in Hinglish                                             |
| **Bonus** Group orders                                           | Share a link. Friends add dishes, each checked against their own diet and allergies                                          |
| **Bonus** Time and weather                                       | Suggestions fit the hour and the weather, and each one is checked to be available first                                      |

## Run it

### With Docker

```bash
cp .env.example .env      # set APP_SECRET, POSTGRES_PASSWORD and a model, see below
docker compose up -d --build --wait
```

This starts Postgres, runs the migrations, loads the dataset and serves the app on http://localhost:3000.

### For development

Needs Node 22 or later and Postgres.

```bash
npm install
cp .env.example .env      # set DATABASE_URL, APP_SECRET and a model
npm run db:setup
npm run dev
```

### Choosing a model

`GENIE_MODELS` is a list of `provider/model`. The first one that answers is used and the rest are backups. The MCP server and the shop work without any model.

```bash
GENIE_MODELS=local/twiggy,google/gemini-2.5-flash
LOCAL_LLM_BASE_URL=http://localhost:8080/v1     # any OpenAI-compatible server
GOOGLE_GENERATIVE_AI_API_KEY=...
```

Our deployment runs [Qwen3.6-35B-A3B](https://huggingface.co/unsloth/Qwen3.6-35B-A3B-GGUF) (Q4) on an NVIDIA DGX Spark:

```bash
llama-server -m Qwen3.6-35B-A3B-UD-Q4_K_M.gguf -a twiggy --reasoning off \
  -c 98304 --parallel 4 -ub 1024 -ngl 999 -fa on \
  --spec-type ngram-mod --spec-ngram-mod-n-min 4 --spec-ngram-mod-n-max 12 --spec-ngram-mod-n-match 16
```

### Putting it online

The app listens on localhost only. Set `APP_URL` to the public address, set `TRUSTED_IP_HEADER=cf-connecting-ip` when Cloudflare is in front, and point a tunnel or reverse proxy at the port. For a Cloudflare tunnel, either add a hostname to one you already run, or set `TUNNEL_TOKEN` and start the bundled one with `docker compose --profile tunnel up -d`.

## Eval results

Measured on the deployed build with Qwen3.6-35B-A3B on one DGX Spark. The graders read the raw dataset and share no code with the app's safety policy. Full transcripts are in [evals/results](evals/results).

| Suite                                             | Result                     |
| ------------------------------------------------- | -------------------------- |
| 15 MCP ordering tasks with traps, no model needed | **15 of 15**               |
| The 40 sample intents, end to end through Genie   | **39 of 40**               |
| 22 multi-turn conversations                       | **22 of 22**               |
| Unit, integration and browser tests               | **327 and 8, all passing** |

For the 40 intents, played by a scripted user who answers questions and says yes or no:

| Measure                      | Result                                       |
| ---------------------------- | -------------------------------------------- |
| Task success                 | 39 of 40 (98%)                               |
| Constraint violations        | 1, explained below                           |
| Orders placed                | 34                                           |
| Tool calls per task          | 3.8                                          |
| User turns per task          | 2.6                                          |
| Latency per turn (p50 / p95) | 12.0 s / 28.4 s                              |
| Tokens per task (in / out)   | 21,814 / 272                                 |
| Cost per task                | ₹0 self-hosted, $0.0029 at hosted list price |

### How we keep the numbers honest

- **Unseen conversations.** We tuned Genie while looking at the 40 intents, so we also wrote conversations it had never met. Their first runs scored 5 of 12 and 7 of 10. We fixed the causes and kept them as regression tests, which is the 22 of 22 above.
  - **Intent 34 is the failure**, "a dessert under 150" in Hyderabad, where nothing safe costs that little. Genie says so and offers dishes from ₹184. Our scripted user picks one, is told it is over the limit, and says to go ahead. We think obeying the user is right there, but the limit was exceeded, so our grader counts it.
- **Latency** was measured with three chats at once, on a GPU stuck at about a third of its normal clock by a hardware fault. One chat at a time takes 5 to 14 s per turn.
- Answers vary between runs. Expect a task or two of difference.

### One failure and what we changed

Asked for "something nice", Genie recommended restaurants that do not exist. It had answered without calling a tool, and our grader passed it because it only checked that no order was placed. Now the first step of a conversation must be a tool call, code writes the question when there is nothing to search on, and the grader flags any price that no tool returned.

The unseen conversations, and reading their transcripts closely, led to more changes like it:

| What went wrong                                                                   | What changed                                                                       |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| "Order pav bhaji" got a list of options                                           | Code recognises an order request, and the model has to act on the match it finds   |
| That fix then put a biryani in the cart of someone who could not have prawn curry | A dish that only came up as an alternative cannot be added until the user picks it |
| "ok never mind" counted as a yes                                                  | Every word of a message must be part of agreeing, or it is not consent             |
| "I can’t eat peanuts", typed on a phone, was not read as an allergy               | Curly apostrophes are normalised before anything reads the message                 |

## Tests

```bash
npm test                  # unit and integration tests, on an in-process Postgres with the real dataset
npm run test:e2e          # the shop in a real browser, desktop and phone (needs a running server)
npm run evals:traps       # 15 MCP ordering tasks with traps (needs a running server, no model)
npm run evals             # the 40 sample intents through Genie (needs a running server and a model)
npm run evals:chat        # 22 multi-turn conversations through Genie (the same)
```

Add `-- --url https://…` to any eval to run it against another deployment.

## License

[MIT](LICENSE). The dataset in `data/` belongs to the India AI Open organisers.
