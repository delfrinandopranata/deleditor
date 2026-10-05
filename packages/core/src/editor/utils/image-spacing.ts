/**
 * The image node attribute holding the gap below it. The editor spreads every image attribute onto the `<img>` as
 * a React prop, and React warns about a camelCase name it does not know (`gapBelow`) but passes a `data-*` name
 * through.
 */
export const IMAGE_GAP_ATTRIBUTE = 'data-gap-below';
