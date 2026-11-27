<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

class NewsPhotoValidator
{
    public const MAX_BYTES = 5 * 1024 * 1024;

    public function validate(UploadedFile $file): string
    {
        $bytes = file_get_contents($file->getPathname(), length: self::MAX_BYTES + 1);

        if ($bytes === false || $bytes === '') {
            $this->reject('No se pudo leer la foto. Volvé a seleccionarla.');
        }
        if (strlen($bytes) > self::MAX_BYTES) {
            $this->reject('La foto no puede superar los 5 MB.');
        }

        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
        $details = @getimagesizefromstring($bytes);
        if (! in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true) || ($details['mime'] ?? null) !== $mime) {
            $this->reject('Elegí una imagen JPEG, PNG o WebP válida.');
        }

        [$width, $height] = $details;
        if ($width < 1 || $height < 1 || $width > intdiv(24_000_000, $height)) {
            $this->reject('La resolución de la foto no puede superar los 24 megapíxeles.');
        }

        $still = match ($mime) {
            'image/png' => $this->stillPng($bytes),
            'image/webp' => $this->stillWebp($bytes),
            'image/jpeg' => str_ends_with($bytes, "\xff\xd9"),
        };
        abort_unless(function_exists('imagecreatefromstring'), 503, 'El servicio de fotos no está disponible.');
        if (! $still || ! $this->decodes($bytes)) {
            $this->reject('Elegí una imagen fija JPEG, PNG o WebP que no esté dañada.');
        }

        return $mime;
    }

    private function decodes(string $bytes): bool
    {
        $previous = ini_set('gd.jpeg_ignore_warning', '0');
        try {
            return @imagecreatefromstring($bytes) !== false;
        } finally {
            if ($previous !== false) {
                ini_set('gd.jpeg_ignore_warning', $previous);
            }
        }
    }

    private function stillPng(string $bytes): bool
    {
        $size = strlen($bytes);
        for ($offset = 8; $offset + 12 <= $size; $offset += 12 + $length) {
            $length = unpack('N', $bytes, $offset)[1];
            $chunk = substr($bytes, $offset + 4, 4);
            if ($length > $size - $offset - 12 || in_array($chunk, ['acTL', 'fcTL', 'fdAT'], true)) {
                return false;
            }
            if ($chunk === 'IEND') {
                return $length === 0 && $offset + 12 === $size;
            }
        }

        return false;
    }

    private function stillWebp(string $bytes): bool
    {
        $size = strlen($bytes);
        if ($size < 12 || unpack('V', $bytes, 4)[1] + 8 !== $size) {
            return false;
        }

        $offset = 12;
        while ($offset + 8 <= $size) {
            $chunk = substr($bytes, $offset, 4);
            $length = unpack('V', $bytes, $offset + 4)[1];
            $offset += 8;
            if ($length > $size - $offset || in_array($chunk, ['ANIM', 'ANMF'], true)) {
                return false;
            }
            if ($chunk === 'VP8X' && ($length !== 10 || (ord($bytes[$offset]) & 0x02) !== 0)) {
                return false;
            }
            $offset += $length + ($length % 2);
        }

        return $offset === $size;
    }

    private function reject(string $message): never
    {
        throw ValidationException::withMessages(['photo' => $message]);
    }
}
