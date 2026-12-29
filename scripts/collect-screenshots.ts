#!/usr/bin/env -S node --experimental-strip-types
import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { $, argv, glob, retry, sleep } from "zx";

const appId = "com.limajuice.liftlog";
const metroUrl = "http://localhost:8081";
const androidApk = "../app/android/app/build/outputs/apk/debugOptimized/app-debugOptimized.apk";
const iosAppPattern = `${homedir()}/Library/Developer/Xcode/DerivedData/LiftLog-*/Build/Products/Debug-iphonesimulator/LiftLog.app`;
const emulatorPort = "5580";
const devClientUrl = `exp+liftlog://expo-development-client/?url=${encodeURIComponent(metroUrl)}&disableAutoLaunch=1&disableFab=1`;

const screenshotId = argv._[0] as string | undefined;
const platform = argv.platform as string | undefined;
const dryRun = argv["dry-run"] as boolean | undefined;

async function collectIosScreenshot(fileName: string, simulatorId: string) {
  if (dryRun) {
    console.log(`[dry-run] xcrun simctl io ${simulatorId} screenshot --display=primary ${fileName}`);
    return;
  }
  await $`xcrun simctl io ${simulatorId} screenshot --display=primary ${fileName}`;
}

async function collectAndroidScreenshot(fileName: string, serial: string) {
  if (dryRun) {
    console.log(`[dry-run] adb -s ${serial} exec-out screencap -p > ${fileName}`);
    return;
  }
  await $`adb -s ${serial} exec-out screencap -p > ${fileName}`;
}

function getDeviceFolder(device: string) {
  return `./screenshots/${device}`;
}

function getFileName(coords: string, device: string) {
  return `${getDeviceFolder(device)}/${coords}.png`;
}

function getScreenshotUrl(coords: string) {
  return `liftlog://screenshot-collection\?type=${coords}`;
}

async function openUrlIos(url: string, simulatorId: string) {
  if (dryRun) {
    console.log(`[dry-run] xcrun simctl openurl ${simulatorId} ${url}`);
    return;
  }
  await $`xcrun simctl openurl ${simulatorId} ${url}`;
}

async function openUrlAndroid(url: string, serial: string) {
  const command = `am start -a android.intent.action.VIEW -d '${url}' ${appId}`;
  if (dryRun) {
    console.log(`[dry-run] adb -s ${serial} shell ${command}`);
    return;
  }
  await $`adb -s ${serial} shell ${command}`;
}

async function startSimulator(simulatorId: string) {
  await $`xcrun simctl bootstatus ${simulatorId} -b`.quiet();
}

