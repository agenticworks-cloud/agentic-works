'use strict';
// The images he pasted, in the message Graph is sent (design 310, "An image he pastes"): a tag for each after the text,
// and its bytes beside it in the same request. An image is { type, data (base64), width, height, size (bytes) }.

const MAX_WIDTH = 640, MAX_HEIGHT = 250;   // how large Teams shows one in the message; a click there opens it whole

/** An image's tag; `n`, its place from 1, is what names its bytes. */
function tag({ width, height }, n) {
  const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
  const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
  return `<img src="../hostedContents/${n}/$value" width="${w}" height="${h}" style="vertical-align:bottom; width:${w}px; height:${h}px">`;
}

/** A message's html with its images after it, and their bytes as Graph takes them (`hosted`; none without images). */
function withImages(html, images) {
  return {
    html: [html, ...images.map((image, i) => tag(image, i + 1))].filter(Boolean).join('<br>'),
    hosted: images.length ? images.map(({ type, data }, i) => ({ '@microsoft.graph.temporaryId': String(i + 1), contentBytes: data, contentType: type })) : undefined,
  };
}

module.exports = { withImages };
