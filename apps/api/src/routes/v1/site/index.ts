import { Hono } from '@api/utils/hono';
import { v1SiteBlocksRouter } from './blocks';
import { v1SiteChecksRouter } from './checks';
import { v1SiteChromeRouter } from './chrome';
import { v1SitePagesRouter } from './pages';
import { v1SiteThemeRouter } from './theme';

export const v1SiteRouter = new Hono()
  .route('/theme', v1SiteThemeRouter)
  .route('/chrome', v1SiteChromeRouter)
  .route('/checks', v1SiteChecksRouter)
  .route('/pages', v1SiteBlocksRouter)
  .route('/pages', v1SitePagesRouter);
