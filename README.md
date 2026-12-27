# GibiFlip 1.0.0 · HTML e WebAssembly com abertura por URL

**Autor** Alessandro de Oliveira Faria (A.K.A. Cabelo)

O parâmetro **`?gibi=`** abre um CBR ou CBZ nas duas edições do leitor. Sem o parâmetro, a demonstração mostra as 18 páginas de *Cabelo contra a IA de Aluguel*. Os arquivos compilados ficam em `dist/`.

<img width="1533" height="941" alt="image" src="https://github.com/user-attachments/assets/121b31d2-09f9-41ce-aae0-0eeb6d674610" />


<img width="1336" height="1030" alt="image" src="https://github.com/user-attachments/assets/f3f2cab6-58b3-4146-b241-486c1d7d11eb" />

## Teste imediato

Extraia o ZIP e entre na pasta que contém `servidor.py`. Use Python 3.9 ou mais recente. O programa usa apenas a biblioteca padrão.

```sh
python3 servidor.py
```

O servidor usa a pasta `dist/gibis/` e imprime os endereços de teste. Estes links abrem o CBZ real que acompanha o projeto.

- [Abrir o CBZ no leitor HTML](http://127.0.0.1:8080/?gibi=/gibis/Cabelo-contra-a-IA-de-Aluguel.cbz)
- [Abrir o CBZ no leitor WASM](http://127.0.0.1:8080/wasm/?gibi=/gibis/Cabelo-contra-a-IA-de-Aluguel.cbz)

O indicador **CBZ** no cabeçalho confirma a abertura pelo arquivo. Sem o parâmetro, o indicador exibe **DEMO** em telas largas. Para encerrar o servidor, pressione Ctrl+C.

## Ler do disco no Linux

Se a sua coleção fica em `/dados/gibis`, execute o comando abaixo nessa pasta do projeto.

```sh
python3 servidor.py --pasta "/dados/gibis" --porta 8080
```

Use os endereços abaixo com os nomes dos seus arquivos. Tanto a edição HTML quanto a WASM aceitam todos os formatos da tabela.

| Uso | Endereço |
| --- | --- |
| HTML com caminho absoluto | `http://127.0.0.1:8080/?gibi=/dados/gibis/volume01.cbz` |
| WASM com caminho absoluto | `http://127.0.0.1:8080/wasm/?gibi=/dados/gibis/volume02.cbr` |
| Subpasta da coleção | `http://127.0.0.1:8080/wasm/?gibi=Serie/Volume%2001.cbz` |
| URI de arquivo local | `http://127.0.0.1:8080/?gibi=file:///dados/gibis/volume02.cbr` |

No Windows, uma opção é executar `py -3 servidor.py --pasta "D:\Gibis"` e usar `http://127.0.0.1:8080/wasm/?gibi=D:/Gibis/volume01.cbr`.

O servidor escuta somente em `127.0.0.1`. Ele disponibiliza os componentes do leitor e os CBR/CBZ dentro da pasta indicada. Rejeita travessias de diretório e links simbólicos que apontem para fora dela. Escolha uma pasta dedicada aos quadrinhos. O caminho se refere ao computador que executa o servidor.

Se você abrir um HTML por duplo clique, o navegador precisa de sua seleção para ler um arquivo do disco. O botão **Abrir gibi** e o arraste continuam disponíveis. Para abertura automática de arquivos locais, acesse o leitor pelo endereço do servidor acima.

## Abrir um endereço HTTPS

O navegador solicita o arquivo diretamente ao servidor de origem. Use o endereço do arquivo, inclusive quando ele for fornecido por um endpoint de download. Uma página de visualização ou de login não contém os bytes da HQ.

```text
http://127.0.0.1:8080/?gibi=https://arquivos.exemplo.com/serie/01.cbz
http://127.0.0.1:8080/wasm/?gibi=https://arquivos.exemplo.com/serie/02.cbr
```

Se o arquivo fica em outra origem, o servidor do arquivo precisa aceitar CORS para a origem do leitor. Para o exemplo local, a resposta pode incluir o cabeçalho `Access-Control-Allow-Origin: http://127.0.0.1:8080`. O leitor omite credenciais em requisições entre origens e não usa um proxy. Abrir o HTML via `file://` pode originar requisições com origem `null`. Prefira iniciar o servidor local se o servidor de arquivos exigir uma origem específica.

Em **Configurações → Abrir por endereço**, cole o endereço completo ou digite o caminho e escolha **Abrir**. O botão **Copiar link do leitor** monta automaticamente o endereço com o parâmetro codificado. Um link local só funcionará em outro computador se ele tiver um servidor e a coleção correspondentes.

### Montar o link por código

Passe o valor original a `URLSearchParams.set` uma vez. Isso preserva acentos, espaços, sinais de mais, caminhos com barras e parâmetros internos como `&`. Para links web, use a URL válida do arquivo, incluindo os escapes que já fazem parte dela.

```js
const leitor = new URL("https://meusite.exemplo/wasm/");
const origem = "https://arquivos.exemplo.com/download?id=42&edicao=2";
leitor.searchParams.set("gibi", origem);
console.log(leitor.href);
```

```python
from urllib.parse import urlencode

valor = "/dados/gibis/Ação & Aventura + 01.cbz"
print("http://127.0.0.1:8080/wasm/?" + urlencode({"gibi": valor}))
```

O leitor também reconhece `file`, `url` e `path`, nessa ordem depois de `gibi`. Use um parâmetro por link. Caminhos e links assinados podem aparecer no histórico e nos registros HTTP do serviço que hospeda o leitor. Evite divulgar URLs privadas ou inserir senhas.

## Hospedagem estática

Publique o conteúdo de `dist/` mantendo a estrutura. A raiz abre o HTML e `/wasm/` abre o leitor compilado com Emscripten. Configure o tipo MIME de `.wasm` como `application/wasm`. Se houver uma política de conteúdo própria, libere as origens dos arquivos em `connect-src`, os Workers a partir de Blob e o uso do WebAssembly.

Com hospedagem estática, um caminho como `/gibis/A.cbz` parte da raiz do site nas duas edições. Um caminho sem barra inicial parte da pasta do HTML aberto. Por exemplo, `../gibis/A.cbz` é relativo a `/wasm/`. No servidor Python, caminhos relativos à coleção partem da pasta escolhida em `--pasta`.

## Limites e mensagens

- O leitor exibe o progresso do GET e permite cancelar. Uma transferência sem dados por 90 segundos é interrompida. Para limitar o consumo de memória, a abertura por URL aceita até 1 GiB por arquivo.
- O descompactador suporta até 6.000 páginas de até 96 MiB por imagem. Um CBR deve ter um único volume e respeitar os limites de 600 MiB para o arquivo e para as imagens extraídas. Use cópias sem senha.
- Em caso de erro, o leitor oferece correção do endereço, nova tentativa, seleção manual e volta à demonstração. O formato é conferido pelos bytes recebidos.
- A abertura local não envia o conteúdo dos gibis para outro serviço. O leitor salva progresso e marcadores no armazenamento do navegador quando disponível.

## Recompilar e testar

As edições prontas dispensam compilação. Para editar o projeto, use Node.js 24, GNU Make, zip, Python 3.9+, C++17 e Emscripten. A distribuição foi compilada com Emscripten 4.0.10.

```sh
source "$HOME/emsdk/emsdk_env.sh"
make
make test
```

O Makefile da raiz empacota as duas versões. A pasta `build/` recebe os HTMLs portáteis autossuficientes. A pasta `dist/` recebe as edições para servidor. O CBZ de exemplo é preservado. Para recompilar somente a edição clássica, use `make html`. O teste WebGL adicional está descrito em [wasm/README.md](wasm/README.md).

| Componente | Papel |
| --- | --- |
| `src/origem.js` | Parâmetros, validação, resolução de caminhos, GET, tamanho e cancelamento. |
| `src/abrir.js`, `src/origem.html`, `src/origem.css` | Caixa de endereço, progresso e integração com os dois leitores. |
| `src/archive-worker.js` e `src/vendor/` | Extração local e avisos de licença. |
| `src/reader.js` e `wasm/src/reader.js` | Controle de páginas, animação e interface. |
| `wasm/src/engine.cpp` e `wasm/src/paper.hpp` | Renderização com WebGL 2 e geometria da folha. |
| `servidor.py` | Acesso local à pasta permitida. |
| `tests/` e `wasm/tests/` | Requisições HTTP em memória, respostas HTTPS simuladas, endereços, C++ e WASM. |
