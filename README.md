# 📥 CSV Video Downloader (Node.js)

Script em **Node.js** para download automatizado de vídeos a partir de um arquivo **CSV**, com controle de concorrência, barra de progresso por arquivo e nomes de arquivos padronizados.

Ele é especialmente útil quando você possui uma planilha com URLs diretas de vídeos (ex.: CDN, aulas online, conteúdos educacionais).

---

## ✨ Funcionalidades

- Leitura de CSV com cabeçalho
- Suporte a CSV separado por `;`
- Download concorrente (com limite configurável)
- Barra de progresso por arquivo
- Geração automática de nomes de arquivos amigáveis
- Ignora downloads já existentes
- Sanitização de nomes de arquivos
- Suporte a URLs protegidas por hotlinking (headers customizados)

---

## 📦 Requisitos

- **Node.js 18+** (necessário para `fetch` nativo)
- Sistema operacional: Windows, Linux ou macOS

---

## 📁 Estrutura esperada do CSV

O CSV deve conter **cabeçalho** e as seguintes colunas:

| Coluna         | Descrição                        |
| -------------- | -------------------------------- |
| `aula`         | Identificação da aula            |
| `descricao`    | Descrição da aula                |
| `video`        | Número ou identificador do vídeo |
| `titulo_video` | Título do vídeo                  |
| `url_720p`     | URL direta do vídeo              |

📌 **Observação:**
O delimitador do CSV é `;`.

---

## ⚙️ Instalação

1. Clone o repositório
2. Instale as dependências:

```bash
npm install
```

---

## 🔐 Configuração do `.env`

É **obrigatório** criar um arquivo `.env` na raiz do projeto com a seguinte variável:

```env
DOWNLOAD_DIR=/caminho/para/pasta/de/download
```

Exemplo no Windows:

```env
DOWNLOAD_DIR=C:\Videos\Cursos
```

Exemplo no Linux/macOS:

```env
DOWNLOAD_DIR=/home/usuario/videos
```

---

## 🚨 Importante (TLS / Certificados)

Em alguns ambientes (principalmente Windows ou redes corporativas), o download pode falhar devido a **certificados SSL não confiáveis**.

Nesses casos, pode ser necessário executar o comando abaixo **antes de rodar o script**:

### Windows (PowerShell)

```powershell
$env:NODE_TLS_REJECT_UNAUTHORIZED="0"
```

⚠️ **Atenção:**
Esse comando desabilita a validação de certificados TLS **apenas para a sessão atual**.
Use **somente se necessário** e preferencialmente em ambientes controlados.

---

## ▶️ Como usar

Execute o script informando o caminho do arquivo CSV:

```bash
node download.mjs caminho/do/arquivo.csv
```

📌 O caminho do CSV pode conter espaços.

Exemplo:

```bash
node download.mjs "C:\Users\Marcos\Downloads\aulas.csv"
```

---

## 🧠 Como os nomes dos arquivos são gerados

O nome final do vídeo segue o padrão:

```text
aula-descricao-XX-titulo_video.ext
```

Onde:

- `XX` é o número do vídeo com dois dígitos
- Caracteres especiais e acentos são removidos
- Espaços são convertidos em `-`

---

## ⏱️ Concorrência

- O script baixa até **3 vídeos simultaneamente**
- O limite pode ser ajustado no código pela constante:

```js
const CONCURRENCY = 3;
```

---

## 🛑 Comportamentos importantes

- Arquivos já existentes são ignorados
- Downloads incompletos são removidos automaticamente
- URLs inválidas são puladas
- O progresso é exibido em MB

---

## ❌ Possíveis erros comuns

- **CSV não encontrado** → verifique o caminho informado
- **DOWNLOAD_DIR não definido** → verifique o `.env`
- **Erro SSL / fetch failed** → tente definir `NODE_TLS_REJECT_UNAUTHORIZED=0`
- **Erro de permissão** → verifique permissões da pasta de destino

---

## 📄 Licença

Uso livre para fins educacionais e pessoais.
Adapte conforme sua necessidade.
