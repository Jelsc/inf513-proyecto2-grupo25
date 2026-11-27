FROM composer:2 AS composer

FROM php:8.4-fpm-alpine3.22

RUN apk add --no-cache postgresql-dev postgresql17-client libzip-dev libpng-dev libjpeg-turbo-dev libwebp-dev \
    && docker-php-ext-configure gd --with-jpeg --with-webp \
    && docker-php-ext-install pdo_pgsql zip gd

COPY --from=composer /usr/bin/composer /usr/bin/composer
WORKDIR /var/www/html

COPY composer.json composer.lock ./
RUN composer install --no-interaction --prefer-dist --no-scripts --optimize-autoloader

COPY . .
RUN printf 'upload_max_filesize=20M\npost_max_size=24M\n' > "$PHP_INI_DIR/conf.d/uploads.ini" \
    && mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && chown -R www-data:www-data storage bootstrap/cache

EXPOSE 8000
CMD ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000"]
