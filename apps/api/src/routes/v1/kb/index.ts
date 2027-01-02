import { Hono } from '@api/utils/hono';
import { v1KbAskRouter } from './ask';
import { v1KbPagesRouter } from './pages';
import { v1KbSearchRouter } from './search';
import { v1KbSiteSettingsRouter } from './site-settings';
import { v1KbSourcesRouter } from './sources';
import { v1KbSpacesRouter } from './spaces';

export const v1KbRouter = new Hono()
  .route('/spaces', v1KbSpacesRouter)
  .route('/pages', v1KbPagesRouter)
  .route('/search', v1KbSearchRouter)
  .route('/ask', v1KbAskRouter)
  .route('/site-settings', v1KbSiteSettingsRouter)
  .route('/sources', v1KbSourcesRouter);
