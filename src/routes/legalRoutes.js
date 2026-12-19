import express from 'express';
import { fileURLToPath } from 'node:url';

const router = express.Router();
for (const file of ['privacy.html', 'terms.html', 'support.html', 'refund.html', 'site.css', 'mark.svg']) {
  const path = fileURLToPath(new URL('../../website/' + file, import.meta.url));
  router.get('/' + file.replace('.html', ''), (_req, res) => res.sendFile(path));
}
export default router;
