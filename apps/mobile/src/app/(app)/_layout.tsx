import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Spinner } from '@/feature/common/components/spinner';
import { StackBackButton } from '@/feature/common/components/stack-back-button';
import { tabStackScreenOptions } from '@/feature/common/helpers/stack-screen-options';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { notificationsCatalog } from '@/feature/notifications/translations/catalog';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';

export default function SignedInLayout() {
  const { colors } = useTheme();
  const notifications = useTranslations(notificationsCatalog);
  const { org, isLoading } = useActiveOrg();

  if (isLoading) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <Spinner size="large" />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={!org}>
        <Stack.Screen name="select-org" />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(org)}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="course" />
        <Stack.Screen name="certificates" />
        <Stack.Screen
          name="notifications/index"
          options={{
            presentation: 'transparentModal',
            animation: 'none',
            contentStyle: { backgroundColor: 'transparent' }
          }}
        />
        <Stack.Screen
          name="notifications/preferences"
          options={({ navigation, route }) => ({
            ...tabStackScreenOptions(colors),
            headerShown: true,
            headerLargeTitleEnabled: false,
            title: notifications('settingsTitle'),
            headerLeft: navigation.getState()?.routes[0]?.key === route.key ? () => <StackBackButton /> : undefined
          })}
        />
        <Stack.Screen name="check-in" />
        <Stack.Screen
          name="message-learner"
          options={{
            presentation: 'formSheet',
            sheetAllowedDetents: [0.6, 0.95],
            sheetGrabberVisible: true,
            sheetCornerRadius: 18
          }}
        />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' }
});
