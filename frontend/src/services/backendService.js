/**
 * FormFit Backend Service
 * Connectivity checking & initialization per FRONTEND_INTEGRATION.md
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_ENDPOINTS, EMULATOR_URL } from '../config/api';
import { fetchAndCacheConfig } from './configService';

export const checkBackendConnection = async () => {
  const targets = [
    API_ENDPOINTS.HEALTH,
    `${EMULATOR_URL}/api/v1/health`,
  ];

  for (const targetUrl of targets) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const response = await fetch(targetUrl, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          console.log('✅ Backend connected:', data.data);
          await AsyncStorage.setItem('backend_status', 'online');
          return { online: true, data: data.data, targetUrl };
        }
      }
    } catch (error) {
      // Continue to next URL attempt
    }
  }

  console.log('⚠️ Backend offline, running in autonomous offline mode');
  await AsyncStorage.setItem('backend_status', 'offline');
  return { online: false, error: 'Could not connect to FormFit server' };
};

/**
 * Call on application start
 */
export const initializeApp = async () => {
  const backendStatus = await checkBackendConnection();

  if (backendStatus.online) {
    await fetchAndCacheConfig();
  }

  return backendStatus;
};

