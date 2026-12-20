import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { Text } from '@/feature/common/components/text';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { LearnerMessageForm } from '@/feature/staff/components/learner-message-form';
import { staffCatalog } from '@/feature/staff/translations/catalog';

export default function MessageLearnerScreen() {
  const { colors } = useTheme();
  const t = useTranslations(staffCatalog);
  const {
    courseId = '',
    profileId = '',
    name = '',
    courseTitle = ''
  } = useLocalSearchParams<{ courseId: string; profileId: string; name: string; courseTitle?: string }>();

  return (
    <KeyboardAwareScrollView
      bottomOffset={SPACING.xl}
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      <View style={styles.heading}>
        <Text variant="title" accessibilityRole="header">
          {t('sendMessage')}
        </Text>
        {courseTitle ? (
          <Text variant="caption" tone="muted">
            {t('messageLearnerNote', { name, course: courseTitle })}
          </Text>
        ) : null}
      </View>
      <LearnerMessageForm courseId={courseId} profileId={profileId} firstName={name} onSent={() => router.back()} />
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.xl, paddingBottom: SPACING.xxl, gap: SPACING.lg },
  heading: { gap: SPACING.xxs }
});
