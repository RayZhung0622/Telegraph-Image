import { getMetadata } from '../../../utils/metadata.js';
import { getTelegramFilePath } from '../../../utils/telegram.js';
import { jsonResponse } from '../../../utils/http.js';

export async function onRequest({ request, env, params }) {
  if (request.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, { status: 405 });
  if (!env.img_url) return jsonResponse({ error: 'KV unavailable' }, { status: 503 });
  const metadata = await getMetadata(env, params.id);
  const fileId = metadata?.source?.thumbnailFileId;
  if (!fileId || !env.TG_Bot_Token) return jsonResponse({ error: 'Thumbnail unavailable' }, { status: 404 });
  const path = await getTelegramFilePath(env, fileId);
  if (!path) return jsonResponse({ error: 'Thumbnail unavailable' }, { status: 502 });
  const response = await fetch(`https://api.telegram.org/file/bot${env.TG_Bot_Token}/${path}`);
  if (!response.ok) return jsonResponse({ error: 'Thumbnail unavailable' }, { status: 502 });
  return new Response(response.body, {
    headers: { 'Content-Type': response.headers.get('Content-Type') || 'image/jpeg', 'Cache-Control': 'private, no-store' },
  });
}
