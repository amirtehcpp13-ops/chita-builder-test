export const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const faNum = (value) => String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);

// Gregorian to Jalali (the standard jalaali-js algorithm).
export function toJalali(gy, gm, gd) {
  const gDaysInMonth = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979;
  gy -= gy <= 1600 ? 621 : 1600;
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) -
    80 +
    gd +
    gDaysInMonth[gm - 1];
  jy += 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  jy += Math.floor((days - 1) / 365);
  if (days > 365) days = (days - 1) % 365;
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return { jy, jm, jd };
}

// A Persian date like «۱۰ دی ۱۴۰۵» for the given instant in the channel timezone.
export function formatJalaliDate(input, { timeZone = 'Asia/Tehran' } = {}) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  let gy;
  let gm;
  let gd;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    gy = Number(parts.find((part) => part.type === 'year')?.value);
    gm = Number(parts.find((part) => part.type === 'month')?.value);
    gd = Number(parts.find((part) => part.type === 'day')?.value);
  } catch {
    gy = date.getUTCFullYear();
    gm = date.getUTCMonth() + 1;
    gd = date.getUTCDate();
  }
  if (!gy || !gm || !gd) return '';
  const { jy, jm, jd } = toJalali(gy, gm, gd);
  return `${faNum(jd)} ${JALALI_MONTHS[jm - 1]} ${faNum(jy)}`;
}
