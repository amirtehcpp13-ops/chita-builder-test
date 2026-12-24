export const TONES = ['formal', 'casual', 'energetic', 'analytical'];
export const DEFAULT_TONE = 'casual';

// Numeric settings per tone. emoji sets content.emoji, emoji_max sets rules.style.emoji_max,
// temperature sets model.temperature.
export const TONE_CONTENT = {
  formal: { emoji: 'none', emoji_max: 0, temperature: 0.4 },
  casual: { emoji: 'low', emoji_max: 2, temperature: 0.6 },
  energetic: { emoji: 'medium', emoji_max: 4, temperature: 0.8 },
  analytical: { emoji: 'low', emoji_max: 1, temperature: 0.5 },
};

export const TONE_GUIDES = {
  formal: {
    id: 'formal',
    title: 'خبری رسمی',
    summary: 'جمله‌های کوتاه خبری، بدون شوخی و بدون ایموجی، بدون خطاب به مخاطب.',
    sample: {
      title: 'اپل و گوگل استاندارد مشترک انتقال فایل را فعال می‌کنند',
      body:
        'اپل و گوگل اعلام کردند استاندارد مشترک انتقال فایل میان گوشی‌های اندروید و آیفون از ماه آینده فعال می‌شود.\n\n' +
        'این استاندارد انتقال مستقیم فایل میان دو سامانه را بدون نیاز به برنامهٔ واسطه ممکن می‌کند. فعال شدن آن می‌تواند کار کاربران هر دو سکو را ساده‌تر کند.\n\n' +
        'منبع: نام رسانه',
    },
    prompt: [
      '- لحن خبری رسمی است: جمله‌های کوتاه، دقیق و بی‌طرف.',
      '- هیچ ایموجی نگذار.',
      '- مخاطب را مستقیم خطاب نکن و از «شما» و «تو» استفاده نکن.',
      '- شوخی، تعجب و صفت‌های تبلیغاتی ممنوع.',
      '- خبر را همان‌طور که هست بگو، بدون تفسیر شخصی.',
    ],
  },
  casual: {
    id: 'casual',
    title: 'ساده و خودمانی',
    summary: 'زبان روشن و روان، مثل خبرنگاری که برای دوستش خبر می‌گوید.',
    sample: {
      title: 'از ماه آینده فایل بین اندروید و آیفون راحت‌تر رد و بدل می‌شود',
      body:
        'خلاصه‌اش این است که اپل و گوگل بالاخره سر یک استاندارد مشترک انتقال فایل به توافق رسیدند و از ماه آینده روشنش می‌کنند.\n\n' +
        'یعنی دیگر لازم نیست برای فرستادن یک عکس یا ویدیو از گوشی اندروید به آیفون دنبال برنامهٔ واسطه بگردی. این تغییر کار هر دو دسته کاربر را راحت‌تر می‌کند.\n\n' +
        'منبع: نام رسانه',
    },
    prompt: [
      '- لحن ساده و خودمانی است، مثل خبرنگاری که برای دوستش خبر می‌گوید.',
      '- جمله‌ها کوتاه و روان؛ از واژه‌های اداری و رسمی پرهیز کن.',
      '- ایموجی حداکثر یکی دو تا و فقط در متن، نه در تیتر.',
      '- می‌توانی مخاطب را با «شما» خطاب کنی.',
      '- «چرا مهم است» را به زبان ساده و طبیعی بگو.',
    ],
  },
  energetic: {
    id: 'energetic',
    title: 'تند و جوانانه',
    summary: 'تیتر کوتاه و کوبنده، جمله‌های ضربتی، ایموجی متوسط، پرانرژی ولی دقیق.',
    sample: {
      title: 'دردسر انتقال فایل بین اندروید و آیفون تمام شد',
      body:
        'بالاخره خبر خوب رسید! اپل و گوگل توافق کردند از ماه آینده یک استاندارد مشترک برای انتقال فایل راه بیندازند.\n\n' +
        'یعنی عکس و ویدیو و فایل بین گوشی اندروید و آیفون مستقیم جابه‌جا می‌شود، بدون برنامهٔ واسطه. 📲 دیگر خبری از آن دردسر همیشگی نیست.\n\n' +
        'منبع: نام رسانه',
    },
    prompt: [
      '- لحن پرانرژی و جوانانه است، ولی دقیق و بی‌اغراق.',
      '- تیتر کوتاه و ضربتی؛ جمله‌ها کوتاه و تند.',
      '- ایموجی متوسط: حداکثر چهار تا و فقط در متن، نه در تیتر.',
      '- مخاطب را با «تو» یا «شما» خطاب کن.',
      '- از بزرگ‌نمایی و وعدهٔ دروغ پرهیز کن؛ هیجان در لحن باشد نه در فکت‌ها.',
    ],
  },
  analytical: {
    id: 'analytical',
    title: 'تحلیلی و عمیق',
    summary: 'زمینه و علت و پیامد، عدد و مقایسه، مناسب مخاطب اهل مطالعه.',
    sample: {
      title: 'توافق اپل و گوگل بر استاندارد مشترک انتقال فایل و اثر آن بر کاربران',
      body:
        'اپل و گوگل اعلام کردند استاندارد مشترک انتقال فایل میان گوشی‌های اندروید و آیفون از ماه آینده فعال می‌شود.\n\n' +
        'تا امروز انتقال فایل میان این دو سکو به برنامهٔ واسطه یا روش‌های غیرمستقیم نیاز داشت. استاندارد مشترک این مرحله را حذف می‌کند و تجربهٔ کاربران هر دو سکو را به هم نزدیک‌تر می‌کند.\n\n' +
        'این تغییر می‌تواند روی رقابت دو شرکت در بازار گوشی هم اثر بگذارد، چون یکی از دلایل ماندن کاربران در یک سکو، همین سادگی انتقال داده است.\n\n' +
        'منبع: نام رسانه',
    },
    prompt: [
      '- لحن تحلیلی و دقیق است؛ زمینه و علت و پیامد را توضیح بده، ولی فقط بر پایهٔ چیزی که در منبع آمده.',
      '- عددها و مقایسه‌ها را دقیق بیاور.',
      '- جمله‌ها کامل و سنجیده؛ ایموجی حداکثر یکی و فقط در متن، نه در تیتر.',
      '- مخاطب را اهل مطالعه فرض کن و هر مفهوم را با یک جملهٔ ساده توضیح بده.',
      '- از پیش‌بینی قطعی و ادعای بی‌منبع پرهیز کن.',
    ],
  },
};

