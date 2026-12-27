export type AppLanguage = 'en' | 'hi' | 'kn';

export const DEFAULT_LANGUAGE: AppLanguage = 'en';
export const LANGUAGE_STORAGE_KEY = 'gsm_language_v1';

export interface LanguageOption {
  code: AppLanguage;
  name: string;
  nativeLabel: string;
  shortCode: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'en', name: 'English', nativeLabel: 'English', shortCode: 'EN' },
  { code: 'hi', name: 'Hindi', nativeLabel: 'हिन्दी', shortCode: 'हिं' },
  { code: 'kn', name: 'Kannada', nativeLabel: 'ಕನ್ನಡ', shortCode: 'ಕ' },
];

export interface TranslationBundle {
  // Navigation & Chrome
  menu: string;
  languageTitle: string;
  shopGroup: string;
  activityGroup: string;
  sellGroup: string;
  helpGroup: string;
  adminGroup: string;
  developerGroup: string;
  navHome: string;
  navNewArrivals: string;
  navBrands: string;
  navWishlist: string;
  navCart: string;
  navReservations: string;
  navOrders: string;
  navSellPhone: string;
  navSellShort: string;
  navSupport: string;
  navAbout: string;
  backLabel: string;
  filtersLabel: string;
  searchPlaceholder: string;
  lightLabel: string;
  darkLabel: string;
  logOut: string;
  signInRegister: string;
  contactSupport: string;
  replayWelcome: string;

  // Storefront & Cards
  heroHeadlineBefore: string;
  heroHeadlineAccent: string;
  recommendedForYou: string;
  newestArrivals: string;
  under10k: string;
  band10to20k: string;
  band20to40k: string;
  premiumPhones: string;
  likeNewPhones: string;
  recentlyViewed: string;
  similarPhones: string;
  myWishlist: string;
  shopByBrand: string;
  allPhones: string;
  viewAll: string;
  clearFilters: string;
  noMatchingPhonesTitle: string;
  noMatchingPhonesDesc: string;
  viewDetails: string;
  buyNow: string;
  reserveFor500: string;
  available: string;
  reserved: string;
  soldOut: string;
  actualUnitPhoto: string;
  referenceImage: string;
  photoNotAvailable: string;
  saveLabel: string;
  savedLabel: string;
  addToCart: string;
  inCartLabel: string;

  // PhoneDetailView & Specs
  phoneSpecsHeading: string;
  phoneSpecsSub: string;
  conditionChecksHeading: string;
  conditionChecksSub: string;
  buyerReviewsHeading: string;
  verifiedBuyerRuleNote: string;
  notProvided: string;

  // Mobii AI Assistant
  mobiiSubtitle: string;
  mobiiSafetyBanner: string;
  mobiiWelcomeText: string;
  mobiiQuickQuestionsTitle: string;
  mobiiQuickPrompts: string[];
  mobiiPlaceholder: string;
  mobiiThinking: string;
  mobiiNeedHelp: string;
  mobiiOpenPhonePage: string;
  mobiiSuggestedPhonesTitle: string;
}

