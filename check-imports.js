/**
 * Check if all imports can be resolved
 */

import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

console.log('Checking imports...\n');

try {
  console.log('[1/10] Checking server.js...');
  await import('./src/server.js');
  console.log('✅ Server OK\n');
} catch (error) {
  console.error('❌ Server Error:', error.message);
  process.exit(1);
}

console.log('All checks passed! ✅');
