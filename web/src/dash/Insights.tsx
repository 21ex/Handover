import { useMemo } from "react";
import { Problem } from "../desk/Page.tsx";
import { Bars, barsTable, ChartCard, kindsIn, NO_PAIR, ratedWords, RatingColumns } from "./charts.tsx";
import { agreement, byRating, byRoom, byTrade, mostOften, ratedTwice } from "./data.ts";
import { DashPage } from "./Shell.tsx";
import { useApartments } from "./useApartments.ts";

/** What the apartments have in common: where things go wrong, what they need, and how often a person kept what AI suggested. */
export default function Insights(_: { id: string; room?: string }) {
  const { all, problem } = useApartments();
  const n = useMemo(() => {
    const list = all ?? [], items = list.flatMap((i) => i.items);
    return { rooms: byRoom(list), trades: byTrade(list), often: mostOften(list), ratings: byRating(items), twice: ratedTwice(items).length, ai: agreement(list) };
  }, [all]);
  const none = "Nothing checked yet.";
  return (
    <DashPage title="Insights" todo="See where problems come up most, in every apartment." line={all ? `${all.length} ${all.length === 1 ? "apartment" : "apartments"}` : undefined}>
      <Problem>{problem}</Problem>
      {all && (
        <div className="d-two">
          <div>
            <ChartCard title="By room" legend={kindsIn(n.rooms)} table={barsTable(n.rooms, "Room")} empty={n.rooms.some((r) => r.total) ? "" : none}><Bars bars={n.rooms} /></ChartCard>
            <ChartCard title="Jobs by trade" table={barsTable(n.trades, "Trade")} empty={n.trades.length ? "" : "Nothing to fix so far."}><Bars bars={n.trades} /></ChartCard>
            <ChartCard title="AI suggestions people kept" legend={kindsIn(n.ai.byLabel)} table={barsTable(n.ai.byLabel, "AI suggested")} empty={n.ai.total ? "" : "Nobody has decided on a suggestion yet."} aside={n.ai.total > 0 ? <span className="d-dim">{n.ai.kept} of {n.ai.total}</span> : undefined}><Bars bars={n.ai.byLabel} /></ChartCard>
          </div>
          <div>
            <ChartCard title="Ratings" legend={[{ key: "before", name: "Move-in" }, { key: "after", name: "Move-out" }]} table={{ head: ["Rating", "Move-in", "Move-out"], rows: n.ratings.map((r) => [`${r.rating} ${r.word}`, r.moveIn, r.moveOut]) }} empty={n.twice ? "" : NO_PAIR} aside={n.twice > 0 && <span className="d-dim">{ratedWords(n.twice)}</span>}><RatingColumns ratings={n.ratings} /></ChartCard>
            <ChartCard title="Got worse most often" table={barsTable(n.often, "Item")} empty={n.often.length ? "" : none}><Bars bars={n.often} /></ChartCard>
          </div>
        </div>
      )}
    </DashPage>
  );
}
