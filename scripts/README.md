# scripts

To install dependencies:

```bash
npm install
```

This directory contains general scripts which LiftLog uses. Each script is an executable zx
script run directly under Node - the shebang handles TypeScript, so there is no build step.

## Collecting Screenshots For App Store

`collect-screenshots.ts` captures the screens of the app that the store images use.

**Only capture on the dedicated `LiftLog Screenshots` devices.** The script wipes the app, and the screenshot page replaces the
saved plans and adds demo workouts. On a device that is paired with device sync, the same changes would reach the paired devices.

Before the first run, create the Android emulator. The commands copy the configuration of an existing `Pixel_9` emulator, without its data:

```bash
cd ~/.android/avd
mkdir LiftLog_Screenshots.avd
grep -vE '^(AvdId|avd.ini.displayname)' Pixel_9.avd/config.ini > LiftLog_Screenshots.avd/config.ini
printf 'AvdId=LiftLog_Screenshots\navd.ini.displayname=LiftLog Screenshots\n' >> LiftLog_Screenshots.avd/config.ini
sed 's/Pixel_9/LiftLog_Screenshots/g' Pixel_9.ini > LiftLog_Screenshots.ini
```

Create the iOS simulators too. The `defaults` commands approve the app's links, because iOS otherwise asks before opening each link:

```bash
create_simulator() {
  id=$(xcrun simctl create "$1" "$2")
  xcrun simctl bootstatus "$id" -b
  for scheme in liftlog exp+liftlog; do
    xcrun simctl spawn "$id" defaults write com.apple.launchservices.schemeapproval \
      "com.apple.CoreSimulator.CoreSimulatorBridge-->$scheme" com.limajuice.liftlog
  done
  xcrun simctl shutdown "$id"
}
create_simulator "LiftLog Screenshots iPhone" "iPhone 18 Pro"
create_simulator "LiftLog Screenshots iPhone Duo" "iPhone Duo"
create_simulator "LiftLog Screenshots iPad" "iPad Pro 13-inch (M5)"
```

Each run needs:

- Metro, which `npm run dev` starts in `app/`
- A development build of the app, which `npm run android` and `npm run ios` create in `app/`

Run:

```bash
./collect-screenshots.ts
```

The script starts the devices without a window, and stops the devices at the end. To capture one platform, pass `--platform ios` or
`--platform android`. To print the commands without running them, pass `--dry-run` as the last argument.

## Rendering Store Screenshots

`render-store-screenshots.ts` puts each capture on a background with a caption, and writes the store images to `assets/store-screenshots`.
Install the browser that draws the images once:

```bash
npx playwright install chromium --only-shell
```

Then run:

```bash
./render-store-screenshots.ts
```

Pass `--device <name>` to make the images for one device. The names are in `store-screenshots/devices.ts`.

The script also joins plain iPhone screens, without captions or a background, into `assets/readme/screenshots.png` for the main README.

- `store-screenshots/captions.json` has the captions and the order of the images. Text between `**` is bold.
- `store-screenshots/devices.ts` has the image size and layout of each device. To support another device, add an entry there and
  add its simulator to `collect-screenshots.ts`. In order to move the bottom edge of one screen, set its width in
  `widthByScreenshot`.

## Releasing the CLI

`create-release.ts` starts `cli-publish.yml`, which publishes `@liftlog/cli` to npm with the version of the app. The CLI is released with
every app version, because it can't read messages from a newer app. A prerelease gets the npm tag `next`, and `npx` ignores that tag.

## Releasing the plan builder skill

The plan-builder skill writes plans against the format on `main`, but plan files only
migrate forward - a plan written in a newer format cannot be opened by an older app. In
order for users' apps to open what the skill writes, the skill users install is pinned to
the `plan-builder-skill` tag rather than to `main`. `release-plan-builder-skill.ts` moves
the tag.

Run `release-plan-builder-skill.ts` **after a release is actually live in the stores**,
not when `create-release.ts` uploads the release - the store lead time is the point of
the gate:

```bash
./release-plan-builder-skill.ts 4.22.0
```

With no argument the script targets the latest GitHub release. The script prints the format versions
being published, validates the example plans, then moves the tag and re-uploads the
claude.ai zip. Moving the tag needs admin, because the Release Blocking ruleset covers
all tags.
