import { iconSizes, spacing, useAppTheme } from '@/hooks/useAppTheme';
import { PageAction, PageActionsProps } from './page-actions-props';
import {
  Box,
  Button,
  ExtendedFloatingActionButton,
  HorizontalFloatingToolbar,
  Icon,
  Row,
  Shape,
  Text,
  TextButton,
} from '@expo/ui/jetpack-compose';
import { size } from '@expo/ui/jetpack-compose/modifiers';
import { PageActionsAccessory } from './page-actions-accessory';
import { View } from 'react-native';
import { FloatingHost } from '@/components/foundation/floating-host';

const contentPadding = { start: 24, top: 16, end: 24, bottom: 16 };

export function PageActions({
  primary,
  secondary = [],
  primaryKind = 'surface',
  primaryExpanded = true,
  accessory,
}: PageActionsProps) {
  const { colors } = useAppTheme();
  const label = (action: PageAction, iconSize: number) => (
    <Row horizontalArrangement={{ spacedBy: spacing[2] }} verticalAlignment="center">
      <Box modifiers={[size(iconSize, iconSize)]}>
        <Icon source={action.icon} size={iconSize} />
      </Box>
      <Text>{action.label}</Text>
    </Row>
  );

  // A toolbar holding nothing but a FAB is an icon with no way to read its meaning, so a
  // lone surface action gets an extended FAB, which keeps its label alongside the icon.
  // A FAB shows its label as a Compose Text, which never reaches the accessibility tree, and the
  // extended one drops the label entirely once collapsed. Either way the icon is the only thing
  // left to name the button, so it carries the description.
  const primaryIcon = (
    <Box modifiers={[size(24, 24)]}>
      <Icon source={primary.icon} size={iconSizes.large} contentDescription={primary.label} />
    </Box>
  );

  const surfaceActions = secondary.length ? (
    <HorizontalFloatingToolbar variant="standard" colors={{ toolbarContainerColor: colors.surfaceContainerHighest }}>
      <HorizontalFloatingToolbar.FloatingActionButton onPress={() => (primary.disabled ? 0 : primary.onPress())}>
        {primaryIcon}
      </HorizontalFloatingToolbar.FloatingActionButton>
      {secondary.map((action) => (
        <TextButton key={action.label} onClick={action.onPress} enabled={!action.disabled}>
          {label(action, 20)}
        </TextButton>
      ))}
    </HorizontalFloatingToolbar>
  ) : (
    <ExtendedFloatingActionButton onClick={() => (primary.disabled ? 0 : primary.onPress())} expanded={primaryExpanded}>
      <ExtendedFloatingActionButton.Icon>{primaryIcon}</ExtendedFloatingActionButton.Icon>
      <ExtendedFloatingActionButton.Text>
        <Text>{primary.label}</Text>
      </ExtendedFloatingActionButton.Text>
    </ExtendedFloatingActionButton>
  );

  return (
    <View
      style={{
        alignItems: 'flex-end',
        gap: spacing[2],
        paddingHorizontal: spacing.pageHorizontalMargin,
        paddingBottom: spacing[4],
      }}
    >
      <FloatingHost matchContents>
        {primaryKind === 'surface' ? (
          surfaceActions
        ) : (
          <Row horizontalArrangement={{ spacedBy: spacing[2] }} verticalAlignment="center">
            {secondary.map((action) => (
              <TextButton key={action.label} enabled={!action.disabled} onClick={action.onPress}>
                {label(action, 18)}
              </TextButton>
            ))}
            <Button
              onClick={primary.onPress}
              enabled={!primary.disabled}
              shape={Shape.Pill({})}
              contentPadding={contentPadding}
            >
              {label(primary, 18)}
            </Button>
          </Row>
        )}
      </FloatingHost>
      <PageActionsAccessory>{accessory}</PageActionsAccessory>
    </View>
  );
}
