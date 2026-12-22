import type { Grade } from './psn';
import type { BadgeStyle } from './settings';

const dates = (locale: string) => (time: number) =>
  new Date(time * 1000).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
const numbers = (locale: string) => (value: number, digits: number) => value.toLocaleString(locale, { maximumFractionDigits: digits });

const ptDate = dates('pt-BR'), ptNumber = numbers('pt-BR');
const enDate = dates('en-US'), enNumber = numbers('en-US');

const pt = {
  completedOn: (style: BadgeStyle, time?: number) => {
    const what = style === 'percent' ? '100%' : 'Platina';
    return time ? `${what} em ${ptDate(time)}` : time === 0 ? `${what} em data desconhecida` : what;
  },
  shortDate: (time: number) => time ? ptDate(time) : 'Sem data',
  statLabel: (style: BadgeStyle): string => style === 'percent' ? '100% em' : 'Platina',
  hours: (value: number) => `${ptNumber(value, 1)} horas de jogo`,
  rarest: (name: string, percent: number) => `Mais rara: ${name} (${ptNumber(percent, 1)}%)`,
  baseOnly: 'Jogo base completo; há conquistas de DLC em aberto',
  grades: { bronze: 'Bronze', silver: 'Prata', gold: 'Ouro', platinum: 'Platina' } as Record<Grade, string>,
  gradeSource: 'Troféu na versão de PlayStation',
  gradeFilter: { bronze: 'Troféus de bronze', silver: 'Troféus de prata', gold: 'Troféus de ouro', platinum: 'Troféu de platina' } as Record<Grade, string>,
  allTrophies: 'Todos os troféus',
  newVersion: (version: string) => `Versão ${version} disponível`,
  usingVersion: (version: string) => `Você usa a versão ${version}. Baixe a nova na página do GitHub.`,
  openRelease: 'Abrir página',
  settings: {
    badge: 'Marca na lista da biblioteca',
    badgeInfo: 'O que aparece ao lado dos jogos com todas as conquistas.',
    trophy: 'Troféu de platina',
    percent: '100%',
    minimum: 'Mínimo de conquistas',
    minimumInfo: 'Jogos com menos conquistas do que isso não recebem a marca.',
    anyAmount: 'Qualquer quantidade',
    dlc: 'Manter o troféu quando sair DLC',
    dlcInfo: 'O troféu continua se o jogo base estiver completo, mesmo com conquistas de DLC em aberto. Não vale para a marca "100%".',
    date: 'Data na página do jogo',
    dateInfo: 'Mostra quando você completou o jogo, ao lado de "Conquistas".',
    grades: 'Bronze, prata e ouro nas conquistas',
    gradesInfo: 'Mostra o troféu que cada conquista tem no PlayStation e permite filtrar por ele no menu de ordenação. O nome do jogo é pesquisado no site PSN Trophy Leaders. Jogos sem versão correspondente ficam sem troféu.',
    updates: 'Avisar sobre versões novas',
    updatesInfo: 'Consulta o GitHub uma vez por dia. Nada é baixado nem instalado sozinho.',
  },
};

export type Text = typeof pt;

const en: Text = {
  completedOn: (style, time) => {
    const what = style === 'percent' ? '100%' : 'Platinum';
    return time ? `${what} on ${enDate(time)}` : time === 0 ? `${what} on an unknown date` : what;
  },
  shortDate: time => time ? enDate(time) : 'No date',
  statLabel: style => style === 'percent' ? '100% on' : 'Platinum',
  hours: value => `${enNumber(value, 1)} hours played`,
  rarest: (name, percent) => `Rarest: ${name} (${enNumber(percent, 1)}%)`,
  baseOnly: 'Base game complete; DLC achievements still open',
  grades: { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum' },
  gradeSource: 'Trophy in the PlayStation version',
  gradeFilter: { bronze: 'Bronze trophies', silver: 'Silver trophies', gold: 'Gold trophies', platinum: 'Platinum trophy' },
  allTrophies: 'All trophies',
  newVersion: version => `Version ${version} is available`,
  usingVersion: version => `You have version ${version}. Download the new one from its GitHub page.`,
  openRelease: 'Open page',
  settings: {
    badge: 'Library list badge',
    badgeInfo: 'What appears next to games with every achievement unlocked.',
    trophy: 'Platinum trophy',
    percent: '100%',
    minimum: 'Minimum achievements',
    minimumInfo: 'Games with fewer achievements than this get no badge.',
    anyAmount: 'Any amount',
    dlc: 'Keep the trophy when DLC comes out',
    dlcInfo: 'The trophy stays while the base game is complete, even with DLC achievements still open. Does not apply to the "100%" badge.',
    date: 'Date on the game page',
    dateInfo: 'Shows when you completed the game, next to "Achievements".',
    grades: 'Bronze, silver and gold on achievements',
    gradesInfo: 'Shows the trophy each achievement has on PlayStation and lets you filter by it in the sort menu. The game name is looked up on PSN Trophy Leaders. Games without a matching version get no trophies.',
    updates: 'Tell me about new versions',
    updatesInfo: 'Checks GitHub once a day. Nothing is downloaded or installed on its own.',
  },
};

export function textFor(steamLanguage: string): Text {
  return /^(brazilian|portuguese)/i.test(steamLanguage) ? pt : en;
}
