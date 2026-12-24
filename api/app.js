'use strict';
const { createHandler } = require('../lib/server');
const KEY = 'glass-workshop/v1/store.json';
let sdk;
const blob = () => sdk || (sdk = import('@vercel/blob'));
const storage = {
  async read() {
    const { get } = await blob();
    const result = await get(KEY, { access: 'private', useCache: false, token: process.env.BLOB_READ_WRITE_TOKEN });
    if (!result) return { data: null, etag: null };
    if (result.statusCode !== 200) throw new Error('Cannot read storage');
    return { data: await new Response(result.stream).json(), etag: result.blob.etag };
  },
  async write(data, etag) {
    const { put, BlobPreconditionFailedError } = await blob();
    try {
      await put(KEY, JSON.stringify(data), { access: 'private', token: process.env.BLOB_READ_WRITE_TOKEN, addRandomSuffix: false, allowOverwrite: !!etag, ...(etag ? { ifMatch: etag } : {}), contentType: 'application/json' });
    } catch (error) {
      const createdByAnotherRequest = !etag && (await storage.read().catch(() => null))?.etag;
      if (error instanceof BlobPreconditionFailedError || createdByAnotherRequest) throw Object.assign(new Error('Concurrent save'), { code: 'CONFLICT' });
      throw error;
    }
  }
};
const { OAuth2Client } = require('google-auth-library');
const google = new OAuth2Client();
module.exports = createHandler({ storage, verifyGoogle: async credential => {
  const ticket = await google.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
  return ticket.getPayload();
} });
