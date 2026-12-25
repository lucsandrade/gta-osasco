# GTA Osasco — Mundo Aberto 3D

Jogo 3D de mundo aberto no navegador ambientado no traçado real de **Osasco (SP)**, construído com **Three.js + TypeScript + Vite**, pronto para rodar liso no **PC e no celular** e publicar de graça na **Vercel** ou **GitHub Pages**.

## O que está incluído (Fases 1, 2 e 3)
- **Mapa real do OpenStreetMap** pré-processado em `public/data/osasco-map.json` (620 KB, carregamento instantâneo): Estação Osasco (CPTM), Largo de Osasco, Calçadão (Rua Antônio Agú), Av. dos Autonomistas, Catedral de Santo Antônio, Prefeitura de Osasco e Shopping União.
- **Direção de arte *Stylized Clean* brasileira**: quarteirões comerciais fechados colados às calçadas, pedra portuguesa no Calçadão, meio-fio pintado de amarelo/azul, faixas de pedestre largas, palmeiras, placas azuis de esquina com nomes reais das ruas, letreiros locais (incluindo *"SUA LOJA AQUI"*), postes de concreto com **fios elétricos suspensos em catenária**, bancas de jornal, pontos de ônibus e lixeiras.
- **Cidade viva**: ciclo de horário do dia (`[T]`), 24 cruzamentos com **semáforos funcionais**, **trânsito IA** (carros, táxis e ônibus municipais de Osasco) seguindo as ruas reais e **pedestres animados** nas calçadas e no Calçadão.
- **Missões osasquenses + marcador 3D**:
  1. *Dogão da Estação* (Largo de Osasco → Calçadão)
  2. *Encomenda no Calçadão* (Rua Antônio Agú → Catedral)
  3. *Entrega na Autonomistas* (Prefeitura → Av. dos Autonomistas)
  4. *Corrida pro Shopping União* (Estação CPTM → Shopping União)
- **Minimapa vetorial circular + GPS A\*** traçando a rota pelas ruas reais (dourado em missão, azul no modo livre).
- **Áudio procedural Web Audio API**: motor do carro com pitch por RPM, buzina brasileira (`[B]`), passos, portas, sinos de checkpoint, fanfarra de missão e brisa urbana (zero MP3 externos).
- **Performance mobile & desktop**: seletor de qualidade (`Baixa / Média / Alta`) salvo no navegador e controles touch ergonômicos.

## Rodar localmente
```bash
npm install
npm run dev
```

Para atualizar os dados do OpenStreetMap:
```bash
npm run map:build
```

Para gerar o build de produção:
```bash
npm run build
```

> **Windows / PowerShell**: se `npm.ps1` for bloqueado pela política de execução, use `npm.cmd`.

## Deploy gratuito

### Vercel
1. Suba este repositório para o GitHub.
2. Acesse [vercel.com](https://vercel.com) → **Add New Project** → selecione o repositório.
3. A Vercel detecta automaticamente `vercel.json` (`npm run build` → `dist`). Clique em **Deploy**.

### GitHub Pages
1. Suba o código na branch `main`.
2. Em **Settings → Pages → Source**, selecione **GitHub Actions**.
3. O workflow `.github/workflows/deploy.yml` publica `dist/` automaticamente a cada push em `main`.

## Controles
| Tecla / Botão | Ação |
| --- | --- |
| `W` `A` `S` `D` / Setas | Andar / Dirigir |
| `Shift` | Correr (a pé) |
| `Espaço` | Pular / Freio de mão |
| `F` / `E` | Entrar / Sair do carro |
| `V` | Alternar 3ª / 1ª pessoa |
| `B` | Buzinar (no carro) |
| `N` | Ligar / Mutar som |
| `T` | Avançar horário do dia |
| `H` | Ajuda de controles |
| Mouse (arrastar / roda) | Girar câmera / Zoom |

## Atribuição
Dados geográficos reais: **© OpenStreetMap contributors** (ODbL), extraídos via Overpass API.
