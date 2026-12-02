import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { purifyPersianText } from '../src/services/purePersian.js';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'react' && context.parentURL?.endsWith('/purePersian.js')) {
      return {
        url: 'data:text/javascript,export function useState(v){return [typeof v==="function"?v():v,()=>{}]} export function useEffect(){}',
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

test('purifyPersianText converts UI samples from all tabs, header, navbar, chart modal, and settings with zero English/Arabic loanwords', () => {
  const samples = [
    // هدر و نوبار
    'برنامه هفتگی · کارنامه و نمرات · مطالعه و پلنر · خدمات و تنظیمات',
    // خانه و وضعیت اتصال
    'معدل کل: ۱۷.۵۰ · واحد گذرانده: ۱۰۷ · کلاس بعدی · حساب مالی و شهریه',
    // نمودار چارت و شبیه‌ساز
    'چارت درسی و گراف پیش‌نیاز DAG · حالت What-If · مسیر بحرانی · دروس تخصصی اختیاری و عمومی · معادل و متضاد · قابل اخذ',
    // تنظیمات و ظاهر
    'تنظیمات ظاهر · حالت Dark و Light · انیمیشن و صرفه‌جویی در باتری · پشتیبان‌گیری JSON و کد QR و دانلود PDF یا PNG',
    // مطالعه و تایمر
    'تایمر Pomodoro · تمرکز و مطالعه · اعلان ساعت ۹ صبح تاریخ تولد',
    // سرویس‌ها و فناوری
    'نسخه PWA و Sarv UI · وضعیت Online و Offline · همگام‌سازی Sync و ابزارک Widget',
  ];

  const forbiddenArabicAndEnglish = [
    /[A-Za-z]/,
    /(^|\s)(درس|دروس|واحد|معدل|ترم|امتحان|امتحانات|نمره|نمرات|حذف|اضطراری|تخصصی|عمومی|الزامی|اختیاری|معادل|متضاد|سرفصل|چارت|مقطع|رشته|کلاس|ساعت|دقیقه|ثانیه|تقویم|تاریخ|شهریه|تنظیمات|ظاهر|اعلان|انیمیشن|باتری|ذخیره|تایید|انصراف|لغو|خطا|اطلاعات|وضعیت|حالت|حداقل|حداکثر|نسخه|قانون|قوانین|لیست|مسیر|بحرانی|مطالعه|تمرکز|گراف)(\s|$)/,
  ];

  for (const s of samples) {
    const out = purifyPersianText(s);
    assert.ok(out.length > 0, `empty output for: ${s}`);
    for (const re of forbiddenArabicAndEnglish) {
      assert.equal(re.test(out), false, `Forbidden token matched ${re} in output: "${out}" (from "${s}")`);
    }
  }
});

test('purifyPersianText preserves URLs, emails, and course codes untouched', () => {
  const urlSample = 'پیوند سامانه: https://behestan.kntu.ac.ir/login?code=12345';
  const purifiedUrl = purifyPersianText(urlSample);
  assert.ok(purifiedUrl.includes('https://behestan.kntu.ac.ir/login?code=12345'));

  const emailSample = 'ایمیل پشتیبانی: support@sarvestan.app';
  const purifiedEmail = purifyPersianText(emailSample);
  assert.ok(purifiedEmail.includes('support@sarvestan.app'));

  const codeSample = 'شناسه ۶۶۶۰۲۵۵ بدون تغییر می‌ماند';
  const purifiedCode = purifyPersianText(codeSample);
  assert.ok(purifiedCode.includes('۶۶۶۰۲۵۵'));
});
