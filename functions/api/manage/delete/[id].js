import { jsonResponse } from '../../../utils/http.js';
import { moveToTrash } from '../../../utils/albums.js';

export async function onRequest({ env, params }) {
  const metadata = await moveToTrash(env, params.id);
  return metadata ? jsonResponse({ success: true, metadata }) : jsonResponse({ error: '找不到照片' }, { status: 404 });
}
