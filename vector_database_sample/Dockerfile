FROM pgvector/pgvector:pg16

ENV POSTGRES_DB=pessoas
ENV POSTGRES_USER=estudo
ENV POSTGRES_PASSWORD=estudo

COPY init.sql /docker-entrypoint-initdb.d/01-init.sql
