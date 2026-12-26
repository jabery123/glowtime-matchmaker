# صفحه اصلی SalonOS — بسته‌ی انتقال به مخزن اصلی

این شاخه هیچ فایل موجودی را تغییر نمی‌دهد. تنها یک پوشه اضافه می‌کند: handoff/salonos-homepage
بیلد فعلی پروژه دست‌نخورده است و تا وقتی فایل‌ها را کپی نکنی، هیچ‌چیز از این بسته اجرا نمی‌شود.

## فهرست فایل‌ها و مسیر مقصد در پروژه

    README.md                                همین راهنما
    docs/data-contract.md                    قرارداد داده و نقطه‌ی اتصال دیتابیس
    docs/migration-proposal.sql              پیشنهاد ستون‌ها، اجرا نشده
    src/styles.salonos-homepage.css          توکن رنگ و کلاس‌ها → داخل src/styles.css
    src/components/site/Logo.jsx             → src/components/site/Logo.jsx
    src/components/site/SiteHeader.jsx       → src/components/site/SiteHeader.jsx
    src/components/site/SiteFooter.jsx       → src/components/site/SiteFooter.jsx
    src/components/site/SalonCard.jsx        → src/components/site/SalonCard.jsx
    src/components/home/Hero.jsx             → src/components/home/Hero.jsx
    src/components/home/SearchBar.jsx        → src/components/home/SearchBar.jsx
    src/components/home/ValueStrip.jsx       → src/components/home/ValueStrip.jsx
    src/components/home/FeaturedSalons.jsx   → src/components/home/FeaturedSalons.jsx
    src/components/home/Advantages.jsx       → src/components/home/Advantages.jsx
    src/components/home/ForSalons.jsx        → src/components/home/ForSalons.jsx
    src/components/home/FinalCta.jsx         → src/components/home/FinalCta.jsx
    src/lib/salon-helpers.js                 → src/lib/salon-helpers.js
    src/lib/home-data.js                     → src/lib/home-data.js
    src/routes/index.homepage.jsx            → جایگزین src/routes/index.tsx

## نصب در چهار قدم

۱. پوشه‌های components/site و components/home و فایل salon-helpers.js را عیناً به همان مسیر در src کپی کن.
۲. بلوک‌های styles.salonos-homepage.css را در src/styles.css ادغام کن؛ بلوک اول داخل @theme می‌رود و بلوک دوم انتهای فایل.
۳. home-data.js را به src/lib کپی کن و تابع داده‌اش را به کوئری واقعی خودت وصل کن. راهنما: docs/data-contract.md
۴. محتوای index.homepage.jsx را جایگزین src/routes/index.tsx کن. قبل از جایگزینی از فایل فعلی یک نسخه‌ی پشتیبان بگیر، چون فهرست سالن‌های امروز جایگزین می‌شود.

## وابستگی‌ها

همه از قبل در پروژه نصب‌اند: react 19، @tanstack/react-router، lucide-react، tailwindcss 4، کامپوننت Button از shadcn و تابع cn از @/lib/utils. هیچ پکیج تازه‌ای لازم نیست.

تصاویر با تگ img ساده نوشته شده‌اند تا به کامپوننت اختصاصی تصویر وابسته نباشند.

## موارد نیازمند تطبیق

    src/lib/home-data.js      تنها فایل ناقص این بسته، عمداً. import تابع سالن‌ها و نام ستون‌ها را باید با پروژه هم‌نام کنی.
    src/lib/salon-helpers.js  مستقل است و تغییری لازم ندارد.
    SalonCard.jsx             تابع قیمت با نام toman وارد شده؛ اگر نام تابع فارسی‌ساز قیمت در src/lib/format.ts تو فرق دارد، همان را بگذار.
    SiteHeader, SiteFooter, ForSalons, FinalCta
                              دکمه‌ی «ثبت سالن» به مسیر /auth وصل است، چون پروژه صفحه‌ی ثبت سالن ندارد. اگر آن صفحه را ساختی، فقط همین لینک‌ها را عوض کن.
    Hero.jsx, ForSalons.jsx   تصاویر از آدرس خارجی media.base44.com بارگذاری می‌شوند. برای سالن‌های واقعی، عکس خودشان را جایگزین کن.

## تصاویر

این دو تصویر در بسته دانلود نشده‌اند و آدرس عمومی و پایدار دارند. اگر می‌خواهی مستقل از شبکه‌ی بیرونی باشند، فایل را در public بگذار و مسیر محلی بده:

    هیرو:   https://media.base44.com/images/public/6b2ffa956daca5d3090a229a/db61eb3ce61934f5ba55b2efb4534e86_generated_5d4067a2.png
    مدیران: https://media.base44.com/images/public/6b2ffa956daca5d3090a229a/d291b5ca46b22476857b805247a5f96c_generated_6c1d9803.png

## تست و بیلد

صادقانه: این کد در محیط Base44 ساخته و روی داده‌ی واقعی همان اپ آزمایش شد؛ فیلتر شهر و خدمت، حالت بدون نتیجه، منوی موبایل و چیدمان در ۳۹۰ و ۱۴۴۰ پیکسل بررسی شد. در محیط مخزن تو build، lint و vitest اجرا نشد، چون به محیط اجرای مخزن دسترسی ندارم. این شاخه فقط فایل اضافه می‌کند، پس بیلد فعلی تغییر نمی‌کند؛ بعد از کپی کردن، خودت سه دستور bun run lint و bunx vitest run و bun run build را بزن.
