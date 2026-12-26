# Account and role panels: design directions (Hark, 2026-12-26)

Three directions were considered for sign-in, the workspace hub and the role panels. All three are
Persian-first, true RTL, mobile-first (a salon manager may run everything from a phone).

## A. Atelier (refined current look)
Warm ivory background, deep plum primary, generous serif-like headings, thin borders, almost no colour
besides plum.
- Strengths: calm, very readable, closest to today's screens (lowest risk, little retraining).
- Weaknesses: reads as "black and white with one colour"; roles look alike; little sense of a premium
  product. Does not answer the owner's "modern and colourful" brief.

## B. Orchid Glow (chosen)
A plum -> orchid -> rose gradient for brand surfaces (sign-in hero, top bar, hub header), champagne
highlights, white elevated cards with soft coloured shadows, and **one hue per role**: customer teal,
owner plum, manager violet, receptionist amber, specialist rose, platform admin indigo.
- Strengths: colourful and luxurious without hurting legibility (content stays on white cards); roles
  are recognisable at a glance in the hub, the switcher and invitations; works in daylight on phones.
- Weaknesses: gradients must stay on brand surfaces only, or screens get noisy; needs the role hues to
  be used consistently.

## C. Noir Orchid (dark luxury)
Charcoal / aubergine dark theme with gold accents and glowing status chips; dashboards feel like a
premium analytics product.
- Strengths: very "luxury", strong contrast for charts.
- Weaknesses: harder to read in bright salons and outdoors; dark forms feel heavy for customers who
  book once a month; doubles the colour work (Lovable's dark tokens are still the default slate).

## Why B
It meets the brief (modern, colourful, premium) while keeping forms and tables on white for
readability, and the role hues give multi-role users an instant sense of where they are.

## What is implemented in this branch
- Tokens in `src/styles.css`: `--orchid`, `--champagne`, `--role-*`, utilities `bg-orchid-glow`,
  `bg-orchid-soft`, `card-elevated`.
- Sign-in (`/auth`): gradient hero, one card with ورود / ساخت حساب by mobile + password (+98 chip,
  show/hide password), older email / Google / Lovable sign-in folded under "حساب قدیمی".
- Top bar on every signed-in page (`WorkspaceBar`): brand + "role · place" switcher listing every
  workspace (each salon role, customer area, platform admin) and sign-out.
- Hub (`/panel`): gradient header with name, sign-in mobile and its verification chip; stepped profile
  completion; invitations with role icons; customer card (upcoming bookings, "رزرو نوبت تازه");
  workspace cards in role colours with quick actions for managers; sign-in & security (add a mobile to
  an older account, change password).
- Screenshots: `docs/design/screens/` (before / after, 390 x 844).

Not redesigned yet (same layout, new colours apply through the tokens): the inner salon pages
(settings, catalog, prices, hours, staff, bookings), the specialist page and the admin pages. Next
step: a bottom tab bar per role on those pages (manager: نوبت‌ها / خدمات / متخصصان / تنظیمات;
specialist: برنامه / خدمات / مرخصی; receptionist: امروز / فردا / جستجو).
