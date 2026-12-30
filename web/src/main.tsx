import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import { useHeadingFocus } from "./kit/focus.ts";
import { usePath } from "./router.ts";
import Accuracy from "./pages/Accuracy.tsx";
import FixList from "./pages/FixList.tsx";
import Home from "./pages/Home.tsx";
import Record from "./pages/Record.tsx";
import Report from "./pages/Report.tsx";
import Review from "./pages/Review.tsx";
import Walk from "./pages/Walk.tsx";
import { install } from "./walk/install.ts";

const pages = { walk: Walk, review: Review, fix: FixList, report: Report } as const;

function App() {
  const [first, id = "", view = "", room] = usePath();
  // The room or item in the address is part of the page, so it isn't in the name.
  const page = first === "i" && id ? `${id}/${view}` : first === "accuracy" ? first : "home";
  useHeadingFocus(page);
  if (page === "accuracy") return <Accuracy id="" />;
  if (page === "home") return <Home id="" />;
  const Page = pages[view as keyof typeof pages] ?? Record;
  return <Page id={id} room={room} key={page} />;
}

install();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
