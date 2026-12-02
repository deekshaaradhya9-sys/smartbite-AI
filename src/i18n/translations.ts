import type { LanguageCode } from '../types/index.ts';

export const TRANSLATIONS: Record<
  LanguageCode,
  {
    brand: string;
    tagline: string;
    navDiscover: string;
    navAiLab: string;
    navPantry: string;
    navGroupFeast: string;
    navOrders: string;
    navRewards: string;
    navPartners: string;
    navQaLab: string;
    heroTitle: string;
    heroSubtitle: string;
    searchPlaceholder: string;
    aiSearchBtn: string;
    voiceBtn: string;
    vegOnly: string;
    allDishes: string;
    nonVegOnly: string;
    featuredRestaurants: string;
    popularDishes: string;
    addToCart: string;
    outOfStock: string;
    cartTitle: string;
    checkout: string;
    signIn: string;
    signOut: string;
    biteBotGreeting: string;
    biteBotPlaceholder: string;
  }
> = {
  en: {
    brand: 'SmartBite AI',
    tagline: 'Food Intelligence. Personalized Experiences.',
    navDiscover: 'Discover',
    navAiLab: 'AI Lab',
    navPantry: 'Smart Pantry',
    navGroupFeast: 'Group Feast',
    navOrders: 'Orders',
    navRewards: 'Rewards',
    navPartners: 'Partner Hub',
    navQaLab: 'QA Lab',
    heroTitle: 'Food Intelligence. Personalized Experiences.',
    heroSubtitle:
      'Discover Bengaluru’s finest partner kitchens with Gemini-grounded mood matching, SHA-256 Freshness Passports, interactive 3D portion previews, and multilingual voice ordering.',
    searchPlaceholder: 'Search biryani, masala dosa, ingredients, or mood...',
    aiSearchBtn: 'AI Match',
    voiceBtn: 'Voice',
    vegOnly: 'Pure Veg',
    allDishes: 'All Dishes',
    nonVegOnly: 'Non-Veg',
    featuredRestaurants: 'Curated Partner Kitchens',
    popularDishes: 'Signature & AI-Scored Dishes',
    addToCart: 'Add to Cart',
    outOfStock: 'Out of Stock',
    cartTitle: 'Your Order Bag',
    checkout: 'Proceed to Checkout',
    signIn: 'Sign In',
    signOut: 'Sign Out',
    biteBotGreeting:
      'Hi! I am BiteBot 2.0, grounded in SmartBite’s live kitchen menus. Ask me things like "vegetarian food under ₹200", "high protein bowl", "open group feast", or "track my order".',
    biteBotPlaceholder: 'Ask BiteBot for meal ideas, macros, or tracking...',
  },
  kn: {
    brand: 'SmartBite AI',
    tagline: 'ಆಹಾರ ಬುದ್ಧಿವಂತಿಕೆ. ವೈಯಕ್ತಿಕ ಅನುಭವ.',
    navDiscover: 'ಹುಡುಕಿ',
    navAiLab: 'AI ಲ್ಯಾಬ್',
    navPantry: 'ಸ್ಮಾರ್ಟ್ ಪ್ಯಾಂಟ್ರಿ',
    navGroupFeast: 'ಗುಂಪು ಆರ್ಡರ್',
    navOrders: 'ಆರ್ಡರ್‌ಗಳು',
    navRewards: 'ಬಹುಮಾನಗಳು',
    navPartners: 'ಪಾಲುದಾರರು',
    navQaLab: 'QA ಲ್ಯಾಬ್',
    heroTitle: 'ರುಚಿಕರ ಅಡುಗೆಮನೆಗಳು, ಬುದ್ಧಿವಂತ ಆಯ್ಕೆ, ಬಿಸಿ ಬಿಸಿ ಡೆಲಿವರಿ.',
    heroSubtitle:
      'ಬೆಂಗಳೂರಿನ ಉತ್ತಮ ರೆಸ್ಟೋರೆಂಟ್‌ಗಳಿಂದ ಜೆಮಿನಿ AI ಸಲಹೆಗಳು, SHA-256 ತಾಜಾತನ ಪಾಸ್‌ಪೋರ್ಟ್, 3D ಪೋರ್ಷನ್ ವೀಕ್ಷಣೆ ಮತ್ತು ಕನ್ನಡ ಧ್ವನಿ ಆದೇಶದೊಂದಿಗೆ ಆಹಾರ ಆರ್ಡರ್ ಮಾಡಿ.',
    searchPlaceholder: 'ದೋಸೆ, ಬಿರಿಯಾನಿ, ಪಿಜ್ಜಾ ಅಥವಾ ರೆಸ್ಟೋರೆಂಟ್ ಹುಡುಕಿ...',
    aiSearchBtn: 'AI ಹುಡುಕಾಟ',
    voiceBtn: 'ಧ್ವನಿ',
    vegOnly: 'ಶುದ್ಧ ಸಸ್ಯಾಹಾರಿ',
    allDishes: 'ಎಲ್ಲಾ ಭಕ್ಷ್ಯಗಳು',
    nonVegOnly: 'ಮಾಂಸಾಹಾರಿ',
    featuredRestaurants: 'ಪ್ರಮುಖ ರೆಸ್ಟೋರೆಂಟ್‌ಗಳು',
    popularDishes: 'ಜನಪ್ರಿಯ ಭಕ್ಷ್ಯಗಳು',
    addToCart: 'ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಿ',
    outOfStock: 'ಲಭ್ಯವಿಲ್ಲ',
    cartTitle: 'ನಿಮ್ಮ ಕಾರ್ಟ್',
    checkout: 'ಚೆಕ್‌ಔಟ್ ಮಾಡಿ',
    signIn: 'ಸೈನ್ ಇನ್',
    signOut: 'ಸೈನ್ ಔಟ್',
    biteBotGreeting:
      'ನಮಸ್ಕಾರ! ನಾನು ಬೈಟ್‌ಬಾಟ್ (BiteBot 2.0). "₹200 ಒಳಗೆ ಸಸ್ಯಾಹಾರಿ ಆಹಾರ ತೋರಿಸಿ" ಅಥವಾ ನಿಮ್ಮ ಆದ್ಯತೆಗಳನ್ನು ಕೇಳಿ.',
    biteBotPlaceholder: 'ನಿಮ್ಮ ಆಹಾರದ ಆಯ್ಕೆಯನ್ನು ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ...',
  },
  hi: {
    brand: 'SmartBite AI',
    tagline: 'फूड इंटेलिजेंस। व्यक्तिगत अनुभव।',
    navDiscover: 'खोजें',
    navAiLab: 'AI लैब',
    navPantry: 'स्मार्ट पैंट्री',
    navGroupFeast: 'ग्रुप ऑर्डर',
    navOrders: 'ऑर्डर',
    navRewards: 'रिवॉर्ड्स',
    navPartners: 'पार्टनर हब',
    navQaLab: 'QA लैब',
    heroTitle: 'ताज़ा रसोई, स्मार्ट सुझाव, गरमागरम डिलीवरी।',
    heroSubtitle:
      'जेमिनी AI सिफारिशों, SHA-256 फ्रेशनेस पासपोर्ट, 3D डिश प्रीव्यू और तीन भाषाओं में वॉयस ऑर्डरिंग के साथ शहर के बेहतरीन व्यंजन मँगवाएँ।',
    searchPlaceholder: 'बिरयानी, मसाला डोसा, पिज़्ज़ा या रेस्टोरेंट खोजें...',
    aiSearchBtn: 'AI खोज',
    voiceBtn: 'आवाज़',
    vegOnly: 'शुद्ध शाकाहारी',
    allDishes: 'सभी व्यंजन',
    nonVegOnly: 'मांसाहारी',
    featuredRestaurants: 'प्रमुख रेस्टोरेंट',
    popularDishes: 'लोकप्रिय व्यंजन',
    addToCart: 'कार्ट में जोड़ें',
    outOfStock: 'उपलब्ध नहीं',
    cartTitle: 'आपका बैग',
    checkout: 'चेकआउट करें',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    biteBotGreeting:
      'नमस्ते! मैं बाइटबॉट (BiteBot 2.0) हूँ। मुझसे पूछें जैसे "₹200 के अंदर शाकाहारी खाना बताओ" या सामग्री के अनुसार सुझाव लें।',
    biteBotPlaceholder: 'अपना बजट या पसंद यहाँ लिखें...',
  },
};
