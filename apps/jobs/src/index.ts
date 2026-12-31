import './bootstrap';

import './workers/media';
import './workers/media-transcribe';
import './workers/media-hls';
import './workers/media-import';
import './workers/storage-cleanup';
import './workers/activity-package';
import './workers/youtube-captions';
import './workers/emails';
import './workers/notifications';
import './workers/webhooks';
import './workers/maintenance';
import './workers/agent-course-generation';
import './workers/audience';
import './workers/course-imports';

import { log } from './utils/logger';

log.info('all-workers-running', {
  workers: [
    'media',
    'media-transcribe',
    'media-hls',
    'media-import',
    'storage-cleanup',
    'activity-package',
    'youtube-captions',
    'emails',
    'notifications',
    'webhooks',
    'maintenance',
    'agent-course-generation',
    'audience',
    'course-imports'
  ]
});
