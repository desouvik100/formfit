import React, { useRef, useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  PanResponder,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';

export default function CustomSlider({
  min = 5,
  max = 1000,
  step = 1,
  value = 50,
  onChange,
  unit = 'KB',
  disabled = false,
  trackHeight = 8,
  thumbSize = 24,
}) {
  const { theme } = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const trackWidthRef = useRef(0);
  const trackPageXRef = useRef(0);
  const trackRef = useRef(null);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    trackWidthRef.current = trackWidth;
  }, [trackWidth]);

  const clampValue = useCallback(
    (val) => {
      const safeMin = Number(min) || 0;
      const safeMax = Math.max(safeMin + 1, Number(max) || safeMin + 1);
      const clamped = Math.max(safeMin, Math.min(safeMax, val));
      if (step <= 0) return clamped;
      const stepped = Math.round((clamped - safeMin) / step) * step + safeMin;
      return Math.max(safeMin, Math.min(safeMax, stepped));
    },
    [min, max, step]
  );

  const handleTouch = useCallback(
    (pageX, locationXFallback = null) => {
      const width = trackWidthRef.current;
      if (width <= 0) return;

      let relativeX;
      if (trackPageXRef.current > 0 || locationXFallback === null) {
        relativeX = pageX - trackPageXRef.current;
      } else {
        relativeX = locationXFallback;
      }

      const clampedX = Math.max(0, Math.min(width, relativeX));
      const ratio = clampedX / width;
      const rawVal = min + ratio * (max - min);
      onChange?.(clampValue(rawVal));
    },
    [min, max, clampValue, onChange]
  );

  // Always point PanResponder at latest closure (fixes stale min/max when image updates)
  const latestRef = useRef({ disabled, handleTouch });
  useEffect(() => {
    latestRef.current = { disabled, handleTouch };
  }, [disabled, handleTouch]);

  const measureTrack = useCallback((cb) => {
    if (trackRef.current && typeof trackRef.current.measure === 'function') {
      trackRef.current.measure((x, y, width, height, pageX) => {
        if (width > 0) {
          trackWidthRef.current = width;
          trackPageXRef.current = pageX;
        }
        if (cb) cb();
      });
    } else if (cb) {
      cb();
    }
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !latestRef.current.disabled,
      onStartShouldSetPanResponderCapture: () => !latestRef.current.disabled,
      onMoveShouldSetPanResponder: () => !latestRef.current.disabled,
      onMoveShouldSetPanResponderCapture: () => !latestRef.current.disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        if (latestRef.current.disabled) return;
        isDraggingRef.current = true;
        const pageX = evt.nativeEvent.pageX;
        const locX = evt.nativeEvent.locationX;
        measureTrack(() => {
          latestRef.current.handleTouch(pageX, locX);
        });
      },
      onPanResponderMove: (evt) => {
        if (latestRef.current.disabled || !isDraggingRef.current) return;
        latestRef.current.handleTouch(evt.nativeEvent.pageX, evt.nativeEvent.locationX);
      },
      onPanResponderRelease: () => {
        isDraggingRef.current = false;
      },
      onPanResponderTerminate: () => {
        isDraggingRef.current = false;
      },
    })
  ).current;

  const safeSpan = Math.max(1, max - min);
  const percentage = Math.max(0, Math.min(1, (value - min) / safeSpan));

  return (
    <View style={styles.container}>
      <View
        ref={trackRef}
        style={[styles.touchZone, { height: Math.max(44, thumbSize + 18) }]}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0) setTrackWidth(w);
          measureTrack();
        }}
        {...panResponder.panHandlers}
      >
        <View
          pointerEvents="none"
          style={[
            styles.inactiveTrack,
            {
              height: trackHeight,
              borderRadius: trackHeight / 2,
              backgroundColor: theme.isDark ? '#25293A' : '#E5E7F0',
            },
          ]}
        >
          <View
            style={[
              styles.activeTrack,
              {
                width: `${percentage * 100}%`,
                height: trackHeight,
                borderRadius: trackHeight / 2,
                backgroundColor: theme.primary,
              },
            ]}
          />
        </View>

        {trackWidth > 0 && (
          <View
            pointerEvents="none"
            style={[
              styles.thumb,
              {
                width: thumbSize,
                height: thumbSize,
                borderRadius: thumbSize / 2,
                left: Math.max(0, Math.min(trackWidth - thumbSize, percentage * trackWidth - thumbSize / 2)),
                backgroundColor: '#FFFFFF',
                borderColor: theme.primary,
                borderWidth: 3.5,
                shadowColor: theme.primary,
              },
            ]}
          />
        )}
      </View>

      <View style={styles.labelRow}>
        <Text style={[styles.minMaxText, { color: theme.textMuted }]}>
          {min} {unit}
        </Text>
        <Text style={[styles.minMaxText, { color: theme.textMuted }]}>
          {max >= 1000 ? `${(max / 1000).toFixed(1).replace(/\.0$/, '')} MB` : `${max} ${unit}`}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingVertical: 2,
  },
  touchZone: {
    justifyContent: 'center',
    position: 'relative',
  },
  inactiveTrack: {
    width: '100%',
    overflow: 'hidden',
  },
  activeTrack: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  thumb: {
    position: 'absolute',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 4,
    elevation: 4,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  minMaxText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
