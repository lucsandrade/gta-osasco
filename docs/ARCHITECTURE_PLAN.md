# GTA Osasco — Plano de Arquitetura em Fases

Jogo 3D de mundo aberto no navegador ambientado no traçado real de **Osasco (SP)**, construído com **Three.js + TypeScript + Vite**, pronto para deploy gratuito na **Vercel** ou **GitHub Pages** e otimizado para rodar liso no PC e no celular.

---

## 1. Visão Geral da Arquitetura

```text
GTA-OSASCO-WEB/
├── docs/
│   └── ARCHITECTURE_PLAN.md      # Este documento
├── scripts/
│   └── build-osasco-map.mjs      # Extrator OSM (Overpass) + gerador de quarteirões fechados
├── public/
│   └── data/
│       └── osasco-map.json       # Mapa real pré-processado e otimizado (~1 MB)
├── src/
│   ├── main.ts                   # Bootstrap do jogo e loop principal
│   ├── style.css                 # HUD minimalista moderna + controles touch
│   ├── types/
│   │   └── map.ts                # Contratos TypeScript do mapa OSM
│   ├── core/
│   │   ├── Engine.ts             # Renderer WebGL, sombras suaves, tone mapping, loop
│   │   ├── InputManager.ts       # Teclado, mouse orbit, touch unificado
│   │   └── CameraController.ts   # Câmera 3ª pessoa / 1ª pessoa ([V])
│   ├── world/
│   │   ├── TextureFactory.ts     # Texturas procedurais (asfalto, pedra portuguesa, fachadas, placas)
│   │   ├── DayNightSystem.ts     # Céu em shader + ciclo horário + sombra seguindo jogador
│   │   ├── RoadBuilder.ts        # Ruas, calçadas elevadas, meio-fio amarelo/azul, faixas, CPTM
│   │   ├── BuildingBuilder.ts    # Prédios reais OSM + infill comercial fechado + toldos/letreiros
│   │   ├── LandmarkBuilder.ts    # Os 7 marcos icônicos de Osasco + anéis/marcadores 3D
│   │   ├── PropsBuilder.ts       # Palmeiras, postes de rua, placas azuis de esquina com nome real
│   │   └── WorldIndex.ts         # Spatial hash de colisões OBB/polígono + lookup real de rua/bairro
│   ├── entities/
│   │   ├── PlayerController.ts   # Personagem estilizado, movimento relativo à câmera, pulo, colisão
│   │   └── VehicleManager.ts     # Carros brasileiros (hatch/sedan/pickup/táxi) dirigíveis
│   └── ui/
│       ├── MinimapRenderer.ts    # Minimapa vetorial circular em Canvas com ruas reais
│       ├── HudManager.ts         # Missão/exploração, relógio + R$, velocímetro, rua/bairro
│       └── TouchControls.ts      # Joystick virtual + botões ergonômicos para celular
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vercel.json
```

### Decisões Técnicas e Orçamento de Performance
- **Base estática relativa (`base: './'`)**: Funciona sem alterações na raiz da Vercel ou em subcaminho do GitHub Pages.
- **Zero voxel / zero neon estourado**: Direção de arte *Stylized Clean* com `ACESFilmicToneMapping`, sombras `PCFSoftShadowMap` e paleta urbana natural de São Paulo.
- **Poucos draw calls**: Ruas, calçadas, faixas, meio-fios, prédios e toldos usam `mergeGeometries` por balde de material; palmeiras e postes usam `InstancedMesh`.
- **Carregamento instantâneo**: Os dados do OpenStreetMap são baixados e processados offline para `public/data/osasco-map.json` (sem depender de Overpass em tempo de execução).
- **Física e colisão leve**: Hash espacial 2D (`25 m`) para deslizamento suave em paredes e lookup instantâneo do nome real da rua e bairro.

---

## 2. Roadmap em 3 Fases

### Fase 1 — Mapa Real do OSM + Cena 3D *Stylized Clean* (Implementada agora)
- [x] Extração real do OpenStreetMap (Overpass API) do miolo de Osasco:
  - **Estação Osasco (CPTM)**
  - **Largo de Osasco**
  - **Calçadão (Rua Antônio Agú)**
  - **Av. dos Autonomistas** (duas pistas com canteiro central para palmeiras)
  - **Catedral de Santo Antônio**
  - **Prefeitura de Osasco**
  - **Shopping União de Osasco**
- [x] Quarteirões fechados de verdade via **preenchimento determinístico de lotes comerciais** colados às calçadas (sem vazios de grama no centro).
- [x] Base urbana de concreto/calçamento com áreas verdes apenas nos parques/praças reais do OSM.
- [x] Texturas procedurais em Canvas: asfalto, pedra portuguesa no Calçadão, fachadas comerciais/residenciais/torres, vitrines brasileiras (`"SUA LOJA AQUI"`, `"DOGÃO DO CALÇADÃO"`, `"PADARIA ANTÔNIO AGÚ"`, etc.) e **placas azuis de esquina com o nome real das ruas**.
- [x] Ciclo de horário do dia (`[T]`) com sombras suaves seguindo o jogador.
- [x] Movimentação a pé em **3ª e 1ª pessoa (`[V]`)** + **8 carros dirigíveis (`[F]`/`[E]`)** com física arcade e colisão multiponto.
- [x] HUD minimalista em HTML/CSS (cartão de exploração dos 7 pontos, relógio + `R$`, minimapa vetorial circular com nome real da rua e bairro, indicador de câmera e controles touch responsivos).

