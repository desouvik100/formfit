/**
 * On-Device DOCX Parser & HTML Renderer for DocSahayak
 * Reads OOXML (.docx) entirely locally using pure-JS ZIP + XML parsing.
 * Supports paragraphs, headings, bold/italic/underline/strike, colors, alignment,
 * ordered & bullet lists, tables (including gridSpan & shading), and embedded PNG/JPG/GIF images.
 * Also classifies encrypted, legacy .doc, large, corrupted, or unsupported elements clearly.
 */

import { readZipArchive, uint8ToBase64 } from '../utils/zipUtils.js';

export const MAX_LOCAL_DOCX_BYTES = 25 * 1024 * 1024; // 25 MB safety limit

const createDocError = (code, title, message) => {
  const err = new Error(message);
  err.code = code;
  err.title = title;
  return err;
};

const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const decodeXmlEntities = (str) =>
  String(str || '').replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (_, entity) => {
    if (entity === 'amp') return '&';
    if (entity === 'lt') return '<';
    if (entity === 'gt') return '>';
    if (entity === 'quot') return '"';
    if (entity === 'apos') return "'";
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const cp = parseInt(entity.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    }
    if (entity.startsWith('#')) {
      const cp = parseInt(entity.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    }
    return `&${entity};`;
  });

/**
 * Lightweight, zero-dependency XML tree parser handling namespaces & attributes.
 */
export const parseXmlTree = (xmlString) => {
  const root = { tag: '#root', local: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const src = String(xmlString || '');
  let i = 0;
  const len = src.length;

  while (i < len) {
    const lt = src.indexOf('<', i);
    if (lt < 0) {
      const tail = decodeXmlEntities(src.slice(i));
      if (tail) stack[stack.length - 1].children.push({ tag: '#text', local: '#text', text: tail });
      break;
    }

    if (lt > i) {
      const txt = decodeXmlEntities(src.slice(i, lt));
      if (txt) stack[stack.length - 1].children.push({ tag: '#text', local: '#text', text: txt });
    }

    // Comments <!-- -->
    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      i = end < 0 ? len : end + 3;
      continue;
    }

    // Processing instruction <?xml ...?>
    if (src.startsWith('<?', lt)) {
      const end = src.indexOf('?>', lt + 2);
      i = end < 0 ? len : end + 2;
      continue;
    }

    // CDATA <![CDATA[...]]>
    if (src.startsWith('<![CDATA[', lt)) {
      const end = src.indexOf(']]>', lt + 9);
      const content = end < 0 ? src.slice(lt + 9) : src.slice(lt + 9, end);
      stack[stack.length - 1].children.push({ tag: '#text', local: '#text', text: content });
      i = end < 0 ? len : end + 3;
      continue;
    }

    // Find matching '>' outside quotes
    let gt = lt + 1;
    let quote = null;
    while (gt < len) {
      const ch = src[gt];
      if (quote) {
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'") quote = ch;
        else if (ch === '>') break;
      }
      gt++;
    }
    if (gt >= len) break;

    const rawTag = src.slice(lt + 1, gt).trim();
    i = gt + 1;

    if (!rawTag || rawTag.startsWith('!')) continue;

    if (rawTag.startsWith('/')) {
      const closeName = rawTag.slice(1).trim();
      const closeLocal = closeName.includes(':') ? closeName.split(':')[1] : closeName;
      for (let s = stack.length - 1; s >= 1; s--) {
        if (stack[s].tag === closeName || stack[s].local === closeLocal) {
          stack.length = s;
          break;
        }
      }
      continue;
    }

    const selfClosing = rawTag.endsWith('/');
    const tagBody = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;

    const wsIdx = tagBody.search(/[\s\t\r\n]/);
    const fullName = wsIdx < 0 ? tagBody : tagBody.slice(0, wsIdx);
    const localName = fullName.includes(':') ? fullName.split(':')[1] : fullName;

    const attrs = {};
    if (wsIdx >= 0) {
      const attrStr = tagBody.slice(wsIdx + 1);
      const attrRe = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let match;
      while ((match = attrRe.exec(attrStr)) !== null) {
        const key = match[1];
        const val = decodeXmlEntities(match[2] !== undefined ? match[2] : match[3] || '');
        attrs[key] = val;
        const shortKey = key.includes(':') ? key.split(':')[1] : key;
        if (!(shortKey in attrs)) attrs[shortKey] = val;
      }
    }

    const node = {
      tag: fullName,
      local: localName,
      attrs,
      children: [],
    };

    stack[stack.length - 1].children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }

  return root;
};

