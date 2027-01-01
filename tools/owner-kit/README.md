# bOS X · локальний офіс · Qwen 4B
Цей комплект призначений для нового офісу. Для повторного запуску вибирайте той самий варіант моделі. На Mac з Apple Silicon та Ubuntu 24.04 на x86-64 або ARM64 відкрийте термінал у цій теці й виконайте `bash "Open bOS.command"`. Apple не нотаризувала скрипт. Перед запуском звірте архів на сайті або з довіреним підписом. Потрібні 7 ГБ оперативної пам’яті та 7 ГБ вільного місця після розпакування. Використовуйте звичайного користувача з окремою приватною домашньою текою.

У повному автономному комплекті вже є модель і рушій. Менший пакет із сайту при першому запуску завантажує рушій із GitHub і модель із Hugging Face, разом близько 2,73 ГБ. Ключі хмарних провайдерів не потрібні. Після переривання з’єднання запустіть знову. Для переносу в ізольовану мережу виконайте на підключеному комп’ютері тієї ж архітектури `bash "Open bOS.command" --prepare`, дочекайтеся `Files verified` і перенесіть теку повністю. Дані офісу й ключі залишаються окремо.

1. За першого запуску програма перевірить файли та підготує локальну модель. На Mac відкриється браузер. На Linux відкрийте одноразове посилання з особистого термінала протягом 30 хвилин. Параметр `--terminal` показує посилання замість автоматичного відкриття. Не передавайте його іншим.
2. За замовчуванням адреса офісу — `https://127.0.0.1:8463`, доступна тільки на цьому комп’ютері. Для неї створюється локальний сертифікат. Браузер може попросити підтвердити довіру. Перед входом звірте SHA-256 сертифіката з відбитком у терміналі. За розбіжності зупиніться. Програма не змінює системну довіру чи захист macOS.
3. Введіть назву компанії, пошту власника і власний пароль від 16 символів. Дочекайтеся входу. У приватному треді запитайте «Яка мета першої зустрічі з командою?». Модель Qwen3.5 4B працює на цьому комп’ютері. Відповіді потребують перевірки.
4. Зупинка через Ctrl+C. Повторний запуск відкриває наявний офіс. Якщо підготовку перервано до створення офісу, запустіть ще раз, щоб отримати нове одноразове посилання. Параметр `--check` перевіряє комплект для поточної машини без відкриття офісу.

База, ключі та копія моделі зберігаються у `~/.bos-x-local`. Архів для іншої компанії містить тільки програму та файли моделі. Зберігайте ключ відновлення й зашифровані резервні копії окремо за [інструкцією](Server/instructions/local-company.md). Домашня тека має бути на захищеному диску, поза загальною синхронізацією.

## Склад офісу

Власник може вибрати окремі функції під час активації та змінити їх пізніше в «Застосунки» → «Склад офісу». Локальні файли вибору є в [Server/instructions/Packages](Server/instructions/Packages/). Для підключення сервісів у приватній мережі вкажіть перед запуском шлях до файла з дозволеними адресами через `BOS_PRIVATE_CONNECTORS_FILE`. Зберігайте цей файл поза комплектом. [Інструкція з прикладами](Server/instructions/packages.md).

## Окремий сервер для команди

На новому сервері адміністратор заздалегідь налаштовує приватну адресу й DNS компанії, чинний TLS-сертифікат і ключ у файлах з правами 0600. Потрібні власний домен і доступ через локальну мережу або VPN. Приклад нижче містить умовні значення. Запускайте під окремим обліковим записом без прав root.

```bash
export BOS_BIND=192.168.10.8
export BOS_ORIGIN=https://office.example.org:8443
export BOS_TLS_CERT_FILE="$HOME/tls/office-chain.pem"
export BOS_TLS_KEY_FILE="$HOME/tls/office.key"
bash "Open bOS.command" --team
```

Перший вхід виконує власник у браузері. У розділі команди власник створює запрошення, перевіряє роль, передає посилання адресату й підтверджує код. Працівники користуються тільки браузером. Для постійної роботи тримайте сервер увімкненим, налаштуйте захист мережі, поновлення сертифіката та резервування. Після поновлення перезапустіть сервер з тими самими параметрами. Для режиму команди використовується інший каталог `~/.bos-x-team`. Він ізольований від локального офісу.

## English

Choose modules, apps and connectors at activation or edit them in Apps as the owner. For offline selections, use [the included manifests](Server/instructions/Packages/). Set `BOS_PRIVATE_CONNECTORS_FILE` only if you operate a [private service](Server/instructions/packages.md). Place the file outside this kit.

Verify the delivery first. The web starter retrieves a pinned 2.73 GB model and runtime from Hugging Face and GitHub on first use. To carry it into a disconnected network, run `bash "Open bOS.command" --prepare` on a connected machine of the same architecture and copy the resulting directory. Full offline kits include these files already. On Apple silicon or Ubuntu 24.04 x64 / ARM64 use a private terminal and run `bash "Open bOS.command"`. This starts a loopback-only browser office with Qwen3.5 4B. Match the browser TLS fingerprint to the terminal before entering a company name, owner email and unique 16+ character password. Your local office stays under `~/.bos-x-local`. Stop with Ctrl+C. Restart to return to the same office. For a separate new LAN deployment use the example above with the company's internal DNS, private interface and protected TLS files. Give staff individual browser invitations. Review [server maintenance](Server/instructions/local-company.md) before use.
