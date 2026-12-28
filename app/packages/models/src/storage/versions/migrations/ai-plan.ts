import { AiPlanJSON as InitialAiPlanJSON } from '../initial';
import { programBlueprintMigrations } from './blueprint';
import { createMigrations } from './migrator';
import type * as Latest from '../latest/ai-plan';

export const aiPlanMigrations = createMigrations<InitialAiPlanJSON>({ pseudoMigrateUntil: 3 })
  .dependsOn({
    blueprint: programBlueprintMigrations,
  })
  .build<Latest.AiPlanJSON>();
