export const LAYOUTS = ['standard', 'card', 'deep'];
export const DEFAULT_LAYOUT = 'standard';

// Content overrides per layout. Keys here win over profile.content.
export const LAYOUT_CONTENT = {
  standard: {
    title_max_words: 14,
  },
  card: {
    post_types: { breaking: [80, 200], standard: [90, 240], deep: [100, 280] },
    title_max_words: 8,
    bullet: false,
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
    summary: 'تیتر کوتاه و یک پاراگراف دو جمله‌ای از مهم‌ترین بخش خبر؛ بدون کتیشن.',
    sample:
      'توافق تازه انرژی میان چند کشور\n\nچند کشور درباره همکاری تازه در حوزه انرژی توافق کردند و این همکاری از ماه آینده رسمی آغاز می‌شود.\n\nمنبع: نام رسانه',
    prompt: [
      '- تیتر کوتاه و کوبنده، حداکثر هشت کلمه، یک جملهٔ کامل خبری.',
      '- بدنه فقط یک پاراگراف است و مهم‌ترین بخش خبر را در حداکثر دو جملهٔ کوتاه می‌گوید.',
      '- بولت و خط فهرست نگذار؛ فقط دو جملهٔ ساده و روان.',
      '- جمله‌ها تیتر را تکرار نمی‌کنند و هر کدام یک نکتهٔ اصلی خبر را می‌گویند.',
      '- فیلد quote را خالی بگذار.',
      '- خط پایانی خط منبع است.',
    ],
  },
  deep: {
    id: 'deep',
    title: 'عمیق',
    summary: 'تیتر، لید، کتیشن همیشگی، بولت نکته‌ها (اگر خبر چند نکته دارد)، پاراگراف چرا مهم، خط منبع.',
    sample:
      'سه عامل اصلی تغییر قیمت انرژی در نشست جهانی\n\nچند کشور در نشست امروز درباره همکاری تازه در حوزه انرژی به توافق رسیدند. این همکاری از ماه آینده رسمی آغاز می‌شود.\n\nنقل‌قول: «این توافق می‌تواند مسیر تازه‌ای برای همکاری منطقه‌ای باز کند.»\n\n- آغاز رسمی همکاری از ماه آینده\n- تشکیل تیم‌های مشترک برای اجرا\n\nاین توافق می‌تواند مسیر تازه‌ای برای همکاری منطقه‌ای باز کند و روی قیمت انرژی اثر بگذارد.\n\nمنبع: نام رسانه',
    prompt: [
      '- تیتر یک جملهٔ کامل خبری و گویا.',
      '- بدنه سه بخش دارد: اول لید دو جمله‌ای از خبر اصلی.',
      '- اگر خبر دو یا چند نکتهٔ مستقل دارد (عدد، اقدام یا واکنش متفاوت)، آن‌ها را در ۲ تا ۴ خط بولت‌دار با «- » بیاور؛ هر بولت یک نکتهٔ کامل و مستقل است و نباید تکرار تیتر یا تکه‌ای بریده از یک جمله باشد.',
      '- اگر خبر فقط یک نکتهٔ اصلی دارد، بولت نگذار و همان را در پاراگراف بنویس؛ برای بولت‌دار کردن جمله‌های بی‌ربط یا پرکردن قالب، بولت نساز.',
      '- بعد پاراگراف «چرا مهم است» به زبان طبیعی؛ برچسب «چرا مهم است:» نگذار.',
      '- این چینش همیشه یک کتیشن دارد: مهم‌ترین جملهٔ مستقیم منبع را در فیلد quote بیاور؛ اگر منبع جملهٔ مستقیم ندارد، یک جملهٔ کلیدی و دقیق از خود خبر را به‌عنوان نقل‌قول بیاور.',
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

export function layoutPrompt(layout, { sourceLine = true } = {}) {
  const guide = LAYOUT_GUIDES[normalizeLayout(layout)];
  const lines = sourceLine ? guide.prompt : guide.prompt.filter((line) => !/خط منبع/.test(line));
  return `## چینش پست: ${guide.title}\n${lines.join('\n')}`;
}

export function layoutBodyRule(layout, tone = '') {
  const id = normalizeLayout(layout);
  if (id === 'card') {
    return '- بدنه فقط یک پاراگراف است که مهم‌ترین بخش خبر را در حداکثر دو جملهٔ کوتاه می‌گوید؛ بولت نگذار. فیلد quote خالی بماند.';
  }
  if (id === 'deep') {
    return '- بدنه سه بخش دارد: لید دو جمله‌ای، بعد ۲ تا ۴ خط بولت‌دار با «- » فقط اگر خبر چند نکتهٔ مستقل دارد (وگرنه بدون بولت)، بعد پاراگراف «چرا مهم است» به زبان طبیعی. برچسب «چرا مهم است:» نگذار.';
  }
  if (String(tone).trim().toLowerCase() === 'analytical') {
    return '- بدنه دقیقاً سه پاراگراف جدا از هم با یک خط خالی است: اول خبر، دوم زمینه و علت، سوم پیامد و جمع‌بندی. برچسب «چرا مهم است:» نگذار.';
  }
  return '- بدنه دو تا سه پاراگراف؛ پاراگراف آخر جمله «چرا مهم است» به زبان طبیعی. برچسب «چرا مهم است:» نگذار.';
}
