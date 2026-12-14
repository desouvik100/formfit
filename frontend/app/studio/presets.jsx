import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { usePresets } from '../../src/context/PresetsContext';
import { useStorage } from '../../src/context/StorageContext';
import {
  pickImageFromGallery,
  captureImageWithCamera,
  processImage,
} from '../../src/services/imageProcessor';
import { compressImageToTarget } from '../../src/services/imageCompressor';
import { processSignature } from '../../src/services/signatureCleaner';
import { trackOperation } from '../../src/services/adService';
import { saveExportedFile, shareFile } from '../../src/utils/fileUtils';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import Button from '../../src/components/common/Button';
import Badge from '../../src/components/common/Badge';
import ImageFilterBridge from '../../src/components/common/ImageFilterBridge';
import { shadows } from '../../src/theme';

export default function PresetsScreen() {
  const { theme } = useTheme();
  const { presets, addCustomPreset, deletePreset } = usePresets();
  const { addRecentFile } = useStorage();
  const router = useRouter();
  const bridgeRef = useRef(null);

  const [activeCategory, setActiveCategory] = useState('all');
  const [flowPreset, setFlowPreset] = useState(null);
  const [flowStep, setFlowStep] = useState(1); // 1 choose, 2 upload, 3 done
  const [flowProcessing, setFlowProcessing] = useState(false);
  const [flowResult, setFlowResult] = useState(null);

  const CATEGORY_TABS = [
    { id: 'all', label: 'All' },
    { id: 'passport', label: 'Passports & visas' },
    { id: 'exam', label: 'Exams & portals' },
    { id: 'signature', label: 'Signatures' },
    { id: 'custom', label: 'Custom' },
  ];

  const [modalVisible, setModalVisible] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newWidth, setNewWidth] = useState('3.5');
  const [newHeight, setNewHeight] = useState('4.5');
  const [newUnit, setNewUnit] = useState('cm');
  const [newDpi, setNewDpi] = useState('300');
  const [newMinKB, setNewMinKB] = useState('20');
  const [newMaxKB, setNewMaxKB] = useState('50');

  const handleCreate = async () => {
    if (!newTitle.trim()) {
      Alert.alert('Required field', 'Please enter a name for your preset.');
      return;
    }

    const wNum = parseFloat(newWidth);
    const hNum = parseFloat(newHeight);
    if (isNaN(wNum) || wNum <= 0 || isNaN(hNum) || hNum <= 0) {
      Alert.alert('Invalid size', 'Width and height must be positive numbers.');
      return;
    }

    try {
      await addCustomPreset({
        title: newTitle.trim(),
        description: newDesc.trim() || `${newWidth} × ${newHeight} ${newUnit} preset`,
        category: 'custom',
        width: wNum,
        height: hNum,
        unit: newUnit,
        dpi: parseInt(newDpi, 10) || 300,
        minSizeKB: parseInt(newMinKB, 10) || 10,
        maxSizeKB: parseInt(newMaxKB, 10) || 100,
        format: 'jpg',
        backgroundColor: '#FFFFFF',
      });

      setModalVisible(false);
      setNewTitle('');
      setNewDesc('');
      Alert.alert('Preset saved', `"${newTitle}" is ready to use.`);
    } catch (err) {
      Alert.alert('Save failed', err.message);
    }
  };

  const handleDelete = (id, title) => {
    Alert.alert('Delete preset', `Are you sure you want to delete "${title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deletePreset(id) },
    ]);
  };

  const handleSelectExam = (preset) => {
    setFlowPreset(preset);
    setFlowResult(null);
    setFlowStep(2);
  };

  const handleRunExamUpload = async (fromCamera = false) => {
    if (!flowPreset) return;
    try {
      const picked = fromCamera
        ? await captureImageWithCamera()
        : await pickImageFromGallery();
      if (!picked) return;

      setFlowProcessing(true);
      let output;

      if (flowPreset.category === 'signature') {
        output = await processSignature({
          sourceUri: picked.uri,
          targetWidth: Number(flowPreset.width) || 140,
          targetHeight: Number(flowPreset.height) || 60,
          unit: flowPreset.unit || 'px',
          targetMaxKB: flowPreset.maxSizeKB || 20,
          dpi: flowPreset.dpi || 300,
          canvasBridge: bridgeRef.current,
        });
      } else {
        output = await processImage({
          sourceUri: picked.uri,
          targetWidth: flowPreset.width,
          targetHeight: flowPreset.height,
          unit: flowPreset.unit === 'inch' ? 'inch' : flowPreset.unit || 'cm',
          dpi: flowPreset.dpi || 300,
          format: flowPreset.format || 'jpg',
          quality: 0.94,
          fitMode: 'fill',
          backgroundColor: flowPreset.backgroundColor || '#FFFFFF',
          verticalFocus: 0.22,
          canvasBridge: bridgeRef.current,
        });

        if (flowPreset.maxSizeKB && output.sizeBytes > flowPreset.maxSizeKB * 1024) {
          const compressed = await compressImageToTarget({
            sourceUri: output.uri,
            targetKB: flowPreset.maxSizeKB,
            format: flowPreset.format || 'jpg',
            enforceMaxKBOnly: true,
            preserveDimensions: false,
            dpi: flowPreset.dpi || 300,
          });
          output = {
            ...output,
            uri: compressed.uri,
            width: compressed.width || output.width,
            height: compressed.height || output.height,
            sizeBytes: compressed.compressedBytes || compressed.sizeBytes || output.sizeBytes,
            sizeFormatted: compressed.compressedFormatted || compressed.sizeFormatted || output.sizeFormatted,
          };
        }
      }

      setFlowResult(output);
      setFlowStep(3);
      await trackOperation(null, 'exam_preset_flow');
    } catch (err) {
      Alert.alert('Processing error', err.message || 'Could not format photo for preset.');
    } finally {
      setFlowProcessing(false);
    }
  };

  const handleSaveFlowResult = async (doShare = false) => {
    if (!flowResult || !flowPreset) return;
    try {
      const ext = flowResult.format || flowPreset.format || 'jpg';
      const prefix = flowPreset.category === 'signature' ? 'signature_exam' : 'exam_photo';
      const saved = await saveExportedFile(flowResult.uri, prefix, ext);

      await addRecentFile({
        fileName: saved.fileName,
        displayName: flowPreset.title,
        presetLabel: flowPreset.title,
        uri: saved.uri,
        tool: flowPreset.category === 'signature' ? 'signature' : 'photo',
        sizeBytes: saved.sizeBytes,
        sizeFormatted: saved.sizeFormatted,
        format: ext,
        width: flowResult.width,
        height: flowResult.height,
        dpi: flowPreset.dpi || 300,
      });

      if (doShare) {
        await shareFile(saved.uri, `image/${ext === 'png' ? 'png' : 'jpeg'}`, `Share ${flowPreset.title}`);
      } else {
        Alert.alert('Saved to Docs', `${flowPreset.title} (${saved.sizeFormatted}) saved to your device.`, [
          { text: 'View in Docs', onPress: () => router.push('/(tabs)/files') },
          { text: 'Done', style: 'cancel' },
        ]);
      }
    } catch (err) {
      Alert.alert('Save failed', err.message);
    }
  };

  const filteredPresets = presets.filter((p) => {
    if (activeCategory === 'all') return true;
    if (activeCategory === 'custom') return p.isCustom;
    if (activeCategory === 'exam') return p.category === 'exam' || p.category === 'government';
    return p.category === activeCategory;
  });

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title="Exam presets"
        subtitle="1. Choose exam  ·  2. Upload  ·  3. Done"
        showBack
        rightAction={
          flowStep === 1 ? (
            <TouchableOpacity
              onPress={() => setModalVisible(true)}
              style={[styles.addHeaderBtn, { backgroundColor: theme.primary }]}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.addHeaderText}>New</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => {
                setFlowStep(1);
                setFlowPreset(null);
                setFlowResult(null);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.changeStepLink, { color: theme.primary }]}>Change</Text>
            </TouchableOpacity>
          )
        }
      />

      {/* Stepper indicator */}
      <View style={[styles.stepperRow, { backgroundColor: theme.surfaceSubtle }]}>
        {[
          { num: 1, label: 'Choose exam' },
          { num: 2, label: 'Upload photo' },
          { num: 3, label: 'Done' },
        ].map((step) => {
          const active = flowStep === step.num;
          const completed = flowStep > step.num;
          return (
            <View key={step.num} style={styles.stepChip}>
              <View
                style={[
                  styles.stepCircle,
                  {
                    backgroundColor: active || completed ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text style={styles.stepCircleText}>
                  {completed ? '✓' : step.num}
                </Text>
              </View>
              <Text
                style={[
                  styles.stepLabel,
                  { color: active || completed ? theme.text : theme.textMuted },
                ]}
              >
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {flowStep === 1 && (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryScroll}
            >
              {CATEGORY_TABS.map((tab) => {
                const isSelected = activeCategory === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    onPress={() => setActiveCategory(tab.id)}
                    style={[
                      styles.categoryPill,
                      {
                        backgroundColor: isSelected ? theme.primary : theme.surface,
                        borderColor: isSelected ? theme.primary : theme.cardBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryText,
                        { color: isSelected ? '#FFFFFF' : theme.textSecondary },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.presetsList}>
              {filteredPresets.map((preset) => (
                <Card key={preset.id} style={styles.presetCard}>
                  <View style={styles.presetTopRow}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.titleBadgeRow}>
                        <Text style={[styles.presetTitle, { color: theme.text }]}>{preset.title}</Text>
                        <Badge
                          variant={preset.isCustom ? 'primary' : 'default'}
                          size="sm"
                          label={preset.isCustom ? 'Custom' : 'Standard'}
                        />
                      </View>
                      <Text style={[styles.presetDesc, { color: theme.textSecondary }]}>
                        {preset.description}
                      </Text>
                    </View>

                    {preset.isCustom && (
                      <TouchableOpacity
                        onPress={() => handleDelete(preset.id, preset.title)}
                        style={styles.delBtn}
                      >
                        <Ionicons name="trash-outline" size={18} color={theme.danger} />
                      </TouchableOpacity>
                    )}
                  </View>

                  <View style={styles.specsRow}>
                    <View style={[styles.specPill, { backgroundColor: theme.surfaceSubtle }]}>
                      <Text style={[styles.specText, { color: theme.text }]}>
                        {preset.width} × {preset.height} {preset.unit}
                      </Text>
                    </View>
                    <View style={[styles.specPill, { backgroundColor: theme.surfaceSubtle }]}>
                      <Text style={[styles.specText, { color: theme.text }]}>{preset.dpi} DPI</Text>
                    </View>
                    {preset.maxSizeKB && (
                      <View style={[styles.specPill, { backgroundColor: theme.surfaceSubtle }]}>
                        <Text style={[styles.specText, { color: theme.text }]}>
                          Max {preset.maxSizeKB} KB
                        </Text>
                      </View>
                    )}
                  </View>

                  <Button
                    title="Select & upload photo"
                    variant="secondary"
                    size="sm"
                    icon={<Ionicons name="arrow-forward" size={16} color={theme.text} />}
                    onPress={() => handleSelectExam(preset)}
                    style={{ marginTop: 10 }}
                  />
                </Card>
              ))}
            </View>
          </>
        )}

        {flowStep === 2 && flowPreset && (
          <View style={[styles.flowCard, { backgroundColor: theme.surface }, shadows.card]}>
            <View style={[styles.flowBadge, { backgroundColor: theme.badgeBg }]}>
              <Text style={[styles.flowBadgeText, { color: theme.primary }]}>
                {flowPreset.width} × {flowPreset.height} {flowPreset.unit} · {flowPreset.dpi} DPI · Max{' '}
                {flowPreset.maxSizeKB || 100} KB
              </Text>
            </View>
            <Text style={[styles.flowTitle, { color: theme.text }]}>{flowPreset.title}</Text>
            <Text style={[styles.flowSub, { color: theme.textSecondary }]}>
              Upload your photo and FormFit will crop, resize, embed DPI, and compress it automatically.
            </Text>

            {flowProcessing ? (
              <View style={styles.flowLoadingBox}>
                <ActivityIndicator size="large" color={theme.primary} />
                <Text style={[styles.flowLoadingText, { color: theme.textSecondary }]}>
                  Preparing portal photo on your device...
                </Text>
              </View>
            ) : (
              <View style={styles.flowActionRow}>
                <TouchableOpacity
                  onPress={() => handleRunExamUpload(false)}
                  activeOpacity={0.85}
                  style={[styles.flowPrimaryBtn, { backgroundColor: theme.primary }]}
                >
                  <Ionicons name="images-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.flowPrimaryBtnText}>Choose gallery</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleRunExamUpload(true)}
                  activeOpacity={0.85}
                  style={[styles.flowSecondaryBtn, { backgroundColor: theme.surfaceSubtle }]}
                >
                  <Ionicons name="camera-outline" size={18} color={theme.text} />
                  <Text style={[styles.flowSecondaryBtnText, { color: theme.text }]}>Take photo</Text>
                </TouchableOpacity>
              </View>
            )}

            <TouchableOpacity
              onPress={() =>
                router.push({
                  pathname: '/(tabs)/photo',
                  params: { presetId: flowPreset.id },
                })
              }
              style={styles.advancedTuneLink}
            >
              <Text style={[styles.advancedTuneText, { color: theme.primary }]}>
                Or open in full Photo studio →
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {flowStep === 3 && flowResult && flowPreset && (
          <View style={[styles.flowCard, { backgroundColor: theme.surface }, shadows.card]}>
            <View style={[styles.donePreviewFrame, { backgroundColor: theme.surfaceSubtle }]}>
              <Image
                source={{ uri: flowResult.uri }}
                style={styles.donePreviewImg}
                resizeMode="contain"
              />
            </View>

            <Text style={[styles.flowTitle, { color: theme.text, marginTop: 14 }]}>
              Ready for upload
            </Text>
            <Text style={[styles.flowSub, { color: theme.textSecondary }]}>
              {flowPreset.title} · {flowResult.width} × {flowResult.height} px · {flowResult.sizeFormatted}
            </Text>

            <View style={styles.flowActionRow}>
              <TouchableOpacity
                onPress={() => handleSaveFlowResult(false)}
                activeOpacity={0.85}
                style={[styles.flowPrimaryBtn, { backgroundColor: theme.primary }]}
              >
                <Ionicons name="download-outline" size={18} color="#FFFFFF" />
                <Text style={styles.flowPrimaryBtnText}>Save to Docs</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleSaveFlowResult(true)}
                activeOpacity={0.85}
                style={[styles.flowSecondaryBtn, { backgroundColor: theme.surfaceSubtle }]}
              >
                <Ionicons name="share-social-outline" size={18} color={theme.text} />
                <Text style={[styles.flowSecondaryBtnText, { color: theme.text }]}>Share</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => {
                setFlowStep(2);
                setFlowResult(null);
              }}
              style={styles.advancedTuneLink}
            >
              <Text style={[styles.advancedTuneText, { color: theme.textSecondary }]}>
                Upload a different photo
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Modal: Create custom preset */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Create custom preset</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={22} color={theme.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.modalField}>
                <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Preset name</Text>
                <TextInput
                  value={newTitle}
                  onChangeText={setNewTitle}
                  placeholder="e.g. State exam photo"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.modalInput, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                />
              </View>

              <View style={styles.modalField}>
                <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Description</Text>
                <TextInput
                  value={newDesc}
                  onChangeText={setNewDesc}
                  placeholder="e.g. White background, 20-50 KB"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.modalInput, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                />
              </View>

              <View style={styles.rowFields}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Width</Text>
                  <TextInput
                    value={newWidth}
                    onChangeText={setNewWidth}
                    keyboardType="numeric"
                    style={[styles.modalInput, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Height</Text>
                  <TextInput
                    value={newHeight}
                    onChangeText={setNewHeight}
                    keyboardType="numeric"
                    style={[styles.modalInput, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Unit</Text>
                  <TextInput
                    value={newUnit}
                    onChangeText={setNewUnit}
                    style={[styles.modalInput, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                  />
                </View>
              </View>

              <View style={styles.rowFields}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Min KB</Text>
                  <TextInput
                    value={newMinKB}
                    onChangeText={setNewMinKB}
                    keyboardType="numeric"
                    style={[styles.modalInput, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Max KB</Text>
                  <TextInput
                    value={newMaxKB}
                    onChangeText={setNewMaxKB}
                    keyboardType="numeric"
                    style={[styles.modalInput, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>DPI</Text>
                  <TextInput
                    value={newDpi}
                    onChangeText={setNewDpi}
                    keyboardType="numeric"
                    style={[styles.modalInput, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
                  />
                </View>
              </View>

              <Button
                title="Save preset"
                variant="primary"
                onPress={handleCreate}
                style={{ marginTop: 16, marginBottom: 20 }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <ImageFilterBridge ref={bridgeRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  addHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  addHeaderText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  changeStepLink: {
    fontSize: 13,
    fontWeight: '700',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginHorizontal: 16,
    marginBottom: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  stepChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  categoryScroll: {
    paddingBottom: 14,
    gap: 8,
  },
  categoryPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  categoryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  presetsList: {
    gap: 12,
  },
  presetCard: {
    padding: 16,
  },
  presetTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  presetTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  presetDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  delBtn: {
    padding: 4,
  },
  specsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  specPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  specText: {
    fontSize: 11,
    fontWeight: '600',
  },
  flowCard: {
    borderRadius: 22,
    padding: 20,
    alignItems: 'center',
  },
  flowBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginBottom: 12,
  },
  flowBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  flowTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  flowSub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 20,
  },
  flowLoadingBox: {
    paddingVertical: 24,
    alignItems: 'center',
    gap: 10,
  },
  flowLoadingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  flowActionRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  flowPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: 13,
  },
  flowPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  flowSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: 13,
  },
  flowSecondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  advancedTuneLink: {
    marginTop: 14,
    paddingVertical: 4,
  },
  advancedTuneText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  donePreviewFrame: {
    width: '100%',
    height: 210,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donePreviewImg: {
    width: '92%',
    height: '92%',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalField: {
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  modalInput: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  rowFields: {
    flexDirection: 'row',
    marginBottom: 12,
  },
});
