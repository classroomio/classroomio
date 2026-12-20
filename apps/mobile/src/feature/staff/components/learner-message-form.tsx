import { PaperPlaneTiltIcon } from 'phosphor-react-native/src/icons/PaperPlaneTilt';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LEARNER_MESSAGE_MAX_LENGTH } from '@cio/utils/constants/learner-message';

import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import { Field, FieldError } from '@/feature/common/components/field';
import { InputGroup, InputGroupInput } from '@/feature/common/components/input';
import { SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { errorHaptic, successHaptic } from '@/feature/common/helpers/haptics';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useMessageLearnerMutation } from '@/feature/staff/api/teaching-insights';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import { showToast } from '@/feature/toast/helpers/toast-store';

type LearnerMessageFormProps = {
  courseId: string;
  profileId: string;
  firstName: string;
  onSent: () => void;
};

/** Writes and sends one learner a personal message about a course, delivered as an in-app notification and a push. */
export function LearnerMessageForm({ courseId, profileId, firstName, onSent }: LearnerMessageFormProps) {
  const t = useTranslations(staffCatalog);
  const common = useTranslations(commonCatalog);
  const send = useMessageLearnerMutation();
  const [message, setMessage] = useState('');
  const trimmed = message.trim();
  const canSend = trimmed.length > 0 && !send.isPending;
  const placeholder = t('messageTo', { name: firstName });

  const submit = () => {
    if (!canSend) return;

    send.mutate(
      { courseId, profileId, message: trimmed },
      {
        onSuccess: () => {
          successHaptic();
          showToast({ tone: 'success', title: t('messageSent') });
          onSent();
        },
        onError: () => errorHaptic()
      }
    );
  };

  return (
    <View style={styles.form}>
      <Field invalid={send.isError}>
        <InputGroup style={styles.messageGroup}>
          <InputGroupInput
            value={message}
            onChangeText={(value) => {
              setMessage(value);
              send.reset();
            }}
            multiline
            autoFocus
            textAlignVertical="top"
            maxLength={LEARNER_MESSAGE_MAX_LENGTH}
            placeholder={placeholder}
            accessibilityLabel={placeholder}
            style={styles.messageInput}
          />
        </InputGroup>
        {send.isError ? <FieldError>{errorMessage(send.error)}</FieldError> : null}
      </Field>
      <Button size="lg" disabled={!canSend} onPress={submit}>
        {send.isPending ? <ButtonSpinner /> : <ButtonIcon icon={PaperPlaneTiltIcon} />}
        <ButtonText>{common('send')}</ButtonText>
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.lg },
  messageGroup: { alignItems: 'stretch', minHeight: 140 },
  messageInput: { minHeight: 140 }
});
