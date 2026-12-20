import { router, Stack } from 'expo-router';

import { useAccountQuery } from '@/feature/account/api/account';
import { ChangePasswordItem } from '@/feature/account/components/change-password-item';
import { useAccountWebUrl } from '@/feature/account/helpers/account-web-url';
import { BiometricLockSetting } from '@/feature/biometric/components/biometric-lock-setting';
import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle
} from '@/feature/common/components/item';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useOpenLink } from '@/feature/lesson/helpers/open-external';
import { OrgSwitchList } from '@/feature/org/components/org-switch-list';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { useOrgSwitcher } from '@/feature/org/helpers/use-org-switcher';
import { orgCatalog } from '@/feature/org/translations/catalog';
import { useServer } from '@/feature/server/components/server-provider';
import { LanguageSetting } from '@/feature/settings/components/language-setting';
import { ThemeSetting } from '@/feature/settings/components/theme-setting';
import { VideoQualitySetting } from '@/feature/settings/components/video-quality-setting';
import { settingsCatalog } from '@/feature/settings/translations/catalog';

export default function SettingsScreen() {
  const { colors } = useTheme();
  const account = useAccountQuery();
  const { serverUrl, isCustom } = useServer();
  const profile = account.data?.profile;
  const t = useTranslations(settingsCatalog);
  const to = useTranslations(orgCatalog);
  const { isStaff } = useActiveOrg();
  const orgSwitcher = useOrgSwitcher();
  const accountWebUrl = useAccountWebUrl();
  const { openExternal } = useOpenLink();
  const name = profile?.fullname || t('notSet');
  const hasAccountRows = Boolean(profile?.email || accountWebUrl || isCustom);

  return (
    <>
      <Stack.Screen options={{ headerLargeTitleEnabled: true }} />
      <ScreenScrollView>
        <ItemGroup>
          <Item onPress={() => router.push('/profile/edit-name')}>
            <ItemContent>
              <ItemTitle numberOfLines={1}>{t('name')}</ItemTitle>
              <ItemDescription numberOfLines={1}>{name}</ItemDescription>
            </ItemContent>
            <ItemActions>
              <ItemChevron />
            </ItemActions>
          </Item>
          <LanguageSetting />
          <BiometricLockSetting />
          <ThemeSetting />
          {isStaff ? null : <VideoQualitySetting />}
        </ItemGroup>

        {orgSwitcher.canSwitch ? (
          <ScreenSection>
            <ScreenSectionHeader title={to('switchTitle')} />
            <OrgSwitchList />
          </ScreenSection>
        ) : null}

        {hasAccountRows ? (
          <ItemGroup>
            {profile?.email ? <ChangePasswordItem email={profile.email} /> : null}
            {accountWebUrl ? (
              <Item onPress={() => openExternal(accountWebUrl)}>
                <ItemContent>
                  <ItemTitle numberOfLines={1} style={{ color: colors.danger }}>
                    {t('deleteAccount')}
                  </ItemTitle>
                  <ItemDescription>{t('deleteAccountDescription')}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ItemChevron />
                </ItemActions>
              </Item>
            ) : null}
            {isCustom ? (
              <Item>
                <ItemContent>
                  <ItemTitle numberOfLines={1}>{t('server')}</ItemTitle>
                  <ItemDescription numberOfLines={1}>{new URL(serverUrl).host}</ItemDescription>
                  <ItemDescription>{t('serverDescription')}</ItemDescription>
                </ItemContent>
              </Item>
            ) : null}
          </ItemGroup>
        ) : null}
      </ScreenScrollView>
    </>
  );
}
