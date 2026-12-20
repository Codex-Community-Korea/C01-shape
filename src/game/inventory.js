// Shared inventory (backpack linked to the colony storage) + hotbar + flags/upgrades.
import { G, flag } from '../core/state.js';
import { ITEMS, RECIPES } from '../data/content.js';

const discovery = { crystal: 'crystal_seen', ti_ore: 'ti_seen', food: 'food_seen' };
const freshBar = () => ['drill', null, null, null, null, null, null, null, null];

// An older or newer slot may name materials this build cannot display. Keep
// those counts for the next save, outside the playable bag and quest totals.
function restoreCounts(counts) {
  const known = {}, other = Object.create(null);
  for (const [key, n] of Object.entries(counts || {})) {
    if (!Number.isSafeInteger(n) || n < 0) continue;
    (Object.hasOwn(ITEMS, key) ? known : other)[key] = n;
  }
  return [known, other];
}

export class Inventory {
  constructor() {
    this.items = {};
    this.collected = {};   // lifetime totals (for quests)
    this.hotbar = freshBar();
    this.sel = 0;
    this.pinned = null;
  }
  count(k) { return Object.hasOwn(ITEMS, k) ? this.items[k] || 0 : 0; }
  // Only costs see the test supply. The bag, collection goals and hotbar stay real.
  get unlimited() { return G.testMode === true && G.unlimitedResources === true; }
  available(k) {
    return this.unlimited && Object.hasOwn(ITEMS, k) && ITEMS[k].kind !== 'tool' ? Infinity : this.count(k);
  }
  add(k, n = 1, opts = {}) {
    if (!Object.hasOwn(ITEMS, k) || !Number.isSafeInteger(n) || n <= 0 || n > this.room(k)) return;
    this.items[k] = (this.items[k] || 0) + n;
    this.collected[k] = (this.collected[k] || 0) + n;
    if (discovery[k]) flag(discovery[k]);
    // auto-place new placeable blocks into an empty hotbar slot
    if (ITEMS[k].kind === 'block' || ITEMS[k].kind === 'use') {
      if (!this.hotbar.includes(k)) { const e = this.hotbar.indexOf(null, 2); if (e > 1) this.hotbar[e] = k; }
    }
    if (!opts.silent && G.ui) G.ui.pickup(k, n);
  }
  room(k) { return Number.MAX_SAFE_INTEGER - Math.max(this.count(k), this.collected[k] || 0); }
  has(cost) {
    for (const k in cost) {
      if (!Object.hasOwn(ITEMS, k) || !Number.isSafeInteger(cost[k]) || cost[k] <= 0 || this.available(k) < cost[k]) return false;
    }
    return true;
  }
  missing(cost) { const m = []; for (const k in cost) if (this.available(k) < cost[k]) m.push([k, cost[k] - this.available(k)]); return m; }
  take(cost) {
    if (!this.has(cost)) return false;
    if (this.unlimited) return true;
    for (const k in cost) { this.items[k] -= cost[k]; if (this.items[k] <= 0) this.emptied(k); }
    return true;
  }
  remove(k, n = 1) { return this.take({ [k]: n }); }
  // Legacy saves can bind one stack to multiple slots. Keep the two tool slots.
  emptied(k) {
    delete this.items[k];
    for (let i = 2; i < this.hotbar.length; i++) {
      if (this.hotbar[i] === k) this.hotbar[i] = null;
    }
  }
  selected() { return this.hotbar[this.sel]; }
  recipeVisible(r) {
    return !r.req || G.flags.has(r.req) || this.recipeDone(r) ||
      (this.unlimited && Object.values(discovery).includes(r.req));
  }
  recipeDone(r) {
    return r.flag && (G.flags.has(r.flag) || (r.flag === 'drill2' && G.flags.has('drill3')));
  }
  // Reserve the first repair's raw materials in the
  // portable printer and its multi-step processing planner.
  craftStock(key) {
    const reserve=G.rally?.repaired===false ? G.rally.target?.[key] || 0 : 0;
    return Math.max(0,this.available(key)-reserve);
  }
  batches(r) {
    if(!this.recipeVisible(r) || this.recipeDone(r))return 0;
    // The bulk button needs a finite batch even when materials never run out.
    const count=this.unlimited ? 25 : Math.min(...Object.entries(r.in).map(([k,n])=>Math.floor(this.craftStock(k)/n)));
    if(r.flag)return Math.min(1,count);
    return Math.min(count,...Object.entries(r.out).map(([k,n])=>Math.floor(this.room(k)/n)));
  }
  // Reserve direct ingredients first. Plan only the missing processing batches,
  // including their inputs, without touching the inventory until the player confirms.
  processing(cost) {
    if (this.unlimited) return [];
    const stock={...this.items}, steps=[];
    if(G.rally?.repaired===false)for(const key of Object.keys(G.rally.target||{}))stock[key]=this.craftStock(key);
    for(const [k,n] of Object.entries(cost)) stock[k]=(stock[k]||0)-n;
    const fill=(key)=>{
      while(stock[key]<0){
        let found=false;
        for(const r of RECIPES){
          if(r.cat!=='가공' || !r.out?.[key] || !this.recipeVisible(r)) continue;
          const before={...stock}, len=steps.length;
          for(const [k,n] of Object.entries(r.in)) stock[k]=(stock[k]||0)-n;
          if(Object.keys(r.in).every(fill)){
            stock[key]+=r.out[key]; steps.push(r); found=true;break;
          }
          for(const k in stock) stock[k]=before[k]||0;
          steps.length=len;
        }
        if(!found) return false;
      }
      return true;
    };
    if (!Object.keys(cost).every(fill)) return null;
    // A full output counter must block the entire plan before any earlier
    // step spends its ingredients, including repeated intermediate yields.
    const produced = {};
    for (const r of steps) for (const [k,n] of Object.entries(r.out)) {
      produced[k] = (produced[k] || 0) + n;
      if (produced[k] > this.room(k)) return null;
    }
    return steps.map(r => r.id);
  }
  processMissing(cost) {
    const steps=this.processing(cost);
    if(!steps?.length) return false;
    for(const id of steps) if (!this.craft(id)) return false;
    return this.has(cost);
  }
  craft(id, times = 1) {
    const r = RECIPES.find((x) => x.id === id); if (!r) return 0;
    times=Math.min(this.batches(r),Math.floor(times));
    if (!Number.isSafeInteger(times) || times <= 0) return 0;
    // Recipes have fixed yields. Debit once even for a very large saved stock.
    const cost = times === 1 ? r.in : Object.fromEntries(Object.entries(r.in).map(([k,n]) => [k, n * times]));
    if (!this.take(cost)) return 0;
    if (r.flag) {
      flag(r.flag);
      this.onUpgrade(r.flag);
      // A newly printed pack has its own full tank. Loading an existing
      // pack uses onUpgrade too, so charge it only on this crafting path.
      if (r.flag === 'jetpack' && G.player) {
        const p = G.player;
        p.jet = p.maxJet = (G.flags.has('jet2') ? 160 : 100) * (G.flags.has('shard5') ? 1.35 : 1);
      }
    } else for (const k in r.out) this.add(k, r.out[k] * times, { silent: true });
    G.stats.crafted += times;
    if (this.pinned === id) this.pinned = null;
    return times;
  }
  onUpgrade(f) {
    const p = G.player;
    if (f === 'blaster') { if (!this.hotbar.includes('blaster')) this.hotbar[1] = 'blaster'; }
    if (f === 'o2tank') {
      p.maxO2 = 200 + (G.flags.has('shard15') ? 30 : 0);
      p.o2 = p.maxO2;
      p.lowO2 = false;
    }
    if (f === 'armor') { p.maxHp = 160; p.hp = Math.min(p.maxHp, p.hp + 60); }
    if (f === 'jet2') { p.maxJet = 160; }
    if (G.quests) G.quests.event('upgrade', f);
  }
  serialize() {
    return { items: {...this.otherItems, ...this.items}, collected: {...this.otherTotals, ...this.collected},
      hotbar: [...this.hotbar], sel:this.sel, pinned:this.pinned };
  }
  load(d) {
    [this.items, this.otherItems] = restoreCounts(d.items);
    [this.collected, this.otherTotals] = restoreCounts(d.collected);
    for (const [k, learned] of Object.entries(discovery)) {
      if (this.count(k) || this.collected[k]) flag(learned);
    }
    this.hotbar = freshBar();
    if (Array.isArray(d.hotbar)) for (let i = 1; i < this.hotbar.length; i++) {
      if (Object.hasOwn(ITEMS, d.hotbar[i])) this.hotbar[i] = d.hotbar[i];
    }
    this.pinned=RECIPES.some(r=>r.id===d.pinned && !this.recipeDone(r))?d.pinned:null;
    this.sel=Number.isInteger(d.sel) && this.hotbar[d.sel] ? d.sel : 0;
  }
}
