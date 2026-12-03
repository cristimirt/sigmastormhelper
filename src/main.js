// Entry point of the bundle. The loader (the small userscript in Tampermonkey) imports this file and calls the default
// export: ctx = { build, base, manifest, gmInfo }. It must only run once per page; the loader makes sure of that.
import { decorateHeader, grabVars, refreshDur } from './banner.js';
import { SSH, dropEarly, dropEarlyM } from './core/constants.js';
import { loadData } from './core/data.js';
import { installImgFix } from './core/imgfix.js';
import { pageParts } from './core/page.js';
import { repairPage } from './core/repair.js';
import { S } from './core/state.js';
import { bind } from './game/events.js';
import { read, show } from './game/loading.js';
import { initLive } from './layout/live.js';
import { initLayout } from './layout/profile.js';
import { rememberScripts } from './layout/sidebars.js';
import { initArtifactShop } from './pages/artifactshop.js';
import { initBank } from './pages/bank.js';
import { initBlacksmith } from './pages/blacksmith.js';
import { initBuyCrystals, isBuyCrystals } from './pages/buycrystals.js';
import { initCrafting } from './pages/crafting.js';
import { behemothPage, initBehemoth } from './pages/behemoth.js';
import { initDoppler, isDoppler } from './pages/dopplerarray.js';
import { initEvolve } from './pages/evolve.js';
import { initFactionInv } from './pages/factioninv.js';
import { initGuildManage } from './pages/guildmanage.js';
import { initRanks, isRanks } from './pages/ranks.js';
import { initStructures, isStructures } from './pages/structures.js';
import { initFactionForm, isFactionForm } from './pages/factionforms.js';
import { initHellforge } from './pages/hellforge.js';
import { initHome } from './pages/home.js';
import { initLanding, landingWanted } from './pages/landing.js';
import { initInventing } from './pages/inventing.js';
import { initGuide, isGuide } from './pages/guide.js';
import { initInstances, isInstances } from './pages/instances.js';
import { initTransmit, isTransmit } from './pages/transmit.js';
import { initFactionChat, isFactionChat } from './pages/factionchat.js';
import { initFactionLog, isFactionLog } from './pages/factionlog.js';
import { initFindPlayer, isFindPlayer } from './pages/findplayer.js';
import { initJournal, isJournal } from './pages/journal.js';
import { initMailbox, isMailbox } from './pages/mailbox.js';
import { initMastermap, isMastermap } from './pages/mastermap.js';
import { initMedalGuide, isMedalGuide } from './pages/medalguide.js';
import { initMissionLog, isMissionLog } from './pages/missionlog.js';
import { initMultiCraft, isRecipePage } from './pages/multicraft.js';
import { initPortal, isPortal } from './pages/portal.js';
import { initRecruit, isRecruit } from './pages/recruit.js';
import { initSkillGuide, isSkillGuide } from './pages/skillguide.js';
import { initSkillTree, isSkillTree } from './pages/skilltree.js';
import { initRelicList, isRelicList } from './pages/reliclist.js';
import { initRelic } from './pages/relic.js';
import { initReserveEnergy, isReserveEnergy } from './pages/reserveenergy.js';
import { initJoinFaction, isJoinFaction } from './pages/joinfaction.js';
import { initFactionList, isFactionList } from './pages/factionlist.js';
import { initInvitations, isInvitations } from './pages/invitations.js';
import { initCreateFaction, isCreateFaction } from './pages/createfaction.js';
import { initFactionPage, isFactionPage } from './pages/factionpage.js';
import { initQuest } from './pages/quest.js';
import { initShop } from './pages/shop.js';
import { initSettings, movePanels, trimTail } from './settings.js';
import { initRecipes } from './tooltips/blueprints.js';
import { serverOffset } from './tooltips/energy.js';
import { initTips } from './tooltips/tips.js';
import { installCsrf } from './core/net.js';
import { recoverToken } from './core/recover.js';
import { harvest as rememberPlayers } from './core/players.js';
import { install as installLocal } from 'ssh-local'; // extras that are not published (see tools/build.mjs); nothing when there are none

// The game's top bar asks for Open Sans from a server that does not allow it (the browser blocks it): the copy that comes with the helper
// is used for that name instead (it is declared after the game's, so it wins).
function ownFont() {
  if (!S.base || document.getElementById('ssh-font')) return;
  const st = document.createElement('style');
  st.id = 'ssh-font';
  st.textContent = "@font-face{font-family:'Open Sans';font-weight:400;font-style:normal;font-display:swap;src:url('" + S.base + "media/open_sans.woff') format('woff')}";
  (document.head || document.documentElement).appendChild(st);
}