const EN: TranslationBundle = {
  menu: 'Menu',
  languageTitle: 'Language',
  shopGroup: 'Shop',
  activityGroup: 'My activity',
  sellGroup: 'Sell',
  helpGroup: 'Help',
  adminGroup: 'Admin',
  developerGroup: 'Developer',
  navHome: 'Home',
  navNewArrivals: 'New arrivals',
  navBrands: 'Brands',
  navWishlist: 'Wishlist',
  navCart: 'Cart',
  navReservations: 'Reservations',
  navOrders: 'Orders',
  navSellPhone: 'Sell your phone',
  navSellShort: 'Sell',
  navSupport: 'Support (24x7)',
  navAbout: 'About',
  backLabel: 'Back',
  filtersLabel: 'Filters',
  searchPlaceholder: 'Search phones, brands, RAM, storage...',
  lightLabel: 'Light',
  darkLabel: 'Dark',
  logOut: 'Log out',
  signInRegister: 'Sign in / Register',
  contactSupport: 'Contact support',
  replayWelcome: 'Replay welcome',

  heroHeadlineBefore: 'Your next phone ',
  heroHeadlineAccent: 'is waiting.',
  recommendedForYou: 'Recommended for you',
  newestArrivals: 'Newest arrivals',
  under10k: 'Under ₹10,000',
  band10to20k: '₹10,000 to ₹20,000',
  band20to40k: '₹20,000 to ₹40,000',
  premiumPhones: 'Premium',
  likeNewPhones: 'Like new',
  recentlyViewed: 'Recently viewed',
  similarPhones: 'Similar phones',
  myWishlist: 'My wishlist',
  shopByBrand: 'Shop by brand',
  allPhones: 'All phones',
  viewAll: 'View all',
  clearFilters: 'Clear filters',
  noMatchingPhonesTitle: 'No phones match your search or filters',
  noMatchingPhonesDesc: 'Clear one or more filters or widen your price limit to view all available phones.',
  viewDetails: 'View details',
  buyNow: 'Buy now',
  reserveFor500: 'Reserve for ₹500',
  available: 'Available',
  reserved: 'Reserved',
  soldOut: 'Sold out',
  actualUnitPhoto: 'Actual unit photo',
  referenceImage: 'Reference image',
  photoNotAvailable: 'Photo not available',
  saveLabel: 'Save',
  savedLabel: 'Saved',
  addToCart: 'Add to cart',
  inCartLabel: 'In cart',

  phoneSpecsHeading: 'Phone specifications',
  phoneSpecsSub: 'Select any specification row to highlight · Unverified fields show "Not provided"',
  conditionChecksHeading: 'Condition, inclusions & checks',
  conditionChecksSub: 'IMEI, bill & ID records restricted to authorised admin',
  buyerReviewsHeading: 'Buyer ratings & reviews',
  verifiedBuyerRuleNote: 'Only buyers with a successful, non-cancelled order for this phone can submit a review.',
  notProvided: 'Not provided',

  mobiiSubtitle: 'English · हिन्दी · ಕನ್ನಡ · Hinglish',
  mobiiSafetyBanner: 'Never share OTP, password, banking PIN, or card details.',
  mobiiWelcomeText:
    "Hi! I'm Mobii, the AI assistant for GetSetMobiles. Ask me anything about our phones, budget picks, specs, orders, reservations, or policies in English, Hindi, Kannada, or Hinglish — and tap any suggested phone card to jump straight to its page.",
  mobiiQuickQuestionsTitle: 'Quick questions',
  mobiiQuickPrompts: [
    'Best phones under ₹20,000',
    'How does ₹500 reservation work?',
    '20,000 ke andar best phone batao',
    'Compare 5G & camera phones in stock',
    'Check my orders',
    'What is the shop address?',
  ],
  mobiiPlaceholder: 'Ask Mobii in English, Hindi, Kannada, or Hinglish...',
  mobiiThinking: 'Mobii is thinking…',
  mobiiNeedHelp: 'Need help?',
  mobiiOpenPhonePage: 'Open page',
  mobiiSuggestedPhonesTitle: 'Matching phones in store',
};

