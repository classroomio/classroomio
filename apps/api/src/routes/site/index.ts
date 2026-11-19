import { Hono } from '@api/utils/hono';

import { siteFormsRouter } from './forms';
import { sitePagesRouter } from './pages';
import { sitePostsRouter } from './posts';
import { siteSettingsRouter } from './site';

export const siteRouter = new Hono()
  .route('/pages', sitePagesRouter)
  .route('/forms', siteFormsRouter)
  .route('/posts', sitePostsRouter)
  .route('/', siteSettingsRouter);