### Fase 2 — Detalhes Brasileiros de Rua, Trânsito Vivo & Pedestres (Implementada agora)
- [x] Postes de concreto brasileiros completos com cruzetas, transformadores e **fios elétricos suspensos em catenária** ligando os postes ao longo dos quarteirões.
- [x] Semáforos funcionais nos cruzamentos principais (`TrafficLightSystem`), bancas de jornal, pontos de ônibus de Osasco e lixeiras urbanas.
- [x] **Tráfego de veículos IA** (carros, picapes, táxis e ônibus municipais de Osasco) seguindo o grafo direcionado real das ruas OSM (respeitando `oneway`, mão dupla, distância de segurança e parada em semáforos).
- [x] **Pedestres IA** caminhando pelas calçadas e em maior densidade no Calçadão da Rua Antônio Agú e Largo de Osasco.
- [x] **Rota GPS (A\*)** traçada diretamente no minimapa circular sobre o grafo real das ruas.

### Fase 3 — Missões Osasquenses, Áudio, Otimização Mobile & Deploy (Implementada agora)
- [x] Sistema de missões com historinhas de Osasco (`MissionSystem.ts`):
  - *"Dogão da Estação"*
  - *"Encomenda no Calçadão"*
  - *"Entrega na Autonomistas"*
  - *"Corrida pro Shopping União"*
- [x] Marcadores 3D pulsantes de objetivo + indicador flutuante projetado na tela com distância em tempo real e rota GPS dourada no minimapa.
- [x] Áudio procedural via **Web Audio API** (`AudioSystem.ts`: motor do carro com pitch por RPM, buzina `[B]`, passos, portas, chimes, fanfarra e ambiente urbano de Osasco).
- [x] Seletor de qualidade gráfica (`Baixa / Média / Alta`) salvo em `localStorage` + controles touch com botão de buzina.
- [x] Pipeline de deploy gratuito (`.github/workflows/deploy.yml` para GitHub Pages + `vercel.json` + `README.md`).

### Fase 4 — Polimento Geral & Upgrade Gráfico (Implementada agora)
- [x] **Silhuetas esculpidas (`MeshFactory.ts`)**: carros chanfrados em `ExtrudeGeometry` com capô inclinado, para-brisa reflexivo, grade cromada, retrovisores, placas Mercosul, rodas com aro de liga leve e sombras de contato; **ônibus municipal esculpido** com ar-condicionado no teto e letreiro LED; personagens com torso afilado, pescoço, cabeça oval, cabelos variados/boné, tênis com sola branca, mochilas e sacolas do Calçadão.
- [x] **Iluminação, reflexos e atmosfera**: mapa de ambiente procedural (`PMREM` + `RoomEnvironment`), texturas procedurais `512×512` mais ricas, nuvens suaves em movimento no céu, detalhes de cobertura (*casas de máquinas* e *caixas d'água* paulistas) e 2 `PointLight`s quentes dinâmicos nos postes mais próximos ao entardecer/noite.
- [x] **Conexão de ruas & calçadas limpas**: discos de junção em todos os vértices viários e do Calçadão + recorte espacial de calçadas elevadas para eliminar cantos avançando sobre cruzamentos e faixas.
- [x] **Natureza e luzes de pedestre**: palmeiras com folhas curvas arqueadas e cachos de coco, árvores de calçada e **Ipês amarelos/rosas**, **semáforos de pedestre** nos 24 cruzamentos (os pedestres param no vermelho), halos quentes nos postes à noite e sombras dinâmicas nos pedestres próximos.

---

## 3. Controles

### PC
| Tecla | Ação |
| --- | --- |
| `W` `A` `S` `D` / Setas | Andar / Dirigir |
| `Shift` | Correr (a pé) |
| `Espaço` | Pular (a pé) / Freio de mão (carro) |
| `Mouse (arrastar)` / Roda | Girar câmera / Zoom |
| `V` | Alternar 3ª pessoa / 1ª pessoa |
| `F` ou `E` | Entrar / Sair do carro |
| `T` | Avançar horário do dia |
| `H` | Mostrar / Ocultar ajuda de controles |

### Celular (Touch)
- **Joystick esquerdo**: Andar / Direção do veículo.
- **Botões direitos contextuais**: Correr & Pular (a pé) / Acelerar & Freio-Ré (dirigindo).
- **Botão Carro (`F`)** e **Botão Câmera (`V`)** sempre acessíveis no canto inferior direito.
