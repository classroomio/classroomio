import { Hono } from '@api/utils/hono';
import { v1AcademiesRouter } from './academies';
import { v1DomainRouter } from './domain';
import { v1OrganizationCustomizationRouter } from './customization';
import { v1EmailNotificationsRouter } from './email-notifications';
import { v1EmailTemplatesRouter } from './email-templates';
import { v1LandingPageRouter } from './landing-page';
import { v1OrganizationOverviewRouter } from './overview';
import { v1OrganizationProfileRouter } from './organization';
import { v1TranscriptionRouter } from './transcription';

export const v1OrganizationRouter = new Hono()
  .route('/', v1OrganizationProfileRouter)
  .route('/overview', v1OrganizationOverviewRouter)
  .route('/academies', v1AcademiesRouter)
  .route('/domain', v1DomainRouter)
  .route('/customization', v1OrganizationCustomizationRouter)
  .route('/email-notifications', v1EmailNotificationsRouter)
  .route('/email-templates', v1EmailTemplatesRouter)
  .route('/landing-page', v1LandingPageRouter)
  .route('/transcription', v1TranscriptionRouter);
