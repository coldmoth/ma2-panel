# 3.6.0-beta.1 — Concert Desk, Independent Layers & Settings Overhaul

- **Концертный Пульт (`ScenesDesk`) и независимые слои:** поддержка типа `layer` (слои не гасят друг друга и работают независимо), индивидуальные фейдеры каналов (`scene_fader`), выбор типа (`Сцена` / `Слой` / `Flash`) прямо в модалке записи и pre-flight кэш подтверждённых Executor (`confirmed_scene_execs`).
- **Тактильное управление фейдерами и карточками:** расширенный хитбокс фейдеров (`56px`), подкрутка колесом мыши (`±5%`, с `Shift` — `±1%`), раздельный мультитач по `pointerId`, переключение `0 ↔ 100%` двойным кликом/тапом по карточке, цветовые метки (Auto + 8 цветов) и режим перестановки порядка каналов (`← / →` и drag-and-drop).
- **Стабильный экран без «дрыгания»:** плавающие верхние баннеры (0 px сдвиг макета) и подавление ложных ошибок при замещении устаревшего тика фейдера.
- **Chaser Studio и док:** обновлён раздел «Цвет» в Студии чейзеров; в `InspectorDock` добавлено закрепление активной вкладки.
- **Упрощённые Настройки, менеджер Шоу и QR-доступ:** переработаны Настройки, добавлены управление файлами шоу, QR-карточка для быстрого подключения с планшета/телефона и компактная Диагностика.

Включите «Получать тестовые обновления» в Настройках `v3.4.0` / `v3.5.0-beta.1`, чтобы обновиться прямо из программы. Перед работой в зале сохраните копию шоу и папки установки.

# 3.5.0-beta.1 — 3D Hall, Focus Markers & Chaser Studio

- **Студия чейзеров (Chaser Studio):** неблокирующий док в «Зале» с 3 режимами — *Паттерн* (Яркость: По одному, Хвост ×2, Чёт/Нечёт, Края↔Центр, Накопление; Цвет; Группы), *Пошаговая живая запись* (черновик на пустом Executor с просмотром и удалением шагов) и *Из сцен*.
- **Визуальный порядок приборов `1→2→3`:** нумерованные бейджи и пунктирный маршрут со стрелками прямо на карте зала, авто-сортировка (вдоль фермы / Л→П / фронт→тыл / по часовой / ID), режим «Указать кликами», живая «прозвонка» в зале (`Highlight`) и живое превью волны по BPM.
- **2.5D / 3D редактор и просмотр зала:** настройка габаритов и сцены, фермы с привязкой приборов по высоте Z, 3D-орбита (`Ctrl/Cmd + ЛКМ`), объёмные 3D-лучи с расчётом пересечения со сценой и стенами.
- **Фокус-маркеры и Followspot (16-bit):** калибровка целевых точек на сцене для движущихся голов, прицеливание по маркеру в один клик и режим «Следовать за целью» с контролем pan-wrap.
- **Концертное управление:** живой BPM / Tap Tempo / SpeedMaster (`÷2` / `×2`), Flash / Blinder пэды с защитой от залипания и live-readback Grand Master.
- **Безопасность:** строгий белый список `chaser_draft_execs` — перезапись и удаление шагов разрешены исключительно для подтверждённого пустого черновика активной сессии.

Включите «Получать тестовые обновления» в Настройках `v3.4.0`, чтобы обновиться прямо из программы. Перед работой в зале сохраните копию шоу и папки установки.

# 3.4.0

- Улучшена совместимость с grandMA2 onPC 3.9.63.11, включая FixtureType XML, чтение Executor, SpecialMaster и управление яркостью и цветом без DMX-карты.
- LUMA открывается по умолчанию. Сцена занимает всю рабочую область, а управление приборами и сценами доступно в доке на планшете и ПК.
- В редакторе плана можно выбрать иконки приборов. LED-бары получили направленный свет, а визуализация голов учитывает наклон и Zoom.
- Обновлятор восстанавливается после устаревшей блокировки. Улучшена выгрузка диагностики.

# 3.4.0-beta.2 — LUMA hall trial

