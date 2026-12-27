import { Distance, DistanceUnit } from '@/models/blueprint-models';
import BigNumber from 'bignumber.js';
import { match } from 'ts-pattern';

export function getShortUnit(unit: DistanceUnit): string {
  return match(unit)
    .with('metre', () => 'm')
    .with('kilometre', () => 'km')
    .with('mile', () => 'mi')
    .with('yard', () => 'yd')
    .exhaustive();
}

const metresPerUnit: Record<DistanceUnit, string> = {
  metre: '1',
  kilometre: '1000',
  mile: '1609.344',
  yard: '0.9144',
};

export function toMetres(distance: Distance): BigNumber {
  return distance.value.multipliedBy(metresPerUnit[distance.unit]);
}