const HI: TranslationBundle = {
  menu: 'मेनू',
  languageTitle: 'भाषा',
  shopGroup: 'खरीदारी',
  activityGroup: 'मेरी गतिविधि',
  sellGroup: 'बेचें',
  helpGroup: 'सहायता',
  adminGroup: 'एडमिन',
  developerGroup: 'डेवलपर',
  navHome: 'होम',
  navNewArrivals: 'नए फ़ोन',
  navBrands: 'ब्रांड्स',
  navWishlist: 'पसंदीदा',
  navCart: 'कार्ट',
  navReservations: 'रिज़र्वेशन',
  navOrders: 'ऑर्डर',
  navSellPhone: 'अपना फ़ोन बेचें',
  navSellShort: 'बेचें',
  navSupport: 'सहायता (24x7)',
  navAbout: 'हमारे बारे में',
  backLabel: 'वापस',
  filtersLabel: 'फ़िल्टर',
  searchPlaceholder: 'फ़ोन, ब्रांड, RAM, स्टोरेज खोजें...',
  lightLabel: 'लाइट',
  darkLabel: 'डार्क',
  logOut: 'लॉग आउट',
  signInRegister: 'साइन इन / रजिस्टर',
  contactSupport: 'सपोर्ट से जुड़ें',
  replayWelcome: 'स्वागत फिर देखें',

  heroHeadlineBefore: 'आपका अगला फ़ोन ',
  heroHeadlineAccent: 'आपका इंतज़ार कर रहा है।',
  recommendedForYou: 'आपके लिए सुझाव',
  newestArrivals: 'नए फ़ोन',
  under10k: '₹10,000 से कम',
  band10to20k: '₹10,000 से ₹20,000',
  band20to40k: '₹20,000 से ₹40,000',
  premiumPhones: 'प्रीमियम फ़ोन',
  likeNewPhones: 'नए जैसा कंडीशन',
  recentlyViewed: 'हाल ही में देखे गए',
  similarPhones: 'मिलते-जुलते फ़ोन',
  myWishlist: 'मेरी विशलिस्ट',
  shopByBrand: 'ब्रांड के अनुसार चुनें',
  allPhones: 'सभी फ़ोन',
  viewAll: 'सभी देखें',
  clearFilters: 'फ़िल्टर हटाएँ',
  noMatchingPhonesTitle: 'आपकी खोज से मेल खाने वाला कोई फ़ोन नहीं मिला',
  noMatchingPhonesDesc: 'सभी उपलब्ध फ़ोन देखने के लिए फ़िल्टर हटाएँ या कीमत सीमा बढ़ाएँ।',
  viewDetails: 'विवरण देखें',
  buyNow: 'अभी खरीदें',
  reserveFor500: '₹500 में रिज़र्व करें',
  available: 'उपलब्ध',
  reserved: 'रिज़र्व्ड',
  soldOut: 'बिक चुका',
  actualUnitPhoto: 'असली फ़ोन फोटो',
  referenceImage: 'संदर्भ छवि',
  photoNotAvailable: 'फोटो उपलब्ध नहीं',
  saveLabel: 'सेव करें',
  savedLabel: 'सेव किया गया',
  addToCart: 'कार्ट में डालें',
  inCartLabel: 'कार्ट में है',

  phoneSpecsHeading: 'फ़ोन स्पेसिफिकेशन',
  phoneSpecsSub: 'हाइलाइट करने के लिए किसी भी पंक्ति पर टैप करें · अपुष्ट फ़ील्ड "Not provided" दिखाते हैं',
  conditionChecksHeading: 'कंडीशन, बॉक्स और जाँच',
  conditionChecksSub: 'IMEI, बिल और आईडी दस्तावेज़ केवल अधिकृत एडमिन के लिए सीमित हैं',
  buyerReviewsHeading: 'खरीदार रेटिंग और समीक्षाएँ',
  verifiedBuyerRuleNote: 'केवल इस फ़ोन के सफल (बिना रद्द) ऑर्डर वाले खरीदार ही समीक्षा लिख सकते हैं।',
  notProvided: 'उपलब्ध नहीं',

  mobiiSubtitle: 'हिन्दी · English · ಕನ್ನಡ · Hinglish',
  mobiiSafetyBanner: 'OTP, पासवर्ड, बैंक PIN या कार्ड विवरण कभी साझा न करें।',
  mobiiWelcomeText:
    'नमस्ते! मैं Mobii हूँ, GetSetMobiles का AI सहायक। आप हिन्दी, English, ಕನ್ನಡ या Hinglish में फ़ोन सुझाव, कीमत, स्पेसिफिकेशन, ऑर्डर या नियमों के बारे में पूछ सकते हैं — और सुझाए गए फ़ोन पर टैप करके सीधे उसके पेज पर जा सकते हैं।',
  mobiiQuickQuestionsTitle: 'त्वरित प्रश्न',
  mobiiQuickPrompts: [
    '₹20,000 के अंदर सबसे अच्छे फ़ोन कौन से हैं?',
    '₹500 रिज़र्वेशन कैसे काम करता है?',
    '20,000 ke andar best camera phone kaunsa hai?',
    'मेरे ऑर्डर की स्थिति बताएं',
    'डिलीवरी में कितना समय लगता है?',
    'दुकान का पता क्या है?',
  ],
  mobiiPlaceholder: 'हिन्दी, English, ಕನ್ನಡ या Hinglish में पूछें...',
  mobiiThinking: 'Mobii सोच रहा है…',
  mobiiNeedHelp: 'मदद चाहिए?',
  mobiiOpenPhonePage: 'पेज खोलें',
  mobiiSuggestedPhonesTitle: 'स्टोर में उपलब्ध मिलते फ़ोन',
};

