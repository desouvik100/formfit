import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getConversionLimitations } from '../../services/api';

export default function ConversionLimitations({ theme, type }) {
  const [limitations, setLimitations] = useState(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    loadLimitations();
  }, []);

  const loadLimitations = async () => {
    try {
      const data = await getConversionLimitations();
      setLimitations(data);
    } catch {
      setLimitations({
        maxFileSizeMB: 25,
        maxPages: 50,
      });
    }
  };

  if (!limitations) return null;

  const title = type === 'pdf-to-docx' 
    ? '⚠️ PDF to DOCX Limitations' 
    : 'ℹ️ DOCX to PDF Requirements';

  const specificLimitations = type === 'pdf-to-docx' 
    ? [
        '✓ Text-based PDFs only (no scanned documents)',
        '✓ Complex layouts may be simplified',
        '✓ Images and graphics not extracted',
        '✓ Tables may need manual adjustment',
      ]
    : [
        '✓ Custom fonts may be substituted',
        '✓ Complex equations may render differently',
        '✓ Embedded objects may be simplified',
      ];

  return (
    <View style={[styles.container, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
      <TouchableOpacity 
        onPress={() => setExpanded(!expanded)}
        style={styles.header}
        activeOpacity={0.7}
      >
        <View style={styles.titleRow}>
          <Ionicons 
            name={type === 'pdf-to-docx' ? 'alert-circle-outline' : 'information-circle-outline'} 
            size={20} 
            color={type === 'pdf-to-docx' ? '#F59E0B' : '#3B82F6'} 
          />
          <Text style={[styles.title, { color: theme.text }]}>
            {title}
          </Text>
        </View>
        <Ionicons 
          name={expanded ? 'chevron-up' : 'chevron-down'} 
          size={20} 
          color={theme.textSecondary} 
        />
      </TouchableOpacity>

      {expanded && (
        <View style={styles.content}>
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              File Limits:
            </Text>
            <Text style={[styles.limit, { color: theme.textSecondary }]}>
              • Max size: {limitations.maxFileSizeMB}MB (free), 100MB (premium)
            </Text>
            {limitations.maxPages && (
              <Text style={[styles.limit, { color: theme.textSecondary }]}>
                • Max pages: {limitations.maxPages}
              </Text>
            )}
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Conversion Notes:
            </Text>
            {specificLimitations.map((item, index) => (
              <Text key={index} style={[styles.limit, { color: theme.textSecondary }]}>
                {item}
              </Text>
            ))}
          </View>

          <View style={[styles.tip, { backgroundColor: theme.surface }]}>
            <Ionicons name="bulb-outline" size={16} color="#10B981" />
            <Text style={[styles.tipText, { color: theme.textSecondary }]}>
              Best for text-heavy documents from Word, Google Docs, or similar applications
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    borderWidth: 1,
    marginVertical: 12,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
  },
  content: {
    padding: 14,
    paddingTop: 0,
  },
  section: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  limit: {
    fontSize: 12,
    lineHeight: 18,
    marginLeft: 4,
  },
  tip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 8,
    marginTop: 4,
  },
  tipText: {
    fontSize: 11,
    lineHeight: 16,
    flex: 1,
  },
});
