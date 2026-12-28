---
name: store-screenshots
description: >-
  Use when collecting, rendering or updating the App Store and Google Play screenshots - i.e. running
  scripts/collect-screenshots.ts or scripts/render-store-screenshots.ts, changing captions, colours or layout, or adding a
  device size. Covers the dedicated devices that protect real data from device sync, the order of the screens, and what to
  check in the images.
---

# Store screenshots

The setup and commands are in [`scripts/README.md`](../../../scripts/README.md). Run everything from `scripts/`.

## Protect real data

**Never capture on a regular simulator or emulator.** The screenshot page replaces every saved plan and adds demo workouts. A
regular device may be paired with device sync, and the changes would then reach the paired devices. Only use the devices named
`LiftLog Screenshots ...`. If a device is missing, create the device with the commands in the README.

## Workflow

1. Check that Metro is running: `curl -s localhost:8081/status`. Ask the user to start Metro or to build the app if either is missing.
2. Run `./collect-screenshots.ts`. Android takes about 80 seconds, and iOS takes a few minutes.
3. Run `./render-store-screenshots.ts`. For one device, add `--device iphone`, `--device iphone-duo`, `--device ipad` or
   `--device android`.
4. Look at every image in `assets/store-screenshots/` before reporting success. A capture can succeed and still show the wrong screen.

5. To upload the images, point the user to the **Upload store screenshots** workflow in [`docs/Releasing.md`](../../../docs/Releasing.md).
   Never start the workflow without being asked.

## What to check in the images

- The status bar shows 9:41 and a full battery that isn't charging.
- The home screen shows weights and the streak badge. If they are missing, the history was not created first.
- No developer menu, gear button, system dialog or "Loading program" screen is visible.
- The bottom edge doesn't cut through text or a button in a distracting way. In order to move the edge, change `app.width` in
  `store-screenshots/devices.ts`.

## Pitfalls

- **Capture every screen, not one.** `stats`, `exercise-stats` and `history` create the workouts that `home` needs for weights, and
  each run starts with an empty app.
- **Put `--dry-run` last.** `--dry-run home` reads `home` as the value of the flag, and every screen is included.
- **The iOS app can hang on "Loading program" on the first launch.** The script relaunches the app up to four times.
- **iOS asks "Open in LiftLog?"** when the links are not approved. Approve the links with the `defaults` commands in the README, and
  restart the simulator afterwards.
- **The development menu covers the app** without `disableAutoLaunch=1&disableFab=1` in the development client link.
- **Android demo mode shows a "3G" label**, which is why the script hides the mobile signal.
- **Run one iOS simulator at a time.** Starting three together overloads the Mac, and iOS then refuses to open the app links with
  `LSApplicationWorkspaceErrorDomain error 115`.
- **Check that the build has finished** before capturing. The script installs the newest build in DerivedData, even when that build
  is old.
- **`adb` needs `-s <serial>`** when the user's own emulator is running.

## Store rules

- Sizes: iPhone 1206x2622, iPhone Duo 1398x2034 for the outer screen or 2007x2853 for the inner screen, iPad 2064x2752, Android 2160x3840. Check
  [Apple's specification](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)
  before adding or changing a size.
- Don't draw device frames. Apple's marketing guidelines rule out illustrations of Apple products, and Google Play advises against
  device imagery.

## iPhone Duo

- Only the outer screen is captured. `simctl` and `devicectl` have no command to unfold the simulator, and capturing the inner
  screen of a folded Duo times out.
- Build the app with the iOS 27 SDK or later. An app built with the iOS 26.5 SDK appears beside a black strip.
