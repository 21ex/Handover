import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import { useHeadingFocus } from "./kit/focus.ts";
import { isBroken, usePath } from "./router.ts";
import { LostScreen } from "./desk/Page.tsx";
import { Shell } from "./dash/Shell.tsx";
import { useDesk, WaitScreen } from "./kit/index.tsx";
import Accuracy from "./pages/Accuracy.tsx";
import FixList from "./pages/FixList.tsx";
import AddApartment from "./pages/AddApartment.tsx";
import Layout from "./pages/Layout.tsx";
import FloorPicture from "./pages/FloorPicture.tsx";
import Home from "./pages/Home.tsx";
import MoveIn from "./pages/MoveIn.tsx";
import Orders from "./pages/Orders.tsx";
import Record from "./pages/Record.tsx";
import Report from "./pages/Report.tsx";
import Review from "./pages/Review.tsx";
import Walk from "./pages/Walk.tsx";
import { keepPictures } from "./art/index.tsx";
import { keepFloor } from "./floor/FloorMap.tsx";
import { install } from "./walk/install.ts";

/* The page for looking at every part. A build leaves it out. */
const Parts = import.meta.env.DEV ? lazy(() => import("./kit/PartsPage.tsx")) : null;

/* The dashboard comes on its own, so a phone never waits for it. */
const Apartments = lazy(() => import("./dash/Apartments.tsx"));
const Insights = lazy(() => import("./dash/Insights.tsx"));
const Overview = lazy(() => import("./dash/Overview.tsx"));
const Photos = lazy(() => import("./dash/Photos.tsx"));
const Items = lazy(() => import("./dash/Items.tsx"));

const pages = { walk: Walk, review: Review, fix: FixList, orders: Orders, report: Report, record: Record, layout: Layout, movein: MoveIn, map: Overview, photos: Photos, items: Items } as const;

function App() {
  const [first, id = "", view = "", room] = usePath();
  // The room or item in the address is part of the page, so it isn't in the name.
  const at = view === "map" ? "" : view;
  const page = first === "i" && id ? `${id}/${at}` : first === "accuracy" || first === "insights" || first === "new" ? first : "home";
  const desk = useDesk();
  useHeadingFocus(page);
  if (isBroken(location.pathname)) return <LostScreen title="This link doesn’t work" why="Part of the address can’t be read. It may have been cut off when it was copied." />;
  if (Parts && first === "parts") return <Suspense><Parts /></Suspense>;
  if (view === "picture") return <FloorPicture id={id} />;
  // An apartment opens on its floor when there is room for it, and on its move-in record on a phone.
  const Page = page === "accuracy" ? Accuracy : page === "insights" ? Insights : page === "new" ? AddApartment : page === "home" ? (desk ? Apartments : Home) : pages[view as keyof typeof pages] ?? (desk ? Overview : Record);
  return <Shell id={first === "i" ? id : ""} view={first === "i" && id ? at : page}><Suspense fallback={<WaitScreen />}><Page id={id} room={room} key={page} /></Suspense></Shell>;
}

install();
keepPictures();
keepFloor();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
