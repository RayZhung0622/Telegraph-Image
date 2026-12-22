import { jsonResponse } from '../../utils/http.js';
import { addPhotosToAlbums } from '../../utils/albums.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, { status: 405 });
  try {
    const { photoIds, albumIds } = await request.json();
    return jsonResponse({ results: await addPhotosToAlbums(env, photoIds, albumIds) });
  } catch (error) { return jsonResponse({ error: error.message }, { status: 400 }); }
}
