import assert from 'node:assert/strict';import fs from 'node:fs';
import {NICHE_MODELS,NICHE_MODEL_SLUGS,seedDemo,login,publicShopBySlug} from '../js/core.js';
import {migrateDb,loadFreshDemoDb} from '../js/store.js';import {resolveRoute} from '../js/routes.js';
let n=0;const ok=()=>n++;
assert.equal(NICHE_MODELS.length,10);ok();
assert.deepEqual(NICHE_MODELS.map(x=>x.key),['loja','barbearia','salao','lava-jato','mecanico','academia','estetica','pet','restaurante','clinica']);ok();
assert.equal(new Set(NICHE_MODEL_SLUGS).size,10);ok();
const db=await seedDemo();
for(const m of NICHE_MODELS){const pub=publicShopBySlug(db,m.slug);assert.match(pub.name,/demonstração/);assert.equal(pub.whatsapp,'');assert.equal(pub.instagram,'');
 assert.ok(pub.mode==='catalogo'?pub.products.length>=3:pub.services.length>=3&&pub.barbers.length>=2);
 const a=await login(db,m.email,m.password);assert.equal(a.ok,true,m.email);assert.equal(a.shopName,pub.name);ok();}
const old=structuredClone(db);old.shops=old.shops.filter(s=>!NICHE_MODEL_SLUGS.includes(s.slug));old.users=old.users.filter(u=>!NICHE_MODELS.some(m=>m.email===u.email));delete old.modelosNichosV1;
const mig=await migrateDb(old);assert.equal(mig.shops.filter(s=>NICHE_MODEL_SLUGS.includes(s.slug)).length,10);ok();
mig.shops=mig.shops.filter(s=>s.slug!=='modelo-pet');const mig2=await migrateDb(mig);assert.equal(mig2.shops.some(s=>s.slug==='modelo-pet'),false);ok();
assert.deepEqual(resolveRoute('/modelos'),{screen:'modelos.html',clean:'modelos',base:'/'});ok();
const page=fs.readFileSync(new URL('../modelos.html',import.meta.url),'utf8');
for(const x of ['DEMONSTRAÇÃO','demonstrações clicáveis','somente leitura','R$ 00,00','Abrir modelo','sem comprar, sem agendar'])assert.ok(page.includes(x),x);ok();
const cliente=fs.readFileSync(new URL('../cliente.html',import.meta.url),'utf8');assert.ok(cliente.includes('...NICHE_MODEL_SLUGS'));ok();
const mw=fs.readFileSync(new URL('../functions/_middleware.js',import.meta.url),'utf8');for(const slug of NICHE_MODEL_SLUGS)assert.ok(mw.includes(slug),slug);ok();
// Rota publica segura: fresco em memoria, sem localStorage/banco real.
const fresh1=await loadFreshDemoDb();const fresh2=await loadFreshDemoDb();
fresh1.shops.find(x=>x.slug==='modelo-loja').name='Alterado';
assert.match(fresh2.shops.find(x=>x.slug==='modelo-loja').name,/demonstração/);ok();
assert.ok(cliente.includes('if (isNicheModel)'));ok();
assert.ok(cliente.includes('db = await loadFreshDemoDb()'));ok();
assert.ok(cliente.indexOf('if (isNicheModel)')<cliente.indexOf('await loadRealPublicShop(slug)'));ok();
assert.ok(cliente.includes('!realMode && !isNicheModel'));ok();
for(const m of ['barbearia-premium','moda-streetwear']){const demo=fs.readFileSync(new URL(`../modelos-demo/${m}.html`,import.meta.url),'utf8');assert.ok(/somente leitura|DEMONSTRA/i.test(demo),m);ok();}
const admin=fs.readFileSync(new URL('../admin.html',import.meta.url),'utf8');
for(const x of ['demoModel ? null : await loadRealOwner()','demoModel ? await loadFreshDemoDb()','if (!demoModel) saveDb(db)','Use a conta demo do modelo'])assert.ok(admin.includes(x),x);ok();
console.log(`modelos-nichos: ${n} ok`);
