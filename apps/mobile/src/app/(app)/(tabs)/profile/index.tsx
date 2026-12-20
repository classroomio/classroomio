import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { CaretDownIcon } from 'phosphor-react-native/src/icons/CaretDown';
import { DownloadSimpleIcon } from 'phosphor-react-native/src/icons/DownloadSimple';
import { GearIcon } from 'phosphor-react-native/src/icons/Gear';
import { SignOutIcon } from 'phosphor-react-native/src/icons/SignOut';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccountQuery } from '@/feature/account/api/account';
import { PROFILE_COVER_HEIGHT, ProfileHero, ProfileMeta } from '@/feature/account/components/profile-hero';
import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { ASSISTANT_CONTENT_INSET } from '@/feature/assistant/constants/assistant';
import { useAssistantScrollOffset } from '@/feature/assistant/helpers/assistant-scroll-store';
import { IconTile } from '@/feature/common/components/icon-tile';
import { accountCatalog } from '@/feature/account/translations/catalog';
import { useAuth } from '@/feature/auth/components/auth-provider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle
} from '@/feature/common/components/alert-dialog';
import { Avatar } from '@/feature/common/components/avatar';
import { Icon } from '@/feature/common/components/icon';
import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { PullRefreshControl } from '@/feature/common/components/pull-refresh-control';
import { Text } from '@/feature/common/components/text';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { isLightColor } from '@/feature/common/helpers/color';
import { parseTimestamp } from '@/feature/common/helpers/time-ago';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useScrollThreshold } from '@/feature/course/helpers/use-scroll-threshold';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { ROLE_NAME_KEYS } from '@/feature/org/constants/roles';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { useOrgSwitcher } from '@/feature/org/helpers/use-org-switcher';
import { orgCatalog } from '@/feature/org/translations/catalog';
import { installedAppVersion } from '@/feature/settings/helpers/app-version';
import { showToast } from '@/feature/toast/helpers/toast-store';

const TAB_BAR_CLEARANCE = 72;

const MENU_ICON_SIZE = 36;

const NOTIFICATIONS_DESCRIPTION_KEYS = {
  student: 'notificationsDescriptionStudent',
  tutor: 'notificationsDescriptionTutor',
  admin: 'notificationsDescriptionAdmin'
} as const;

