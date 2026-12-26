# قرارداد داده‌ی صفحه اصلی

## تنها نقطه‌ای که به دیتابیس وصل می‌شود

فایل src/lib/home-data.js و تابع getHomeSalons. بقیه‌ی فایل‌ها داده را فقط به‌صورت props می‌گیرند و هیچ کوئری‌ای اجرا نمی‌کنند.

## منبع داده

    جدول salons                 ردیف‌های منتشرشده، فیلتر همان کوئری فعلی صفحه‌ی فهرست
    جدول specialists            شمارش متخصصان هر سالن
    جدول specialist_services    کمترین قیمت هر سالن برای price_from
    لاین‌ها یا خدمت‌های سالن     برای آرایه‌ی services

## ساختاری که صفحه انتظار دارد

    {
      salons: [
        {
          slug: string,              شناسه‌ی یکتا، برای لینک به /salon/$slug
          name: string,              نام سالن
          city: string,              برای فیلتر شهر و نشان روی کارت
          area: string,              محله، اختیاری
          tagline: string,           معرفی یک‌خطی، اختیاری
          image: string,             آدرس تصویر، اگر خالی باشد کارت بدون عکس نمایش داده می‌شود
          services: string[],        اسلاگ خدمت‌ها، مثل hair و nails، برای فیلتر خدمت
          price_from: number,        کمترین قیمت به تومان، صفر یعنی نمایش نده
          specialists_count: number, تعداد متخصصان
          featured: boolean          نمایش در بخش منتخب
        }
      ],
      services: [{ slug: string, name: string }],
      cities: string[]
    }

## نقشه‌ی فیلدها

    price_from         کمترین price در specialist_services همان سالن
    specialists_count  تعداد ردیف‌های specialists همان سالن
    services           اسلاگ خدمت‌های فعال سالن، هم‌نام با فهرست services
    featured           ستون تازه، یا سه سالن اول اگر ستون نداری
    image              ستون تازه image_url، در غیر این صورت خالی
    tagline            ستون تازه tagline، در غیر این صورت خالی

## ستون‌های ناموجود

جدول salons امروز فقط name، slug، city، address، slot_step_min، parallel_enabled و show_durations دارد. سه ستون image_url، tagline و featured پیشنهاد شده‌اند و در docs/migration-proposal.sql نوشته شده‌اند. هیچ مایگریشنی اجرا نشده است.

تا وقتی این ستون‌ها اضافه نشوند صفحه کار می‌کند، فقط کارت‌ها بدون عکس و بدون معرفی کوتاه نمایش داده می‌شوند.
