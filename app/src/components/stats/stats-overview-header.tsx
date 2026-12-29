import { SectionHeader } from '@/components/foundation/section-header';
import { TimePeriodSelector } from '@/components/stats/time-period-selector';
import { flushTextButton } from '@/components/foundation/native-button/flush-text-button';
import { useAppSelector } from '@/store';
import { setOverallViewTime } from '@/store/stats';
import { View } from 'react-native';
import { useDispatch } from 'react-redux';

export function StatsOverviewHeader({ title }: { title: string }) {
  const dispatch = useDispatch();
  const timePeriod = useAppSelector((x) => x.stats.overallViewTime);
  return (
    <SectionHeader
      title={title}
      trailing={
        <View style={flushTextButton()}>
          <TimePeriodSelector timePeriod={timePeriod} setTimePeriod={(value) => dispatch(setOverallViewTime(value))} />
        </View>
      }
    />
  );
}