async function openFreshAppIos(simulatorId: string) {
  const apps = await glob(iosAppPattern, { onlyDirectories: true });
  const [newestApp] = apps.toSorted((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (!newestApp) throw new Error("The iOS app is not built. Run `npm run ios` in app/ first.");
  await $`xcrun simctl uninstall ${simulatorId} ${appId}`;
  await $`xcrun simctl install ${simulatorId} ${newestApp}`;

  // The first launch sometimes hangs on "Loading program", and a relaunch recovers.
  await retry(4, "2s", async () => {
    await $`xcrun simctl terminate ${simulatorId} ${appId}`.nothrow().quiet();
    await openUrlIos(devClientUrl, simulatorId);
    await waitForAppToLoadIos(simulatorId);
  });
}

async function waitForAppToLoadIos(simulatorId: string) {
  const dataFolder = (await $`xcrun simctl get_app_container ${simulatorId} ${appId} data`.text()).trim();
  await retry(20, "1s", async () => {
    const log = await readFile(`${dataFolder}/Documents/app.log`, "utf-8");
    if (!log.includes("fetchUpcomingSessions effect")) throw new Error("The app did not finish loading");
  });
}

async function setCleanStatusBarIos(simulatorId: string) {
  await $`xcrun simctl status_bar ${simulatorId} override --time 9:41 --dataNetwork wifi --wifiMode active --wifiBars 3 --cellularMode active --cellularBars 4 --batteryState discharging --batteryLevel 100`;
}

async function sendDemoModeCommand(serial: string, command: string, extras: string[] = []) {
  await $`adb -s ${serial} shell am broadcast -a com.android.systemui.demo -e command ${command} ${extras}`;
}

async function setCleanStatusBarAndroid(serial: string) {
  await $`adb -s ${serial} shell settings put global sysui_demo_allowed 1`;
  await sendDemoModeCommand(serial, "enter");
  await sendDemoModeCommand(serial, "clock", ["-e", "hhmm", "0941"]);
  await sendDemoModeCommand(serial, "network", ["-e", "wifi", "show", "-e", "level", "4", "-e", "fully", "true"]);
  await sendDemoModeCommand(serial, "network", ["-e", "mobile", "hide"]);
  await sendDemoModeCommand(serial, "battery", ["-e", "level", "100", "-e", "plugged", "false"]);
  await sendDemoModeCommand(serial, "notifications", ["-e", "visible", "false"]);
}

async function assertMetroIsRunning() {
  const status = await fetch(`${metroUrl}/status`).then((response) => response.text()).catch(() => undefined);
  if (status !== "packager-status:running") {
    throw new Error("Metro is not running. Run `npm run dev` in app/ first.");
  }
}

async function findRunningEmulator(avdName: string): Promise<string | undefined> {
  const serials = (await $`adb devices`.text()).match(/^emulator-\d+(?=\tdevice$)/gm) ?? [];
  for (const serial of serials) {
    const [name] = (await $`adb -s ${serial} emu avd name`.text()).split(/\r?\n/);
    if (name === avdName) return serial;
  }
  return undefined;
}

async function startEmulator(avdName: string): Promise<string> {
  const runningSerial = await findRunningEmulator(avdName);
  if (runningSerial) return runningSerial;

  const avdNames = (await $`emulator -list-avds`.text()).split("\n");
  if (!avdNames.includes(avdName)) {
    throw new Error(`The ${avdName} emulator does not exist. See the README to create it.`);
  }
  const options = ["-port", emulatorPort, "-no-window", "-no-audio", "-no-boot-anim", "-no-snapshot", "-gpu", "host"];
  spawn("emulator", ["-avd", avdName, ...options], { detached: true, stdio: "ignore" }).unref();

  const serial = `emulator-${emulatorPort}`;
  await retry(60, "2s", async () => {
    const bootCompleted = await $`adb -s ${serial} shell getprop sys.boot_completed`.text();
    if (bootCompleted.trim() !== "1") throw new Error(`${avdName} has not finished booting`);
  });
  return serial;
}

async function openFreshAppAndroid(serial: string) {
  await $`adb -s ${serial} install -r ${androidApk}`;
  await $`adb -s ${serial} shell pm clear ${appId}`;
  await $`adb -s ${serial} reverse tcp:8081 tcp:8081`;
  await openUrlAndroid(devClientUrl, serial);
  await retry(30, "2s", async () => {
    const screen = await $`adb -s ${serial} exec-out uiautomator dump /dev/tty`.text();
    if (!screen.includes("Welcome to LiftLog")) throw new Error("The app did not open the welcome screen");
  });
}

async function getIosSimulatorId(device: string) {
  const json = await $`xcrun simctl list devices --json`.text();
  const data = JSON.parse(json);
  const simulator = (Object.values(data.devices).flat() as any[]).find((d) => d.name === device);
  if (!simulator) throw new Error(`The ${device} simulator does not exist. See the README to create it.`);
  return simulator.udid as string;
}

const allScreenshotCoords = [
  "stats",
  "exercise-stats",
  "history",
  "post-workout",
  "home",
  "workoutpage",
  "exerciseeditor",
];

const screenshotCoords = screenshotId ? [screenshotId] : allScreenshotCoords;

// Collecting screenshots replaces the data of the app, and device sync would replace the same data on paired devices.
const allIosDevices = [
  { simulatorName: "LiftLog Screenshots iPad", folder: "iPad Pro 13-inch (M5)" },
  { simulatorName: "LiftLog Screenshots iPhone", folder: "iPhone 18 Pro" },
  { simulatorName: "LiftLog Screenshots iPhone Duo", folder: "iPhone Duo" },
];
const allAndroidDevices = [{ avdName: "LiftLog_Screenshots", folder: "Pixel_9" }];

const iosDevices = platform === "android" ? [] : allIosDevices;
const androidDevices = platform === "ios" ? [] : allAndroidDevices;

async function collectIosDevice({ simulatorName, folder }: (typeof allIosDevices)[number]) {
  if (dryRun) {
    console.log(`[dry-run] Would start simulator: ${simulatorName}`);
  } else {
    await $`mkdir -p ${getDeviceFolder(folder)}`;
  }
  const simulatorId = dryRun ? simulatorName : await getIosSimulatorId(simulatorName);
  if (!dryRun) {
    await startSimulator(simulatorId);
    await openFreshAppIos(simulatorId);
    await setCleanStatusBarIos(simulatorId);
  }
  try {
    for (const coords of screenshotCoords) {
      await openUrlIos(getScreenshotUrl(coords), simulatorId);
      if (!dryRun) await sleep(6000);
      await collectIosScreenshot(getFileName(coords, folder), simulatorId);
    }
  } finally {
    if (!dryRun) await $`xcrun simctl shutdown ${simulatorId}`;
  }
}

if (!dryRun) await assertMetroIsRunning();
for (const device of iosDevices) await collectIosDevice(device);

for (const { avdName, folder } of androidDevices) {
  if (dryRun) {
    console.log(`[dry-run] Would start emulator: ${avdName}`);
  } else {
    await $`mkdir -p ${getDeviceFolder(folder)}`;
  }
  const serial = dryRun ? avdName : await startEmulator(avdName);
  if (!dryRun) {
    await openFreshAppAndroid(serial);
    await setCleanStatusBarAndroid(serial);
  }
  try {
    for (const coords of screenshotCoords) {
      await openUrlAndroid(getScreenshotUrl(coords), serial);
      if (!dryRun) await sleep(6000);
      await collectAndroidScreenshot(getFileName(coords, folder), serial);
    }
  } finally {
    if (!dryRun) await $`adb -s ${serial} emu kill`;
  }
}
