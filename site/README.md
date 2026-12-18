# Локальний сайт bOS

У вихідному коді встановіть зафіксовані залежності в app, engine, site та site/rehearsal. З кореня виконайте `node engine/build.mjs`, потім `cd site && npm run demo`. З теки site виконайте `npm run scene` і відкрийте public/index.html для автономного огляду або запустіть `npm run dev` для локального перегляду. Для перевірки обох сценаріїв виконайте `BOS_BROWSER=webkit node --test test/*.e2e.mjs` і повторіть із chromium. У готовому комплекті відкривайте Website/index.html одразу.

Кнопка **Огляд 3D** завантажує геометрію Workspace і Core за запитом. Рушій бере тільки моделі та камеру з застосунку. У прикладі використано вигадану ситуацію. Оберіть CRM і перейдіть до розмови про зустріч. Доступні керування з клавіатури, список замість WebGL і чотири мови. Для перевірки Worker використовуйте npm run check, щоб наново зібрати файл spatial.js зі спільних вихідних файлів. Підготовлений комплект містить **Website** з локальним образом. Передайте шлях до цієї папки команді `node dev.mjs`. Вона перевіряє контрольну суму, розмір та версію образу. Сервер слухає лише 127.0.0.1:4587.

**Відкрити демо** веде в офіс на п’ять ролей. Для локальної роботи скористайтеся HTTP, наприклад `http://127.0.0.1:4587/demo/?lang=uk&view=finance`. На сторінці, відкритій напряму з диска, ця кнопка веде до версії на Sites. Огляд 3D на диску працює автономно. На Mac доступний окремий bOS Demo.app з локальним тимчасовим офісом.

Код у rehearsal збирає в окремому Worker тестову компанію з SQLite в пам’яті та тими ж правилами документів, що й нативне демо. Гостьові ідентичності мають синтетичні профілі. Перезавантаження вкладки очищає дані. У збірці для клієнта немає серверних ключів. Перед публікацією перевірте `BOS_URL=http://127.0.0.1:4587 BOS_SELF_HOST=1 node --test rehearsal/test.mjs` в обох браузерах. Збірка для Sites створюється командою `node rehearsal/build.mjs`. У ній встановлення веде на локалізовані сторінки /install/.

## Підготовка до майбутньої публікації

Конфігурація Worker не має прив’язок до продакшну, доменів і акаунтів. Локальна перевірка — `npm test`, `npm run check` і `node --test test/worker.e2e.mjs`. Для відокремленого Worker використовуйте **site/public** з репозиторію. Ніколи не спрямовуйте Assets на каталог усієї поставки. Вебсторінка нічого не отримує з компаній.

Після окремого дозволу власника й підписання Developer ID перевірте нотаризацію, сертифікат і запуск на чистому Mac. Для видачі погодженого файлу передбачено приватне сховище R2 із binding RELEASES. Об’єкт `mac/6.5.0/<sha256>.dmg` повинен мати перевірену суму SHA-256 і metadata `channel=notarized` та `version=6.5.0`. Worker потребує окремого BOS_SIGNED_MAC_SHA256 та BOS_CHANNEL=notarized. Самі метадані не підтверджують нотаризацію. Невідповідність блокує видачу інсталятора.

Офіційні довідки — [Apple](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution), [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/), [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/).

## Публічний каталог 6503

Окремий варіант для поширення відкритого шаблону знаходиться у `site/guide` і `site/edge`. Він не використовує R2, ключів компанії, робочих журналів, БД чи зовнішніх API. Він віддає тестовий DMG частинами для ручного завантаження. Канал автоматичного оновлення повертає `available: false`, доки немає підписаного й нотаризованого випуску. Власний сайт після форку можна незалежно запустити способом із початку цього документа.

Для окремого каталогу почніть із **перевіреної копії публічного сайту** у `$WEB`, зібраної для того самого релізу. Потрібні його сторінки, ресурси, мовні версії встановлення, `demo` і підписаний `download`. Перевірте сайт окремо. Підпис каталогу поширюється лише на файли в `download`. Використайте Node 24.24+ і відбиток ключа, отриманий від постачальника незалежним каналом.

```sh
node tools/catalog.mjs verify "$WEB/download" "$CATALOG_PIN"
node --test tools/catalog.test.mjs site/edge/worker.test.mjs
node site/edge/prepare.mjs "$WEB" "$EMPTY_DESTINATION" "$CATALOG_PIN" "https://portal.example" bos-portal
(cd site && ./node_modules/.bin/wrangler deploy --dry-run --config "$EMPTY_DESTINATION/wrangler.jsonc" --outdir "$EMPTY_DESTINATION/.wrangler/check")
(cd site && ./node_modules/.bin/wrangler dev --local --ip 127.0.0.1 --port 4632 --config "$EMPTY_DESTINATION/wrangler.jsonc")
```

Задайте новий абсолютний шлях у `EMPTY_DESTINATION`. Підставте свою адресу й унікальне ім’я Worker. В іншому вікні виконайте `BOS_URL=http://127.0.0.1:4632 BOS_ORIGIN=https://portal.example node --test site/guide/test.mjs` і тести вебдемо. Згенерована конфігурація визначає один [Custom Domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) і статичні файли. До розгортання звірте точну адресу власника акаунта, ID акаунта, належність домену, всі DNS-записи, DNSSEC і попередню версію для відновлення. Не перенаправляйте чинний офіс чи пошту на цей Worker.

Для нового каталогу на власних потужностях постачальник сам формує набір публічних завантажень. До підписання підготуйте чистий Git bundle і виконайте `node site/guide/build.mjs books "$WEB/download"`. Перевірте всі файли, додайте контрольні суми, тоді застосуйте `node tools/catalog.mjs issue "$WEB/download"` один раз у новому каталозі. Збережіть отриманий відбиток окремо. Приватний ключ для цього підпису одноразовий. Для окремого файлу достатньо завантажити `catalog.json` поруч із ним і виконати `node tools/catalog.mjs verify "$FOLDER" "$CATALOG_PIN" bOS-6.5.0-source.bundle` з довіреної копії скрипта. Підпис ключа пакета сервера перевіряється окремо.
