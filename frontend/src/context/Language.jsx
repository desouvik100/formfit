import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from './ThemeContext';

const labels = {
  rate: ['Rate DocSahayak on Google Play', 'Google Play-তে DocSahayak রেট করুন', 'Google Play पर DocSahayak को रेट करें'],
  photoTools: ['Photos and forms', 'ছবি ও ফর্ম', 'फ़ोटो और फ़ॉर्म'],
  passport: ['ID photos', 'পরিচয়পত্রের ছবি', 'आईडी फ़ोटो'],
  'photo-resize': ['Resize photo', 'ছবির মাপ বদলান', 'फ़ोटो का आकार बदलें'],
  signature: ['Signature', 'স্বাক্ষর', 'हस्ताक्षर'],
  compress: ['Compress photo', 'ছবির সাইজ কমান', 'फ़ोटो का साइज़ घटाएँ'],
  'img-to-pdf': ['Photos to PDF', 'ছবি থেকে PDF', 'फ़ोटो से PDF'],
  'pdf-compress': ['Compress PDF', 'PDF ছোট করুন', 'PDF छोटा करें'],
  'pdf-merge': ['Merge PDFs', 'PDF জুড়ুন', 'PDF जोड़ें'],
  'pdf-split': ['Split PDF', 'PDF ভাগ করুন', 'PDF बाँटें'],
  'pdf-to-jpg': ['PDF to JPG', 'পিডিএফ থেকে JPG', 'PDF से JPG'],
  'pdf-to-images': ['PDF to images', 'PDF থেকে ছবি', 'PDF से फ़ोटो'],
  'pdf-to-docx': ['PDF to Word', 'PDF থেকে Word', 'PDF से Word'],
  'docx-to-pdf': ['Word to PDF', 'Word থেকে PDF', 'Word से PDF'],
  toolbox: ['Document tools', 'ডকুমেন্ট টুল', 'दस्तावेज़ टूल'],
  toolHint: ['Scan · OCR · Mask ID · Watermark · Batch', 'স্ক্যান · লেখা পড়ুন · তথ্য ঢাকুন · ওয়াটারমার্ক', 'स्कैन · टेक्स्ट पढ़ें · जानकारी छिपाएँ · वॉटरमार्क'],
  recent: ['Recent files', 'সাম্প্রতিক ফাইল', 'हाल की फ़ाइलें'],
  viewAll: ['View all', 'সব দেখুন', 'सभी देखें'],
  matching: ['Matching tools', 'মিলে যাওয়া টুল', 'मिलते-जुलते टूल'],
  noMatch: ['No matching tools', 'কোনও টুল পাওয়া যায়নি', 'कोई टूल नहीं मिला'],
  cleanCache: ['Clear old temporary files', 'পুরনো অস্থায়ী ফাইল মুছুন', 'पुरानी अस्थायी फ़ाइलें हटाएँ'],
  cacheHint: ['Working files older than 24 hours', '২৪ ঘণ্টার বেশি পুরনো ফাইল', '24 घंटे से पुरानी फ़ाइलें'],

  home: ['Home', 'হোম', 'होम'],
  photo: ['Photo', 'ছবি', 'फ़ोटो'],
  pdf: ['PDF', 'PDF', 'PDF'],
  files: ['My files', 'ফাইল', 'फ़ाइलें'],
  settings: ['Settings', 'সেটিংস', 'सेटिंग्स'],
  openFile: ['Open file', 'ফাইল খুলুন', 'फ़ाइल खोलें'],
  clearSearch: ['Clear search', 'অনুসন্ধান মুছুন', 'खोज साफ़ करें'],
  searchHint: ['Try “Passport”, “50 KB” or “Signature”.', 'পাসপোর্ট, 50 KB বা স্বাক্ষর লিখে দেখুন।', 'पासपोर्ट, 50 KB या हस्ताक्षर खोजें।'],
  upload: ['Upload', 'আপলোড', 'अपलोड'],
  wordUpload: ['Word conversions upload your file with your permission.', 'Word রূপান্তরের জন্য আপনার অনুমতি নিয়ে ফাইল আপলোড করা হয়।', 'Word में या उससे बदलने के लिए आपकी अनुमति से फ़ाइल अपलोड होती है।'],
  fit: ['Photo size limit', 'ফর্মের জন্য ছবি তৈরি করুন', 'फ़ॉर्म के लिए फ़ोटो बनाएँ'],
  hint: [
    'Choose a maximum size, then select your photo.',
    'আগে সাইজ বাছুন, তার পর ছবি নিন।',
    'पहले साइज़ चुनें, फिर फ़ोटो लें।',
  ],
  search: ['Search tools, sizes or formats', 'টুল, সাইজ বা ফরম্যাট খুঁজুন', 'टूल, साइज़ या फ़ॉर्मैट खोजें'],
  presets: ['Exam presets', 'পরীক্ষার নিয়ম', 'परीक्षा के नियम'],
  choose: ['Choose a preset', 'নিয়ম বাছুন', 'नियम चुनें'],
  select: ['Choose file', 'ফাইল বাছুন', 'फ़ाइल चुनें'],
  gallery: ['Gallery', 'গ্যালারি', 'गैलरी'],
  camera: ['Camera', 'ক্যামেরা', 'कैमरा'],
  check: ['Check result', 'ফল দেখুন', 'जाँच करें'],
  save: ['Save', 'সেভ করুন', 'सेव करें'],
  share: ['Share', 'শেয়ার করুন', 'शेयर करें'],
  good: ['File checks passed', 'ফাইলের মাপ ঠিক আছে', 'फ़ाइल की जाँच सफल'],
  bad: ['Check the highlighted limits', 'চিহ্নিত মাপগুলো দেখুন', 'चिह्नित सीमाएँ जाँचें'],
  review: [
    'Check clarity, background and the latest notice before submitting.',
    'জমা দেওয়ার আগে স্পষ্টতা, পটভূমি ও সর্বশেষ বিজ্ঞপ্তি দেখে নিন।',
    'जमा करने से पहले स्पष्टता, पृष्ठभूमि और नवीनतम सूचना जाँचें।',
  ],
  size: ['File size', 'ফাইলের সাইজ', 'फ़ाइल साइज़'],
  pixels: ['Dimensions', 'মাপ', 'आकार'],
  density: ['Density', 'ঘনত্ব', 'घनत्व'],
  format: ['Format', 'ফরম্যাট', 'फ़ॉर्मैट'],
  source: ['Read official notice', 'সরকারি বিজ্ঞপ্তি দেখুন', 'आधिकारिक सूचना पढ़ें'],
  cancel: ['Cancel', 'বাতিল', 'रद्द करें'],
  pdfTools: ['PDF tools', 'PDF টুল', 'PDF टूल'],
  tools: ['More tools', 'আরও টুল', 'अन्य टूल'],
  retry: ['Choose another file', 'অন্য ফাইল বাছুন', 'दूसरी फ़ाइल चुनें'],
  continue: ['Continue', 'এগিয়ে যান', 'आगे बढ़ें'],
  change: ['Change', 'বদলান', 'बदलें'],
  local: ['Processed on this device', 'এই ফোনেই কাজ হবে', 'इसी फ़ोन पर प्रक्रिया होगी'],
};
const Language = createContext(null);
export const useLanguage = () => useContext(Language);
export function LanguageProvider({ children }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    AsyncStorage.getItem('docsahayak.language')
      .then((v) => {
        if (v === '1' || v === '2') setIndex(Number(v));
      })
      .catch(() => {});
  }, []);
  function choose(i) {
    setIndex(i);
    AsyncStorage.setItem('docsahayak.language', String(i)).catch(() => {});
  }
  const t = (key) => labels[key]?.[index] || key;
  return <Language.Provider value={{ t, index, choose }}>{children}</Language.Provider>;
}
export function LanguagePicker() {
  const { index, choose } = useLanguage();
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6, paddingVertical: 10 }}>
      {['English', 'বাংলা', 'हिन्दी'].map((label, i) => (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ selected: i === index }}
          key={label}
          onPress={() => choose(i)}
          style={{
            backgroundColor: i === index ? theme.primary : theme.surfaceSubtle,
            padding: 12,
            flex: 1,
            borderRadius: 14,
          }}
        >
          <Text
            style={{
              color: i === index ? 'white' : theme.text,
              textAlign: 'center',
              fontWeight: '700',
            }}
          >
            {label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}
