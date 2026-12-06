#!/usr/bin/env sh
# Сборка статики для Cloudflare Pages.
# Публикуются только файлы игры: index.html, styles.css, game.js.
set -eu

rm -rf dist
mkdir -p dist
cp index.html styles.css game.js dist/
