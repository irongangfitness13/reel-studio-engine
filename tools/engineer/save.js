// Save a clip to the device. Where the browser can share files (iOS), the share sheet offers Save Video to Photos;
// anywhere else a plain download. Nothing here leaves the phone. navigator and document are touched only inside
// the functions, so this imports under Node.

// Hands a file to the browser as a download (an anchor with `download`). Used by saveVideo and by the Mac's
// "Download landmarks".
export function download(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Returns 'shared' or 'downloaded'. A share the coach cancels rethrows its AbortError (the caller shows nothing);
// any other failure rethrows too, with its own message.
export async function saveVideo(blob, fileName) {
  const file = new File([blob], fileName, { type: blob.type || 'video/mp4' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return 'shared';
  }
  download(blob, fileName);
  return 'downloaded';
}
