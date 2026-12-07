// Shared client-side handling for every image upload (citizen evidence, worker proof, avatars).
// Validates the file and downsizes large camera photos so they stay well under the server's
// 5MB limit and upload quickly on mobile data.

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ACCEPT_ATTR = ACCEPTED_IMAGE_TYPES.join(',');
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const MAX_DIMENSION = 1920; // px, longest side
const COMPRESS_ABOVE_BYTES = 1.5 * 1024 * 1024;
const JPEG_QUALITY = 0.85;

const loadImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });

const canvasToBlob = (canvas, type, quality) =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Validates and (when useful) compresses an image File.
 * @returns {Promise<{ file: File } | { error: string }>}
 */
export async function prepareImageForUpload(file) {
  if (!file) return { error: 'No file selected.' };

  const type = (file.type || '').toLowerCase();
  if (/hei[cf]/.test(type) || /\.hei[cf]$/i.test(file.name)) {
    return { error: 'HEIC photos are not supported. Please choose a JPG, PNG or WEBP image (or set your camera to "Most Compatible").' };
  }
  if (!ACCEPTED_IMAGE_TYPES.includes(type)) {
    return { error: 'Please choose a JPG, PNG or WEBP image.' };
  }

  let img;
  try {
    img = await loadImage(file);
  } catch {
    return { error: 'This image could not be read. It may be corrupted — please try another photo.' };
  }

  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const needsResize = longest > MAX_DIMENSION;
  const needsCompress = file.size > COMPRESS_ABOVE_BYTES;

  if (!needsResize && !needsCompress) return { file };

  try {
    const scale = needsResize ? MAX_DIMENSION / longest : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    // White backdrop so transparent PNGs don't turn black when saved as JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY);
    if (blob && blob.size < file.size) {
      const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
      return { file: new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() }) };
    }
  } catch {
    /* fall through to the size check on the original */
  }

  if (file.size > MAX_UPLOAD_BYTES) return { error: 'Image is too large (max 5MB). Please choose a smaller photo.' };
  return { file };
}

/** Swaps a broken <img> for an inline placeholder instead of the browser's broken-image icon. */
export const PLACEHOLDER_IMAGE =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260" viewBox="0 0 400 260">' +
      '<rect width="400" height="260" fill="#e6eef9"/>' +
      '<g fill="none" stroke="#7a8fb3" stroke-width="6" stroke-linejoin="round">' +
      '<rect x="150" y="90" width="100" height="76" rx="8"/><circle cx="200" cy="128" r="18"/></g>' +
      '<text x="200" y="200" text-anchor="middle" font-family="Inter,Arial" font-size="15" font-weight="700" fill="#5b6f94">Photo unavailable</text>' +
      '</svg>'
  );

export const handleImageError = (e) => {
  if (e.currentTarget.src !== PLACEHOLDER_IMAGE) e.currentTarget.src = PLACEHOLDER_IMAGE;
};
