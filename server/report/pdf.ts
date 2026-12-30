import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import puppeteer, { type Browser, type Page } from "puppeteer-core";

/** Thrown when this computer has nothing to make a PDF with. The page then offers the browser's own print. */
export class NoBrowserError extends Error {
  readonly code = "no_browser";
  constructor(message = "No Chrome, Edge, Brave or Chromium was found on this computer, so the PDF can’t be made here. Use Print on the report page and choose Save as PDF.") {
    super(message);
    this.name = "NoBrowserError";
  }
}

/** Every place one of these browsers usually lives, best first. */
export function browserPlaces(platform = process.platform, env = process.env): string[] {
  const own = env.CHROME_PATH?.trim() ? [env.CHROME_PATH.trim()] : [];
  if (platform === "darwin") {
    const apps = ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser", "Google Chrome Canary"];
    return [...own, ...["/Applications", join(homedir(), "Applications")].flatMap((dir) => apps.map((a) => `${dir}/${a}.app/Contents/MacOS/${a}`))];
  }
  if (platform === "win32") {
    const roots = [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter((r): r is string => Boolean(r));
    const apps = ["Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe", "BraveSoftware\\Brave-Browser\\Application\\brave.exe", "Chromium\\Application\\chrome.exe"];
    return [...own, ...apps.flatMap((a) => roots.map((r) => `${r}\\${a}`))];
  }
  const names = ["google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "microsoft-edge-stable", "microsoft-edge", "brave-browser", "brave"];
  const dirs = [...(env.PATH ?? "").split(delimiter).filter(Boolean), "/usr/bin", "/usr/local/bin", "/snap/bin", "/opt/google/chrome"];
  return [...new Set([...own, ...names.flatMap((n) => dirs.map((d) => join(d, n)))])];
}

export async function openBrowser(more: string[] = []): Promise<Browser> {
  const found = browserPlaces().filter((p) => existsSync(p));
  if (found.length === 0) throw new NoBrowserError();
  for (const executablePath of found) {
    try {
      return await puppeteer.launch({
        executablePath,
        headless: true,
        timeout: 30_000,
        // Linux refuses to start the browser as root without this. The page has no scripts and no network.
        args: ["--no-first-run", "--disable-extensions", ...more, ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])],
      });
    } catch {
      // Installed but won't start. Try the next one.
    }
  }
  throw new NoBrowserError("A browser was found on this computer but it wouldn’t start, so the PDF can’t be made here. Use Print on the report page and choose Save as PDF.");
}

/** A browser that won't close is stopped, so a report never waits for it. */
export async function closeBrowser(browser: Browser): Promise<void> {
  const gone = await Promise.race([browser.close().then(() => true, () => false), new Promise<false>((r) => setTimeout(r, 5_000, false).unref())]);
  if (!gone) browser.process()?.kill("SIGKILL");
}

/** Redraws each photo at the size it prints (about 300 dots per inch), so 50 phone photos don't make a 30 MB file. */
async function shrinkPhotos(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (const img of Array.from(document.images)) {
      if (!img.naturalWidth) continue;
      const shown = img.getBoundingClientRect();
      const scale = Math.min(1, (Math.max(shown.width / img.naturalWidth, shown.height / img.naturalHeight) * 300) / 96);
      if (scale > 0.9 && img.src.startsWith("data:image/jpeg")) continue;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const pen = canvas.getContext("2d")!;
      pen.fillStyle = "#fff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.imageSmoothingQuality = "high";
      pen.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = canvas.toDataURL("image/jpeg", 0.82);
      await img.decode().catch(() => {});
    }
  });
}

/** How many pages a PDF from this browser has. */
export const pagesIn = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0;

async function print(html: string): Promise<Buffer> {
  const browser = await openBrowser();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(90_000);
    // Everything the report needs is inside it. Nothing may be fetched.
    await page.setRequestInterception(true);
    page.on("request", (r) => void (/^(data|about|blob):/.test(r.url()) ? r.continue() : r.abort()).catch(() => {}));
    await page.setViewport({ width: 672, height: 900 }); // letter width inside the margins
    await page.emulateMediaType("print");
    await page.setContent(html, { waitUntil: "load", timeout: 90_000 });
    await shrinkPhotos(page);
    const paper = async () => Buffer.from(await page.pdf({ format: "letter", preferCSSPageSize: true, printBackground: true, tagged: true, outline: true, timeout: 90_000 }));
    const roomy = await paper();
    // Two or three lines alone on a page look like a mistake. A little less air often brings them back, and only then is it used.
    await page.evaluate(() => document.documentElement.classList.add("snug"));
    const snug = await paper();
    return pagesIn(snug) < pagesIn(roomy) ? snug : roomy;
  } finally {
    await closeBrowser(browser);
  }
}

/** One at a time, so two clicks don't open two browsers. */
let last: Promise<unknown> = Promise.resolve();
export function renderPdf(html: string): Promise<Buffer> {
  const next = last.then(() => print(html), () => print(html));
  last = next.catch(() => {});
  return next;
}
