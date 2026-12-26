# GibiFlip 1.0.0 · Edição WebAssembly

**Autor** Alessandro de Oliveira Faria (A.K.A. Cabelo)  
**HQ de demonstração** Cabelo contra a IA de Aluguel · 18 páginas

## Abrir agora

No projeto combinado, veja o [guia de caminhos e URLs](../README.md). Para ler sem instalar ferramentas, abra **`../dist/wasm/GibiFlip-WASM.html`** no navegador. O HTML portátil reúne o WebAssembly, a HQ, os descompactadores e as fontes. Você pode copiar esse arquivo sozinho para outro computador.

Use **Abrir gibi** ou arraste um CBR ou CBZ para a janela. A leitura e a extração acontecem no próprio dispositivo. Ao reabrir um arquivo local, o leitor procura o marcador de leitura no armazenamento do navegador. Essa persistência depende das configurações e da origem em que ele foi aberto. A demonstração sempre começa pela capa.

Clique no logotipo **GibiFlip** ou entre em **Configurações → Sobre o GibiFlip** para conferir a versão, o autor e o modo de desenho em uso.

## Hospedar com o módulo separado

A pasta `../dist/wasm/` já está compilada. Para testar a pasta `build/web/` desta edição separadamente, execute `make` em `wasm/`. Depois, execute o comando abaixo nessa mesma pasta e acesse [http://127.0.0.1:8080/](http://127.0.0.1:8080/).

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory build/web
```

Em outro servidor estático, copie os quatro arquivos de `build/web/` para o mesmo diretório. Configure o tipo MIME de `.wasm` como `application/wasm`.

| Arquivo | Uso |
| --- | --- |
| `index.html` | Entrada da edição web. A ponte do Emscripten e a interface já estão embutidas. |
| `gibiflip.wasm` | Renderizador e cálculos de interação compilados em C++. |
| `Cabelo.webp` | Imagem com as 18 páginas da HQ em seis colunas e três linhas. |
| `GibiFlip-WASM.html` | Cópia portátil oferecida nas configurações. |

A abertura de `index.html` por duplo clique pode bloquear a busca do módulo externo. Para esse uso, abra a edição portátil. Ao hospedar a versão web com uma política de conteúdo própria, permita o WebAssembly, os scripts e estilos embutidos, as fontes locais e o Worker criado a partir de um Blob.

## Controles

| Ação | Comando |
| --- | --- |
| Virar | Arraste a folha, toque nas laterais ou use as setas. |
| Avançar ou voltar | Page Down e Page Up. |
| Primeira ou última página | Home e End. |
| Mudar o modo de leitura | 1 para página única e 2 para dupla. |
| Ampliar ou reduzir | Pinça, toque duplo, + e −. A tecla 0 restaura o tamanho. |
| Procurar página | G para ir ao número e T para miniaturas. |
| Marcar | M. |
| Tela cheia | F. |
| Abrir outra edição | O. |
| Ver atalhos | ? |

As configurações incluem o sentido de leitura, a capa separada, a animação e o tema. O leitor respeita a preferência por movimento reduzido na primeira execução.

## Compilar no Linux

O projeto usa C++17, GNU Make, Node.js e Emscripten. A compilação desta distribuição foi validada com Emscripten 4.0.10 e Node.js 24. Os recursos usados no leitor já acompanham o projeto. A compilação comum dispensa pacotes npm adicionais.

Se você usa o emsdk, ajuste o caminho para sua instalação.

```sh
source "$HOME/emsdk/emsdk_env.sh"
em++ --version
node --version
make
```

- `make compile` gera `build/gibiflip.js` e `build/gibiflip.wasm`.
- `make` também reúne os arquivos da interface, do Worker e da HQ em `build/web/`.
- `make clean` apaga o diretório de saída `build/`. O original da demonstração fica em `../src/art/`.
- `make test` recompila e executa os testes do papel em C++ nativo e os do módulo em Node. É necessário um compilador C++17 local, como o g++.
- `make test-webgl` executa o teste gráfico opcional descrito abaixo.

### Testar o desenho sem uma GPU física

O teste opcional usa o pacote de desenvolvimento `node-gles-webgl2`, ANGLE e SwiftShader. A instalação desse pacote pode precisar de Python, do compilador C++, dos cabeçalhos de Node e de acesso ao registro npm. Esses componentes ficam fora do leitor distribuído.

```sh
npm install --no-save --no-package-lock node-gles-webgl2@0.5.2
make test-webgl
```

O teste instancia o mesmo binário WASM, compila os shaders, carrega texturas de teste e confere os pixels antes, durante e depois da dobra. Ele cobre os dois sentidos de leitura e os dois modos de página. O adaptador em `tests/webgl.cjs` traduz identificadores e pixels para a API de Node. Para verificar o driver do navegador, abra **Sobre o GibiFlip** e procure **C++ · WebAssembly · WebGL 2.0**.

## Organização do código

- `src/paper.hpp` calcula a curvatura cilíndrica, as normais, o ajuste ao espaço disponível, o agrupamento das páginas e a conclusão do gesto.
- `src/engine.cpp` cria o contexto WebGL 2 pelo Emscripten e desenha com OpenGL ES 3.0 e GLSL ES 3.00. A superfície de 144 × 64 células usa 18.432 triângulos. Durante a virada, o código atualiza os vértices, reaproveita as texturas e aplica iluminação, sombra projetada e escurecimento junto à lombada.
- `src/bridge.js` prepara as imagens, chama as funções exportadas pelo WASM e acompanha perdas e restaurações do contexto.
- `src/reader.js`, `src/shell.html` e `src/styles.css` implementam a interface em português, os eventos, o zoom, as miniaturas e a leitura local.
- `../src/flip.js` contém a preparação das páginas e a alternativa em Canvas 2D. Se faltar WebGL 2, os cálculos de navegação e gestos ainda usam o WASM. Se o próprio módulo falhar, a interface oferece a leitura em JavaScript e Canvas 2D.
- `../src/archive-worker.js` e `../src/vendor/` cuidam dos arquivos fora da thread da interface. O CBZ carrega as imagens sob demanda. O CBR usa o descompactador UnRAR em um segundo módulo WASM, separado do renderizador.
- `build.mjs` monta as edições web e portátil. O ZIP é autossuficiente. No repositório que contém a edição clássica, o empacotador também aceita recursos compartilhados em `../src/` e a opção `--site` para instalar a versão nova em `../dist/wasm/`.

## Formatos e limites

O leitor reconhece CBZ/ZIP e CBR/RAR sem senha. O CBR deve estar em um volume. São aceitas imagens JPEG, JFIF, PNG, GIF, WebP, BMP e AVIF conforme o suporte do navegador.

Cada edição pode ter até 6.000 imagens e cada arquivo de imagem pode ocupar até 96 MiB após a extração. O CBR tem limites de 600 MiB para o arquivo e 600 MiB para a soma das imagens extraídas. Dispositivos com pouca memória podem atingir o limite do navegador antes disso.

## Créditos de terceiros

As licenças de fontes e descompactadores estão em `../src/vendor/licenses.txt`. Os termos do Emscripten estão em `EMSCRIPTEN-LICENSE.txt`. Ambos acompanham os HTMLs gerados.
