# Platinum Tracker

[![Version](https://img.shields.io/github/v/release/JuanPabloDV/platinum-tracker)](https://github.com/JuanPabloDV/platinum-tracker/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/JuanPabloDV/platinum-tracker/total)](https://github.com/JuanPabloDV/platinum-tracker/releases)
[![License](https://img.shields.io/github/license/JuanPabloDV/platinum-tracker)](LICENSE)

A [Millennium](https://steambrew.app) plugin that brings platinum trophies to Steam, for people who chase 100%.

![Trophies on the achievements page and in the sort menu](screenshots/achievements.png)

- **Library list:** a platinum trophy (or "100%") next to every game you completed.
- **Date:** when you completed it, on the game page and when you hover the trophy, with play time and your rarest achievement.
- **Achievements page:** the bronze, silver, gold or platinum trophy each achievement has on PlayStation. The sort menu can show only one kind, such as gold. Also works in the in-game overlay (Shift+Tab).

![Platinum date on the game page](screenshots/game-page.png)

<img src="screenshots/library.png" width="420" alt="Platinum trophies in the library list">

[Português](#português) · [English](#english)

---

## English

### Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Library list badge | Platinum trophy | Choose the trophy or "100%" |
| Minimum achievements | 5 | Games with fewer achievements get no badge |
| Keep the trophy when DLC comes out | On | Keeps the trophy while the base game is complete. Does not apply to "100%" |
| Date on the game page | On | Shows the date next to "Achievements" |
| Bronze, silver and gold on achievements | On | Shows the PlayStation trophy grades and lets you filter by them in the sort menu |
| Tell me about new versions | On | Shows one notice per new version and a link in the settings |

### Good to know

- The date is the day of your last unlock. The first date the plugin records is kept, even if you complete a DLC later.
- Dates come from the Steam server, the same ones shown on the achievements page.
- Games that are not on PlayStation, or whose achievements are named differently there, show no trophy grades.

### Install

Requires Windows and [Millennium](https://steambrew.app) for Steam.

1. Download `platinum-tracker.star` from the [latest release](../../releases/latest), or build it (below).
2. Close Steam completely.
3. Copy it into `<Steam install>/millennium/plugins`.
4. Start Steam and enable **Platinum Tracker** in Millennium → Plugins.

### Build

```
npm install
npm run build
```

The plugin is written to `dist/platinum-tracker.star`. `npm run check` runs the TypeScript checks.

### Network and data

- Progress and dates come from Steam itself.
- With trophy grades on, opening a game in the library searches its name on [PSN Trophy Leaders](https://psntrophyleaders.com). If nothing is found, the English name is read from `steamcommunity.com`. Results are cached for 30 days (7 when nothing matched).
- The cache is in `<Steam install>/millennium/cache/platinum-tracker`. Nothing about your account is sent.
- With new version notices on, the latest release number is read from `api.github.com` at most once a day. Nothing is downloaded or installed on its own.
- No Steam files are patched.

### License

[MIT](LICENSE). Trophy matching is adapted from [Achievement Styles](https://github.com/lokalizator-repo/Achievement-Styles) ([license](THIRD-PARTY-LICENSES.md)). Not affiliated with Sony or Valve.

---

## Português

- **Lista da biblioteca:** um troféu de platina (ou "100%") ao lado de cada jogo completo.
- **Data:** quando você completou o jogo, na página dele e ao passar o mouse no troféu, com o tempo de jogo e a conquista mais rara.
- **Página de conquistas:** o troféu de bronze, prata, ouro ou platina que cada conquista tem no PlayStation. O menu de ordenação pode mostrar só um tipo, como ouro. Também funciona no overlay (Shift+Tab).

### Configurações

| Opção | Padrão | O que faz |
| --- | --- | --- |
| Marca na lista da biblioteca | Troféu de platina | Escolhe entre o troféu e "100%" |
| Mínimo de conquistas | 5 | Jogos com menos conquistas não recebem a marca |
| Manter o troféu quando sair DLC | Ligada | Mantém o troféu enquanto o jogo base estiver completo. Não vale para "100%" |
| Data na página do jogo | Ligada | Mostra a data ao lado de "Conquistas" |
| Bronze, prata e ouro nas conquistas | Ligada | Mostra os troféus do PlayStation e permite filtrar por eles no menu de ordenação |
| Avisar sobre versões novas | Ligada | Mostra um aviso por versão nova e um link nas configurações |

### Bom saber

- A data é o dia da sua última conquista. A primeira data registrada pelo plugin é mantida, mesmo que você complete uma DLC depois.
- As datas vêm do servidor da Steam, as mesmas da página de conquistas.
- Jogos que não existem no PlayStation, ou com conquistas de nomes diferentes lá, ficam sem bronze, prata e ouro.

### Instalação

Precisa do Windows e do [Millennium](https://steambrew.app) na Steam.

1. Baixe o `platinum-tracker.star` na [versão mais recente](../../releases/latest) ou compile (`npm install` e `npm run build`; ele sai em `dist/`).
2. Feche a Steam por completo.
3. Copie o arquivo para `<pasta da Steam>/millennium/plugins`.
4. Abra a Steam e ative o **Platinum Tracker** em Millennium → Plugins.

### Rede e dados

- O progresso e as datas vêm da própria Steam.
- Com os troféus ligados, abrir um jogo na biblioteca pesquisa o nome dele no [PSN Trophy Leaders](https://psntrophyleaders.com). Se nada for encontrado, o nome em inglês é lido no `steamcommunity.com`. O resultado fica guardado por 30 dias (7 quando nada é encontrado).
- Com o aviso de versões novas ligado, o número da última versão é lido no `api.github.com` no máximo uma vez por dia. Nada é baixado nem instalado sozinho.
- Nada sobre a sua conta é enviado, e nenhum arquivo da Steam é alterado.

### Licença

[MIT](LICENSE). A correspondência dos troféus foi adaptada do [Achievement Styles](https://github.com/lokalizator-repo/Achievement-Styles) ([licença](THIRD-PARTY-LICENSES.md)). Sem vínculo com a Sony ou a Valve.
