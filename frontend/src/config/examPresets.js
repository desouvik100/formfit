// Notice-specific examples. A pixel target derived from physical sizes is a DocSahayak choice.
const ibps =
  'https://www.ibps.in/wp-content/uploads/Detailed-Notification_CRP-PO-XV_10.7.25.pdf#page=39';
const signature = {
  category: 'signature',
  format: 'jpg',
  minSizeKB: 10,
  maxSizeKB: 20,
  width: 6,
  height: 2,
  unit: 'cm',
  dpi: 300,
  backgroundColor: '#FFFFFF',
  isCustom: false,
};
const jee =
  'https://cdnbbsr.s3waas.gov.in/s3f8e59f4b2fe7c5705bf878bbd494ccdf/uploads/2025/11/202511021649722475.pdf#page=10';
const neet =
  'https://cdnbbsr.s3waas.gov.in/s37bc1ec1d9c3426357e69acd5bf320061/uploads/2026/02/202602231394640855.pdf#page=21';
export const certificates = [
  {
    title: 'WBPSC 13/2024 · Category certificate',
    min: 0,
    max: 100,
    source:
      'https://psc.wb.gov.in/Download?param1=Cur_20260425130515_DetailedAdvt132024.pdf&param2=advertisement#page=5',
  },
  { title: 'JEE Main 2026 · Class X certificate', min: 50, max: 300, source: jee },
  { title: 'NEET UG 2026 · Class X certificate', min: 50, max: 300, source: neet },
];
export const examPresets = [
  ...['CGL', 'CHSL'].map((name, i) => ({
    ...signature,
    id: 'ssc_' + name,
    title: 'SSC ' + name + (i ? ' 2025' : ' 2026') + ' · Signature',
    source:
      'https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_adv_' +
      name.toLowerCase() +
      '_2025.pdf',
    description:
      'Approx. 6 × 2 cm. DocSahayak uses 300 DPI. Follow the portal for live photo capture.',
  })),
  {
    ...signature,
    id: 'ibps_photo',
    title: 'IBPS PO XV · Photo',
    category: 'exam',
    unit: 'px',
    width: 200,
    height: 230,
    minSizeKB: 20,
    maxSizeKB: 50,
    source: ibps,
    description:
      'Preferred pixel dimensions. Check the face and light background. Complete live capture separately.',
  },
  {
    ...signature,
    id: 'ibps_sign',
    title: 'IBPS PO XV · Signature',
    unit: 'px',
    width: 140,
    height: 60,
    source: ibps,
    description: 'Preferred dimensions. Use black ink on white paper. Avoid block capitals.',
  },
  {
    ...signature,
    id: 'rrb_ntpc_062025',
    title: 'RRB NTPC 06/2025 · Signature',
    unit: 'px',
    width: 700,
    height: 400,
    minSizeKB: 30,
    maxSizeKB: 49,
    source:
      'https://www.rrbcdg.gov.in/uploads/2025/06-NTPCG/062025NTPCG-ApplicationFAQs.pdf#page=16',
    description:
      'Minimum 140 × 60 px and 100 DPI. DocSahayak uses a larger canvas. Centre the signature within the portal’s 35 × 20 mm box.',
  },
  ...[
    ['JEE Main', jee],
    ['NEET UG', neet],
  ].flatMap(([exam, source]) => [
    {
      ...signature,
      id: exam + '_sign',
      title: exam + ' 2026 · Signature',
      maxSizeKB: 100,
      source,
      description: 'JPG, 10–100 KB. Dimensions and DPI are DocSahayak defaults. Keep all ink visible.',
    },
    {
      ...signature,
      id: exam + '_photo',
      title: exam + ' 2026 · Photo',
      category: 'exam',
      width: 3.5,
      height: 4.5,
      maxSizeKB: 200,
      source,
      description:
        'Check the white background, visible ears and 80% face coverage. Dimensions and DPI are DocSahayak defaults. Live capture is separate.',
    },
  ]),
  {
    ...signature,
    id: 'upsc_geo_2026',
    title: 'UPSC Geo-Scientist 2026 · Signature',
    minSizeKB: 20,
    maxSizeKB: 300,
    description:
      'JPG, 20–300 KB. Dimensions and DPI are DocSahayak defaults. Check the notice for any additional requirements.',
    source:
      'https://upsc.gov.in/uploads/2026/05/Combined-Geo-Scientist-Preliminary-Examination-2026-Notice-E.pdf#page=34',
  },
];
