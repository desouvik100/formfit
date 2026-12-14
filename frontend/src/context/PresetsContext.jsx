import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const PRESETS_STORAGE_KEY = '@formfit_presets';

export const DEFAULT_PRESETS = [
  {
    id: 'preset_us_passport',
    title: 'US Passport / Visa',
    category: 'passport',
    description: 'Standard 2×2 inch photo on plain white background',
    unit: 'cm',
    width: 5.1,
    height: 5.1,
    dpi: 300,
    minSizeKB: 10,
    maxSizeKB: 240,
    format: 'jpg',
    backgroundColor: '#FFFFFF',
    isCustom: false,
    notes: 'Verify specific consular guidelines before submitting.',
  },
  {
    id: 'preset_india_passport',
    title: 'India Passport / Seva',
    category: 'passport',
    description: 'Standard 3.5×4.5 cm photo with white background',
    unit: 'cm',
    width: 3.5,
    height: 4.5,
    dpi: 300,
    minSizeKB: 20,
    maxSizeKB: 50,
    format: 'jpg',
    backgroundColor: '#FFFFFF',
    isCustom: false,
    notes: 'Passport Seva portals typically require 20KB to 50KB.',
  },
  {
    id: 'preset_schengen_visa',
    title: 'Schengen Visa',
    category: 'passport',
    description: '35×45 mm head height between 32-36 mm',
    unit: 'cm',
    width: 3.5,
    height: 4.5,
    dpi: 300,
    minSizeKB: 20,
    maxSizeKB: 200,
    format: 'jpg',
    backgroundColor: '#F1F5F9',
    isCustom: false,
    notes: 'Light background required. Check specific member state rules.',
  },
  {
    id: 'preset_uk_passport',
    title: 'UK Passport',
    category: 'passport',
    description: '35×45 mm UK HM Passport Office standard',
    unit: 'cm',
    width: 3.5,
    height: 4.5,
    dpi: 300,
    minSizeKB: 50,
    maxSizeKB: 300,
    format: 'jpg',
    backgroundColor: '#F8FAFC',
    isCustom: false,
    notes: 'Plain cream or light grey background required.',
  },
  {
    id: 'preset_exam_signature',
    title: 'Standard Exam Signature',
    category: 'signature',
    description: '140×60 px high contrast signature for online job/exam portals',
    unit: 'px',
    width: 140,
    height: 60,
    dpi: 150,
    minSizeKB: 10,
    maxSizeKB: 20,
    format: 'jpg',
    backgroundColor: '#FFFFFF',
    isCustom: false,
    notes: 'Black ink on white paper, cropped without shadows.',
  },
  {
    id: 'preset_upsc_ssc_photo',
    title: 'UPSC / SSC Examination Photo',
    category: 'exam',
    description: '3.5×4.5 cm with date stamp space, 20-50 KB file size',
    unit: 'cm',
    width: 3.5,
    height: 4.5,
    dpi: 300,
    minSizeKB: 20,
    maxSizeKB: 50,
    format: 'jpg',
    backgroundColor: '#FFFFFF',
    isCustom: false,
    notes: 'Exams frequently update guidelines. Check official exam notification.',
  },
  {
    id: 'preset_pan_photo',
    title: 'PAN Card Photo (NSDL / UTIITSL)',
    category: 'government',
    description: '2.5×3.5 cm (213×213 px at 200 DPI), max 50 KB',
    unit: 'cm',
    width: 2.5,
    height: 3.5,
    dpi: 200,
    minSizeKB: 10,
    maxSizeKB: 50,
    format: 'jpg',
    backgroundColor: '#FFFFFF',
    isCustom: false,
    notes: 'Portal requires 200 DPI resolution.',
  },
];

const PresetsContext = createContext({
  presets: DEFAULT_PRESETS,
  isLoading: true,
  addCustomPreset: async () => {},
  updatePreset: async () => {},
  deletePreset: async () => {},
  resetToDefaults: async () => {},
  getPresetById: () => null,
});

export const PresetsProvider = ({ children }) => {
  const [presets, setPresets] = useState(DEFAULT_PRESETS);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadPresets();
  }, []);

  const loadPresets = async () => {
    try {
      setIsLoading(true);
      const raw = await AsyncStorage.getItem(PRESETS_STORAGE_KEY);
      if (raw) {
        const stored = JSON.parse(raw);
        if (Array.isArray(stored) && stored.length > 0) {
          // Merge defaults with custom presets
          const customOnly = stored.filter((p) => p.isCustom);
          setPresets([...DEFAULT_PRESETS, ...customOnly]);
          return;
        }
      }
      setPresets(DEFAULT_PRESETS);
    } catch (err) {
      console.warn('Failed to load presets:', err);
      setPresets(DEFAULT_PRESETS);
    } finally {
      setIsLoading(false);
    }
  };

  const persistPresets = async (all) => {
    try {
      setPresets(all);
      await AsyncStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(all));
    } catch (err) {
      console.error('Failed to persist presets:', err);
    }
  };

  const addCustomPreset = async (presetData) => {
    const newPreset = {
      ...presetData,
      id: `custom_${Date.now()}`,
      isCustom: true,
    };
    const updated = [...presets, newPreset];
    await persistPresets(updated);
    return newPreset;
  };

  const updatePreset = async (id, updatedFields) => {
    const updated = presets.map((p) => (p.id === id ? { ...p, ...updatedFields } : p));
    await persistPresets(updated);
  };

  const deletePreset = async (id) => {
    // Only custom presets can be removed
    const updated = presets.filter((p) => p.id !== id || !p.isCustom);
    await persistPresets(updated);
  };

  const resetToDefaults = async () => {
    await persistPresets(DEFAULT_PRESETS);
  };

  const getPresetById = (id) => {
    return presets.find((p) => p.id === id) || null;
  };

  return (
    <PresetsContext.Provider
      value={{
        presets,
        isLoading,
        addCustomPreset,
        updatePreset,
        deletePreset,
        resetToDefaults,
        getPresetById,
      }}
    >
      {children}
    </PresetsContext.Provider>
  );
};

export const usePresets = () => useContext(PresetsContext);

