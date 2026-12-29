/** Suggests who should do each repair on the fix list. A person can change every one. */
import { z } from "zod";
import { TRADES, type Item, type Trade } from "../../shared/types.ts";
import { asData } from "./facts.ts";
import { prompt } from "./prompts.ts";
import { ask } from "./provider.ts";
import { AiUnavailable } from "./room.ts";

export async function suggestTrades(items: Item[]): Promise<Record<string, Trade>> {
  if (items.length === 0) return {};
  const ids = items.map((_, n) => `item-${n + 1}`) as [string, ...string[]];
  const trades = TRADES.map((t) => t.value) as [Trade, ...Trade[]];
  const schema = z.object({ answers: z.array(z.object({ item: z.enum(ids), trade: z.enum(trades) })) });
  const list = items.map((i, n) => ({ id: ids[n], item: i.name, room: i.room, note: i.moveOut.note.trim() || null }));

  const answer = await ask({
    system: await prompt("trades", { trades: TRADES.map((t) => `- \`${t.value}\`: ${t.name}`).join("\n") }),
    content: [{ type: "text", text: asData("repairs", list) }],
    schema,
    effort: "low",
  });
  if (!answer.ok) throw new AiUnavailable(answer.why);
  // An item the answer skipped is left out, so the screen can ask a person instead of showing a guess.
  return Object.fromEntries(answer.data.answers.map((a) => [items[ids.indexOf(a.item)]!.id, a.trade]));
}