const findChild = (node, localName) =>
  node?.children?.find((c) => c.local === localName) || null;

const findChildren = (node, localName) =>
  node?.children?.filter((c) => c.local === localName) || [];

const hasDescendant = (node, localName) => {
  if (!node?.children) return false;
  for (const child of node.children) {
    if (child.local === localName) return true;
    if (hasDescendant(child, localName)) return true;
  }
  return false;
};

const getAttrVal = (node, attrLocal) => {
  if (!node?.attrs) return null;
  if (attrLocal in node.attrs) return node.attrs[attrLocal];
  return null;
};

/**
 * Inspect first bytes to detect OLE2 encrypted files or legacy binary .doc documents.
 */
const detectBinarySignature = (bytes) => {
  const isOle2 =
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1;

  if (!isOle2) return null;

  // Check UTF-16LE directory entry names inside first 64KB
  const probeLen = Math.min(bytes.length, 65536);
  let asciiNoNulls = '';
  for (let i = 0; i < probeLen; i++) {
    if (bytes[i] >= 32 && bytes[i] <= 126) {
      asciiNoNulls += String.fromCharCode(bytes[i]);
    }
  }

  if (asciiNoNulls.includes('EncryptedPackage') || asciiNoNulls.includes('EncryptionInfo')) {
    return 'ENCRYPTED_OLE';
  }
  return 'LEGACY_DOC';
};

const getImageMimeFromPath = (path) => {
  const ext = (path || '').split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'bmp') return 'image/bmp';
  return null;
};

const parseRelationships = (zip) => {
  const relMap = new Map();
  const relEntry = zip.get('word/_rels/document.xml.rels');
  if (!relEntry) return relMap;

  const tree = parseXmlTree(relEntry.getText());
  const relsNode = findChild(tree, 'Relationships') || tree;
  for (const rel of findChildren(relsNode, 'Relationship')) {
    const id = rel.attrs.Id;
    const target = rel.attrs.Target || '';
    const type = rel.attrs.Type || '';
    const targetMode = rel.attrs.TargetMode || '';
    if (id) {
      const normalizedPath = target.startsWith('/')
        ? target.slice(1)
        : target.startsWith('word/')
        ? target
        : `word/${target.replace(/^\.\//, '')}`;
      relMap.set(id, { id, target, normalizedPath, type, targetMode });
    }
  }
  return relMap;
};

const parseNumbering = (zip) => {
  const abstractMap = new Map(); // abstractNumId -> { [ilvl]: { numFmt, lvlText } }
  const numMap = new Map(); // numId -> abstractNumId

  const entry = zip.get('word/numbering.xml');
  if (!entry) return { abstractMap, numMap };

  const tree = parseXmlTree(entry.getText());
  const root = findChild(tree, 'numbering') || tree;

  for (const abs of findChildren(root, 'abstractNum')) {
    const absId = getAttrVal(abs, 'abstractNumId');
    if (!absId) continue;
    const levels = {};
    for (const lvl of findChildren(abs, 'lvl')) {
      const ilvl = getAttrVal(lvl, 'ilvl') || '0';
      const fmtNode = findChild(lvl, 'numFmt');
      const txtNode = findChild(lvl, 'lvlText');
      levels[ilvl] = {
        numFmt: getAttrVal(fmtNode, 'val') || 'bullet',
        lvlText: getAttrVal(txtNode, 'val') || '•',
      };
    }
    abstractMap.set(absId, levels);
  }

  for (const num of findChildren(root, 'num')) {
    const numId = getAttrVal(num, 'numId');
    const absRef = findChild(num, 'abstractNumId');
    const absId = getAttrVal(absRef, 'val');
    if (numId && absId) numMap.set(numId, absId);
  }

  return { abstractMap, numMap };
};

