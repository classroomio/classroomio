import type { ParamMatcher } from '@sveltejs/kit';
import { isKbSitePathAvailable } from '@cio/utils/validation/kb';

export const match: ParamMatcher = (param) => isKbSitePathAvailable(param);
