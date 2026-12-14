import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../context/ThemeContext';
import { UNITS } from '../../utils/unitConverter';
import { shadows } from '../../theme/spacing';

export const UnitSelector = ({ selectedUnit, onSelectUnit }) => {
  const { theme } = useTheme();

  const options = [
    { label: 'cm', value: UNITS.CM },
    { label: 'mm', value: UNITS.MM },
    { label: 'inch', value: UNITS.INCH },
    { label: 'px', value: UNITS.PX },
  ];

  const handleSelect = (val) => {
    try {
      Haptics.selectionAsync();
    } catch {}
    onSelectUnit(val);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.surfaceSubtle }]}>
      {options.map((opt) => {
        const isSelected = selectedUnit === opt.value;
        return (
          <TouchableOpacity
            key={opt.value}
            onPress={() => handleSelect(opt.value)}
            activeOpacity={0.8}
            style={[
              styles.option,
              isSelected && [
                styles.selectedOption,
                { backgroundColor: theme.isDark ? theme.primary : theme.surface },
                shadows.subtle,
              ],
            ]}
          >
            <Text
              style={[
                styles.optionText,
                {
                  color: isSelected
                    ? theme.isDark
                      ? '#FFFFFF'
                      : theme.text
                    : theme.textSecondary,
                },
                isSelected && styles.selectedOptionText,
              ]}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
  },
  option: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  selectedOption: {},
  optionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  selectedOptionText: {
    fontWeight: '800',
  },
});

export default UnitSelector;
