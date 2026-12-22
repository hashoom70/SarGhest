// A picture attached to a commitment, shrunk on the phone and kept inside the data as a small JPEG,
// so it is in backups and nothing leaves the device.

const MAX_CHARS = 400_000; // store.js accepts up to 450 000

function load(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = url;
  });
}

/** `file` as a JPEG data URL no longer than MAX_CHARS; rejects when it is not a picture. */
export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    if (!long) throw new Error('image');
    for (const max of [1000, 800, 640, 480]) {
      const k = Math.min(1, max / long);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; // transparent PNGs would turn black as JPEG
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const q of [0.72, 0.6, 0.5]) {
        const out = canvas.toDataURL('image/jpeg', q);
        if (out.length <= MAX_CHARS) return out;
      }
    }
    throw new Error('too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}