const LEGACY_TONES = { educational: 'analytical' };

export function normalizeTone(value) {
  const id = String(value ?? '').trim().toLowerCase();
  const mapped = LEGACY_TONES[id] || id;
  return TONES.includes(mapped) ? mapped : DEFAULT_TONE;
}

export function applyToneContent(content = {}, tone = DEFAULT_TONE) {
  const preset = TONE_CONTENT[normalizeTone(tone)] ?? TONE_CONTENT[DEFAULT_TONE];
  return { ...content, emoji: preset.emoji };
}

export function toneEmojiMax(tone) {
  return (TONE_CONTENT[normalizeTone(tone)] ?? TONE_CONTENT[DEFAULT_TONE]).emoji_max;
}

export function toneTemperature(tone) {
  return (TONE_CONTENT[normalizeTone(tone)] ?? TONE_CONTENT[DEFAULT_TONE]).temperature;
}

export function tonePrompt(tone) {
  const guide = TONE_GUIDES[normalizeTone(tone)];
  return [
    `## لحن: ${guide.title}`,
    ...guide.prompt,
    '',
    'نمونهٔ کوتاه این لحن (فقط برای حس گرفتن؛ محتوایش را کپی نکن):',
    `تیتر: ${guide.sample.title}`,
    guide.sample.body.split('\n\n')[0],
  ].join('\n');
}

// One-line tone reminder placed inside the output contract, close to the title rule.
export function toneHint(tone) {
  const id = normalizeTone(tone);
  if (id === 'formal') return 'تیتر خبری و بی‌طرف؛ متن رسمی و کوتاه؛ بدون ایموجی و بدون خطاب به مخاطب.';
  if (id === 'energetic') return 'تیتر کوتاه و ضربتی و پرانرژی؛ جمله‌های کوتاه و تند؛ ایموجی حداکثر چهار تا.';
  if (id === 'analytical') return 'تیتر کامل و گویا؛ متن تحلیلی با زمینه، عدد و پیامد؛ ایموجی حداکثر یکی.';
  return 'تیتر ساده و روان؛ متن خودمانی مثل خبرنگار برای دوستش؛ ایموجی حداکثر دو تا.';
}

export function toneSample(tone) {
  const guide = TONE_GUIDES[normalizeTone(tone)];
  return { id: guide.id, title: guide.title, summary: guide.summary, ...guide.sample };
}
