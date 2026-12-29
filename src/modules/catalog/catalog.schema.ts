export const createContentSchema = {
  tags: ['Admin Catalog'],
  summary: 'Create a new movie, series, or live stream entry',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['title', 'type', 'plan', 'rail', 'poster', 'tag'],
    additionalProperties: false,
    properties: {
      title: { type: 'string', minLength: 2, maxLength: 120 },
      type: { type: 'string', enum: ['movie', 'series', 'live'] },
      plan: { type: 'string', enum: ['FREE', 'VIP', 'PREMIUM'] },
      rail: { type: 'string', enum: ['billboard', 'top-picks', 'new-on-pgastream'] },
      poster: { type: 'string', minLength: 1, maxLength: 500 },
      tag: { type: 'string', minLength: 1, maxLength: 40 },
      top10: { type: 'boolean', default: false },
    },
  },
};

export const posterUploadUrlSchema = {
  tags: ['Admin Catalog'],
  summary: 'Get a presigned PUT URL for uploading a poster thumbnail',
  security: [{ bearerAuth: [] }],
  body: {
    type: 'object',
    required: ['fileName', 'fileSize', 'contentType'],
    additionalProperties: false,
    properties: {
      fileName: { type: 'string', minLength: 1, maxLength: 255 },
      fileSize: { type: 'integer', minimum: 1, maximum: 5 * 1024 * 1024 },
      contentType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp'] },
    },
  },
};

export const idParamSchema = {
  type: 'object',
  required: ['id'],
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 120 },
  },
};

export const initUploadSchema = {
  tags: ['Admin Catalog'],
  summary: 'Initialize S3 multipart upload for a movie',
  security: [{ bearerAuth: [] }],
  params: idParamSchema,
  body: {
    type: 'object',
    required: ['fileName', 'fileSize'],
    additionalProperties: false,
    properties: {
      fileName: { type: 'string', minLength: 1, maxLength: 255 },
      fileSize: { type: 'integer', minimum: 1 },
      contentType: { type: 'string', minLength: 1, maxLength: 100, default: 'video/mp4' },
    },
  },
};

export const partUrlSchema = {
  tags: ['Admin Catalog'],
  summary: 'Get a presigned URL for one multipart chunk',
  security: [{ bearerAuth: [] }],
  params: idParamSchema,
  body: {
    type: 'object',
    required: ['partNumber'],
    additionalProperties: false,
    properties: {
      partNumber: { type: 'integer', minimum: 1, maximum: 10000 },
    },
  },
};

export const toggleLiveSchema = {
  tags: ['Admin Catalog'],
  summary: 'Start or stop a live stream slot',
  security: [{ bearerAuth: [] }],
  params: idParamSchema,
  body: {
    type: 'object',
    required: ['isLive'],
    additionalProperties: false,
    properties: {
      isLive: { type: 'boolean' },
    },
  },
};

export const adminCatalogIdActionSchema = (summary: string) => ({
  tags: ['Admin Catalog'],
  summary,
  security: [{ bearerAuth: [] }],
  params: idParamSchema,
});

export const adminListCatalogSchema = {
  tags: ['Admin Catalog'],
  summary: 'List all catalog items for Studio inventory',
  security: [{ bearerAuth: [] }],
};

export const publicListCatalogSchema = {
  tags: ['Catalog'],
  summary: 'List playable movies and live broadcasts',
};

export const publicSearchCatalogSchema = {
  tags: ['Catalog'],
  summary: 'Search playable movies and live broadcasts',
  querystring: {
    type: 'object',
    properties: {
      q: { type: 'string', maxLength: 120, default: '' },
    },
  },
};

export const playbackSchema = {
  tags: ['Catalog'],
  summary: 'Get or refresh a short-lived signed HLS playback URL',
  security: [{ bearerAuth: [] }],
  params: idParamSchema,
};

export const internalIngestReadySchema = {
  tags: ['Internal Ingest'],
  summary: 'Internal webhook marking a STARTING live session LIVE after joint .m3u8 + .ts check',
  body: {
    type: 'object',
    required: ['contentId', 'liveSession'],
    additionalProperties: false,
    properties: {
      contentId: { type: 'string', minLength: 1, maxLength: 120 },
      liveSession: { type: 'integer', minimum: 1 },
    },
  },
};

export const internalIngestAuthSchema = {
  tags: ['Internal Ingest'],
  summary: 'MediaMTX HTTP auth webhook verifying RTMP streamKey publish/read access',
  body: {
    type: 'object',
    required: ['action', 'path'],
    additionalProperties: true,
    properties: {
      action: { type: 'string' },
      path: { type: 'string' },
      ip: { type: 'string' },
      protocol: { type: 'string' },
    },
  },
};