export default function ProfileScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const account = useAccountQuery();
  const { org, role } = useActiveOrg();
  const orgSwitcher = useOrgSwitcher();
  const student = role === 'student';
  const { signOut } = useAuth();
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const format = useFormatters();
  const t = useTranslations(accountCatalog);
  const tc = useTranslations(commonCatalog);
  const to = useTranslations(orgCatalog);
  const profile = account.data?.profile;
  const joinedTime = profile?.createdAt ? parseTimestamp(profile.createdAt) : Number.NaN;
  const joinedAt = Number.isFinite(joinedTime) ? new Date(joinedTime) : null;
  const roleLabel = org ? to((org.roleId && ROLE_NAME_KEYS[org.roleId]) || 'roleMember') : null;

  const appVersion = installedAppVersion();
  const refresh = () => account.refetch();

  const coverStatusBar = isLightColor(colors.onPrimary) ? 'light' : 'dark';
  const themeStatusBar = isDark ? 'light' : 'dark';

  const scroll = useScrollThreshold(PROFILE_COVER_HEIGHT);

  useAssistantScrollOffset(scroll.offset);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(scroll.past ? themeStatusBar : coverStatusBar, true);

      return () => setStatusBarStyle(themeStatusBar, true);
    }, [scroll.past, coverStatusBar, themeStatusBar])
  );

  const confirmSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      setSigningOut(false);
      showToast({ tone: 'danger', title: errorMessage(error) });
    }
  };

  return (
    // A plain wrapper keeps the native stack from insetting the scroll view below the status bar.
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Animated.ScrollView
        onScroll={scroll.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + ASSISTANT_CONTENT_INSET }
        ]}
        contentInsetAdjustmentBehavior="never"
        scrollIndicatorInsets={{ bottom: insets.bottom + TAB_BAR_CLEARANCE }}
        refreshControl={<PullRefreshControl onRefresh={refresh} tintColor={colors.onPrimary} />}
      >
        <ProfileHero
          name={profile ? profile.fullname || t('addYourName') : null}
          email={profile?.email ?? null}
          avatarUrl={profile?.avatarUrl}
          editLabel={t('editName')}
          settingsLabel={tc('settings')}
          onEdit={() => router.push('/profile/edit-name')}
          onOpenSettings={() => router.push('/profile/settings')}
          scrollY={scroll.offset}
          meta={
            org || joinedAt ? (
              <ProfileMeta>
                {org ? (
                  <Pressable
                    accessibilityRole={orgSwitcher.canSwitch ? 'button' : undefined}
                    accessibilityHint={orgSwitcher.canSwitch ? to('switchTitle') : undefined}
                    disabled={!orgSwitcher.canSwitch}
                    onPress={orgSwitcher.open}
                    style={styles.org}
                  >
                    <Avatar name={org.name} uri={org.avatarUrl} shape="square" size={20} />
                    <Text variant="captionStrong" tone="body" numberOfLines={1} style={styles.orgName}>
                      {roleLabel ? t('orgRole', { org: org.name, role: roleLabel }) : org.name}
                    </Text>
                    {orgSwitcher.canSwitch ? <Icon icon={CaretDownIcon} size={12} tone="muted" weight="bold" /> : null}
                  </Pressable>
                ) : null}
                {joinedAt ? (
                  <Text variant="caption" tone="muted">
                    {t('joinedOn', { date: format.monthYear(joinedAt) })}
                  </Text>
                ) : null}
              </ProfileMeta>
            ) : null
          }
        />

        <View style={styles.sections}>
          <ItemGroup>
            <Item onPress={() => router.push('/notifications/preferences')}>
              <ItemMedia>
                <IconTile icon={BellIcon} tone="primary" shape="circle" size={MENU_ICON_SIZE} />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{t('notifications')}</ItemTitle>
                <ItemDescription>{t(NOTIFICATIONS_DESCRIPTION_KEYS[role])}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <ItemChevron />
              </ItemActions>
            </Item>
            {student ? (
              <Item onPress={() => router.push('/profile/downloads')}>
                <ItemMedia>
                  <IconTile icon={DownloadSimpleIcon} tone="primary" shape="circle" size={MENU_ICON_SIZE} />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>{t('downloads')}</ItemTitle>
                  <ItemDescription>{t('downloadsDescription')}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ItemChevron />
                </ItemActions>
              </Item>
            ) : null}
            <Item onPress={() => router.push('/profile/settings')}>
              <ItemMedia>
                <IconTile icon={GearIcon} tone="primary" shape="circle" size={MENU_ICON_SIZE} />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{tc('settings')}</ItemTitle>
                <ItemDescription>{t('settingsDescription')}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <ItemChevron />
              </ItemActions>
            </Item>
          </ItemGroup>

          <ItemGroup>
            <Item onPress={() => setConfirmingSignOut(true)}>
              <ItemMedia>
                <IconTile icon={SignOutIcon} tone="danger" shape="circle" size={MENU_ICON_SIZE} />
              </ItemMedia>
              <ItemContent>
                <ItemTitle style={{ color: colors.danger }}>{tc('signOut')}</ItemTitle>
              </ItemContent>
            </Item>
          </ItemGroup>

          {appVersion ? (
            <Text variant="micro" tone="subtle" style={styles.version}>
              {t('appVersion', { version: appVersion })}
            </Text>
          ) : null}
        </View>

        <AlertDialog open={confirmingSignOut} onOpenChange={setConfirmingSignOut} busy={signingOut}>
          <AlertDialogContent>
            <AlertDialogTitle>{t('signOutTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('signOutDescription')}</AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel />
              <AlertDialogAction variant="destructive" loading={signingOut} onPress={confirmSignOut}>
                {tc('signOut')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Animated.ScrollView>
      <TabAssistant />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1 },
  sections: { paddingHorizontal: GUTTER, paddingTop: SPACING.xl, gap: SPACING.lg },
  org: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, flexShrink: 1 },
  orgName: { flexShrink: 1 },
  version: { textAlign: 'center' }
});