- Improve compatibility with grandMA2 onPC 3.9.60 for empty shows, FixtureType exports, Executor enumeration, Grand Master and Telnet readback.
- Resolve the MA2 importexport directory for Layout XML, select the local drive before importing, and handle namespaced layouts.
- Add native Settings controls for access lists, bridge restart, diagnostics and opt-in program updates. Improve first-run connection and navigation to Setup.
- Preserve layout templates in update backups and return to LUMA after an update or rollback. Improve the onPC launcher and USB update scripts.

Enable test updates in Settings to receive this beta. Back up the installation and show before hall trials.

# 3.4.0-beta.1 — LUMA hall trial

- Keep fixture selection and Inspector available locally during desk reconnects and on touchscreens. Sync selection before lighting commands.
- Keep Dimmer visible, add absolute brightness presets, and require fresh, uniform readback for keyboard steps. Preserve pending intensity and color values until fresh readback arrives.
- Show live scenes, fade-out progress and Undo. Record new scenes through a free Executor search.
- Import and export grandMA2 Layout XML, with a preview before applying positions, and improve Telnet reply parsing.
- Add a first-run setup wizard and optional Windows grandMA2 onPC launch.

Enable test updates in Settings to receive this beta. Test first with a backup of the installation and show. Physical Windows and grandMA2 acceptance is pending.

# 3.3.3-rc.1 — bridge restart fix

- Fix bridge restarts after saving settings when a panel WebSocket remains open or periodic MA2 reads are running.
- Report the specific busy operation and allow a safe retry after it finishes. Active commands, RDM, Blackout, scene writes and queued actions continue to block restart.
- Bound restart requests and startup checks; confirm a new process instance and reload settings, including after a port change.
- Keep the existing Windows start.bat restart loop and lighting controls unchanged.

This prerelease is available through Settings → Receive test updates → Check for updates → Update in v3.3.2. Test updates are disabled by default. Hardware acceptance remains pending; this is not a stable release.

# 3.3.2 — stable bootstrap candidate (not yet published)

The candidate includes the RC1 fixes and optional test updates. Publication requires the exact-candidate hardware, field and independent review receipts. Windows CI tests the published v3.3.0 buttons against the actual stable candidate, followed by a synthetic higher-version RC.

# 3.3.2-rc.1 — optional test updates

- Add an off-by-default Russian setting for stable/RC/beta updates through the existing buttons.
- Compare prerelease numbers and legacy VERSION spellings with SemVer precedence; never offer downgrades.
- Bind test packages to successful CI evidence, exact source and ZIP hashes; retain all stable acceptance gates.
- Preserve the existing SHA256/manifest checks, data backups, rollback and recovery.
- Verify the published v3.3.0 client and embedded Windows runtime using fixture GitHub responses. The synthetic stable used in CI is never published.
- A public stable bootstrap remains blocked by exact-candidate hardware, field and independent review acceptance.

# История версий

## 3.3.1 — 2026-11-13 (кандидат, не опубликован)

- Восстановление FixtureType после временного отказа и reconnect продолжает работать при отключённом/отклонённом DMX-readback; подтверждённые Pan/Tilt учитываются при управлении.
- В «Свете» открыты вкладки «Группы | Приборы | План», состав групп и «Снять выбор» без гашения. План крупнее, «Сцены» остаются без плана.
- Локальное скрытие Dimmer, цвета, Pan/Tilt, Zoom, Focus и Strobe сохраняется в браузере независимо от поддержки приборов.
- Регрессии начинаются с пустого плана и Patch без атрибутов; потеря RGB и отключённый импорт групп обнаруживаются отрицательными проверками.

- Исправлены P1/P2 инфраструктуры качества: чистый SHA, независимая консоль, импорт групп, обезличивание и полный reconnect.
- Stable-updater требует GitHub-bound свидетельство SHA/ZIP; сохранены обновление из v3.3.0 и rollback.
- Добавлены отдельные проверки нетронутого Windows ZIP и настоящего межверсионного lifecycle; Windows CI и аппаратная приёмка ещё требуются.

## 3.3.0 — 2026-11-11

