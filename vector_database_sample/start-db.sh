#!/usr/bin/env bash
set -euo pipefail

IMAGE_NAME="pessoas-pgvector:local"
CONTAINER_NAME="pessoas-pgvector"

if ! command -v docker >/dev/null 2>&1; then
  echo "Erro: Docker não foi encontrado. Instale e inicie o Docker primeiro." >&2
  exit 1
fi

if docker container inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
  echo "Já existe um container chamado '$CONTAINER_NAME'. Pare/remova-o antes de iniciar outro." >&2
  exit 1
fi

echo "Construindo a imagem do PostgreSQL com pgvector..."
docker build -t "$IMAGE_NAME" .
echo "Banco disponível em localhost:5432. Pressione Ctrl+C para encerrar e remover o container."
exec docker run --rm --name "$CONTAINER_NAME" \
  --publish 5432:5432 \
  --volume pessoas-vector-data:/var/lib/postgresql/data \
  "$IMAGE_NAME"
