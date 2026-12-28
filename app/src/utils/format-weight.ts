import { localeDisplayFormatBigNumber } from '@/utils/locale-bignumber';
import { shortFormatWeightUnit, Weight } from '@liftlog/models/weight';

export function formatWeight(weight: Weight, decimalPlaces?: number): string {
  return localeDisplayFormatBigNumber(weight.value, decimalPlaces) + shortFormatWeightUnit(weight.unit);
}
