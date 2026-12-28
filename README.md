# LiftLog

<p align="center">
  <img width="250" src="./assets/AppScreens-LiftLog-1782275372989.render/apple/English (en-US)/iPhones 6.9/01.png" alt="App home page screenshot">
  <img width="250" src="./assets/AppScreens-LiftLog-1782275372989.render/apple/English (en-US)/iPhones 6.9/02.png" alt="Workout page screenshot">
  <img width="250" src="./assets/AppScreens-LiftLog-1782275372989.render/apple/English (en-US)/iPhones 6.9/03.png" alt="Stats page screenshot">
</p>

<p align="center">
  <a href='https://play.google.com/store/apps/details?id=com.limajuice.liftlog&pcampaignid=pcampaignidMKT-Other-global-all-co-prtnr-py-PartBadge-Mar2515-1'><img alt='Get it on Google Play' style="height: 50px;" src='./assets/google-play-badge.png'/></a>
  <a href="https://apps.apple.com/au/app/liftlog/id6467372581?itsct=apps_box_badge&amp;itscg=30200"><img src="https://tools.applemediaservices.com/api/badges/download-on-the-app-store/black/en-us?size=250x83&amp;releaseDate=1696550400" alt="Download on the App Store" style="border-radius: 13px; width: 250px; height: 50px"></a>
  <a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/{%22id%22:%22com.limajuice.liftlog%22,%22url%22:%22https://github.com/LiamMorrow/LiftLog%22,%22author%22:%22LiamMorrow%22,%22name%22:%22LiftLog%22}"><img alt="Get it on Obtainium" style="height: 50px;" src="./site/assets/img/badge_obtainium.png"/></a>
</p>

---

## 🚀 Overview

**LiftLog** is an intuitive, cross-platform gym weight tracking app built with React Native and Expo. Everything you log is stored locally on your device, no sign up required.
LiftLog also supports privacy focused, end to end encrypted, social feeds to track your workouts with your friends.

### Key Features

- 🗿 Intuitive UI which lets you log your progression, without getting in your way
- 📱 Entirely device local workouts
- 📱 Runs on Android and iOS. There is no web build; the last web version is at [this commit](https://github.com/LiamMorrow/LiftLog/commit/d77d94e5eeffd3a9a81af6f61f47e9c57fb91738)
- 🔒 End-to-end encrypted social feeds
- 🔄 Optional end-to-end encrypted [sync between your devices](./docs/DeviceSyncGuide.md)
- 💻 [Command line tool and MCP server](#-command-line-and-ai-apps) to read and edit your data on a computer, or with an AI app such as Claude
- 🎨 Material Design 3 / Liquid glass
- 🌐 Internationalization with Tolgee/Weblate (10+ languages)
- 🧠 AI planner tailors gym plans to your goals and body (requires running your own server, or purchasing pro).
- ⚡ Fast, modern UI

---

## 💻 Command line and AI apps

[`@liftlog/cli`](./app/packages/cli/README.md) syncs a computer with your phone, and lets you read and edit your workouts, plans and exercises there. It needs [Node.js](https://nodejs.org/) 22.16 or later.

```bash
npx @liftlog/cli pair                          # Connect the computer to your phone
npx @liftlog/cli get workouts --latest 5       # Print your last 5 workouts
npx @liftlog/cli edit workouts --latest 1      # Edit your last workout in a text editor
```

The CLI is also an MCP server, which lets AI apps answer questions about your training and make changes. To add it to Claude Code:

```bash
claude mcp add --scope user liftlog -- npx -y @liftlog/cli@latest mcp
```

---

## 🌍 Translations

LiftLog uses [Weblate](https://translate.liftlog.online/) for internationalization and translation management. Anyone can create an account and start translating!

[![Translation status](https://translate.liftlog.online/widget/liftlog/liftlog-app/multi-auto.svg)](https://translate.liftlog.online/engage/liftlog/)

Want to help translate? [Create an account on Weblate!](https://translate.liftlog.online/)

---

## ⚡ Quickstart

### Prerequisites

1. **Node.js** (v24): [Download here](https://nodejs.org/)
2. **Android Studio** (for Android) ([Setup](https://reactnative.dev/docs/environment-setup))
3. **Xcode** (for iOS, macOS only) ([Setup](https://reactnative.dev/docs/environment-setup?os=macos&platform=ios))

### Run the App

```bash
cd app
npm install
npm run android   # For Android
npm run ios       # For iOS (macOS only)
```

### Run the Backend API

See [`backend/README.md`](./backend/README.md) for more information on running the backend.

---

## 🗂️ Project Structure

LiftLog is organized into several projects:

### Frontend ([app/](./app/))

This directory contains the app itself, built with Expo / react native.

It is also an npm workspace, with these packages in [app/packages/](./app/packages/):

- **`@liftlog/models`** - the domain models, such as workouts and plans
- **`@liftlog/database`** - the database schema, its migrations, and the functions that read and write data
- **`@liftlog/sync`** - the device sync protocol and its encryption
- **`@liftlog/cli`** - the command line tool and MCP server, [published to npm](https://www.npmjs.com/package/@liftlog/cli)

### Backend ([LiftLog.Api/](./backend/))

This directory contains the backend api, which handles the feed, device sync, ai planner, and offsite backups.
For documentation on running the backend for local development, see [the README](./backend/README.md)

- **Dotnet WebAPI** for feeds, device sync, AI plans, and backups
- **End-to-end encrypted feeds and device sync** (AES)

### Website ([site/](./site))

- **Source for liftlog.online** and privacy policy

---

## 📊 Stats

<a href="https://www.star-history.com/?type=date&repos=LiamMorrow%2FLiftLog">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=LiamMorrow/LiftLog&type=date&theme=dark&legend=top-left&sealed_token=4B9Ugtb3Kc7qXvqb65ZwPsxrnDwQPgGjYfiEGm3y0xNgxLObO-TJGQ5DetyZbtH0rGUZ5fvEje57YH4ip5m1O0DmxI32HHOUPNzIaSYXpCA3nzMEhe1-M08DlvXm5CtQLXpbTgpVSdIssFhbmwbM0obLXqglZFXYNrz-skEA7FJgI-tkP0t3ez3gJHnp" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=LiamMorrow/LiftLog&type=date&legend=top-left&sealed_token=4B9Ugtb3Kc7qXvqb65ZwPsxrnDwQPgGjYfiEGm3y0xNgxLObO-TJGQ5DetyZbtH0rGUZ5fvEje57YH4ip5m1O0DmxI32HHOUPNzIaSYXpCA3nzMEhe1-M08DlvXm5CtQLXpbTgpVSdIssFhbmwbM0obLXqglZFXYNrz-skEA7FJgI-tkP0t3ez3gJHnp" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=LiamMorrow/LiftLog&type=date&legend=top-left&sealed_token=4B9Ugtb3Kc7qXvqb65ZwPsxrnDwQPgGjYfiEGm3y0xNgxLObO-TJGQ5DetyZbtH0rGUZ5fvEje57YH4ip5m1O0DmxI32HHOUPNzIaSYXpCA3nzMEhe1-M08DlvXm5CtQLXpbTgpVSdIssFhbmwbM0obLXqglZFXYNrz-skEA7FJgI-tkP0t3ez3gJHnp" />
 </picture>
</a>

---

## 🤝 Contributing

Contributions, issues, and feature requests are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) (or open an issue/PR).

AI/LLM-assisted contributions are welcome, but issues and feature requests should be written in your own words - see the [AI Usage Policy](./CONTRIBUTING.md#ai-usage-policy).

## 📚 Documentation

- [Device Sync Guide](./docs/DeviceSyncGuide.md) - Documents how to sync your devices, and how to connect a computer or an AI app.
- [CLI](./docs/Cli.md) - Documents the `liftlog` command and its MCP server, including the data format and how to develop it.
- [Device Sync Protocol](./docs/DeviceSync.md) - Documents how devices pair and sync, especially around e2e encryption.
- [Self Hosting](./docs/SelfHosting.md) - Documents how to self host the backend for backups or your own AI planner and private feed.
- [Plan Files](./docs/PlanFileFormat.md) - Documents the `.liftlogplan` file format, and how to generate plans with an AI for import into the app.
- [Feed Process](./docs/FeedProcess.md) - Documents how the feed and sharing works, especially around e2e encryption.
- [Remote Backup](./docs/RemoteBackup.md) - Documents how to connect LiftLog to a remote backup server.
- [Plaintext Export](./docs/PlaintextExport.md) - Documents how to export your data as plaintext.
- [Workout Worker](./docs/WorkoutWorker.md) - Documents the WorkoutWorker, an event based bridge between native and JS which powers the Android persistent notifications.
- [Storage Migrations](./docs/Migrations.md) - Documents how on-device data is versioned and migrated, and what to do when changing a stored model.

## 💬 Support & Community

- [Discord](https://discord.gg/YHhKEnEnFa)
- [App Website](https://liftlog.online)

---

> **Note:** The .NET MAUI Blazor implementation of LiftLog lives in the `dotnet` branch.
