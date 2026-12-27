export interface LicensedModelMedia {
  modelSlug: string;
  modelName: string;
  side: 'front' | 'back';
  localPath: string;
  sourcePageUrl: string;
  fileUrl: string;
  author: string;
  license: string;
  licenseUrl: string;
}

/**
 * Verified reusable media downloaded locally into /public/assets/phones/.
 * Zero hotlinking, zero Flipkart/Amazon/GSMArena assets, zero AI-generated phones.
 */
export const LICENSED_PHONE_MEDIA: Record<string, LicensedModelMedia> = {
  'google-pixel-7a': {
    modelSlug: 'google-pixel-7a',
    modelName: 'Google Pixel 7a',
    side: 'back',
    localPath: './assets/phones/google-pixel-7a-ref.jpg',
    sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Google_Pixel_7A.jpg',
    fileUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/a6/Google_Pixel_7A.jpg',
    author: 'Tatsuo Yamashita',
    license: 'CC BY 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
  },
  'samsung-galaxy-s22': {
    modelSlug: 'samsung-galaxy-s22',
    modelName: 'Samsung Galaxy S22',
    side: 'front',
    localPath: './assets/phones/samsung-galaxy-s22-ref.png',
    sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:SamsungGalaxyS22.png',
    fileUrl: 'https://upload.wikimedia.org/wikipedia/commons/0/08/SamsungGalaxyS22.png',
    author: 'C4UNTRYB4LL193',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
  'apple-iphone-13': {
    modelSlug: 'apple-iphone-13',
    modelName: 'Apple iPhone 13',
    side: 'back',
    localPath: './assets/phones/apple-iphone-13-ref.jpg',
    sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:IPhone_13_White_256g.jpg',
    fileUrl: 'https://upload.wikimedia.org/wikipedia/commons/5/5e/IPhone_13_White_256g.jpg',
    author: '茅野ふたば',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
};
