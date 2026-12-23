# Перенос «Горячего цеха» на Timeweb Cloud

## До переключения

1. Создать Ubuntu 24.04 VPS с IPv4, SSH-ключом и резервным копированием. Для первого теста подходит временный технический домен Timeweb Cloud (`.tw1.su` и другие зоны), привязанный к VPS.
2. Оставить Railway работающим до проверки нового сайта. Непосредственно перед переключением сделать **свежий** дамп Railway и проверить его восстановление. Скрипт `backup.py` сохраняет дамп только вне репозитория и сравнивает содержимое всех таблиц с пробным восстановлением.
3. Перенести секреты приложения из Railway в `/srv/kitchen/.env` на VPS. Не выводить их в логи или Git. Сохранить те же `SECRET_KEY`, `ADMIN_PASSWORD`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `COOKIE_SECURE=true`; для локальной базы сгенерировать новый пароль.

## Файлы на сервере

В `/srv/kitchen` скопировать `compose.prod.yml`, `Caddyfile`, `backup-server.sh`, `restore-server.sh`, `setup-vps.sh`. Создать `backups` с правами `700` и `.env` с правами `600`:

```dotenv
POSTGRES_DB=kitchen
POSTGRES_USER=kitchen
POSTGRES_PASSWORD=<новый случайный пароль для PostgreSQL>
DATABASE_URL=postgresql+psycopg://kitchen:<пароль>@db:5432/kitchen
SITE_DOMAIN=<временный домен Timeweb>
SECRET_KEY=<значение из Railway>
ADMIN_PASSWORD=<значение из Railway>
COOKIE_SECURE=true
VAPID_PUBLIC_KEY=<значение из Railway>
VAPID_PRIVATE_KEY=<значение из Railway>
VAPID_SUBJECT=<значение из Railway>
```

Пароль PostgreSQL лучше сделать URL-безопасным (`openssl rand -hex 24`). Запустить `sh setup-vps.sh` от root. Затем загрузить Docker-образ приложения, запустить базу, восстановить **проверенный** дамп через `sh restore-server.sh backups/<имя>.dump`. Скрипт запускает приложение и Caddy после восстановления.

## Проверки и переключение

- Сравнить количество строк и контрольные суммы всех таблиц с манифестом свежего дампа.
- Проверить `/api/health`, вход шефа, заявки, справочники, списания и выгрузку Excel на временном HTTPS-адресе.
- После проверки перенести активную работу на новый адрес. Поскольку меняется адрес PWA, уведомления на iPhone нужно включить для нового адреса заново.
- Оставить Railway и исходный дамп до подтверждения, что все заявки на новом адресе актуальны.

## Резервное копирование

`backup-server.sh` каждый день в 02:20 сохраняет PostgreSQL-дамп в `/srv/kitchen/backups`, оставляя 7 дней. На VPS также включена резервная копия диска Timeweb. Отдельный проверенный дамп миграции хранится на Mac вне Git. Проверка журнала: `tail -n 50 /var/log/kitchen-backup.log`. Восстановление выполнять на остановленном приложении в пустую базу командой `sh restore-server.sh backups/<имя>.dump`.

## Автодеплой

GitHub Actions собирает образ на runner и передает на VPS по SSH. Нужны secrets репозитория `VPS_HOST` (IP), `VPS_SSH_KEY` (закрытый SSH-ключ), `VPS_HOST_KEY` (проверенная запись `known_hosts`). Окружение `timeweb-production` должно быть создано в репозитории. После настройки включить repository variable `TIMEWEB_DEPLOY_ENABLED=true`. До этого workflow пропускается, чтобы код можно было безопасно разместить в GitHub до готовности сервера. Каждый следующий push в `main` сохраняет дамп перед запуском новой версии и проверяет `/api/health`.
