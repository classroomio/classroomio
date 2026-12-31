export const MEDIA_WRITE_RULE = 'any key with the media:write or public_api:* scope may call it';
export const MEDIA_TEAM_RULE = `${MEDIA_WRITE_RULE}, and the key creator must be an org admin or tutor`;
export const MEDIA_ADMIN_RULE = `${MEDIA_WRITE_RULE}, and the key creator must be an org admin`;
