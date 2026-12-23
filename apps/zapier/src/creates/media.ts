import { defineCreate, defineInputFields } from 'zapier-platform-core';

import { readString } from '../lib/records';
import { importVideosFromLinks, videoUrlHelpText } from '../lib/video-import';
import { uploadVideoFromFile, videoFileHelpText } from '../lib/video-upload';

export const uploadVideo = defineCreate({
  key: 'upload_video',
  noun: 'Video',
  display: {
    label: 'Upload Video to Media Library',
    description: 'Uploads a video to your media library and processes it for streaming.'
  },
  operation: {
    inputFields: defineInputFields([
      {
        key: 'videoUrl',
        label: 'Video URL',
        required: false,
        helpText: `${videoUrlHelpText} Fill in Video URL or Video, not both.`
      },
      { key: 'videoFile', label: 'Video', type: 'file', required: false, helpText: videoFileHelpText },
      {
        key: 'fileName',
        label: 'Video Title',
        required: false,
        helpText: "Shown in your media library. Leave empty to use the file's name."
      }
    ]),
    perform: async (z, bundle) => {
      const videoUrl = readString(bundle.inputData.videoUrl);
      const videoFile = readString(bundle.inputData.videoFile);
      const title = readString(bundle.inputData.fileName);

      if (videoUrl && videoFile) {
        throw new z.errors.Error('Fill in Video URL or Video, not both.', 'AmbiguousVideoSource', 400);
      }

      if (videoUrl) {
        const imported = await importVideosFromLinks(z, videoUrl, title);
        const assetIds = imported.assetIds;

        return { ...imported, assetIds, mimeType: null, byteSize: null };
      }

      if (!videoFile) {
        throw new z.errors.Error('Fill in Video URL or Video.', 'MissingVideo', 400);
      }

      const uploaded = await uploadVideoFromFile(z, videoFile, title);
      const assetIds = [uploaded.assetId];

      return { ...uploaded, assetIds };
    },
    sample: {
      assetId: '000000a1-0000-4000-8000-0000000000a1',
      assetIds: ['000000a1-0000-4000-8000-0000000000a1'],
      status: 'processing',
      hlsStatus: 'pending',
      fileName: 'Kickoff call.mp4',
      mimeType: 'video/mp4',
      byteSize: 52428800
    }
  }
});