const parseStyles = (zip) => {
  const styleMap = new Map();
  const entry = zip.get('word/styles.xml');
  if (!entry) return styleMap;

  const tree = parseXmlTree(entry.getText());
  const root = findChild(tree, 'styles') || tree;

  for (const st of findChildren(root, 'style')) {
    const styleId = getAttrVal(st, 'styleId');
    if (!styleId) continue;
    const nameNode = findChild(st, 'name');
    const pPr = findChild(st, 'pPr');
    const outlineNode = findChild(pPr, 'outlineLvl');
    const numPr = findChild(pPr, 'numPr');
    const numIdNode = findChild(numPr, 'numId');
    styleMap.set(styleId, {
      id: styleId,
      name: getAttrVal(nameNode, 'val') || styleId,
      outlineLvl: outlineNode ? parseInt(getAttrVal(outlineNode, 'val'), 10) : null,
      numId: numIdNode ? getAttrVal(numIdNode, 'val') : null,
    });
  }
  return styleMap;
};

const resolveHeadingTag = (pStyleVal, styleMap, outlineVal) => {
  if (outlineVal !== null && !Number.isNaN(outlineVal)) {
    const lvl = Math.min(Math.max(outlineVal + 1, 1), 6);
    return `h${lvl}`;
  }
  const styleMeta = pStyleVal ? styleMap.get(pStyleVal) : null;
  if (styleMeta && styleMeta.outlineLvl !== null && !Number.isNaN(styleMeta.outlineLvl)) {
    const lvl = Math.min(Math.max(styleMeta.outlineLvl + 1, 1), 6);
    return `h${lvl}`;
  }

  const label = `${pStyleVal || ''} ${styleMeta?.name || ''}`.toLowerCase();
  if (label.includes('heading1') || label.includes('heading 1') || label === 'title') return 'h1';
  if (label.includes('heading2') || label.includes('heading 2') || label === 'subtitle') return 'h2';
  if (label.includes('heading3') || label.includes('heading 3')) return 'h3';
  if (label.includes('heading4') || label.includes('heading 4')) return 'h4';
  if (label.includes('heading5') || label.includes('heading 5')) return 'h5';
  if (label.includes('heading6') || label.includes('heading 6')) return 'h6';
  return 'p';
};

const isBoolPropOn = (propNode) => {
  if (!propNode) return false;
  const val = getAttrVal(propNode, 'val');
  if (val === '0' || val === 'false' || val === 'off') return false;
  return true;
};

const HIGHLIGHT_COLOR_MAP = {
  yellow: '#FEF08A',
  green: '#BBF7D0',
  cyan: '#A5F3FC',
  magenta: '#FBCFE8',
  blue: '#BFDBFE',
  red: '#FECACA',
  darkBlue: '#93C5FD',
  darkCyan: '#99F6E4',
  darkGreen: '#A7F3D0',
  darkYellow: '#FDE68A',
  lightGray: '#E5E7EB',
};

/**
 * Parse a .docx binary Uint8Array cleanly into HTML + warnings metadata on-device.
 */
export const parseDocxToHtml = (bytes, options = {}) => {
  try {
    return renderDocx(bytes, options);
  } catch (err) {
    if (err?.code === 'ZIP_TOO_LARGE') {
      throw createDocError('FILE_TOO_LARGE', 'Document too large', 'Try a smaller Word document or open it in another app.');
    }
    throw err;
  }
};

