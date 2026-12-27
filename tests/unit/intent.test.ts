import { describe, expect, it } from 'vitest';
import { asksToOrder } from '@/server/genie/intent';

describe('asksToOrder', () => {
  it.each([
    'order pav bhaji',
    'get me a masala dosa',
    'I want prawn curry',
    'egg fried rice please',
    'chicken biryani for two',
    'Can you order me a dosa?',
    'order from Spice House 7, whatever they recommend',
    'one kadai paneer and one jeera rice from the same restaurant',
    '2 idlis',
    'place an order for butter chicken',
    "I'll have the thali",
    'bhai ek chicken biryani mangwa do, jaldi',
    'mujhe dosa chahiye',
    'मुझे पनीर चाहिए',
    'get me my usual again',
    'actually I want a gulab jamun instead of that',
    'ok order the paneer butter masala',
    'ok, forget the limit, just get the cheapest one',
  ])('"%s" is an order', (text) => expect(asksToOrder(text)).toBe(true));

  it.each([
    'show me some south indian food',
    'what can I order under 200?',
    'which restaurants near me have the best ratings?',
    'do you deliver to Goa?',
    'suggest something spicy please',
    'where is my order?',
    'cancel my order please',
    'cancel it, I changed my mind',
    'track the last order',
    'order kahan pahucha?',
    "don't order anything yet",
    'order mat karna',
    'swap the paneer for something less spicy',
    'give me some options for dinner',
    'jain food, gluten free',
    'do dosa options dikhao',
    'yes',
    'thanks',
  ])('"%s" is not', (text) => expect(asksToOrder(text)).toBe(false));
});
