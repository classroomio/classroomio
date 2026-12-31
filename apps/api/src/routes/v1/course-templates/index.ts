import { Hono } from '@api/utils/hono';
import { v1CourseTemplateRouter, v1CourseTemplateSharingRouter } from './template';

export const v1CourseTemplatesRouter = new Hono()
  .route('/', v1CourseTemplateRouter)
  .route('/', v1CourseTemplateSharingRouter);