const KN: TranslationBundle = {
  menu: 'ಮೆನು',
  languageTitle: 'ಭಾಷೆ',
  shopGroup: 'ಖರೀದಿ',
  activityGroup: 'ನನ್ನ ಚಟುವಟಿಕೆ',
  sellGroup: 'ಮಾರಾಟ',
  helpGroup: 'ಸಹಾಯ',
  adminGroup: 'ನಿರ್ವಾಹಕ',
  developerGroup: 'ಡೆವಲಪರ್',
  navHome: 'ಮುಖಪುಟ',
  navNewArrivals: 'ಹೊಸ ಫೋನ್‌ಗಳು',
  navBrands: 'ಬ್ರಾಂಡ್‌ಗಳು',
  navWishlist: 'ಇಷ್ಟಪಟ್ಟಿ',
  navCart: 'ಕಾರ್ಟ್',
  navReservations: 'ಕಾಯ್ದಿರಿಸುವಿಕೆ',
  navOrders: 'ಆರ್ಡರ್‌ಗಳು',
  navSellPhone: 'ನಿಮ್ಮ ಫೋನ್ ಮಾರಾಟ ಮಾಡಿ',
  navSellShort: 'ಮಾರಾಟ',
  navSupport: 'ಸಹಾಯ (24x7)',
  navAbout: 'ನಮ್ಮ ಬಗ್ಗೆ',
  backLabel: 'ಹಿಂದೆ',
  filtersLabel: 'ಫಿಲ್ಟರ್‌ಗಳು',
  searchPlaceholder: 'ಫೋನ್, ಬ್ರಾಂಡ್, RAM, ಸ್ಟೋರೇಜ್ ಹುಡುಕಿ...',
  lightLabel: 'ಲೈಟ್',
  darkLabel: 'ಡಾರ್ಕ್',
  logOut: 'ಲಾಗ್ ಔಟ್',
  signInRegister: 'ಸೈನ್ ಇನ್ / ನೋಂದಣಿ',
  contactSupport: 'ಸಹಾಯ ಸಂಪರ್ಕಿಸಿ',
  replayWelcome: 'ಸ್ವಾಗತ ಮತ್ತೆ ನೋಡಿ',

  heroHeadlineBefore: 'ನಿಮ್ಮ ಮುಂದಿನ ಫೋನ್ ',
  heroHeadlineAccent: 'ಕಾಯುತ್ತಿದೆ.',
  recommendedForYou: 'ನಿಮಗಾಗಿ ಶಿಫಾರಸುಗಳು',
  newestArrivals: 'ಹೊಸದಾಗಿ ಬಂದವು',
  under10k: '₹10,000 ಒಳಗೆ',
  band10to20k: '₹10,000 ರಿಂದ ₹20,000',
  band20to40k: '₹20,000 ರಿಂದ ₹40,000',
  premiumPhones: 'ಪ್ರೀಮಿಯಂ',
  likeNewPhones: 'ಹೊಸದರಂತೆ',
  recentlyViewed: 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದವು',
  similarPhones: 'ಸಮಾನ ಫೋನ್‌ಗಳು',
  myWishlist: 'ನನ್ನ ಇಷ್ಟಪಟ್ಟಿ',
  shopByBrand: 'ಬ್ರಾಂಡ್ ಪ್ರಕಾರ ಹುಡುಕಿ',
  allPhones: 'ಎಲ್ಲಾ ಫೋನ್‌ಗಳು',
  viewAll: 'ಎಲ್ಲಾ ನೋಡಿ',
  clearFilters: 'ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ',
  noMatchingPhonesTitle: 'ನಿಮ್ಮ ಹುಡುಕಾಟಕ್ಕೆ ಹೊಂದುವ ಫೋನ್‌ಗಳು ಕಂಡುಬಂದಿಲ್ಲ',
  noMatchingPhonesDesc: 'ಲಭ್ಯವಿರುವ ಎಲ್ಲಾ ಫೋನ್‌ಗಳನ್ನು ನೋಡಲು ಫಿಲ್ಟರ್‌ಗಳನ್ನು ತೆರವುಗೊಳಿಸಿ ಅಥವಾ ಬೆಲೆ ಮಿತಿಯನ್ನು ಹೆಚ್ಚಿಸಿ.',
  viewDetails: 'ವಿವರ ನೋಡಿ',
  buyNow: 'ಈಗ ಖರೀದಿಸಿ',
  reserveFor500: '₹500 ಗೆ ಕಾಯ್ದಿರಿಸಿ',
  available: 'ಲಭ್ಯವಿದೆ',
  reserved: 'ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ',
  soldOut: 'ಮಾರಾಟವಾಗಿದೆ',
  actualUnitPhoto: 'ನೈಜ ಫೋನ್ ಚಿತ್ರ',
  referenceImage: 'ಮಾದರಿ ಚಿತ್ರ',
  photoNotAvailable: 'ಚಿತ್ರ ಲಭ್ಯವಿಲ್ಲ',
  saveLabel: 'ಉಳಿಸಿ',
  savedLabel: 'ಉಳಿಸಲಾಗಿದೆ',
  addToCart: 'ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಿ',
  inCartLabel: 'ಕಾರ್ಟ್‌ನಲ್ಲಿದೆ',

  phoneSpecsHeading: 'ಫೋನ್ ವಿಶೇಷಣಗಳು',
  phoneSpecsSub: 'ಹೈಲೈಟ್ ಮಾಡಲು ಯಾವುದೇ ಸಾಲನ್ನು ಆಯ್ಕೆಮಾಡಿ · ದೃಢಪಡಿಸದ ಮಾಹಿತಿ "Not provided" ತೋರಿಸುತ್ತದೆ',
  conditionChecksHeading: 'ಸ್ಥಿತಿ, ಬಾಕ್ಸ್ ಮತ್ತು ಪರಿಶೀಲನೆಗಳು',
  conditionChecksSub: 'IMEI, ಬಿಲ್ ಮತ್ತು ಗುರುತಿನ ದಾಖಲೆಗಳು ಅಧಿಕೃತ ನಿರ್ವಾಹಕರಿಗೆ ಮಾತ್ರ ಸೀಮಿತ',
  buyerReviewsHeading: 'ಖರೀದಿದಾರರ ರೇಟಿಂಗ್ ಮತ್ತು ವಿಮರ್ಶೆಗಳು',
  verifiedBuyerRuleNote: 'ಈ ಫೋನ್‌ಗೆ ಯಶಸ್ವಿ (ರದ್ದಾಗದ) ಆರ್ಡರ್ ಮಾಡಿದ ಖರೀದಿದಾರರು ಮಾತ್ರ ವಿಮರ್ಶೆ ಬರೆಯಬಹುದು.',
  notProvided: 'ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ',

  mobiiSubtitle: 'ಕನ್ನಡ · English · हिन्दी · Hinglish',
  mobiiSafetyBanner: 'OTP, ಪಾಸ್‌ವರ್ಡ್, ಬ್ಯಾಂಕ್ PIN ಅಥವಾ ಕಾರ್ಡ್ ವಿವರಗಳನ್ನು ಎಂದಿಗೂ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.',
  mobiiWelcomeText:
    'ನಮಸ್ಕಾರ! ನಾನು Mobii, GetSetMobiles ನ AI ಸಹಾಯಕ. ಕನ್ನಡ, English, हिन्दी ಅಥವಾ Hinglish ನಲ್ಲಿ ಫೋನ್ ಸಲಹೆ, ಬೆಲೆ, ವಿಶೇಷಣ, ಆರ್ಡರ್ ಅಥವಾ ನಿಯಮಗಳ ಬಗ್ಗೆ ಕೇಳಿ — ಸೂಚಿಸಿದ ಫೋನ್ ಕಾರ್ಡ್ ಒತ್ತಿ ನೇರವಾಗಿ ಆ ಫೋನ್ ಪುಟಕ್ಕೆ ಹೋಗಬಹುದು.',
  mobiiQuickQuestionsTitle: 'ತ್ವರಿತ ಪ್ರಶ್ನೆಗಳು',
  mobiiQuickPrompts: [
    '₹20,000 ಒಳಗೆ ಉತ್ತಮ ಫೋನ್‌ಗಳು ಯಾವುವು?',
    '₹500 ರಿಸರ್ವೇಶನ್ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ?',
    'ನನ್ನ ಆರ್ಡರ್ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ',
    'ಅಂಗಡಿಯ ವಿಳಾಸ ಏನು?',
    'ಡೆಲಿವರಿ ಎಷ್ಟು ದಿನಗಳಲ್ಲಿ ಆಗುತ್ತದೆ?',
    '8GB RAM ಇರುವ ಲಭ್ಯ ಫೋನ್‌ಗಳನ್ನು ತೋರಿಸಿ',
  ],
  mobiiPlaceholder: 'ಕನ್ನಡ, English, हिन्दी ಅಥವಾ Hinglish ನಲ್ಲಿ ಕೇಳಿ...',
  mobiiThinking: 'Mobii ಯೋಚಿಸುತ್ತಿದೆ…',
  mobiiNeedHelp: 'ಸಹಾಯ ಬೇಕೇ?',
  mobiiOpenPhonePage: 'ಪುಟ ತೆರೆಯಿರಿ',
  mobiiSuggestedPhonesTitle: 'ಸ್ಟೋರ್‌ನಲ್ಲಿ ಲಭ್ಯವಿರುವ ಫೋನ್‌ಗಳು',
};

const TRANSLATIONS: Record<AppLanguage, TranslationBundle> = {
  en: EN,
  hi: HI,
  kn: KN,
};

export function normalizeAppLanguage(value: unknown): AppLanguage {
  if (value === 'hi' || value === 'kn' || value === 'en') {
    return value;
  }
  return DEFAULT_LANGUAGE;
}

export function getTranslations(language: AppLanguage = DEFAULT_LANGUAGE): TranslationBundle {
  return TRANSLATIONS[language] ?? EN;
}
