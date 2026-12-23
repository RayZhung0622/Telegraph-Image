import {
    createTelegramFormData,
    getFileId,
    getTelegramFilePath,
    getUploadTarget,
    sendToTelegram,
    validateTelegramConfig,
} from '../utils/telegram.js';

export const telegramProvider = {
    key: 'telegram',

    validateConfig(env) {
        validateTelegramConfig(env);
    },

    async upload(env, file, options) {
        return (await this.uploadWithDetails(env, file, options)).id;
    },

    async uploadWithDetails(env, file, { fileExtension, chatId = env.TG_Chat_ID }) {
        const { endpoint, field } = getUploadTarget(file);
        const formData = createTelegramFormData(chatId, field, file);

        const result = await sendToTelegram(formData, endpoint, env);
        if (!result.success) {
            throw new Error(result.error);
        }

        const fileId = getFileId(result.data);
        if (!fileId) {
            throw new Error('Failed to get file ID');
        }
        const thumbnailFileId = selectPhotoThumbnail(result.data.result?.photo);

        return {
            id: `${fileId}.${fileExtension}`,
            source: {
                provider: 'telegram',
                chatId: String(chatId),
                ...(thumbnailFileId ? { thumbnailFileId } : {}),
                ...(Number.isInteger(result.data.result?.message_id)
                    ? { messageId: result.data.result.message_id } : {}),
            },
        };
    },

    async fetchFile(env, request, url, fileId) {
        const fileUrl = await resolveFileUrl(env, url, fileId);
        return fetch(fileUrl, {
            method: request.method,
            headers: request.headers,
            body: request.body,
        });
    },
};

// Prefer a small preview suitable for a three-column phone grid.
export function selectPhotoThumbnail(sizes) {
    if (!Array.isArray(sizes) || !sizes.length) return null;
    const candidates = sizes.filter(s => s?.file_id && s.width > 0 && s.height > 0);
    const edge = s => Math.max(s.width, s.height);
    const adequate = candidates.filter(s => edge(s) >= 320).sort((a, b) => edge(a) - edge(b));
    const smaller = candidates.filter(s => edge(s) < 320).sort((a, b) => edge(b) - edge(a));
    return (adequate[0] || smaller[0])?.file_id || null;
}

async function resolveFileUrl(env, url, fileId) {
    // Same threshold as the old `url.pathname.length > 39` check ('/file/' + id):
    // ids longer than 33 characters were uploaded via the Telegram Bot API.
    if (fileId.length > 33) {
        const filePath = await getTelegramFilePath(env, fileId.split('.')[0]);
        return `https://api.telegram.org/file/bot${env.TG_Bot_Token}/${filePath}`;
    }

    return 'https://telegra.ph//file/' + fileId + url.search;
}
