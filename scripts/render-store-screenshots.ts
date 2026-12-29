#!/usr/bin/env -S node --experimental-strip-types
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";
import { argv } from "zx";
import { renderPageWithoutCutout } from "./store-screenshots/cutout-template.ts";
import { type Device, devices } from "./store-screenshots/devices.ts";
import { getReadmeImageSize, renderReadmePage } from "./store-screenshots/readme-template.ts";
import { renderPage } from "./store-screenshots/template.ts";

interface CaptionedScreenshot {
  screenshot: string;
  caption: string;
}

// The simulator draws the camera cutout only while a Live Activity runs, and the rest timer is a Live Activity.
const screenshotWithCutout = "workoutpage";

const readmeDeviceName = "iphone";
const readmeScreenshots = ["home", "workoutpage", "post-workout", "exercise-stats"];
const readmeImagePath = join(import.meta.dirname, "../assets/readme/screenshots.png");

const deviceName = argv.device as string | undefined;
const selectedDevices = devices.filter((device) => !deviceName || device.name === deviceName);
if (selectedDevices.length === 0) {
  console.error(`Unknown device: ${deviceName}. Devices: ${devices.map((device) => device.name).join(", ")}`);
  process.exit(1);
}

const captionsPath = join(import.meta.dirname, "store-screenshots/captions.json");
const captionedScreenshots: CaptionedScreenshot[] = JSON.parse(readFileSync(captionsPath, "utf-8"));

const jobs = selectedDevices.flatMap((device) =>
  captionedScreenshots.map(({ screenshot, caption }, index) => ({
    device,
    screenshot,
    caption,
    capturePath: join(import.meta.dirname, "screenshots", device.captureFolder, `${screenshot}.png`),
    outputPath: join(
      import.meta.dirname,
      "../assets/store-screenshots",
      device.name,
      `${String(index + 1).padStart(2, "0")}.png`,
    ),
  })),
);

const readmeJobs = selectedDevices
  .filter((device) => device.name === readmeDeviceName)
  .flatMap((device) =>
    readmeScreenshots.map((screenshot) => ({
      device,
      screenshot,
      capturePath: join(import.meta.dirname, "screenshots", device.captureFolder, `${screenshot}.png`),
    })),
  );

const missingCaptures = [...jobs, ...readmeJobs].map((job) => job.capturePath).filter((path) => !existsSync(path));
if (missingCaptures.length > 0) {
  console.error(`Missing captures. Run ./collect-screenshots.ts first.\n${missingCaptures.join("\n")}`);
  process.exit(1);
}

const fontStylesheetUrls = [400, 700].map((weight) =>
  import.meta.resolve(`@fontsource/source-sans-3/${weight}.css`),
);

const pageFolder = mkdtempSync(join(tmpdir(), "liftlog-store-screenshots-"));
const pagePath = join(pageFolder, "page.html");

interface CaptureJob {
  device: Device;
  screenshot: string;
  capturePath: string;
}

async function getCaptureUrl(page: Page, { device, screenshot, capturePath }: CaptureJob): Promise<string> {
  const captureUrl = pathToFileURL(capturePath).href;
  if (!device.cutout || screenshot !== screenshotWithCutout) return captureUrl;

  const cleanCapturePath = join(pageFolder, "capture.png");
  writeFileSync(pagePath, renderPageWithoutCutout(captureUrl, device.cutout));
  await page.setViewportSize(device.canvas);
  await page.goto(pathToFileURL(pagePath).href);
  await page.screenshot({ path: cleanCapturePath });
  return `${pathToFileURL(cleanCapturePath).href}?${device.name}`;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const job of jobs) {
    const { device, screenshot, caption, outputPath } = job;
    const captureUrl = await getCaptureUrl(page, job);
    writeFileSync(pagePath, renderPage({ device, screenshot, caption, captureUrl, fontStylesheetUrls }));
    await page.setViewportSize(device.canvas);
    await page.goto(pathToFileURL(pagePath).href);
    await page.evaluate("document.fonts.ready");
    mkdirSync(join(outputPath, ".."), { recursive: true });
    await page.screenshot({ path: outputPath });
    console.log(`Rendered ${outputPath}`);
  }
  if (readmeJobs.length > 0) {
    const captureUrls: string[] = [];
    for (const job of readmeJobs) captureUrls.push(await getCaptureUrl(page, job));
    writeFileSync(pagePath, renderReadmePage(captureUrls));
    await page.setViewportSize(getReadmeImageSize(captureUrls.length));
    await page.goto(pathToFileURL(pagePath).href);
    mkdirSync(join(readmeImagePath, ".."), { recursive: true });
    await page.screenshot({ path: readmeImagePath, omitBackground: true });
    console.log(`Rendered ${readmeImagePath}`);
  }
} finally {
  await browser.close();
  rmSync(pageFolder, { recursive: true });
}
