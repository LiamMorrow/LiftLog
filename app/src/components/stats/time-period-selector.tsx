import SelectPicker, { SelectPickerOption } from '@/components/foundation/select-picker';
import { isLocalDateRangeEqual, lastDays, LocalDateRange } from '@liftlog/models/time-models';
import { LocalDate } from '@js-joda/core';
import { useTranslate } from '@tolgee/react';
import { useState } from 'react';
import { DateRangePicker } from '@/components/foundation/date-range-picker';

type TimePeriodSelectorProps = {
  timePeriod: LocalDateRange | 'all-time';
  setTimePeriod: (value: LocalDateRange | 'all-time') => void;
};

export function TimePeriodSelector({ timePeriod, setTimePeriod }: TimePeriodSelectorProps) {
  const today = LocalDate.now();
  const [timeRangeSelectorOpen, setTimeRangeSelectorOpen] = useState(false);
  const { t } = useTranslate();
  const timeOptions: SelectPickerOption<LocalDateRange | 'all-time' | 'custom'>[] = [
    {
      label: t('time_period_select.num_days.label', { count: '7' }),
      value: lastDays(7, today),
    },
    {
      label: t('time_period_select.num_days.label', { count: '14' }),
      value: lastDays(14, today),
    },
    {
      label: t('time_period_select.num_days.label', { count: '30' }),
      value: lastDays(30, today),
    },
    {
      label: t('time_period_select.num_days.label', { count: '90' }),
      value: lastDays(90, today),
    },
    {
      label: t('time_period_select.num_days.label', { count: '180' }),
      value: lastDays(180, today),
    },
    {
      label: t('time_period_select.num_days.label', { count: '365' }),
      value: lastDays(365, today),
    },
    {
      label: t('time_period_select.all_time.label'),
      value: 'all-time',
    },
    {
      label: t('time_period_select.custom.label'),
      value: 'custom',
    },
  ];
  const nonCustomValues: SelectPickerOption<LocalDateRange>[] = timeOptions.filter(
    (x): x is SelectPickerOption<LocalDateRange> => x.value !== 'custom' && x.value !== 'all-time',
  );

  const activeCustomRange =
    timePeriod !== 'all-time' && !nonCustomValues.some((x) => isLocalDateRangeEqual(x.value, timePeriod))
      ? timePeriod
      : undefined;
  const options: SelectPickerOption<LocalDateRange | 'all-time' | 'custom'>[] = activeCustomRange
    ? [
        ...timeOptions,
        {
          label: `${activeCustomRange.from.toString()} - ${activeCustomRange.to.toString()}`,
          value: activeCustomRange,
        },
      ]
    : timeOptions;

  return (
    <>
      <SelectPicker
        testID="stats-time-selector"
        value={timePeriod}
        options={options}
        onChange={(value) => {
          if (value === 'custom') {
            setTimeRangeSelectorOpen(true);
          } else {
            setTimePeriod(value);
          }
        }}
      />
      {timePeriod !== 'all-time' && (
        <DateRangePicker
          visible={timeRangeSelectorOpen}
          value={timePeriod}
          onDismiss={() => setTimeRangeSelectorOpen(false)}
          onConfirm={(range) => {
            setTimeRangeSelectorOpen(false);
            setTimePeriod(range);
          }}
        />
      )}
    </>
  );
}
