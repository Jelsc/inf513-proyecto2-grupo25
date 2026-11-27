# Repositorio Académico

Repositorio académico para investigación, extensión, vinculación y producción académica. Inicia el frontend en React, la API en Laravel y PostgreSQL con [Docker Compose](#iniciar-con-docker-compose) o [ejecútalos de forma nativa](#iniciar-sin-docker).

## Iniciar con Docker Compose

Requisitos: Docker Desktop o Docker Engine con Compose v2 y el puerto `8081` disponible. Ejecuta desde la raíz del repositorio en PowerShell.

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

Configura `APP_URL` y `FRONTEND_ORIGIN` con `http://localhost:8081` en `backend/.env`. Compose utiliza `POSTGRES_*` para configurar la base de datos local y conecta la API a `DB_HOST=db`. Conserva las credenciales de una base de datos existente; elige una contraseña privada antes de inicializar una nueva.

**Solo si `APP_KEY` está vacía en una instalación nueva**, construye la imagen de la API y genera una clave:

```powershell
docker compose --env-file backend/.env build api
docker compose --env-file backend/.env run --rm --no-deps -T api php artisan key:generate --show
```

`--show` imprime la clave sin escribir el archivo. Guárdala de forma privada como `APP_KEY` en `backend/.env` antes de iniciar el stack. Conserva la clave existente al actualizar o mover una instalación; cambiarla puede hacer que los datos cifrados sean ilegibles.

```powershell
docker compose --env-file backend/.env up -d --build
docker compose --env-file backend/.env exec -T api php artisan migrate --force
```

Agrega las [clasificaciones académicas iniciales](#clasificaciones-académicas-iniciales) si todavía no están disponibles.

**Solo para la demo local**, después de `migrate`, crea las [cuentas de demostración](#cuentas-de-demostración-locales):

```powershell
docker compose --env-file backend/.env exec -T -e DEMO_ACCOUNTS_ENABLED=1 api php artisan db:seed --class=LocalDemoAccountsSeeder --force
```

Abre <http://localhost:8081>. `up` no ejecuta migraciones y `migrate` no crea las cuentas de demostración.

## Iniciar sin Docker

Instala PHP 8.3 o superior, Composer 2, Node.js 22.12 o superior con npm, y PostgreSQL (Compose utiliza 17). Habilita `pdo_pgsql` y las extensiones habituales de PHP para Laravel, incluyendo `mbstring`, `openssl`, `fileinfo`, DOM/XML y `session`. Habilita `zip` e instala `pg_dump` y `pg_restore` compatibles con tu servidor PostgreSQL si utilizas copias de seguridad de PostgreSQL. Habilita `xmlwriter` para la suite de pruebas de PHP.

Crea una base de datos local de PostgreSQL y un rol de inicio de sesión dedicado con permisos para ejecutar migraciones en su esquema. Copia `backend/.env.example` a `backend/.env` si el archivo no existe. Configura `DB_CONNECTION=pgsql` junto con `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` y `DB_PASSWORD` para la base de datos nativa. `POSTGRES_*` solo configura Compose. Para el origen del navegador local, configura:

```dotenv
APP_URL=http://127.0.0.1:5173
FRONTEND_ORIGIN=http://127.0.0.1:5173
SANCTUM_STATEFUL_DOMAINS=127.0.0.1:5173
SESSION_SECURE_COOKIE=false
```

En la primera terminal, desde la raíz del repositorio:

```powershell
cd backend
composer install
composer check-platform-reqs
php artisan config:clear
# Ejecuta key:generate solo en una instalación nueva con APP_KEY vacía.
php artisan key:generate
php artisan migrate
```

Agrega las [clasificaciones académicas iniciales](#clasificaciones-académicas-iniciales) si todavía no están disponibles.

**Solo para la demo local**, después de `migrate`, crea las [cuentas de demostración](#cuentas-de-demostración-locales) desde `backend/`:

```powershell
$env:DEMO_ACCOUNTS_ENABLED = '1'
php artisan db:seed --class=LocalDemoAccountsSeeder
Remove-Item Env:DEMO_ACCOUNTS_ENABLED
```

Luego, en la misma terminal y desde `backend/`, inicia la API:

```powershell
php artisan serve --host=127.0.0.1 --port=8000
```

En una segunda terminal, desde la raíz del repositorio:

```powershell
npm --prefix frontend ci
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Abre <http://127.0.0.1:5173>. Vite reenvía `/api` y `/sanctum` a `http://127.0.0.1:8000`; mantén las solicitudes en el origen del frontend para que las cookies de sesión de Sanctum funcionen. Si la API escucha en otra dirección, configura `API_PROXY_TARGET` en la terminal donde se inicia Vite. Consulta [subidas privadas y despliegue en servidor](#subidas-privadas-y-despliegue-en-servidor) para los límites de disco y solicitudes.

## Clasificaciones académicas iniciales

Después de migrar, agrega las líneas de investigación y áreas temáticas iniciales con el seeder dedicado. Desde `backend/`, ejecuta:

```powershell
php artisan db:seed --class=AcademicTaxonomySeeder
```

Con Compose, desde la raíz:

```powershell
docker compose --env-file backend/.env exec -T api php artisan db:seed --class=AcademicTaxonomySeeder
```

El seeder estándar también incluye estas clasificaciones. Puedes repetir el comando dedicado en una base existente: conserva las entradas existentes, incluso las deshabilitadas, y no cambia los tipos de producto ni de extensión.

## Idioma y zona horaria

Laravel utiliza `APP_LOCALE=es` y `APP_FALLBACK_LOCALE=es`. `APP_DISPLAY_TIMEZONE=America/La_Paz` controla las reglas de calendario, tales como los filtros de fecha de auditoría y el año de producción actual. El frontend formatea las fechas utilizando `es-BO` y `America/La_Paz` por defecto, independientemente de la zona horaria del navegador. Compose mapea `FRONTEND_LOCALE` y `APP_DISPLAY_TIMEZONE` hacia el frontend. Para reemplazos nativos, configura los valores públicos `VITE_APP_LOCALE` y `VITE_APP_TIMEZONE` en `frontend/.env.local` antes de iniciar Vite o compilar el frontend. Mantén la zona horaria del frontend sincronizada con `APP_DISPLAY_TIMEZONE`. Nunca coloques secretos en variables `VITE_*`.

El entorno de ejecución PHP de Laravel y sus conexiones a PostgreSQL permanecen en UTC. Los valores existentes de `timestamp without time zone` están en UTC; cambiar los relojes de persistencia reinterpretaría marcas de tiempo previas o modificaría los valores por defecto generados por SQL. Esta configuración se aplica únicamente a las conexiones de Laravel y no altera la zona horaria global de un servidor PostgreSQL externo ni reescribe filas. Las fechas de investigación y extensión representan días del calendario y nunca se desplazan entre zonas horarias.

## Bitácora de acciones

El superadministrador puede consultar toda la bitácora. El personal administrativo puede filtrar por cuenta, código de acción, resultado y fechas, y ver los cambios registrados de acciones propias, de otro personal administrativo, de docentes y de estudiantes. El historial de inicios de sesión es un módulo separado.

Para el personal administrativo, la bitácora exige que el perfil registrado al momento de la acción y el perfil actual de la cuenta estén dentro de ese alcance. Los registros anteriores a la captura del perfil, los de cuentas eliminadas o con perfil desconocido y los de cuentas que actualmente son superadministradoras solo se muestran al superadministrador. Si un superadministrador cambia de perfil, sus acciones como superadministrador siguen reservadas. La migración agrega el perfil a los registros nuevos sin modificar los anteriores.

La vista del personal administrativo muestra la referencia registrada del destino cuando existe. Los nombres o títulos actuales del destino se reservan al superadministrador porque pueden reflejar cambios posteriores que el personal administrativo no puede consultar en la bitácora.

## Cuentas de demostración locales

Si acabas de recrear la base y no puedes iniciar sesión con una cuenta `@test.com`, verifica que ejecutaste el seeder de la guía [con Docker](#iniciar-con-docker-compose) o [sin Docker](#iniciar-sin-docker) **después de las migraciones**. Usa una base local descartable.

Con `APP_ENV=local`, esto crea las cuentas faltantes con la contraseña `Demo123`:

| Correo | Rol |
| --- | --- |
| `adminsuper@test.com` | `administrator` |
| `admin@test.com` | `administrative_staff` |
| `docente@test.com` | `teacher` |
| `estudiante@test.com` | `student` |

La habilitación aplica únicamente a este comando. El seeder omite entornos que no sean locales y no modifica cuentas existentes, contraseñas, roles ni el estado activo. Por consiguiente, si un correo ya existe, la contraseña y el rol listados podrían no aplicar. Repetir la ejecución del seeder es seguro para estas cuentas. Omite el comando del seeder para no generar cuentas de demostración; hacerlo no eliminará las cuentas creadas previamente.

**Seguridad:** Estas credenciales públicas son únicamente para demostraciones locales aisladas. `APP_ENV=local` por sí solo no previene el acceso por red ni hace que los datos reales sean seguros. Nunca utilices el modo local con un despliegue real o accesible externamente.

## Subidas privadas y despliegue en servidor

Las subidas de estudiantes y demás producciones académicas utilizan el disco local `academic_private` de Laravel. Los archivos residen en el servidor en `backend/storage/app/private/academic/products/<product-id>/`; PostgreSQL almacena sus metadatos y rutas relativas. Las descargas se gestionan a través de Laravel y sus reglas de acceso, incluso para los documentos liberados al catálogo público.

Para subidas locales en entorno nativo, configura `upload_max_filesize=20M` y `post_max_size=24M` en la configuración de PHP CLI (`php --ini`). Para un despliegue en producción:

1. **Preparar PostgreSQL y el entorno.** Habilita `pdo_pgsql` para PHP CLI y el entorno web. En el servidor PostgreSQL de destino, crea un rol de inicio de sesión dedicado y una base de datos de su propiedad, o concede al rol los permisos de base de datos y esquema necesarios para las migraciones de Laravel. Crea `backend/.env` a partir de `backend/.env.example` y sustituye los valores de marcador de posición para el despliegue:

   ```dotenv
   APP_NAME=AcademicRepository
   APP_ENV=production
   APP_DEBUG=false
   APP_KEY=
   APP_URL=https://repository.example.org
   FRONTEND_ORIGIN=https://repository.example.org
   SANCTUM_STATEFUL_DOMAINS=repository.example.org
   SESSION_SECURE_COOKIE=true
   DB_CONNECTION=pgsql
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_DATABASE=replace-with-database
   DB_USERNAME=replace-with-app-role
   DB_PASSWORD=
   ```

   Utiliza `127.0.0.1` para PostgreSQL en el mismo host; para una base de datos remota, define `DB_HOST` con su nombre DNS o IP real y configura los parámetros TLS requeridos, incluyendo `DB_SSLMODE`. Completa `DB_PASSWORD` en el archivo de entorno del servidor. `POSTGRES_*` solo aplica a Compose local. Conserva el `APP_KEY` existente al mover una instalación; ejecuta `php artisan key:generate` desde `backend/` únicamente para una instalación nueva con una clave vacía.

2. **Servir la aplicación y persistir las subidas.** Instala las dependencias de producción de PHP con `composer install --no-dev --optimize-autoloader` en `backend/`. Compila el frontend con `npm --prefix frontend ci` y `npm --prefix frontend run build` desde la raíz del repositorio. Sirve `frontend/dist` como SPA y enruta `/api` y `/sanctum` hacia Laravel a través de `backend/public/index.php` bajo el mismo origen HTTPS. Utiliza `backend/public` como document root de Laravel. Otorga a la cuenta de servicio de PHP permisos de escritura en `backend/storage` y `backend/bootstrap/cache`. Mantén `backend/storage` en un disco persistente entre despliegues y realiza copias de seguridad junto con PostgreSQL. Nunca enlaces simbólicamente ni crees alias de `storage/app/private` hacia una raíz web pública. El comando `storage:link` de Laravel solo expone `storage/app/public` y es innecesario para las subidas académicas.

3. **Configurar límites de solicitudes y migrar.** En la configuración de PHP utilizada por el entorno de ejecución web (por ejemplo, PHP-FPM), define `upload_max_filesize=20M` y `post_max_size=24M`. Configura el límite de cuerpo de solicitud en el servidor web o proxy inverso en al menos 24 MiB (por ejemplo, en Nginx `client_max_body_size 24m;`) para acomodar la sobrecarga de multipart, y luego recarga los servicios correspondientes. Desde `backend/`, reconstruye la configuración en caché con `php artisan config:cache` antes de ejecutar `php artisan migrate --force` contra la base de datos configurada.

## Verificaciones

Ejecuta las pruebas del backend con `pdo_sqlite` habilitado, utilizando la configuración por defecto de SQLite en memoria. Nunca pases configuraciones de la base de datos de desarrollo a la suite de pruebas.

```powershell
Push-Location backend
php vendor/bin/phpunit
Pop-Location
npm --prefix frontend run lint
npm --prefix frontend run build
docker compose --env-file backend/.env config --quiet
```

La recuperación de cuentas requiere SMTP configurado y un `FRONTEND_ORIGIN` de confianza. La difusión utiliza una declaración provisional que exige validación legal institucional o de todos los autores. Las publicaciones restringidas actuales mantienen los metadatos públicos; sus archivos permanecen accesibles únicamente para el propietario o administrador. Los registros publicados existentes se cargan sin verificación de consentimiento y con las descargas públicas bloqueadas.

Las copias de seguridad requieren una clave de cifrado de archivo independiente; se requiere la custodia de la clave de aplicación coincidente para los datos de auditoría cifrados. La recuperación viene deshabilitada por defecto y solo valida en un entorno aislado de pruebas (sandbox) de base de datos y archivos generado. Nunca realiza un cambio en vivo. El catálogo de origen y las claves deben preservarse por separado. Los horizontes de retención de auditoría y copias de seguridad requieren procedimientos de operador aprobados institucionalmente; no se implementa destrucción automática de evidencias.

### Respaldo y recuperación de Noticias

Antes de desplegar el editor por bloques, verificá una recuperación conjunta de PostgreSQL y del disco privado `news_photos` (`backend/storage/app/news-photos` en la configuración predeterminada). La copia institucional incluye las filas de `news`, pero actualmente excluye las filas de `news_photos` y sus archivos. Una copia institucional marcada como lista no basta para recuperar las fotos ni las portadas.

1. Pausá las escrituras y esperá a que finalicen las subidas, los guardados y las tareas que escriban en estos recursos. Capturá un volcado completo de PostgreSQL y la copia del disco privado en la misma ventana sin escrituras. Conservá ambos bajo el mismo identificador de recuperación y protegé los dos artefactos.
2. Restaurá los dos artefactos en un entorno aislado con el disco privado fuera de la raíz web. Comprobá que cada fila de `news_photos` tenga su archivo con el mismo ID y suma SHA-256, y que cada bloque y portada referencien fotos confirmadas de su propia noticia.
3. Verificá el portal y las rutas binarias: una portada seleccionada, una noticia anterior al editor por bloques, y fotos de borradores o pendientes inaccesibles desde el portal. Conservá la evidencia de esa prueba antes de migrar o habilitar las subidas.

Si necesitás volver a una versión anterior del backend, restaurá el par verificado previo al despliegue antes de reabrir el portal. El backend anterior no reconoce el estado pendiente, por lo que no debe atender tráfico con filas pendientes del editor nuevo.

Los datos locales persisten en los volúmenes nombrados `postgres_data` y `laravel_storage`. `docker compose down --volumes` elimina de forma permanente dichos volúmenes de base de datos local y archivos subidos.
