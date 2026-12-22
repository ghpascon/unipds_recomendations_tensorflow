# Busca de pessoas com PostgreSQL + pgvector + TensorFlow.js

Projeto didático e independente: cria vetores simples a partir de dados de pessoas, armazena-os no PostgreSQL com a extensão pgvector e procura os registros mais próximos por similaridade de cosseno.

## Requisitos

- Node.js 18 ou superior e npm
- Docker instalado e em execução
- Porta `5432` livre

## 1. Instalar as dependências

Na pasta `vector_database_sample`, execute uma vez:

```bash
npm install
```

## 2. Iniciar o banco vetorial (terminal 1)

Ainda na pasta do projeto, execute:

```bash
npm run db:start
```

O script constrói a imagem definida no `Dockerfile` e inicia o PostgreSQL com pgvector em `localhost:5432`. Na primeira inicialização, o arquivo `init.sql` habilita a extensão `vector`.

O banco fica ligado no primeiro plano: mantenha este terminal aberto enquanto usa o programa. Pressione **Ctrl+C** ou encerre o terminal para parar e remover o container. Os dados físicos do PostgreSQL ficam em um volume Docker chamado `pessoas-vector-data`, mas o programa limpa e recria a tabela de exemplos sempre que começa.

Para iniciar manualmente sem o script, construa a imagem com `docker build -t pessoas-pgvector:local .` e rode `docker run --rm --name pessoas-pgvector -p 5432:5432 -v pessoas-vector-data:/var/lib/postgresql/data pessoas-pgvector:local`. O container também permanece em primeiro plano e pode ser encerrado com **Ctrl+C**.

> Credenciais locais deste exemplo: banco `pessoas`, usuário `estudo`, senha `estudo`. São apenas valores para estudo; não use essas credenciais em produção.

## 3. Iniciar o programa (terminal 2)

Abra outro terminal na mesma pasta e execute:

```bash
npm start
```

O programa aguarda o banco ficar disponível, lê os 50 registros de `data/people.json`, calcula os tensores com TensorFlow.js e recria a tabela vetorial com esses dados. Depois, mostra um prompt interativo.

Digite uma pessoa como JSON em uma linha:

```json
{ "city": "São Paulo", "age": 30, "job": "Designer" }
```

O programa mostra as cinco pessoas mais similares. Digite `sair` ou pressione **Ctrl+C** para terminar o programa. Use cidades e trabalhos presentes em `data/people.json` para que as categorias sejam comparadas diretamente. A idade é aceita entre 0 e 120.

## Como funciona

1. `data/people.json` contém 50 pessoas fictícias com nome, cidade, idade e trabalho.
2. A idade é escalada para um valor entre 0 e 1. Cidade e trabalho viram atributos one-hot: cada categoria conhecida ganha uma posição com valor 1 ou 0. Um atributo constante evita vetores nulos mesmo quando a consulta informa categorias desconhecidas e idade zero.
3. O TensorFlow.js transforma esses atributos em um tensor e o normaliza para comprimento 1.
4. O vetor é armazenado na coluna `embedding` do tipo `vector` do pgvector.
5. A busca compara o vetor informado com os salvos usando distância de cosseno (`<=>`) e ordena pelos mais próximos.

Este é um exemplo de vetorização numérica feita manualmente, não um modelo de linguagem ou um modelo treinado. Portanto, categorias textuais são correspondências exatas — por exemplo, `Professor` e `Professora` são categorias diferentes. O banco também é reiniciado logicamente a cada `npm start`: a tabela `people_vectors` é removida e recriada para fins didáticos.

## Arquivos principais

- `index.js`: criação dos tensores, conexão com PostgreSQL, carga de dados e busca interativa.
- `data/people.json`: conjunto de dados fictício com 50 pessoas.
- `Dockerfile`: imagem do banco baseada em `pgvector/pgvector:pg16`.
- `init.sql`: habilita a extensão pgvector na primeira inicialização do volume.
- `start-db.sh`: constrói e inicia o banco em primeiro plano; o container é removido ao encerrar o script.
