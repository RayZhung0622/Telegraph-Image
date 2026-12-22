import { errorHandling, telemetryData } from "./utils/middleware.js";
import { authenticateUploadRequest } from "./utils/auth.js";
import { jsonResponse } from "./utils/http.js";
import { createDefaultMetadata, putMetadata } from "./utils/metadata.js";
import { allocateShortId, isShortUrlsEnabled, putShortLink } from "./utils/shortlink.js";
import { getUploadProvider } from "./storage/index.js";
import { DEFAULT_ALBUM, listAlbums } from "./utils/albums.js";

export async function onRequestPost(context) {
    const { request, env } = context;

    try {
        const authResponse = authenticateUploadRequest(request, env);
        if (authResponse) {
            return authResponse;
        }

        const provider = getUploadProvider(env);
        provider.validateConfig(env);

        const clonedRequest = request.clone();
        const formData = await clonedRequest.formData();

        await errorHandling(context);
        telemetryData(context);

        const uploadFile = formData.get('file');
        if (!uploadFile) {
            throw new Error('No file uploaded');
        }

        const fileName = uploadFile.name;
        const fileExtension = fileName.split('.').pop().toLowerCase();

        const albumId = formData.get('albumId') || DEFAULT_ALBUM;
        const album = env.img_url ? (await listAlbums(env)).find(item => item.id === albumId) : null;
        if (env.img_url && !album) {
            return jsonResponse({ error: '找不到相簿' }, { status: 400 });
        }

        const options = { fileName, fileExtension, ...(album?.channelId ? { chatId: album.channelId } : {}) };
        const uploaded = provider.uploadWithDetails
            ? await provider.uploadWithDetails(env, uploadFile, options)
            : { id: await provider.upload(env, uploadFile, options) };
        const longId = uploaded.id;
        let shortId = null;

        // 将文件信息保存到 KV 存储
        if (env.img_url) {
            if (isShortUrlsEnabled(env)) {
                shortId = await allocateShortId(env);
            }

            await putMetadata(env, longId, createDefaultMetadata(longId, {
                fileName,
                fileSize: uploadFile.size,
                provider: provider.key,
                albumIds: [albumId],
                ...(uploaded.source ? { source: uploaded.source } : {}),
                ...(shortId ? { shortId } : {}),
            }));

            if (shortId) {
                await putShortLink(env, shortId, longId);
            }
        }

        return jsonResponse([{ 'src': `/file/${shortId || longId}` }]);
    } catch (error) {
        console.error('Upload error:', error);
        return jsonResponse({ error: error.message }, { status: 500 });
    }
}
