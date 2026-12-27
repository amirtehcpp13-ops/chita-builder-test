export const LAYOUTS = ['standard', 'card', 'deep'];
export const DEFAULT_LAYOUT = 'standard';

// Content overrides per layout. Keys here win over profile.content.
export const LAYOUT_CONTENT = {
  standard: {
    title_max_words: 14,
  },
  card: {
    post_types: { breaking: [90, 220], standard: [120, 320], deep: [150, 420] },
    title_max_words: 8,
    bullet: true,
    why_matters: false,
    quote_for_long: false,
  },
  deep: {
    post_types: { breaking: [250, 520], standard: [500, 1000], deep: [900, 1600] },
    title_max_words: 14,
    bullet: true,
    why_matters: true,
    quote_for_long: true,
  },
};

export const LAYOUT_GUIDES = {
  standard: {
    id: 'standard',
    title: 'استاندارد',
    summary: 'تیتر، دو پاراگراف کوتاه، خط منبع؛ با عکس اگر خبر عکس دارد.',
    sample:
      'توافق تازه چند کشور برای همکاری در حوزه انرژی\n\nچند کشور در نشست امروز درباره همکاری تازه در حوزه انرژی به توافق رسیدند. این همکاری از ماه آینده رسمی آغاز می‌شود.\n\nاین توافق می‌تواند مسیر تازه‌ای برای همکاری منطقه‌ای باز کند و روی قیمت انرژی اثر بگذارد.\n\nمنبع: نام رسانه',
    prompt: [
      '- ساختار پست از بالا به پایین: تیتر، بدنهٔ دو تا سه پاراگراف کوتاه، خط منبع.',
      '- پاراگراف اول خبر اصلی را در دو جمله بگو.',
      '- پاراگراف دوم زمینه یا جزئیات مهم را بگو.',
      '- پاراگراف آخر جملهٔ «چرا مهم است» به زبان طبیعی است؛ برچسب «چرا مهم است:» نگذار.',
      '- نقل‌قول فقط برای خبرهای بلند و وقتی جملهٔ دقیق و مهمی در منبع هست.',
      '- از فهرست بولت‌دار فقط برای خبرهای چندنکته‌ای و حداکثر دو بولت استفاده کن.',
    ],
  },
  card: {
    id: 'card',
    title: 'کارتی یا فوری',
    summary: 'تیتر کوتاه، دو یا سه بولت نکتهٔ اصلی، خط منبع؛ بدون نقل‌قول.',
    sample:
      'توافق تازه انرژی میان چند کشور\n\n- چند کشور درباره همکاری تازه در حوزه انرژی توافق کردند\n- این همکاری از ماه آینده رسمی آغاز می‌شود\n\nمنبع: نام رسانه',
    prompt: [
      '- تیتر کوتاه و کوبنده، حداکثر هشت کلمه، یک جملهٔ کامل خبری.',
      '- بدنه فقط دو یا سه خط بولت‌دار است؛ هر خط با «- » شروع شود و حداکثر دوازده کلمه داشته باشد.',
      '- هر بولت یک نکتهٔ مستقل و مهم از خبر است و تیتر را تکرار نمی‌کند.',
      '- پاراگراف بلند نگذار. فیلد quote را خالی بگذار.',
      '- خط پایانی خط منبع است.',
    ],
  },
  deep: {
    id: 'deep',
    title: 'عمیق',
    summary: 'تیتر، لید، نقل‌قول، بولت نکته‌ها، پاراگراف چرا مهم، خط منبع.',
    sample:
      'سه عامل اصلی تغییر قیمت انرژی در نشست جهانی\n\nچند کشور در نشست امروز درباره همکاری تازه در حوزه انرژی به توافق رسیدند. این همکاری از ماه آینده رسمی آغاز می‌شود.\n\n- آغاز رسمی همکاری از ماه آینده\n- تشکیل تیم‌های مشترک برای اجرا\n\nاین توافق می‌تواند مسیر تازه‌ای برای همکاری منطقه‌ای باز کند و روی قیمت انرژی اثر بگذارد.\n\nمنبع: نام رسانه',
    prompt: [
      '- تیتر یک جملهٔ کامل خبری و گویا.',
      '- بدنه سه بخش دارد: اول لید دو جمله‌ای از خبر اصلی.',
      '- بعد دو تا چهار خط بولت‌دار با «- » که هر کدام یک نکتهٔ عددی یا جزئیات مهم را می‌گوید.',
      '- بعد پاراگراف «چرا مهم است» به زبان طبیعی؛ برچسب «چرا مهم است:» نگذار.',
      '- اگر جملهٔ دقیق و مهمی در منبع هست، در فیلد quote بگذار.',
      '- خط پایانی خط منبع است.',
    ],
  },
};

export function normalizeLayout(value) {
  const id = String(value ?? '').trim().toLowerCase();
  return LAYOUTS.includes(id) ? id : DEFAULT_LAYOUT;
}

export function applyLayoutContent(content = {}, layout = DEFAULT_LAYOUT) {
  const id = normalizeLayout(layout);
  const overrides = LAYOUT_CONTENT[id] ?? {};
  const next = { ...content, ...overrides };
  if (overrides.post_types) next.post_types = { ...(content.post_types ?? {}), ...overrides.post_types };
  return next;
}

export function layoutOverridesTitle(layout) {
  const overrides = LAYOUT_CONTENT[normalizeLayout(layout)] ?? {};
  return Object.prototype.hasOwnProperty.call(overrides, 'title_max_words');
}

export function layoutPrompt(layout) {
  const guide = LAYOUT_GUIDES[normalizeLayout(layout)];
  return `## چینش پست: ${guide.title}\n${guide.prompt.join('\n')}`;
}

export function layoutBodyRule(layout, tone = '') {
  const id = normalizeLayout(layout);
  if (id === 'card') {
    return '- بدنه دو یا سه خط بولت‌دار است؛ هر خط با «- » شروع شود و یک نکتهٔ مستقل باشد. فیلد quote خالی بماند.';
  }
  if (id === 'deep') {
    return '- بدنه سه بخش دارد: لید دو جمله‌ای، بعد دو تا چهار خط بولت‌دار با «- »، بعد پاراگراف «چرا مهم است» به زبان طبیعی. برچسب «چرا مهم است:» نگذار.';
  }
  if (String(tone).trim().toLowerCase() === 'analytical') {
    return '- بدنه دقیقاً سه پاراگراف جدا از هم با یک خط خالی است: اول خبر، دوم زمینه و علت، سوم پیامد و جمع‌بندی. برچسب «چرا مهم است:» نگذار.';
  }
  return '- بدنه دو تا سه پاراگراف؛ پاراگراف آخر جمله «چرا مهم است» به زبان طبیعی. برچسب «چرا مهم است:» نگذار.';
}
