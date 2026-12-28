# scripts

To install dependencies:

```bash
npm install
```

This directory contains general scripts which LiftLog uses. Each script is an executable zx
script run directly under Node - the shebang handles TypeScript, so there is no build step.

## Collecting Screenshots For App Store

The collect screenshots script will start android and ios simulators and collect screenshots of various parts of the app. The screenshots can be used on the respective app stores.

Run:

```bash
./collect-screenshots.ts
```

## Releasing the CLI

`create-release.ts` starts `cli-publish.yml`, which publishes `@liftlog/cli` to npm with the version of the app. The CLI is released with
every app version, because it can't read messages from a newer app. A prerelease gets the npm tag `next`, and `npx` ignores that tag.

The workflow signs in to npm through [trusted publishing](https://docs.npmjs.com/trusted-publishers), and doesn't need a token. This has to be
set up once:

1. Publish the first version by hand. In `app/packages/cli`, run `npm login` and `npm publish --access public`, and
   confirm with 2FA. A trusted publisher can only be added to a package that exists.
2. In the settings of the package on npmjs.com, add GitHub Actions as a trusted publisher, with the repository `LiamMorrow/LiftLog` and the
   workflow `cli-publish.yml`. Allow `npm publish`.
3. Run `cli-publish.yml` within 2 days with a higher version than the first one, because an unused trusted publisher expires.
4. Under **Publishing access** in the settings of the package, choose **Require two-factor authentication and disallow tokens**. The workflow
   still works, because trusted publishing doesn't use a token.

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
