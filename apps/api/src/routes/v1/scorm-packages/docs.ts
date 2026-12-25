export const SCORM_READ_RULE = 'the key creator must be an org admin or tutor';
export const SCORM_WRITE_RULE = `${SCORM_READ_RULE}, and the plan must include SCORM`;

const forbidden = (scope: string, actorRule: string) => ({
  description: `Missing the ${scope} scope, or ${actorRule}`
});

export const scormForbiddenResponses = {
  read: forbidden('course:read', 'the key creator is not an org admin or tutor'),
  write: forbidden(
    'course:write',
    'the key creator is not an org admin or tutor, or the plan has no SCORM (UPGRADE_REQUIRED)'
  ),
  admin: forbidden('course:write', 'the key creator is not an org admin, or the plan has no SCORM (UPGRADE_REQUIRED)')
};