- Ручной запуск сцен с общим временем перехода 0–30 с. Переход и плавное снятие
  предыдущей сцены выполняет MA2; автоматическая цепочка сцен не создаётся.
- Глобальное затемнение сохраняет исходный Grand Master в журнале и возвращает
  его после контрольного чтения; сцены и Programmer сохраняются.
- Концертный экран: сцены рядом с постоянным планом, выбор приборов в отдельном
  окне, интерфейс для компьютера и планшета.
- DMX readback с TTL 6 с, восстановление профилей и честные неизвестные значения.
- Относительные Pan/Tilt, синхронизация Patch/групп, восстановление после потери
  связи и отмена старых действий нескольких клиентов.
- Исправлен перенос прибора 23→31 при одновременном появлении нового №23.
  Неоднозначные сопоставления подтверждаются явно; ссылки групп, позиционных
  пресетов и выделения переносятся одновременно, новый прибор не наследует данные.
- MA2-группа после Blackout или смены контекста не отправляет старую команду.
- Запуск сцены снимает только прежние запуски панели в текущем плане/шоу;
  посторонние сцены каталога не получают массовые Off.
- Пакетная архитектура, Windows x64 комплект, updater, миграции и recovery journals.


Дополнительно исправлены ссылки в метаданных сцен, отмена Store Group после Blackout и расчёт runtime-ID между платформами.

Полная аппаратная приёмка новой интеграции остаётся открытой; [подробности](RELEASE-3.3.md).

## 3.2.2 — 2026-11-08

- Восстановление чтения dim/RGB после временного отказа профилей или Lua (FIELD-01).
- Пауза DMX распределена на круг порций; TTL 6 с сохранён, поздний ответ не освежает старые данные (DATA-013).
- План сам вписывается при открытии и по «Вписать», сохраняет ручной вид при выборе/обновлениях (FIELD-04).
- Кнопки инверсии показывают причину блокировки. Причина сбоя на установленной версии без её диагностики не подтверждена.
- FIELD-03 исключён. Независимый review и аппаратная приёмка MA2 ещё не проведены; метрики задержки — модельные.

## 3.2.1 — 2026-11-06

- Исправлено получение приборов: поиск XML проверяет папку `fixtures` рядом с найденной папкой MA2 `importexport`.
- Hotfix для установленной 3.2.0: зависимости и uv.lock сохранены побайтно; версия ZIP задаётся явно при сборке, чтобы сохранить совместимость runtime.
- Настройки площадки и пользовательские данные сохраняются; аппаратная проверка после установки необходима.

## 3.2.0 — 2026-11-06 (Pre-release)

- Последний завершённый интерфейс «Сценический атлас»: графитовая палитра, план и инспектор, адаптация к планшету и телефону, поиск, группы и масштабирование.
- Сохранены настоящие сцены/Executor, свет, независимые оси Pan/Tilt, шаг ±1°, относительное управление несколькими головами, пресеты, патч, RDM и шоу с прежними разрешениями.
- Исправлены восстановление выбора после reconnect, доступ к Zoom/Focus без Pan/Tilt, перекрытия элементов и достоверность статусов команд.
- Новая установка требует явно выбрать адрес MA2; исходный test не разрешает управление приборами и сценами.
- Упаковка использует существующий Windows x64 builder, закреплённый runtime и зависимости; приёмка реального MA2 ещё не пройдена.
- Подробности, статус Windows и установка: [релиз 3.2.0](docs/RELEASE-3.2.md), [первый сеанс](docs/ONPC-HALL-TEST-3.2.md).

## 3.1.1 — 2026-11-04 (тестовый выпуск)

- Накопленные исправления статусов сцен, отмены устаревших операций, обработки DMX, RDM и сохранения данных.
- Онлайн-обновление из официальных GitHub Releases: числовое сравнение версий, подтверждение выбранного релиза, release notes, ограниченные HTTPS redirects и проверки свободного места/платформы.
- USB/LAN-обновления, транзакционный install/recovery и точный rollback сохранены.
- Единый Windows x64 упаковщик: закреплённый embedded Python 3.12.10, зависимости по хешам lockfile, воспроизводимые Windows/USB/update ZIP и сведения об исходниках сборки.
- GitHub Actions проверяет Python/Node, Chromium/WebKit и доставляемый Windows-комплект; draft формируется только после успешных jobs.

