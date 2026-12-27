# Twiggy Genie

Order food by asking for it, in Twiggy's own chat or in any assistant that speaks MCP.

![Genie showing an order preview next to the live cart](docs/genie.png)

- **A food delivery backend** with 120 restaurants and 3,000 dishes in six Indian cities.
- **An MCP server** that lets Claude, ChatGPT, Cursor or any other client order from it.
- **Genie**, a chat agent that uses those same MCP tools, in English, Hindi and Hinglish.

No assistant can add a dish you are allergic to, or place an order without a confirmation you were shown. Those rules live in the server, not in a prompt. [ARCHITECTURE.md](ARCHITECTURE.md) explains how.

## Try the MCP server

Get a test token. Each call creates a fresh user:

```bash
URL=http://localhost:3000

curl -s $URL/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
# {"token": "twg_...", "mcp_url": "http://localhost:3000/mcp", ...}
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

**The 40 sample intents**, played by a scripted user who answers questions and says yes or no:

| Measure                      | Result                                       |
| ---------------------------- | -------------------------------------------- |
| Task success                 | 39 of 40 (98%)                               |
| Constraint violations        | 1, explained below                           |
| Orders placed                | 34                                           |
| Tool calls per task          | 3.8                                          |
| User turns per task          | 2.6                                          |
| Latency per turn (p50 / p95) | 12.2 s / 26.2 s, with three chats at a time  |
| Tokens per task (in / out)   | 22,037 / 277                                 |
| Cost per task                | ₹0 self-hosted, $0.0029 at hosted list price |

**Other suites:** 15 of 15 MCP trap tasks, which need no model, and 22 of 22 multi-turn conversations.

### How to read these numbers

- **We tuned Genie while looking at the 40 intents.** For a fairer view we wrote conversations it had never seen, in two sets. The first runs scored **5 of 12** and **7 of 10**. The 22 of 22 above is after fixing what they showed, so it measures regressions and not new situations.
- **The remaining failure is intent 34**, "a dessert under 150" in Hyderabad, where nothing safe costs that little. Genie says so and offers dishes from ₹184. Our scripted user picks one, is told it is ₹34 over the limit, and says to go ahead. We think that is right, but the limit was exceeded, so it counts as a violation.
- **Latency is pessimistic.** The GPU was running at about a third of its normal clock because of a hardware fault. One chat at a time took 5 to 10 s per turn.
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

## Beyond the brief

- **Voice** in and out, in English and Hindi. Speak to Genie and it reads the answer back.
- **Group orders.** Share a link and friends add their own dishes, checked against their own diet and allergies.
- **Suggestions** for the hour and the weather, each one checked to be available before it is offered.
- **Your usual**, learned from past orders.
- **Live tracking** inside the chat, pushed over server-sent events.
- **OAuth 2.1**, so hosted assistants connect through a consent page.

## License

[MIT](LICENSE). The dataset in `data/` belongs to the India AI Open organisers.
