// An image pasted into a message box, made ready to send (design 310, "An image he pastes"). The box is conversation.js's.
(function () {
  'use strict';
  const NOT_THESE = 'Only PNG, JPEG, GIF and WebP images can be pasted here', UNREADABLE = "This image can't be read";
  const TOO_BIG = 'This image is too big: a message takes about 3 MB of them';
  const AS_IS = ['image/png', 'image/jpeg', 'image/gif'];   // and a WebP, which goes as a PNG
  const SMALLEST = 0.2;   // of its width and height: below that a screenshot can't be read

  /**
   * The files in a paste, none if it has text too: cells copied from a spreadsheet come with a picture of them, and it is
   * the text he wants. A file copied from its folder comes with its name, or its path, as text; that isn't one.
   * @param from  a paste's clipboardData
   */
  self.pastedFiles = (from) => {
    const files = [...from.items].filter((x) => x.kind === 'file').map((x) => x.getAsFile()).filter(Boolean);
    const lines = from.getData('text/plain').split(/\r?\n/).filter((line) => line.trim());
    return lines.every((line) => files.some(({ name }) => line === name || line.endsWith('/' + name) || line.endsWith('\\' + name))) ? files : [];
  };

  const dataOf = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    reader.onerror = () => reject(new Error(UNREADABLE));
    reader.readAsDataURL(file);
  });

  /** A picture drawn again, at `scale` of its size: a JPEG on white, as it has nothing clear, or a PNG. */
  function drawn(bitmap, type, scale = 1) {
    const canvas = document.createElement('canvas'), to = canvas.getContext('2d');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    if (type === 'image/jpeg') { to.fillStyle = '#fff'; to.fillRect(0, 0, canvas.width, canvas.height); }
    to.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const uri = canvas.toDataURL(type, 0.9), data = uri.slice(uri.indexOf(',') + 1);
    if (!data) throw new Error(UNREADABLE);   // larger than a canvas can be
    return { type, data, width: canvas.width, height: canvas.height, size: atob(data).length };
  }

  /**
   * An image as it goes in a message: { type, data (base64), width, height, size (bytes) }, or an error whose words say why
   * it can't. One that fits goes as it is. One that doesn't becomes a JPEG, at full size if it fits then, else smaller; not
   * a GIF, which would stand still.
   * @param room  how many characters of base64 there is room for
   */
  self.readImage = async (file, room) => {
    if (!AS_IS.includes(file.type) && file.type !== 'image/webp') throw new Error(NOT_THESE);
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch (_) { throw new Error(UNREADABLE); }
    try {
      const { width, height } = bitmap, { type, size } = file;
      if (type === 'image/webp') {
        const png = drawn(bitmap, 'image/png');
        if (png.data.length <= room) return png;
      } else if (Math.ceil(size / 3) * 4 <= room) return { type, data: await dataOf(file), width, height, size };
      else if (type === 'image/gif') throw new Error(TOO_BIG);
      for (let scale = 1; scale >= SMALLEST;) {
        const jpeg = drawn(bitmap, 'image/jpeg', scale);
        if (jpeg.data.length <= room) return jpeg;
        scale *= Math.min(0.9, Math.sqrt(room / jpeg.data.length));   // its bytes go with its area
      }
      throw new Error(TOO_BIG);
    } finally { bitmap.close(); }
  };
})();
