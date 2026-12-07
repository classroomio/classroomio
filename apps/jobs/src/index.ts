import './bootstrap';

import './workers/media';
import './workers/media-transcribe';
import './workers/media-hls';
import './workers/activity-package';
import './workers/youtube-captions';
import './workers/emails';
import './workers/notifications';
import './workers/webhooks';
import './workers/maintenance';
import './workers/agent-course-generation';
import './workers/onboarding-starter';
import './workers/course-build';
import './workers/audience';

import { log } from './utils/logger';

log.info('all-workers-running', {
  workers: [
    'media',
    'media-transcribe',
    'media-hls',
    'activity-package',
    'youtube-captions',
    'emails',
    'notifications',
    'webhooks',
    'maintenance',
    'agent-course-generation',
    'onboarding-starter',
    'course-build',
    'audience'
  ]
});
