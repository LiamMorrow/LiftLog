# LiftLog Plan Builder

A Claude skill that builds [LiftLog](https://liftlog.online) workout plans. Describe the training you want - "a 4-day upper/lower split for an intermediate lifter, dumbbells only" - and the skill writes a `.liftlogplan` file you can import into the app.

In order to import cleanly, the plan is validated against LiftLog's own schema before you get it.

## Install

### Claude Code

```
/plugin marketplace add LiamMorrow/LiftLog
/plugin install liftlog-plan-builder@liftlog
```

### Claude chat (claude.ai)

Download [`create-liftlog-plan.zip`](https://github.com/LiamMorrow/LiftLog/releases/download/plan-builder-skill/create-liftlog-plan.zip), then go to **Customize → Skills → + → Upload a skill** and pick the zip.

In order to match the newest released format rather than `main`, the zip is rebuilt whenever the skill is released. See [scripts/README.md](../../scripts/README.md#releasing-the-plan-builder-skill).

## Use

Just ask:

> Build me a 5x5 strength program for three days a week.

> Convert this spreadsheet into a LiftLog plan.

> Take my push-pull-legs plan and swap the barbell work for dumbbells.

When the plan is ready, get the file onto your phone (AirDrop, email, or Files) and tap the file - LiftLog opens the plan. Or open LiftLog and go to **Plans → Import**.

## Editing a plan you already have

You don't have to describe your current plan - send it. In LiftLog, open **Plans**, tap the `⋮` next to the plan and choose **Export to file**; the share sheet lets you save the file to Files/Drive or mail it to yourself. Hand that `.liftlogplan` to Claude along with what you want changed, and you get the same plan back with the change made.

Importing the result adds a _new_ plan rather than overwriting the original, so delete the original once the replacement is in. Your workout history is stored separately and isn't affected.

## What's in here

| Path                                                         |                                                                |
| ------------------------------------------------------------ | -------------------------------------------------------------- |
| `skills/create-liftlog-plan/SKILL.md`                        | The skill itself.                                              |
| `skills/create-liftlog-plan/reference/format.md`             | Field-by-field guide to the format.                            |
| `skills/create-liftlog-plan/reference/ProgramBlueprint.json` | The JSON Schema. Generated - see below.                        |
| `skills/create-liftlog-plan/scripts/validate-plan.mjs`       | Validator. No dependencies, no network. Generated - see below. |
| `skills/create-liftlog-plan/examples/`                       | A weighted plan and a cardio plan.                             |

`ProgramBlueprint.json` and `validate-plan.mjs` are **generated** from the app's TypeScript models by `cd app && npm run json-schema`. Don't edit them by hand; change `app/packages/models/src/storage/versions/latest/blueprint.ts` and regenerate.

For the format itself, see [docs/PlanFileFormat.md](../../docs/PlanFileFormat.md).
