#!/bin/sh
# Monta dist/ so com o que pode ir ao ar no Cloudflare Pages.
# SQL, testes, relatorios e catalogo ficam fora do site publicado.
# Uso no painel: build command "sh scripts/build-cloudflare.sh",
# output directory "dist". functions/ fica na raiz do repo.
set -eu
rm -rf dist
mkdir -p dist
cp index.html cliente.html admin.html master.html profissional.html vendas.html modelos.html privacidade.html 404.html dist/
cp robots.txt sitemap.xml _redirects _headers _routes.json dist/
cp -R assets css js modelos-demo tx-studio kora dist/
echo "dist pronto: $(find dist -type f | wc -l) arquivos"
