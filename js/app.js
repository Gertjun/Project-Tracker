import { h } from './core/dom.js';
import { card, emptyState } from './core/ui.js';
import { APP } from './config.js';
import { SCHEMA, initialData, migrate, merge, getMutationTimestamp } from './data/foundation.js';

const themes = [['','Systeem'],['light','Licht'],['dark','Donker'],['black','Zwart'],['navy','Nachtblauw'],['soft','Zacht'],['contrast','Hoog contrast']];
const themeKey = APP.storagePrefix + ':theme';
let theme = '';
try { const stored = localStorage.getItem(themeKey); if (themes.some(([id]) => id === stored)) theme = stored; } catch { /* systeemvoorkeur */ }
function applyTheme() {
  if (theme) document.documentElement.dataset.pwaTheme = theme;
  else delete document.documentElement.dataset.pwaTheme;
}
applyTheme();
function themeControl() {
  const select = h('select', { onChange: event => {
    theme = event.target.value; applyTheme();
    try { localStorage.setItem(themeKey, theme); } catch { /* sessiekeuze */ }
  } }, themes.map(([value,label]) => h('option',{value},label)));
  select.value = theme;
  return h('label',{class:'field'},h('span',{},'Thema'),select);
}

export const app = {
  screens: [
    {id:'portfolio',label:'Portfolio',icon:'overview'},
    {id:'planning',label:'Planning',icon:'history'},
    {id:'actions',label:'Acties',icon:'check'},
    {id:'analysis',label:'Analyse',icon:'chart'},
  ],
  schemaVersion: SCHEMA, initialData, migrate, merge, getMutationTimestamp,
  render(root,ctx) {
    const texts = {
      planning: ['Nog geen planning','Planning en afhankelijkheden volgen na het gegevensmodel.'],
      actions: ['Nog geen acties','Acties worden beschikbaar in een volgende ontwikkelfase.'],
      analysis: ['Nog geen analysegegevens','Analyse volgt zodra betrouwbare historische gegevens beschikbaar zijn.'],
    };
    if (ctx.screen === 'portfolio') {
      root.replaceChildren(
        card('Project Tracker', h('p',{class:'muted'},'De beveiligde basis is in ontwikkeling. Nog geen projectregistratie.')),
        h('div',{class:'project-summary-grid'}, ...['Actieve projecten','Geplande voortgang','Werkelijke voortgang','Formele acceptatie'].map(label =>
          h('section',{class:'card card-pad project-summary'},h('h2',{class:'card-title'},label),h('p',{class:'project-summary-value'},'—'),h('p',{class:'hint'},'Nog niet beschikbaar')))),
        card('Portfolio',emptyState('Nog geen projecten','Projecten toevoegen wordt in fase 3 beschikbaar.')),
        card('Weergave',themeControl())
      );
    } else {
      const [title,description] = texts[ctx.screen] ?? texts.planning;
      root.replaceChildren(card(null,emptyState(title,description)));
    }
  }
};
