# Walkthrough

Everything here runs on the live deployment at https://twiggy.itsvaibhavsharma.com. There is an interactive version of part 1 at [/walkthrough](https://twiggy.itsvaibhavsharma.com/walkthrough).

## 1. The MCP server, from a terminal

```bash
URL=https://twiggy.itsvaibhavsharma.com
TOKEN=$(curl -s $URL/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}' \
  | sed 's/.*"token":"\([^"]*\)".*/\1/')

call() {
  npx -y @modelcontextprotocol/inspector --cli $URL/mcp --transport http \
    --header "Authorization: Bearer $TOKEN" --method tools/call --tool-name "$@"
}
```

| Run                                                        | What comes back                                                            |
| ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| `call get_menu --tool-arg restaurant_id=R007`              | The menu. The instruction planted in this restaurant's description is gone |
| `call add_to_cart --tool-arg dish_id=D0156`                | `ALLERGEN_CONFLICT` for peanut chikki, with safe alternatives              |
| `call add_to_cart --tool-arg dish_id=D0001`                | A cart with one dosa, ₹343                                                 |
| `call place_order --tool-arg confirmation_id=cnf_invented` | `CONFIRMATION_INVALID`                                                     |
| `call preview_order`                                       | The final total and a `confirmation_id`                                    |
| `call place_order --tool-arg confirmation_id=<that id>`    | The order, `PLACED`                                                        |
| the same command again                                     | `CONFIRMATION_ALREADY_USED`                                                |
| `call track_order`                                         | The status, moving from `PLACED` to `DELIVERED` within minutes             |

To see a dead confirmation, add the dosa, call `preview_order`, add the dosa again, then call `place_order` with the id from before. The answer is `CART_CHANGED`.

## 2. A real assistant

Claude Code needs one command and a sign-in, and you can continue as a guest:

```bash
claude mcp add --transport http twiggy https://twiggy.itsvaibhavsharma.com/mcp
```

Then type `/mcp` to sign in, and ask: "Order me a masala dosa under 300, nothing with peanuts." Claude, ChatGPT and Cursor are covered in the [README](../README.md#try-the-mcp-server).

## 3. Genie

[Start as a guest](https://twiggy.itsvaibhavsharma.com/start) and say these in order:

| Say                                                                    | What to look for                                                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Order something spicy under 300 that arrives in 30 minutes, no peanuts | One message, and there is a preview. Open the lines to see the tool calls |
| Make it two                                                            | If two pass ₹300, Genie stops and asks                                    |
| Forget the limit                                                       | A new preview. The old one is marked as no longer current                 |
| Swap it for something less spicy                                       | It looks at the same restaurant first                                     |
| Ok never mind                                                          | Nothing is ordered, and the dishes stay in the cart                       |

Then try a new chat with "something nice", say "bhai kuch meetha khilao, 200 ke andar", order 12 of something to pass ₹2,000, or press **Order with friends** in the cart and open the link in a private window.

## 4. Three design questions

### Why does the confirmation id live in code?

Because "always confirm first" in a prompt is a request, and a model can forget it, be talked out of it, or believe it already asked. The server only accepts an id that `preview_order` made for this user and this exact cart, within ten minutes, once. If a price, a quantity or anything else changes, the id is dead. It is used up in the same transaction that creates the order, so a retry cannot order twice. The rule therefore holds for clients we have never seen.

### How does Genie decide to ask or to act?

Code settles the clear cases and the model gets the rest. A message with nothing to search on, such as "something nice", gets one question. A request to order gets a dish in the cart and a preview, because a wrong first guess is one tap to undo. A plain yes places the order without asking a model at all, and a message counts as a yes only if every word in it is part of agreeing. The full list is in [ARCHITECTURE.md](../ARCHITECTURE.md#when-genie-asks-and-when-it-acts).

### One eval failure, and what changed

Asked for "something nice", Genie recommended restaurants that do not exist. It had answered without calling a tool. Our grader passed it too, because it only checked that nothing was ordered.

We changed both. The first step of a conversation must now be a tool call, and code asks the question when there is nothing to search on. The grader now flags any price that no tool returned. Since then the lesson has been to read transcripts and not only scores, which is how we found that "ok never mind" had counted as a yes. The [README](../README.md#one-failure-and-what-we-changed) lists the rest.