Выпуск предназначен для изолированного тестирования. Аппаратная приёмка grandMA2,
независимый review updater и ручные Windows-проверки ещё не завершены.
Prerelease не предлагается обычным stable-updater. Не устанавливать автоматически на концертный ПК.

## 3.1.0 — 2026-11-03

- Независимые абсолютные оси Pan/Tilt наряду с джойстиком; порционное чтение нужных диапазонов DMX и устаревание показаний.
- ID запросов, подтверждённые результаты операций, защита общего плана от устаревших сохранений и более точные статусы сцен.
- Обновление через браузер с проверкой манифеста, транзакционной установкой и точным откатом программы.
- Миграция конфигурации в схему v5, безопасные пути планов шоу и подтверждение импорта XML.
- Передача настоящих `.show.gz` через браузер с проверкой файла и подтверждением загрузки на пульте.
- Поиск приборов RDM с явным запуском, остановкой, проверкой выключения и восстановлением состояния после сбоя.
- Обезличенная диагностика с очередью доставки через HTTPS-приёмник без GitHub-ключей на компьютере площадки.
- Компактный Windows-комплект: внешний `start.bat`, папка `program`, мастер подключения с офлайн QR и актуальными адресами.
- Проверки протокола, HTTP/WebSocket и интерфейса в Chromium/WebKit; GitHub Actions для Linux, Windows mock и браузеров.
- Лицензия GPL-3.0-only; исходники, Windows x64-комплект, USB- и программный ZIP обновления с контрольными суммами.

Автоматические проверки не заменяют приёмку на Windows, реальных планшетах и MA2. Общая политика сцен и настоящее общее гашение ожидают данных зала. Переход с 3.0 через ZIP обновления несовместим по runtime: нужна отдельная полная установка с сохранением локальных данных; подробнее в [заметках релиза](docs/RELEASE-3.1.md).

## 3.0.0 — 2026-11-02

Первый публичный GitHub-релиз текущей панели.

- Планшетный интерфейс со сценами, светом, схемой зала, шоу и настройкой площадки.
- Простой экран со сценами для учителей на отдельном порту 8090.
- Управление яркостью, цветом и движением голов; параметры по возможностям типа прибора.
- Импорт приборов и групп MA2, локальные планы шоу, история изменений.
- Проверки исполнителей перед записью; защита неопределённых результатов и параллельных изменений.
- Фильтрация команд, отдельные разрешения опасных операций, throttle и последовательная передача.
- Windows-комплект, USB-обновления, диагностика и mock.
- README, установка, инструкция, публичные шаблоны; локальные данные исключены из публикации.

Код приложения соответствует состоянию `beb22c7` от 2026-10-30; подготовка релиза меняет документацию, упаковку и номер пакета. Настоящий пульт не проверялся в рамках выпуска.

## До публичных релизов — 2026-10-16–2026-10-30

Это этапы локальной разработки, а не опубликованные теги GitHub:

| Период | Этап |
|---|---|
| 16 октября | Первые команды, Telnet-мост, mock, WebSocket, простой интерфейс, импорт XML и схема зала |
| 17 октября | Внутренний v2: движение голов, пресеты, группы, тёмный интерфейс, сцены и страницы |
| 18 октября | Внутренний v3: получение приборов, highlight и шоу; Windows-комплект и ограничения команд |
| 18–22 октября | Внутренний v4: разделы интерфейса, группы/пресеты MA2, исправления по пульту, DMX-чтение, патч/RDM и история |
| 25–29 октября | Простой режим на 8090; стробоскоп и видимость параметров по типу прибора |
| 30 октября | Планшетное управление светом и сценами, защита параллельного состояния и неопределённых сцен |

На момент первого публичного релиза использовалась схема конфигурации `4`. Названия тестов `v3`/`v4` и старые планы сохранены как история разработки.
