import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from './ThemeContext';

const labels = {
  home: ['Home', 'হোম', 'होम'],
  photo: ['Photo', 'ছবি', 'फ़ोटो'],
  pdf: ['PDF', 'PDF', 'PDF'],
  files: ['My files', 'ফাইল', 'फ़ाइलें'],
  settings: ['Settings', 'সেটিংস', 'सेटिंग्स'],
  fit: ['Fit a photo to a form', 'ফর্মের জন্য ছবি তৈরি করুন', 'फ़ॉर्म के लिए फ़ोटो बनाएँ'],
  hint: [
    'Choose the upload limit, then pick a photo.',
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
    AsyncStorage.getItem('formfit.language')
      .then((v) => {
        if (v === '1' || v === '2') setIndex(Number(v));
      })
      .catch(() => {});
  }, []);
  function choose(i) {
    setIndex(i);
    AsyncStorage.setItem('formfit.language', String(i)).catch(() => {});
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
            backgroundColor: i === index ? '#5331CE' : theme.surfaceSubtle,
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
