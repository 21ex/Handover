import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import { useHeadingFocus } from "./kit/focus.ts";
import { Board, Frame } from "./kit/index.tsx";
import { isBroken, usePath } from "./router.ts";
import { Header } from "./desk/Header.tsx";
import { Lost } from "./desk/Page.tsx";
import Accuracy from "./pages/Accuracy.tsx";
import FixList from "./pages/FixList.tsx";
import Home from "./pages/Home.tsx";
import Record from "./pages/Record.tsx";
import Report from "./pages/Report.tsx";
import Review from "./pages/Review.tsx";
import Walk from "./pages/Walk.tsx";
import { keepPictures } from "./art/index.tsx";
import { install } from "./walk/install.ts";

/* The page for looking at every part. A build leaves it out. */
const Parts = import.meta.env.DEV ? lazy(() => import("./kit/PartsPage.tsx")) : null;

const pages = { walk: Walk, review: Review, fix: FixList, report: Report } as const;

function App() {
  const [first, id = "", view = "", room] = usePath();
  // The room or item in the address is part of the page, so it isn't in the name.
  const page = first === "i" && id ? `${id}/${view}` : first === "accuracy" ? first : "home";
  useHeadingFocus(page);
  if (isBroken(location.pathname)) return (
    <Frame head={<Header inspection={null} />}>
      <Board className="k-plain"><Lost title="This link doesn’t work" why="Part of the address can’t be read. It may have been cut off when it was copied." /></Board>
    </Frame>
  );
  if (Parts && first === "parts") return <Suspense><Parts /></Suspense>;
  if (page === "accuracy") return <Accuracy id="" />;
  if (page === "home") return <Home id="" />;
  const Page = pages[view as keyof typeof pages] ?? Record;
  return <Page id={id} room={room} key={page} />;
}

install();
keepPictures();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
