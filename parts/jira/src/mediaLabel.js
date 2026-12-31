'use strict';
// The files a picture's node in a text has (ADF's media nodes: a picture, a row of files, a link to one in a line), and
// what each is called where it isn't shown: in the agents' copy (adf.js), and in the tab (note 410, "Pictures"), whose
// pages run this file too, as self.mediaLabel.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.mediaLabel = api;
})(typeof self !== 'undefined' ? self : this, function () {
  // Which files aren't pictures, by their names. One that ends in anything else is taken for a picture, as its name may be
  // words its author gave it: "How a request gets to acme.com", "The parts of Node.js".
  const OTHER = new RegExp(`\\.(${[
    'pdf|docx?|xls[xm]?|ppt[xm]?|od[tsp]|rtf|txt|md|csv|tsv|json|ya?ml|xml|html?|log|har|eml|msg|ics|sql|py|sh|ipynb',
    'mp3|m4a|wav|ogg|mp4|m4v|mov|webm|avi|mkv|zip|gz|tgz|tar|7z|rar|jar|dmg|exe|msi|vsdx?|drawio|pem|cer|crt|key',
  ].join('|')})$`, 'i');
  const PICTURE = /\.(png|jpe?g|gif|webp|svg|bmp|tiff?|heic|avif|ico)$/i;

  const kids = (n) => n.content || [];

  /**
   * The files a media node has, one at least.
   * @returns [{ attrs, name, chip }]: `name` as its author or the site gave it, '' with none; `chip` when the text has it
   *          only as a link to a file
   */
  function filesIn(adf) {
    const inside = kids(adf).filter((n) => n.type === 'media');
    return (inside.length ? inside : [adf]).map((n) => {
      const attrs = n.attrs || {};
      return { attrs, name: typeof attrs.alt === 'string' ? attrs.alt.replace(/\s+/g, ' ').trim() : '', chip: n.type === 'mediaInline' && attrs.type !== 'image' };
    });
  }

  /** The node of the words under a picture, if it has any. */
  const captionIn = (adf) => kids(adf).find((n) => n.type === 'caption');

  /** Whether a file is another kind than a picture, as far as its name says. */
  const isOther = (name, chip) => OTHER.test(name) || (chip && !PICTURE.test(name));
  /** [image: its name], or [file: its name] for another kind of file. */
  const label = (name, chip) => `[${isOther(name, chip) ? 'file' : 'image'}${name ? `: ${name}` : ''}]`;

  return { filesIn, captionIn, isOther, label };
});
