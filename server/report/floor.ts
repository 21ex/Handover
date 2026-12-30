import { drawnOf } from "../../web/src/floor/layout.ts";
import type { Inspection } from "../../shared/types.ts";
import { closeBrowser, openBrowser } from "./pdf.ts";

/* The 3D floor of an apartment as a picture for the report. The tool's own page draws it, so paper and screen always show the same floor.
   The numbers are not in it: the report lays them over it as words that can be read, pressed and searched. */

export const PICTURE = { width: 1200, height: 860 };
const kept = new Map<string, string>();

/** Null when it can't be made. The report then draws the floor flat, so a report never waits on this. */
export async function floorPicture(i: Inspection, port?: number): Promise<string | null> {
  if (!port || !i.items.length) return null;
  const key = JSON.stringify([[...new Set(i.items.map((x) => x.room))], drawnOf(i)]);
  const was = kept.get(key);
  if (was) return was;
  let browser: Awaited<ReturnType<typeof openBrowser>> | null = null;
  try {
    browser = await openBrowser(["--enable-unsafe-swiftshader"]);
    const page = await browser.newPage();
    await page.setViewport({ ...PICTURE, deviceScaleFactor: 2 });
    await page.goto(`http://localhost:${port}/i/${encodeURIComponent(i.id)}/picture`, { waitUntil: "domcontentloaded", timeout: 15_000 });
    await page.waitForSelector("[data-shown]", { timeout: 15_000 });
    if (await page.$('[data-shown="flat"]')) return null;
    const picture = `data:image/jpeg;base64,${Buffer.from(await page.screenshot({ type: "jpeg", quality: 86 })).toString("base64")}`;
    if (kept.size > 20) kept.clear();
    kept.set(key, picture);
    return picture;
  } catch (error) {
    console.error("The 3D floor couldn’t be drawn for the report, so it is drawn flat:", (error as Error).message);
    return null;
  } finally {
    if (browser) void closeBrowser(browser);
  }
}