async function init() {
  repairPage();
  if (landingWanted()) { initLanding(); return; } // the page of someone who is not signed in: no game frame around it
  if (!pageParts()) return;
  rememberScripts();
  ownFont();
  grabVars(document.documentElement.innerHTML);
  decorateHeader();
  movePanels();
  trimTail();
  initLayout();
  serverOffset();
  initTips();
  refreshDur(30000);
  initLive();
  try { rememberPlayers(); } catch (e) { /* the cache is a help only */ }
  if (/[?&]cmd=settings/.test(location.search)) { initSettings(); return; }
  if (/[?&]cmd=guild/.test(location.search) && /[?&]subcmd=inventory/.test(location.search) && /[?&]subcmd2=report/.test(location.search) && S.cfg.factionInv) { initFactionInv(); return; }
  if (document.querySelector('table[background*="latestnews_bg"]')) { initHome(); return; } // the Home page
  if (document.querySelector('form[id^="evolution-stat-"]')) { initEvolve(); return; } // the Evolve page
  if (document.querySelector('form[id^="mechanic-repair-"], form#mechanic-all')) { initBlacksmith(); return; } // the Blacksmith page
  if (document.getElementById('engineering-upgrade') || document.querySelector('td[data-engineering-id]')) { initHellforge(); return; } // the Engineering page
  if (document.getElementById('augmentation-selected')) { initCrafting(); return; } // the Item Augmentation page
  if (isFactionForm()) { initFactionForm(); return; } // Modify Faction History / Website / Logo
  if (isStructures()) { initStructures(); return; } // Faction Structures
  if (isRanks()) { initRanks(); return; } // Rank Management, and adding or editing a rank
  if (document.querySelector('td[background*="header_factionmanage"]')) { initGuildManage(); return; } // the Manage Faction page
  if (behemothPage()) { initBehemoth(behemothPage()); return; } // Behemoth Rewards / Behemoth Kills
  if (isDoppler()) { initDoppler(); return; } // the Doppler Array
  if (isGuide()) { initGuide(); return; } // the Official Guide
  if (isInstances()) { initInstances(); return; } // Slaughterfest
  if (isTransmit()) { initTransmit(); return; } // Transmit Message
  if (isFactionChat()) { initFactionChat(); return; } // the faction's chat
  if (isFactionLog()) { initFactionLog(); return; } // the faction's log: player numbers become names
  if (isFindPlayer()) { initFindPlayer(); return; } // Locate Player
  if (isJournal()) { initJournal(); return; } // the Journal
  if (isMailbox()) { initMailbox(); return; } // the Item Mailbox
  if (isMastermap()) { initMastermap(); return; } // a world map (Mastermap)
  if (isMedalGuide()) { initMedalGuide(); return; } // the Medal Guide (Progress Guide)
  if (isMissionLog()) { initMissionLog(); return; } // the Mission Log (Active / Completed / Not Started)
  if (isRecipePage()) { initMultiCraft(); return; } // a blueprint's page: how many times to craft
  if (isPortal()) { initPortal(); return; } // a Transit Portal
  if (isSkillGuide()) { initSkillGuide(); return; } // the Skill Guide
  if (isSkillTree()) { initSkillTree(); return; } // the Skills page (the skill trees)
  if (isBuyCrystals()) { initBuyCrystals(); return; } // Buy Crystals
  if (isReserveEnergy()) { initReserveEnergy(); return; } // Reserve Energy
  if (isJoinFaction()) { initJoinFaction(); return; } // Join Faction Request
  if (isFactionList()) { initFactionList(); return; } // Faction List (A - Z)
  if (isInvitations()) { initInvitations(); return; } // Join a Faction (invitations)
  if (isCreateFaction()) { initCreateFaction(); return; } // Create a Faction
  if (isFactionPage()) { initFactionPage(); return; } // a faction's page
  if (isRecruit()) { initRecruit(); return; } // the faction's recruitment page
  if (isRelicList()) { initRelicList(); return; } // the list of all artifacts
  if (document.getElementById('relic-capture')) { initRelic(); return; } // an artifact's page
  if (document.querySelector('.cf-body td[background*="header_shop"]') && document.querySelector('#tabs form[id^="shop-buy-"]')) { initShop(); return; } // a shop (opened with a POST: no cmd in the address)
  if (document.querySelector('form[id^="artifact-buy-"]')) { initArtifactShop(); return; } // the faction's Artifact Shop
  if (/[?&]cmd=bank/.test(location.search) || document.getElementById('deposit_amount')) { initBank(); return; } // also the page a deposit or an action-list button posts to
  if (/[?&]cmd=questbook/.test(location.search) && /[?&]subcmd=viewquest/.test(location.search)) { initQuest(); return; }
  // the blueprint list: by its address, or by its markup (opened from the map it is the answer to a POST, with no cmd in the address)
  if ((/[?&]cmd=inventing/.test(location.search) && !/[?&]subcmd=[^&]/.test(location.search)) || document.getElementById('assembly-move-blueprints')) { initRecipes(); initInventing(); return; }
  if (S.cfg.modernMap === false) { dropEarly(); return; } // the setting "Modern map" is off: the game's own map
  const info = read(document);
  if (!info.loc || !document.getElementById('mapDiv')) { dropEarly(); return; } // not the world page
  bind();
  if (!(await show(info))) {
    dropEarly();
    console.warn('[Sigmastorm Helper] could not load the area map');
  }
}

export default async function start(ctx) {
  recoverToken(); // before anything is loaded: a reload or a Back to an address without a token
  installCsrf();
  installImgFix();
  installLocal();
  S.build = (ctx && ctx.build) || 'dev';
  S.base = (ctx && ctx.base) || ''; // the site the bundle comes from: its media/ folder has pictures of the helper's own
  await loadData(ctx);
  // whatever happens, the page is shown again (the loader hides it while the Modern layout is built)
  const go = () => init().catch((e) => console.error('[Sigmastorm Helper]', e)).finally(dropEarlyM);
  SSH.init = init;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  else go();
}
