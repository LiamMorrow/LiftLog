import { WeightedExerciseBlueprintJSON, ProgressiveOverloadJSON } from '../../initial';
import { fromBigNumberJSON } from '../../libs';
import { omit } from '../../../../utils/omit';

export function addProgressiveOverloadToExercise(ex: WeightedExerciseBlueprintJSON) {
  return {
    ...omit('weightIncreaseOnSuccess', ex),
    progressiveOverload: (fromBigNumberJSON(ex.weightIncreaseOnSuccess).isZero()
      ? { type: 'NoProgressiveOverload' }
      : {
          type: 'IncreaseAllEvenlyProgressiveOverload',
          amount: ex.weightIncreaseOnSuccess,
        }) satisfies ProgressiveOverloadJSON as ProgressiveOverloadJSON,
  };
}