function renderDocx(bytes, options) {
  const { isDark = false } = options;

  if (!(bytes instanceof Uint8Array) || bytes.length < 16) {
    throw createDocError(
      'CORRUPTED_FILE',
      'Could not open document',
      'This file appears to be empty or corrupted.'
    );
  }

  if (bytes.length > MAX_LOCAL_DOCX_BYTES) {
    const sizeMb = (bytes.length / (1024 * 1024)).toFixed(1);
    throw createDocError(
      'FILE_TOO_LARGE',
      'File is too large',
      `This document is ${sizeMb} MB (on-device preview limit is 25 MB). Convert or split the file first to view it smoothly.`
    );
  }

  const binSig = detectBinarySignature(bytes);
  if (binSig === 'ENCRYPTED_OLE') {
    throw createDocError(
      'PASSWORD_PROTECTED',
      'Password required',
      'This Word document is password-protected or encrypted. Remove its password in Word or LibreOffice before opening it here.'
    );
  }
  if (binSig === 'LEGACY_DOC') {
    throw createDocError(
      'UNSUPPORTED_FILE',
      'Legacy .doc format',
      'Classic binary .doc files cannot be rendered directly on-device. Save as .docx or use Word to PDF to view it.'
    );
  }

  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw createDocError(
      'CORRUPTED_FILE',
      'Invalid Word file',
      'This file is not a valid .docx document or its header is corrupted.'
    );
  }

  let zip;
  try {
    zip = readZipArchive(bytes);
  } catch (err) {
    if (err?.code === 'ZIP_TOO_LARGE') throw err;
    if (err?.code === 'ZIP_ENCRYPTED') {
      throw createDocError(
        'PASSWORD_PROTECTED',
        'Password required',
        'This file is password-protected and cannot be opened on-device.'
      );
    }
    throw createDocError(
      'CORRUPTED_FILE',
      'Damaged archive',
      err?.message || 'This .docx archive appears corrupted.'
    );
  }

  const docEntry = zip.get('word/document.xml');
  if (!docEntry) {
    if (zip.has('xl/workbook.xml') || zip.has('ppt/presentation.xml')) {
      throw createDocError(
        'UNSUPPORTED_FILE',
        'Unsupported Office format',
        'DocSahayak Document Viewer opens Word (.docx) and PDF files. Spreadsheets and presentations are not supported.'
      );
    }
    throw createDocError(
      'CORRUPTED_FILE',
      'Missing document body',
      'The .docx file is missing word/document.xml and cannot be displayed.'
    );
  }

  const relMap = parseRelationships(zip);
  const numbering = parseNumbering(zip);
  const styleMap = parseStyles(zip);

  let docXmlText = '';
  try {
    docXmlText = docEntry.getText();
  } catch (err) {
    if (err?.code === 'ZIP_TOO_LARGE') throw err;
    throw createDocError(
      'CORRUPTED_FILE',
      'Unreadable document content',
      'Could not decompress the document text inside this .docx file.'
    );
  }

  const docTree = parseXmlTree(docXmlText);
  const documentNode = findChild(docTree, 'document') || docTree;
  const bodyNode = findChild(documentNode, 'body');

  if (!bodyNode) {
    throw createDocError(
      'CORRUPTED_FILE',
      'Empty or damaged document',
      'Could not locate the body inside this Word document.'
    );
  }

  const unsupportedReasons = new Set();
  const archiveFiles = zip.listFiles();
  if (archiveFiles.some((f) => /^word\/header\d*\.xml$/i.test(f) || /^word\/footer\d*\.xml$/i.test(f))) {
    unsupportedReasons.add('headers/footers');
  }
  if (archiveFiles.some((f) => f.startsWith('word/charts/') || f.startsWith('word/diagrams/'))) {
    unsupportedReasons.add('charts/SmartArt');
  }

  const sectPr = findChild(bodyNode, 'sectPr');
  const colsNode = findChild(sectPr, 'cols');
  const colCount = parseInt(getAttrVal(colsNode, 'num') || '1', 10);
  if (colCount > 1) {
    unsupportedReasons.add('multi-column layout');
  }

  const mediaCache = new Map();
  let imageCount = 0;
  let tableCount = 0;
  let paragraphCount = 0;
  let listCount = 0;

  const getDataUriForRelId = (relId) => {
    if (!relId) return null;
    if (mediaCache.has(relId)) return mediaCache.get(relId);

    const rel = relMap.get(relId);
    if (!rel || rel.targetMode === 'External') return null;

    const entry = zip.get(rel.normalizedPath);
    if (!entry) return null;

    const mime = getImageMimeFromPath(rel.normalizedPath);
    if (!mime) {
      unsupportedReasons.add('vector/EMF graphics');
      mediaCache.set(relId, null);
      return null;
    }

    const base64 = uint8ToBase64(entry.getBytes());
    const dataUri = `data:${mime};base64,${base64}`;
    mediaCache.set(relId, dataUri);
    return dataUri;
  };

  const renderRunContent = (runNode) => {
    const rPr = findChild(runNode, 'rPr');
    const isBold = isBoolPropOn(findChild(rPr, 'b'));
    const isItalic = isBoolPropOn(findChild(rPr, 'i'));
    const uNode = findChild(rPr, 'u');
    const isUnderline = uNode && getAttrVal(uNode, 'val') !== 'none';
    const isStrike = isBoolPropOn(findChild(rPr, 'strike')) || isBoolPropOn(findChild(rPr, 'dstrike'));
    const vertNode = findChild(rPr, 'vertAlign');
    const vertVal = getAttrVal(vertNode, 'val');
    const colorNode = findChild(rPr, 'color');
    const colorVal = getAttrVal(colorNode, 'val');
    const szNode = findChild(rPr, 'sz');
    const szHalfPt = szNode ? parseInt(getAttrVal(szNode, 'val'), 10) : NaN;
    const highlightNode = findChild(rPr, 'highlight');
    const highlightVal = getAttrVal(highlightNode, 'val');

    const inlineParts = [];

    for (const child of runNode.children || []) {
      const local = child.local;
      if (local === 't' || local === 'delText' || local === 'instrText') {
        const textVal = (child.children || []).map((c) => c.text || '').join('');
        inlineParts.push(escapeHtml(textVal));
      } else if (local === 'tab') {
        inlineParts.push('&emsp;&emsp;');
      } else if (local === 'br') {
        const brType = getAttrVal(child, 'type');
        if (brType === 'page') {
          inlineParts.push('<hr class="doc-page-break" />');
        } else {
          inlineParts.push('<br />');
        }
      } else if (local === 'cr') {
        inlineParts.push('<br />');
      } else if (local === 'noBreakHyphen') {
        inlineParts.push('&#8209;');
      } else if (local === 'drawing' || local === 'pict') {
        if (hasDescendant(child, 'txbxContent')) {
          unsupportedReasons.add('floating text boxes');
        }
        if (hasDescendant(child, 'chart') || hasDescendant(child, 'relIds')) {
          unsupportedReasons.add('charts/SmartArt');
        }
        if (hasDescendant(child, 'anchor')) {
          unsupportedReasons.add('floating positioned graphics');
        }

        const imgs = [];
        const walkImages = (n) => {
          if (!n) return;
          if (n.local === 'blip' || n.local === 'imagedata') {
            const relId = getAttrVal(n, 'embed') || getAttrVal(n, 'id') || getAttrVal(n, 'link');
            const src = getDataUriForRelId(relId);
            if (src) {
              imageCount++;
              imgs.push(`<img class="doc-img" src="${src}" alt="Document image" />`);
            }
          }
          for (const sub of n.children || []) walkImages(sub);
        };
        walkImages(child);
        if (imgs.length > 0) inlineParts.push(imgs.join(''));
      } else if (local === 'footnoteReference' || local === 'endnoteReference') {
        unsupportedReasons.add('footnotes/endnotes');
        const fnId = getAttrVal(child, 'id') || '*';
        inlineParts.push(`<sup>[${escapeHtml(fnId)}]</sup>`);
      } else if (local === 'sym') {
        inlineParts.push('•');
      }
    }

    let out = inlineParts.join('');
    if (!out) return '';

    const styles = [];
    if (colorVal && /^[0-9a-fA-F]{6}$/.test(colorVal) && colorVal.toLowerCase() !== 'auto') {
      // Avoid invisible pure-black or pure-white clash on dark theme by softening dark ink in dark mode
      if (isDark && colorVal.toLowerCase() === '000000') {
        styles.push('color:#E2E8F0');
      } else {
        styles.push(`color:#${colorVal}`);
      }
    }
    if (highlightVal && HIGHLIGHT_COLOR_MAP[highlightVal]) {
      styles.push(`background-color:${HIGHLIGHT_COLOR_MAP[highlightVal]};color:#111827;padding:0 2px;border-radius:2px`);
    }
    if (!Number.isNaN(szHalfPt) && szHalfPt > 0 && szHalfPt !== 22 && szHalfPt !== 24) {
      const pt = Math.min(Math.max(szHalfPt / 2, 8), 42);
      styles.push(`font-size:${pt}pt`);
    }

    if (isBold) out = `<strong>${out}</strong>`;
    if (isItalic) out = `<em>${out}</em>`;
    if (isUnderline) out = `<u>${out}</u>`;
    if (isStrike) out = `<s>${out}</s>`;
    if (vertVal === 'superscript') out = `<sup>${out}</sup>`;
    if (vertVal === 'subscript') out = `<sub>${out}</sub>`;

    if (styles.length > 0) {
      out = `<span style="${styles.join(';')}">${out}</span>`;
    }
    return out;
  };

  const renderParagraph = (pNode, inTable = false) => {
    const pPr = findChild(pNode, 'pPr');
    const pStyleNode = findChild(pPr, 'pStyle');
    const pStyleVal = getAttrVal(pStyleNode, 'val');
    const jcNode = findChild(pPr, 'jc');
    const jcVal = getAttrVal(jcNode, 'val');
    const outlineNode = findChild(pPr, 'outlineLvl');
    const outlineVal = outlineNode ? parseInt(getAttrVal(outlineNode, 'val'), 10) : null;
    const indNode = findChild(pPr, 'ind');
    const indLeftTwips = indNode ? parseInt(getAttrVal(indNode, 'left') || '0', 10) : 0;

    // Detect equation blocks
    if (hasDescendant(pNode, 'oMath') || hasDescendant(pNode, 'oMathPara')) {
      unsupportedReasons.add('mathematical formulas');
    }

    // List info
    const pNumPr = findChild(pPr, 'numPr');
    let numId = getAttrVal(findChild(pNumPr, 'numId'), 'val');
    let ilvl = parseInt(getAttrVal(findChild(pNumPr, 'ilvl'), 'val') || '0', 10);
    if (!numId && pStyleVal && styleMap.get(pStyleVal)?.numId) {
      numId = styleMap.get(pStyleVal).numId;
    }

    const innerParts = [];
    for (const child of pNode.children || []) {
      if (child.local === 'r') {
        innerParts.push(renderRunContent(child));
      } else if (child.local === 'hyperlink') {
        const relId = getAttrVal(child, 'id');
        const rel = relId ? relMap.get(relId) : null;
        const linkRuns = findChildren(child, 'r').map(renderRunContent).join('');
        if (rel?.target) {
          innerParts.push(`<a href="${escapeHtml(rel.target)}" class="doc-link">${linkRuns || escapeHtml(rel.target)}</a>`);
        } else {
          innerParts.push(linkRuns);
        }
      } else if (child.local === 'ins') {
        innerParts.push(findChildren(child, 'r').map(renderRunContent).join(''));
      }
    }

    const innerHtml = innerParts.join('');
    paragraphCount++;

    const styleAttrs = [];
    if (jcVal === 'center') styleAttrs.push('text-align:center');
    else if (jcVal === 'right') styleAttrs.push('text-align:right');
    else if (jcVal === 'both' || jcVal === 'distribute') styleAttrs.push('text-align:justify');

    if (!numId && indLeftTwips > 0) {
      const px = Math.min(Math.round(indLeftTwips / 20), 120);
      if (px > 4) styleAttrs.push(`margin-left:${px}px`);
    }

    const shdNode = findChild(pPr, 'shd');
    const shdFill = getAttrVal(shdNode, 'fill');
    if (shdFill && /^[0-9a-fA-F]{6}$/.test(shdFill) && shdFill.toLowerCase() !== 'auto') {
      styleAttrs.push(`background-color:#${shdFill};padding:6px 10px;border-radius:6px`);
    }

    const styleAttr = styleAttrs.length > 0 ? ` style="${styleAttrs.join(';')}"` : '';

    if (numId && numId !== '0') {
      listCount++;
      const absId = numbering.numMap.get(numId);
      const lvlMeta = absId ? numbering.abstractMap.get(absId)?.[String(ilvl)] : null;
      const fmt = lvlMeta?.numFmt || 'bullet';
      const isOrdered = fmt !== 'bullet';
      const listType = isOrdered ? 'ol' : 'ul';
      const olType =
        fmt === 'lowerLetter' ? 'a' : fmt === 'upperLetter' ? 'A' : fmt === 'lowerRoman' ? 'i' : fmt === 'upperRoman' ? 'I' : '1';
      return {
        isList: true,
        listType,
        olType,
        ilvl: Math.min(Math.max(ilvl, 0), 5),
        numId,
        html: `<li${styleAttr}>${innerHtml || '&nbsp;'}</li>`,
      };
    }

    const tag = resolveHeadingTag(pStyleVal, styleMap, outlineVal);
    if (!innerHtml && !inTable) {
      return { isList: false, html: `<${tag} class="doc-spacer">&nbsp;</${tag}>` };
    }
    return { isList: false, html: `<${tag}${styleAttr}>${innerHtml || '&nbsp;'}</${tag}>` };
  };

  const renderTable = (tblNode) => {
    tableCount++;
    const rowsHtml = [];
    const trNodes = findChildren(tblNode, 'tr');

    for (let rIdx = 0; rIdx < trNodes.length; rIdx++) {
      const tr = trNodes[rIdx];
      const trPr = findChild(tr, 'trPr');
      const isHeaderRow = rIdx === 0 && Boolean(findChild(trPr, 'tblHeader'));
      const cellsHtml = [];

      for (const tc of findChildren(tr, 'tc')) {
        const tcPr = findChild(tc, 'tcPr');
        const gridSpanNode = findChild(tcPr, 'gridSpan');
        const colSpan = gridSpanNode ? parseInt(getAttrVal(gridSpanNode, 'val') || '1', 10) : 1;
        const shdNode = findChild(tcPr, 'shd');
        const fill = getAttrVal(shdNode, 'fill');

        const cellBlocks = [];
        for (const child of tc.children || []) {
          if (child.local === 'p') {
            const pRes = renderParagraph(child, true);
            cellBlocks.push(pRes.isList ? `<${pRes.listType}>${pRes.html}</${pRes.listType}>` : pRes.html);
          } else if (child.local === 'tbl') {
            cellBlocks.push(renderTable(child));
          }
        }

        const cellTag = isHeaderRow ? 'th' : 'td';
        const spanAttr = colSpan > 1 ? ` colspan="${colSpan}"` : '';
        const bgStyle =
          fill && /^[0-9a-fA-F]{6}$/.test(fill) && fill.toLowerCase() !== 'auto'
            ? ` style="background-color:#${fill};color:#111827"`
            : '';
        cellsHtml.push(`<${cellTag}${spanAttr}${bgStyle}>${cellBlocks.join('') || '&nbsp;'}</${cellTag}>`);
      }

      if (cellsHtml.length > 0) {
        rowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
      }
    }

    return `<div class="doc-table-wrap"><table class="doc-table"><tbody>${rowsHtml.join('')}</tbody></table></div>`;
  };

  // Assemble top-level body blocks while grouping consecutive list items cleanly
  const blocks = [];
  let activeList = null;

  const flushList = () => {
    if (!activeList) return;
    const typeAttr = activeList.listType === 'ol' && activeList.olType !== '1' ? ` type="${activeList.olType}"` : '';
    const indentPx = activeList.ilvl * 18;
    const marginStyle = indentPx > 0 ? ` style="margin-left:${indentPx}px"` : '';
    blocks.push(`<${activeList.listType}${typeAttr}${marginStyle}>${activeList.items.join('')}</${activeList.listType}>`);
    activeList = null;
  };

  for (const child of bodyNode.children || []) {
    if (child.local === 'p') {
      const rendered = renderParagraph(child, false);
      if (rendered.isList) {
        if (
          activeList &&
          activeList.listType === rendered.listType &&
          activeList.ilvl === rendered.ilvl &&
          activeList.numId === rendered.numId
        ) {
          activeList.items.push(rendered.html);
        } else {
          flushList();
          activeList = {
            listType: rendered.listType,
            olType: rendered.olType,
            ilvl: rendered.ilvl,
            numId: rendered.numId,
            items: [rendered.html],
          };
        }
      } else {
        flushList();
        blocks.push(rendered.html);
      }
    } else if (child.local === 'tbl') {
      flushList();
      blocks.push(renderTable(child));
    } else if (child.local === 'sdt') {
      // Structured document tag (e.g. TOC / rich text wrapper)
      flushList();
      const sdtContent = findChild(child, 'sdtContent');
      if (sdtContent) {
        for (const sub of sdtContent.children || []) {
          if (sub.local === 'p') blocks.push(renderParagraph(sub, false).html);
          else if (sub.local === 'tbl') blocks.push(renderTable(sub));
        }
      }
    }
  }
  flushList();

  const textBg = isDark ? '#0F172A' : '#FFFFFF';
  const pageBg = isDark ? '#020617' : '#F1F5F9';
  const textColor = isDark ? '#F1F5F9' : '#1E293B';
  const mutedColor = isDark ? '#94A3B8' : '#475569';
  const borderColor = isDark ? '#334155' : '#CBD5E1';
  const tableHeaderBg = isDark ? '#1E293B' : '#F8FAFC';

  const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes" />
    <style>
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        background: ${pageBg};
        color: ${textColor};
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        -webkit-text-size-adjust: 100%;
      }
      .doc-page {
        max-width: 780px;
        margin: 12px auto 32px auto;
        background: ${textBg};
        border-radius: 12px;
        padding: 20px 18px 36px 18px;
        box-shadow: 0 2px 10px rgba(0, 0, 0, ${isDark ? '0.4' : '0.06'});
        line-height: 1.55;
        font-size: 14.5px;
        overflow-wrap: break-word;
        word-break: break-word;
      }
      h1 { font-size: 21px; line-height: 1.3; margin: 14px 0 8px 0; font-weight: 700; }
      h2 { font-size: 18px; line-height: 1.35; margin: 13px 0 7px 0; font-weight: 700; }
      h3 { font-size: 15.5px; line-height: 1.4; margin: 11px 0 5px 0; font-weight: 700; }
      h4, h5, h6 { font-size: 14.5px; margin: 10px 0 4px 0; font-weight: 700; color: ${mutedColor}; }
      p { margin: 0 0 8px 0; }
      p.doc-spacer { margin: 0 0 4px 0; line-height: 0.9; font-size: 10px; }
      ul, ol { margin: 4px 0 10px 0; padding-left: 22px; }
      li { margin-bottom: 4px; }
      .doc-table-wrap { width: 100%; overflow-x: auto; margin: 12px 0; border-radius: 8px; }
      table.doc-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
      table.doc-table th, table.doc-table td {
        border: 1px solid ${borderColor};
        padding: 7px 9px;
        vertical-align: top;
        text-align: left;
      }
      table.doc-table th { background: ${tableHeaderBg}; font-weight: 700; }
      table.doc-table p { margin: 0; }
      img.doc-img {
        display: block;
        max-width: 100%;
        height: auto;
        border-radius: 6px;
        margin: 8px 0;
      }
      .doc-link { color: #4338CA; text-decoration: underline; }
      hr.doc-page-break {
        border: 0;
        border-top: 2px dashed ${borderColor};
        margin: 18px 0;
      }
    </style>
  </head>
  <body>
    <main class="doc-page">${blocks.join('\n') || '<p style="color:#94A3B8">Empty Word document</p>'}</main>
  </body>
</html>`;

  const reasonsArr = Array.from(unsupportedReasons);

  return {
    html,
    stats: {
      paragraphCount,
      tableCount,
      imageCount,
      listCount,
    },
    unsupportedReasons: reasonsArr,
    hasUnsupportedFeatures: reasonsArr.length > 0,
    noticeMessage:
      reasonsArr.length > 0
        ? `Some formatting may look different (${reasonsArr.slice(0, 2).join(', ')})`
        : '',
  };
};
